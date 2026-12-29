-- Preserve existing owner roles; new signups never receive privileged roles
-- from an email attribute. Privileged assignment remains an explicit owner operation.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name)
  VALUES (NEW.id, NEW.email, NEW.raw_user_meta_data ->> 'full_name')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, 'user'::public.app_role)
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

-- Keep a service-only record of provider token digests for the lifetime of the
-- account, including superseded purchase tokens. No raw token in this new table.
CREATE TABLE public.play_purchase_claims (
  token_digest text PRIMARY KEY CHECK (length(token_digest) = 64),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.play_purchase_claims ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.play_purchase_claims FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.play_purchase_claims TO service_role;

-- Abort rather than guessing ownership if legacy rows conflict. Review such
-- records explicitly before a later deployment; do not delete or transfer them here.
INSERT INTO public.play_purchase_claims (token_digest, user_id)
SELECT encode(sha256(convert_to(provider_subscription_id, 'UTF8')), 'hex'), user_id
FROM public.subscriptions
WHERE provider = 'google_play' AND provider_subscription_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.record_verified_play_purchase(
  _user_id uuid, _purchase_token text, _linked_token text, _plan text,
  _status text, _expiry timestamptz, _note text
)
RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public
AS $$
DECLARE
  current_digest text;
  linked_digest text;
BEGIN
  IF _user_id IS NULL OR _purchase_token IS NULL OR length(_purchase_token) < 10
    OR _plan IS NULL OR _plan NOT IN ('monthly', 'yearly')
    OR _status IS NULL OR _status NOT IN ('active', 'expired')
    OR _expiry IS NULL OR (_status = 'active' AND _expiry <= now()) THEN
    RAISE EXCEPTION 'Invalid verified purchase state' USING ERRCODE = '22023';
  END IF;

  current_digest := encode(sha256(convert_to(_purchase_token, 'UTF8')), 'hex');
  linked_digest := CASE WHEN _linked_token IS NULL THEN NULL
    ELSE encode(sha256(convert_to(_linked_token, 'UTF8')), 'hex') END;

  -- Stable ordering also handles concurrent replacement claims consistently.
  INSERT INTO public.play_purchase_claims (token_digest, user_id)
  SELECT DISTINCT digest, _user_id
  FROM (VALUES (current_digest), (linked_digest)) AS claims(digest)
  WHERE digest IS NOT NULL
  ORDER BY digest
  ON CONFLICT (token_digest) DO NOTHING;

  IF EXISTS (
    SELECT 1 FROM public.play_purchase_claims
    WHERE token_digest IN (current_digest, linked_digest) AND user_id <> _user_id
  ) THEN
    RAISE EXCEPTION 'Purchase ownership conflict' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.subscriptions (
    user_id, plan, status, current_period_end, provider,
    provider_subscription_id, amount_usd, note
  ) VALUES (
    _user_id, _plan, _status, _expiry, 'google_play', _purchase_token,
    CASE WHEN _plan = 'monthly' THEN 2 ELSE 10 END, _note
  )
  ON CONFLICT (user_id) DO UPDATE SET
    plan = EXCLUDED.plan, status = EXCLUDED.status,
    current_period_end = EXCLUDED.current_period_end, provider = EXCLUDED.provider,
    provider_subscription_id = EXCLUDED.provider_subscription_id,
    amount_usd = EXCLUDED.amount_usd, note = EXCLUDED.note;
END
$$;
REVOKE ALL ON FUNCTION public.record_verified_play_purchase(uuid,text,text,text,text,timestamptz,text)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_verified_play_purchase(uuid,text,text,text,text,timestamptz,text)
TO service_role;

-- Admin-facing manual entitlement operations are explicit and role-checked.
-- No general authenticated write grant, no override of provider-managed rows.
CREATE OR REPLACE FUNCTION public.admin_set_manual_subscription(_user_id uuid, _plan text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  affected integer;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Administrator role required' USING ERRCODE = '42501';
  END IF;
  IF _user_id IS NULL OR _plan IS NULL OR _plan NOT IN ('monthly','yearly') THEN
    RAISE EXCEPTION 'Invalid manual plan' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.subscriptions (user_id, plan, status, current_period_end, amount_usd, provider)
  VALUES (_user_id, _plan, 'active',
    now() + (CASE WHEN _plan = 'monthly' THEN interval '1 month' ELSE interval '1 year' END),
    CASE WHEN _plan = 'monthly' THEN 2 ELSE 10 END, 'manual')
  ON CONFLICT (user_id) DO UPDATE SET plan = EXCLUDED.plan, status = EXCLUDED.status,
    current_period_end = EXCLUDED.current_period_end, amount_usd = EXCLUDED.amount_usd,
    provider = 'manual', provider_subscription_id = NULL
  WHERE subscriptions.provider IS NULL OR subscriptions.provider = 'manual';
  GET DIAGNOSTICS affected = ROW_COUNT;
  IF affected <> 1 THEN
    RAISE EXCEPTION 'Provider-managed subscription cannot be overridden' USING ERRCODE = '22023';
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION public.admin_cancel_manual_subscription(_user_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  affected integer;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Administrator role required' USING ERRCODE = '42501';
  END IF;
  UPDATE public.subscriptions SET status='canceled'
  WHERE user_id = _user_id AND provider = 'manual';
  GET DIAGNOSTICS affected = ROW_COUNT;
  IF affected <> 1 THEN
    RAISE EXCEPTION 'Manual subscription not found' USING ERRCODE = '22023';
  END IF;
END
$$;

REVOKE ALL ON FUNCTION public.admin_set_manual_subscription(uuid,text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_cancel_manual_subscription(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_manual_subscription(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_cancel_manual_subscription(uuid) TO authenticated;
