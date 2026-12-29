# Phase 2 NFC PRO entitlement review

Read-only source review found that provider purchase metadata and persistence outcomes needed stricter validation, and new account provisioning should never confer administrator rights automatically based on account attributes.

This draft makes provider product, plan and finite expiry authoritative, persists a service-only digest-to-account ownership decision transactionally, checks database write outcomes, and removes automatic privileged-role assignment for new accounts. Existing roles are not modified. Superseded tokens remain assigned for the account lifetime; if pre-existing records conflict the migration fails rather than assigning them arbitrarily. No production records were queried or modified.

**Before deploy (owner/Muse decision):** confirm the existing owner account has its intended role, and keep any new administrator provisioning explicit. Review the migration in a staging environment. Confirm a first purchase's account linkage via the actual Play Billing client/provider and restore behavior, including deleted-account/recovery and product changes; the local claim ledger prevents duplicate assignment after a claim but is not by itself proof of first-claim identity. Test the signed Play internal-track build with designated license-test accounts (not real payments). No production rollout or publishing is authorized by this draft.

CI uses only synthetic records in disposable PostgreSQL and local provider response fixtures. It does not contact Google Play or production Supabase.

The existing admin UI had no write privilege for subscriptions and silently ignored database failures. The explicit administrator-only manual subscription functions now restore that intended operation without granting general write privileges or permitting overrides of provider-managed subscriptions. The UI reports the actual persistence result. Disposable fixtures verify both allowed manual lifecycle and preservation of provider-managed state.
