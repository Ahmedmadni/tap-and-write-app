import { PLAY_SUBSCRIPTION_ID, planFromBasePlan } from "./products";

interface GoogleSubscription {
  subscriptionState?: unknown;
  acknowledgementState?: unknown;
  linkedPurchaseToken?: unknown;
  lineItems?: Array<{
    productId?: unknown;
    expiryTime?: unknown;
    offerDetails?: { basePlanId?: unknown };
  }>;
}

export interface PlaySubscriptionState {
  active: boolean;
  state: string;
  expiryTime: string;
  basePlanId: string;
  linkedPurchaseToken: string | null;
  acknowledged: boolean;
}

/** Interpret provider-owned data only. A valid product, known base plan, and finite expiry are required. */
export function normalizePlaySubscription(input: unknown, now = Date.now()): PlaySubscriptionState {
  if (!input || typeof input !== "object") throw new Error("استجابة Google Play غير صالحة");
  const data = input as GoogleSubscription;
  const lines = Array.isArray(data.lineItems)
    ? data.lineItems.filter((line) => line?.productId === PLAY_SUBSCRIPTION_ID)
    : [];
  if (lines.length !== 1) throw new Error("منتج اشتراك Google Play غير صالح");
  const line = lines[0];
  const basePlanId = line.offerDetails?.basePlanId;
  if (typeof basePlanId !== "string") throw new Error("خطة اشتراك Google Play غير صالحة");
  planFromBasePlan(basePlanId);
  const expiryTime = line.expiryTime;
  if (typeof expiryTime !== "string" || !Number.isFinite(Date.parse(expiryTime))) {
    throw new Error("تاريخ انتهاء اشتراك Google Play غير صالح");
  }
  const state = typeof data.subscriptionState === "string" ? data.subscriptionState : "SUBSCRIPTION_STATE_UNSPECIFIED";
  const active =
    ["SUBSCRIPTION_STATE_ACTIVE", "SUBSCRIPTION_STATE_IN_GRACE_PERIOD", "SUBSCRIPTION_STATE_CANCELED"].includes(state) &&
    Date.parse(expiryTime) > now;
  return {
    active,
    state,
    expiryTime,
    basePlanId,
    linkedPurchaseToken: typeof data.linkedPurchaseToken === "string" && data.linkedPurchaseToken.length > 0
      ? data.linkedPurchaseToken
      : null,
    acknowledged: data.acknowledgementState === "ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED",
  };
}
