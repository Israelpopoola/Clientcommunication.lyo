/**
 * npm run setup — creates .env.local from .env.example and fills in every
 * machine-to-machine secret with a fresh random value, so the only things
 * left to paste in are your own Supabase and OpenAI keys.
 * Never overwrites an existing .env.local.
 */
import { existsSync, readFileSync, writeFileSync } from 'fs';
import { randomBytes } from 'crypto';

const TARGET = '.env.local';
const GENERATED = ['CRON_SECRET', 'GHL_WEBHOOK_SECRET', 'SENT_WEBHOOK_SECRET'];

if (existsSync(TARGET)) {
  console.log(`${TARGET} already exists — leaving it alone.`);
  process.exit(0);
}

let env = readFileSync('.env.example', 'utf8');
for (const key of GENERATED) {
  env = env.replace(new RegExp(`^${key}=.*$`, 'm'), `${key}=${randomBytes(32).toString('hex')}`);
}
writeFileSync(TARGET, env, { mode: 0o600 });

console.log(`Created ${TARGET} with generated ${GENERATED.join(', ')}.`);
console.log('Now fill in NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY,');
console.log('SUPABASE_SERVICE_ROLE_KEY and OPENAI_API_KEY — everything else is optional.');
