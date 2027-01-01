/**
 * Server-owned verification and entitlement persistence for Google Play purchases.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { PLAY_SUBSCRIPTION_ID, PLAN_AMOUNT_USD, planFromBasePlan } from "./products";
import type { EntitlementRpc } from "./entitlement-rpc.types";

const purchaseSchema = z.object({
  productId: z.string().refine((value): boolean => value === PLAY_SUBSCRIPTION_ID, "منتج اشتراك غير صالح"),
  purchaseToken: z.string().min(10).max(4096),
  // Old clients may supply these fields; only Google response metadata is authoritative.
  basePlanId: z.string().nullable().optional(),
  orderId: z.string().nullable().optional(),
});

export const verifyPlayPurchase = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(purchaseSchema)
  .handler(async ({ data, context }) => {
    const { getSubscriptionState, acknowledgeSubscription } = await import("./google-play.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const state = await getSubscriptionState(data.purchaseToken);
    const plan = planFromBasePlan(state.basePlanId);

    // Claim ownership and save the entitlement atomically. A persistence error must
    // not be treated as a completed purchase or cause the client to finish it.
    const { error } = await (supabaseAdmin.rpc as EntitlementRpc)("record_verified_play_purchase", {
      _user_id: context.userId as string,
      _purchase_token: data.purchaseToken,
      _linked_token: state.linkedPurchaseToken,
      _plan: plan,
      _status: state.active ? "active" : "expired",
      _expiry: state.expiryTime,
      _note: "Google Play: " + state.state,
    });
    if (error) throw new Error("تعذّر حفظ اشتراك Google Play للحساب الحالي");

    // Never acknowledge until the purchase has been verified and assigned.
    if (state.active && !state.acknowledged) {
      await acknowledgeSubscription(PLAY_SUBSCRIPTION_ID, data.purchaseToken);
    }
    return { active: state.active, plan, expiresAt: state.expiryTime, state: state.state };
  });

export const syncPlaySubscription = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { getSubscriptionState } = await import("./google-play.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const userId = context.userId as string;
    const { data: sub, error: loadError } = await supabaseAdmin
      .from("subscriptions")
      .select("id, provider, provider_subscription_id")
      .eq("user_id", userId)
      .maybeSingle();
    if (loadError) throw new Error("تعذّر قراءة الاشتراك");

    if (!sub?.provider_subscription_id || sub.provider !== "google_play") {
      return { active: false, synced: false };
    }

    const state = await getSubscriptionState(sub.provider_subscription_id);
    const plan = planFromBasePlan(state.basePlanId);
    const { data: updated, error: saveError } = await supabaseAdmin
      .from("subscriptions")
      .update({
        plan,
        amount_usd: PLAN_AMOUNT_USD[plan],
        status: state.active ? "active" : "expired",
        current_period_end: state.expiryTime,
        note: "Google Play: " + state.state,
        updated_at: new Date().toISOString(),
      })
      .eq("id", sub.id)
      .eq("provider_subscription_id", sub.provider_subscription_id)
      .select("id")
      .maybeSingle();
    if (saveError || !updated) throw new Error("تعذّر تحديث الاشتراك الحالي");
    return { active: state.active, synced: true };
  });
