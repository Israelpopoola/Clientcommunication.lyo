/**
 * Captures README screenshots with Playwright against a running build.
 * Every /api/* call is answered with FICTIONAL demo data, so no backend
 * or real customer data is involved.
 *
 *   npm run build && npm start &      # any env values work
 *   node scripts/screenshots.mjs [baseUrl]
 */
import { createRequire } from 'module';
// CommonJS require so a globally installed Playwright (NODE_PATH) also resolves
const { chromium } = createRequire(import.meta.url)('playwright');

const BASE = process.argv[2] || 'http://localhost:3000';
const OUT = 'docs/screenshots';
const now = Date.now();
const ago = (mins) => new Date(now - mins * 60_000).toISOString();

const firm = {
  id: 'firm-1', name: 'Northwind Tax Advisors', slug: 'northwind',
  confidence_threshold: 0.75, approval_mode: true, approval_window_secs: 30,
  auto_send_enabled: true, avg_manual_response_mins: 5,
  subscription_status: 'active', subscription_plan: 'growth',
  greeting_message: "Hi, I'm Leo — Northwind's AI assistant. Ask me anything about your taxes.",
};
const staff = { id: 'u-staff', email: 'dana@northwind.example', full_name: 'Dana Whitfield', role: 'firm_user', firm_id: 'firm-1' };
const client = { id: 'u-client', email: 'marcus.lee@example.com', full_name: 'Marcus Lee', role: 'client', firm_id: 'firm-1' };

const clients = [
  ['Marcus Lee', 'marcus.lee@example.com', 'Home office deduction for a side business', 'pending_review', 9, 4],
  ['Priya Raman', 'priya.r@example.com', 'Estimated quarterly payments for 2026', 'active', 6, 18],
  ['Jordan Ellis', 'jordan.ellis@example.com', 'IRS notice CP2000 — what do I do?', 'taken_over', 12, 55],
  ['Sofia Alvarez', 'sofia.alvarez@example.com', 'Can I still contribute to my Roth IRA?', 'resolved', 4, 140],
  ['Ben Okafor', 'ben.okafor@example.com', 'Documents needed for my appointment', 'resolved', 5, 300],
  ['Hannah Cho', 'hannah.cho@example.com', 'Child tax credit eligibility', 'active', 3, 420],
];
const conversations = clients.map(([full_name, email, subject, status, message_count, mins], i) => ({
  id: `conv-${i + 1}`, subject, status, message_count, updated_at: ago(mins), created_at: ago(mins + 600),
  ai_handled_count: Math.max(message_count - 3, 1), firm_handled_count: status === 'taken_over' ? 3 : 0,
  documents_count: i === 0 ? 1 : 0, channel: i === 1 ? 'ghl' : 'web',
  client: { id: `c-${i}`, full_name, email },
}));

const metrics = {
  period: 'month', totalConversations: 142, resolvedConversations: 128,
  automationRate: 0.7394, automationRatePct: '73.9%', escalationRate: 0.2606, escalationRatePct: '26.1%',
  avgConfidenceScore: 0.81, totalMessagesSent: 634, aiMessagesSent: 489, firmMessagesSent: 145,
  flaggedMessages: 23, estimatedTimeSavedMins: 2445, timeSavedDisplay: '40.8 hours',
  topFlagReasons: [
    { reason: 'Keyword match: "audit" (critical)', count: 9 },
    { reason: 'Low confidence (< 0.75)', count: 7 },
    { reason: 'Keyword match: "penalty" (high)', count: 5 },
    { reason: 'Keyword match: "urgent" (medium)', count: 2 },
  ],
};

const thread = [
  { sender_type: 'client', content: "Hi Leo — I started freelancing as a designer this year and work from a spare bedroom. Can I deduct part of my rent?", mins: 52 },
  { sender_type: 'ai', confidence_score: 0.91, source_type: 'document', content: "Yes — if the room is used regularly and exclusively for your design business, you can generally claim the home office deduction.\n\nYou have two options:\n• Simplified method: $5 per square foot, up to 300 sq ft ($1,500 max).\n• Regular method: the business-use percentage of rent, utilities and insurance, based on the room's share of your home's square footage.\n\nThe room can't double as a guest room or personal space.\n\nSource: IRS Publication 587 — Business Use of Your Home", mins: 51 },
  { sender_type: 'client', content: "It's about 120 sq ft of a 900 sq ft apartment. Which method is better for me?", mins: 30 },
  { sender_type: 'ai', confidence_score: 0.86, source_type: 'document', content: "With 120 sq ft:\n• Simplified: 120 × $5 = $600.\n• Regular: 120 ÷ 900 = 13.3% of rent and utilities. On $24,000 of annual rent that's about $3,200, before utilities.\n\nThe regular method is likely larger for you, but it needs records of your rent and utility bills.\n\nSource: IRS Publication 587 — Business Use of Your Home", mins: 29 },
  { sender_type: 'client', content: "Great. One more thing — I got a letter saying I might be audited for last year. Should I be worried?", mins: 5 },
  { sender_type: 'ai', confidence_score: 0.58, is_flagged: true, flag_reason: 'Keyword match: "audit" (critical)', status: 'pending_approval', content: "I understand that letter can be stressful. Many IRS letters are routine requests for information rather than full audits. Please don't respond to it yet — I've flagged this for your advisor at Northwind, who will review the notice with you directly.", mins: 4 },
];
const messages = thread.map((m, i) => ({
  id: `m-${i + 1}`, status: 'sent', is_flagged: false, flag_reason: null, source_type: null,
  confidence_score: null, client_bypassed_approval: false, channel: 'web', ...m, created_at: ago(m.mins),
}));

const qaItems = [
  ['What are your office hours?', 'Our office is open Monday–Friday, 9am–5:30pm ET, and until 8pm on weekdays from February through April 15.', 'General', 58],
  ['When is the deadline to file my 2025 return?', 'April 15, 2026. If you need more time, we can file an extension (Form 4868), which moves the filing deadline to October 15 — but any tax owed is still due April 15.', 'Deadlines', 41],
  ['What documents should I bring to my appointment?', 'Bring your W-2s and 1099s, last year’s return, photo ID, records of deductible expenses, and any IRS letters you received.', 'Appointments', 33],
  ['How do I make an estimated tax payment?', 'Pay online through IRS Direct Pay or EFTPS, or mail Form 1040-ES with a check. Quarterly deadlines are Apr 15, Jun 15, Sep 15 and Jan 15.', 'Payments', 27],
].map(([question, answer, category, use_count], i) => ({ id: `qa-${i}`, question, answer, category, use_count, is_active: true }));
const irsPubs = [
  ['IRS Publication 17', 'https://www.irs.gov/pub/irs-pdf/p17.pdf', 412],
  ['IRS Publication 587 — Business Use of Your Home', 'https://www.irs.gov/pub/irs-pdf/p587.pdf', 86],
  ['IRS Publication 505 — Tax Withholding and Estimated Tax', 'https://www.irs.gov/pub/irs-pdf/p505.pdf', 131],
].map(([source_label, source_url, chunk_count]) => ({ source_label, source_url, chunk_count, ingested_at: ago(60 * 24 * 12) }));
const firmDocs = [
  ['2026 Engagement Letter', 'pdf', 184_000, 14], ['Client Onboarding Checklist', 'docx', 42_000, 6], ['Fee Schedule', 'pdf', 61_000, 4],
].map(([name, file_type, file_size_bytes, chunk_count], i) => ({ id: `d-${i}`, name, file_type, file_size_bytes, chunk_count, is_active: true, created_at: ago(60 * 24 * (20 + i)) }));
const keywords = [
  ['audit', 'critical', 'Any audit or examination notice'], ['lawsuit', 'critical', 'Legal action'],
  ['penalty', 'high', 'IRS penalties and interest'], ['urgent', 'medium', 'Time-sensitive requests'], ['refund status', 'low', 'Routine refund questions'],
].map(([keyword, severity, description], i) => ({ id: `k-${i}`, keyword, severity, description, is_active: true, created_at: ago(9000) }));

const portalConvs = [
  { id: 'conv-1', subject: 'Home office deduction for a side business', status: 'active', updated_at: ago(29), created_at: ago(52),
    messages: messages.slice(0, 4).map(m => ({ ...m, conversation_id: 'conv-1' })) },
  { id: 'conv-7', subject: 'Roth IRA contribution limits', status: 'resolved', updated_at: ago(60 * 24 * 6), created_at: ago(60 * 24 * 6), messages: [] },
];

function api(path, method) {
  const ok = (data) => ({ success: true, data });
  if (path === '/api/auth/me') return ok({ user: CURRENT_USER, firm });
  if (path.startsWith('/api/metrics')) return ok(metrics);
  if (path.startsWith('/api/conversations')) {
    const m = path.match(/^\/api\/conversations\/([^/?]+)(\/[a-z]+)?/);
    if (!m) return ok({ conversations: path.includes('limit=5') ? conversations.slice(0, 5) : conversations, total: conversations.length });
    if (m[2] === '/messages') return ok(messages);
    if (m[2] === '/documents') return ok([{ id: 'cd-1', file_name: '2025_1099-NEC.pdf', file_size: 88_000, uploader_role: 'client', created_at: ago(40) }]);
    return ok(conversations.find(c => c.id === m[1]) ?? conversations[0]);
  }
  if (path.startsWith('/api/settings')) return ok(firm);
  if (path.startsWith('/api/qa')) return ok({ items: qaItems, total: qaItems.length });
  if (path.startsWith('/api/irs')) return ok(irsPubs);
  if (path.startsWith('/api/documents/client-documents')) return ok([]);
  if (path.startsWith('/api/documents')) return ok(firmDocs);
  if (path.startsWith('/api/keywords')) return ok(keywords);
  if (path.startsWith('/api/clients')) return ok(clients.map(([full_name, email], i) => ({ id: `c-${i}`, full_name, email, leo_enabled: i !== 2, conversation_count: 1 + (i % 3), created_at: ago(60 * 24 * (30 + i)) })));
  if (path.startsWith('/api/stripe/subscription-info')) return ok({ status: 'active', plan: 'growth' });
  if (path.startsWith('/api/portal/conversations')) return { conversations: portalConvs, profile: client, confidence_threshold: 0.75, approval_window_secs: 30 };
  if (path.startsWith('/api/portal/documents')) return ok([]);
  return ok(null);
}
let CURRENT_USER = staff;

const shots = [
  { name: 'dashboard-overview', path: '/dashboard', user: staff },
  { name: 'conversation-review', path: '/dashboard/conversations/conv-1', user: staff },
  { name: 'metrics', path: '/dashboard/metrics', user: staff },
  { name: 'knowledge-base', path: '/dashboard/knowledge', user: staff },
  { name: 'client-portal', path: '/portal/chat', user: client },
];

const browser = await chromium.launch();
for (const shot of shots) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  CURRENT_USER = shot.user ?? staff;
  if (shot.user) {
    await ctx.addInitScript((u) => localStorage.setItem('cc_user', JSON.stringify(u)), shot.user);
  }
  await ctx.route('**/api/**', (route) => {
    const url = new URL(route.request().url());
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(api(url.pathname + url.search, route.request().method())) });
  });
  const page = await ctx.newPage();
  await page.goto(BASE + shot.path, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${OUT}/${shot.name}.png` });
  console.log(`✓ ${shot.name}  (${page.url().replace(BASE, '')})`);
  await ctx.close();
}
await browser.close();
