# Lessons

- **Audit RLS with the attacker's key, not the server's.** Every API route used the service role,
  so the app "worked", but the public anon key could still write through `FOR ALL` policies. Test
  policies by `SET ROLE authenticated` against a real Postgres (`npm run test:db`).
- **`SECURITY DEFINER` + a tenant-id argument = a cross-tenant read** unless EXECUTE is revoked from
  `anon`/`authenticated`.
- **Never derive roles from `raw_user_meta_data`.** It's user-controlled.
- **Hand-made changes in the hosted DB must become migrations immediately.** Drift meant a fresh
  clone couldn't run the app.
- **"Temp" debug routes and debug logging get deleted in the same PR that adds them.**
- **Webhooks need authentication, not IP rate limits.** All traffic from one provider shares a few IPs.
