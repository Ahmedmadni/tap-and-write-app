import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

// Signatures from 20261228143000_harden_play_entitlement.sql. Keep pending
// migration types separate from the platform-generated live schema.
type EntitlementDatabase = Database & {
  public: {
    Functions: {
      admin_set_manual_subscription: {
        Args: { _user_id: string; _plan: string };
        Returns: undefined;
      };
      admin_cancel_manual_subscription: {
        Args: { _user_id: string };
        Returns: undefined;
      };
      record_verified_play_purchase: {
        Args: {
          _user_id: string;
          _purchase_token: string;
          _linked_token: string | null;
          _plan: string;
          _status: string;
          _expiry: string;
          _note: string;
        };
        Returns: undefined;
      };
    };
  };
};

export type EntitlementRpc = SupabaseClient<EntitlementDatabase>["rpc"];