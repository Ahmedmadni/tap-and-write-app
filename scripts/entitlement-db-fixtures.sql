-- Test only with synthetic identities and tokens in disposable CI PostgreSQL.
INSERT INTO auth.users (id,email,raw_user_meta_data)
VALUES ('00000000-0000-0000-0000-000000000001','fixture-one@example.invalid','{}'),
       ('00000000-0000-0000-0000-000000000002','fixture-two@example.invalid','{}');

DO $$
BEGIN
  IF (SELECT count(*) FROM public.user_roles WHERE role = 'user') <> 2
     OR EXISTS (SELECT 1 FROM public.user_roles WHERE role = 'admin') THEN
    RAISE EXCEPTION 'New identities must be regular users';
  END IF;
  IF has_table_privilege('authenticated','public.play_purchase_claims','SELECT')
     OR has_function_privilege('authenticated','public.record_verified_play_purchase(uuid,text,text,text,text,timestamptz,text)','EXECUTE')
     OR has_function_privilege('anon','public.record_verified_play_purchase(uuid,text,text,text,text,timestamptz,text)','EXECUTE') THEN
    RAISE EXCEPTION 'Service-only claims permissions not enforced';
  END IF;
END $$;

SET ROLE service_role;
SELECT public.record_verified_play_purchase(
  '00000000-0000-0000-0000-000000000001','synthetic-check-token-one',NULL,
  'monthly','active',now() + interval '1 month','fixture'
);
-- An idempotent update and a later provider-authorized replacement retain ownership.
SELECT public.record_verified_play_purchase(
  '00000000-0000-0000-0000-000000000001','synthetic-check-token-one',NULL,
  'monthly','active',now() + interval '1 month','fixture'
);
SELECT public.record_verified_play_purchase(
  '00000000-0000-0000-0000-000000000001','synthetic-check-token-two','synthetic-check-token-one',
  'yearly','active',now() + interval '1 year','fixture'
);
DO $$
BEGIN
  BEGIN
    PERFORM public.record_verified_play_purchase(
      '00000000-0000-0000-0000-000000000002','synthetic-check-token-one',NULL,
      'monthly','active',now() + interval '1 month','fixture'
    );
    RAISE EXCEPTION 'Expected ownership rejection';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  IF (SELECT count(*) FROM public.play_purchase_claims) <> 2
     OR (SELECT count(*) FROM public.subscriptions) <> 1 THEN
    RAISE EXCEPTION 'Ownership claim and entitlement must remain consistent';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.subscriptions
    WHERE user_id = '00000000-0000-0000-0000-000000000001'
      AND plan = 'yearly' AND amount_usd = 10 AND status = 'active') THEN
    RAISE EXCEPTION 'Verified entitlement not persisted';
  END IF;
END $$;
RESET ROLE;
