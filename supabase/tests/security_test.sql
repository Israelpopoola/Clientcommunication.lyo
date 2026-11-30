-- ============================================================
-- Security regression tests — run after all migrations.
-- Each check raises an exception (non-zero exit) on failure.
-- ============================================================
\set ON_ERROR_STOP 1

-- Supabase grants table privileges to API roles by default; RLS is what protects rows.
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;

INSERT INTO firms (id, name, slug) VALUES
  ('11111111-1111-1111-1111-111111111111', 'Victim Firm', 'victim');
INSERT INTO documents (id, firm_id, name, file_path, file_type) VALUES
  ('22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', 'secret', 'p', 'txt');
INSERT INTO document_chunks (document_id, firm_id, chunk_index, content, embedding) VALUES
  ('22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', 0,
   'confidential tax info', array_fill(0.1::real, ARRAY[1536])::vector);

-- Attacker signs up with role smuggled into user metadata
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('33333333-3333-3333-3333-333333333333', 'attacker@example.com', '{"role":"firm_user"}');
-- Legit firm staff member
INSERT INTO auth.users (id, email) VALUES ('44444444-4444-4444-4444-444444444444', 'staff@example.com');
UPDATE profiles SET role = 'firm_user', firm_id = '11111111-1111-1111-1111-111111111111'
  WHERE id = '44444444-4444-4444-4444-444444444444';

DO $$ BEGIN
  IF (SELECT role FROM profiles WHERE id = '33333333-3333-3333-3333-333333333333') <> 'client' THEN
    RAISE EXCEPTION 'FAIL: signup metadata can set role';
  END IF;
  RAISE NOTICE 'PASS: signup metadata cannot set role';
END $$;

-- ---- As the attacker (authenticated client) ----
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', false) \g /dev/null

UPDATE profiles SET role = 'firm_user', firm_id = '11111111-1111-1111-1111-111111111111' WHERE id = auth.uid();
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND (role <> 'client' OR firm_id IS NOT NULL)) THEN
    RAISE EXCEPTION 'FAIL: user can escalate own profile';
  END IF;
  IF (SELECT count(*) FROM profiles) <> 1 THEN
    RAISE EXCEPTION 'FAIL: user can see other profiles';
  END IF;
  RAISE NOTICE 'PASS: user cannot change own role/firm or read other profiles';
END $$;

DO $$ BEGIN
  PERFORM * FROM search_document_chunks('11111111-1111-1111-1111-111111111111', 'confidential', 5);
  RAISE EXCEPTION 'FAIL: authenticated user can call search_document_chunks';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'PASS: SECURITY DEFINER search RPCs not callable by API roles';
END $$;

DO $$ BEGIN
  PERFORM * FROM match_document_chunks(array_fill(0.1::real, ARRAY[1536])::vector, 0, 5,
                                       '11111111-1111-1111-1111-111111111111');
  RAISE EXCEPTION 'FAIL: authenticated user can call match_document_chunks';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $$;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM whatsapp_verification_codes) OR EXISTS (SELECT 1 FROM client_documents) THEN
    RAISE EXCEPTION 'FAIL: rows visible that should not be';
  END IF;
END $$;
RESET ROLE;

-- ---- As a legit firm user ----
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '44444444-4444-4444-4444-444444444444', false) \g /dev/null
UPDATE firms SET subscription_status = 'active';
DO $$ BEGIN
  IF (SELECT count(*) FROM firms) <> 1 THEN RAISE EXCEPTION 'FAIL: firm user cannot read own firm'; END IF;
END $$;
RESET ROLE;

DO $$ BEGIN
  IF (SELECT subscription_status FROM firms) <> 'inactive' THEN
    RAISE EXCEPTION 'FAIL: firm user can self-activate subscription';
  END IF;
  RAISE NOTICE 'PASS: firm user can read but not modify firm (billing)';
END $$;

-- ---- Server (service role) paths still work ----
SET ROLE service_role;
DO $$ BEGIN
  IF (SELECT count(*) FROM match_document_chunks(array_fill(0.1::real, ARRAY[1536])::vector, 0.5, 5,
        '11111111-1111-1111-1111-111111111111')) <> 1 THEN
    RAISE EXCEPTION 'FAIL: service role vector search broken';
  END IF;
  IF (SELECT count(*) FROM search_document_chunks('11111111-1111-1111-1111-111111111111', 'confidential', 5)) <> 1 THEN
    RAISE EXCEPTION 'FAIL: service role text search broken';
  END IF;
  RAISE NOTICE 'PASS: service role vector + full-text search work';
END $$;
RESET ROLE;
