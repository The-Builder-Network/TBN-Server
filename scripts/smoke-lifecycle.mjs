/**
 * End-to-end smoke test of the marketplace lifecycle (taxonomy v2) against a running dev server.
 *   node scripts/smoke-lifecycle.mjs            (API at http://localhost:3000)
 * Needs .admin-credentials (scripts/create-admin.ts). Creates throwaway users on
 * @resend.dev test addresses, so it is safe against the dev DB but never run it on prod.
 * It changes the Plumber trade fees briefly and restores them before finishing.
 */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const API = (process.env.API_URL ?? 'http://localhost:3000') + '/api/v1';
const run = Date.now().toString(36);
const PASSWORD = 'Smoke-test-pass-1';

async function call(method, path, { token, body, form } = {}) {
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  if (body) headers['Content-Type'] = 'application/json';
  const res = await fetch(API + path, {
    method,
    headers,
    body: form ?? (body ? JSON.stringify(body) : undefined),
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const err = new Error(`${method} ${path} → ${res.status} ${text}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

async function expectStatus(status, promise) {
  try {
    await promise;
  } catch (e) {
    assert.equal(e.status, status, e.message);
    return e.data;
  }
  assert.fail(`expected ${status}`);
}

const step = (msg) => console.log(`✓ ${msg}`);

async function register(role, name, phone, tradeSlugs) {
  const r = await call('POST', '/auth/register', {
    body: { email: `delivered+${name.split(' ')[0].toLowerCase()}-${run}@resend.dev`, password: PASSWORD, name, role, phone, tradeSlugs },
  });
  return { token: r.accessToken, user: r.user };
}

const phone = (n) => `+4477009${String((Date.now() + n) % 100000).padStart(5, '0')}`;

/** Upload an ID document and submit for verification. */
async function submitVerification(t) {
  const idForm = new FormData();
  idForm.append('document', new Blob([Buffer.from('%PDF-1.4\n%smoke\n')], { type: 'application/pdf' }), 'id.pdf');
  await call('POST', '/users/me/id-document', { token: t.token, form: idForm });
  await call('POST', '/users/me/verification/submit', { token: t.token });
}

function postJob(token, fields) {
  const all = {
    title: 'Leaking kitchen tap',
    description: 'Kitchen mixer tap drips constantly, needs replacing.',
    postcode: 'SW1A 1AA',
    answers: JSON.stringify([{ question: 'When?', answer: 'Within a week' }]),
    ...fields,
  };
  const form = new FormData();
  for (const [k, v] of Object.entries(all)) if (v !== undefined) form.append(k, v);
  return call('POST', '/jobs', { token, form });
}

const leadFor = async (t, jobId) =>
  (await call('GET', '/leads?tab=new', { token: t.token })).data.find((l) => (l.jobId ?? l.job?.id) === jobId);

const creds = Object.fromEntries(
  readFileSync('.admin-credentials', 'utf8')
    .trim()
    .split('\n')
    .map((l) => l.trim().split('=')),
);
const admin = await call('POST', '/auth/login', {
  body: { email: creds.ADMIN_EMAIL, password: creds.ADMIN_PASSWORD },
});
const A = admin.accessToken;
step('admin login');

// Taxonomy (v2): trade-first, fees per trade
const tax = await call('GET', '/taxonomy');
assert.ok(tax.services.length >= 112 && tax.trades.length >= 672, 'taxonomy seeded');
const tradeBySlug = new Map(tax.trades.map((t) => [t.slug, t]));
const TRADE = 'domestic-plumber'; // Tom's trade and the job's trade
const RELATED = 'emergency-plumber'; // Tara: same service (plumber), related leads on
const OTHER = 'commercial-plumber'; // Theo: same service, related leads off
assert.equal(tradeBySlug.get(TRADE).serviceSlug, 'plumber');
step(`taxonomy: ${tax.services.length} services, ${tax.trades.length} trades`);

const H = await register('HOMEOWNER', 'Hannah Smoke');
await expectStatus(400, register('TRADESPERSON', 'Bad Smoke', undefined, ['no-such-trade']));
const T = await register('TRADESPERSON', 'Tom Smoke', phone(1), [TRADE]);
const T2 = await register('TRADESPERSON', 'Tara Smoke');
const T3 = await register('TRADESPERSON', 'Theo Smoke', phone(2));
step('registered homeowner + 3 trades (register validates tradeSlugs)');

let bal = await call('GET', '/payments/balance', { token: T.token });
assert.equal(bal.balance, 20, 'welcome credits');
step('welcome credits = 20');

// Trade profile → verification
await call('PATCH', '/users/me/profile', { token: T.token, body: { postcode: 'SW1A 2AA', workRadiusMiles: 25, bio: 'Smoke test plumber' } });
let me = await call('GET', '/users/me/profile', { token: T.token });
assert.deepEqual(me.trades.map((t) => t.slug), [TRADE], 'trades saved at sign-up');
assert.equal(me.trades[0].serviceName, 'Plumber');
assert.equal(me.relatedLeads, true, 'related leads on by default');
await submitVerification(T);
step('trade submitted for verification');

// Tara: another trade in the same service (tier 2). Theo: same service, related leads off.
await call('PATCH', '/users/me/profile', { token: T2.token, body: { postcode: 'SW1A 2AA', workRadiusMiles: 25 } });
await expectStatus(400, call('PUT', '/users/me/trades', { token: T2.token, body: { tradeSlugs: ['no-such-trade'] } }));
const t2Trades = await call('PUT', '/users/me/trades', { token: T2.token, body: { tradeSlugs: [RELATED] } });
assert.deepEqual(t2Trades.trades.map((t) => t.slug), [RELATED]);
await call('PATCH', '/users/me/profile', { token: T3.token, body: { postcode: 'SW1A 2AA', workRadiusMiles: 25, relatedLeads: false } });
await call('PUT', '/users/me/trades', { token: T3.token, body: { tradeSlugs: [OTHER] } });
const theo = await call('GET', '/users/me/profile', { token: T3.token });
assert.equal(theo.relatedLeads, false);
await submitVerification(T3);
step('PUT /users/me/trades validates + replaces; relatedLeads saved');

await expectStatus(403, call('GET', '/admin/stats', { token: T.token }));
const queue = await call('GET', '/admin/verifications', { token: A });
assert.ok(queue.data.some((r) => r.userId === T.user.id), 'trade in queue');
const detail = await call('GET', `/admin/tradespeople/${T.user.id}`, { token: A });
assert.equal(detail.profile.hasIdDocument, true, 'ID document on file');
assert.deepEqual(detail.profile.trades.map((t) => t.slug), [TRADE], 'admin detail lists trades');
await expectStatus(400, call('POST', `/admin/tradespeople/${T.user.id}/reject`, { token: A, body: {} }));
await call('POST', `/admin/tradespeople/${T.user.id}/approve`, { token: A, body: {} });
await call('POST', `/admin/tradespeople/${T3.user.id}/approve`, { token: A, body: {} });
step('admin approved trades (non-admin blocked, reject needs a note)');

// Homeowner posts a job: trade-first, service derived on the server
await expectStatus(400, postJob(H.token, { serviceSlug: 'plumber' }));
await expectStatus(400, postJob(H.token, { tradeSlug: 'no-such-trade' }));
await expectStatus(400, postJob(H.token, { tradeSlug: TRADE, serviceSlug: 'electrician' }));
const job = await postJob(H.token, { tradeSlug: TRADE, serviceSlug: 'plumber' });
assert.ok(job.matchedCount >= 1, 'job matched the trade');
let hj = await call('GET', `/jobs/${job.id}`, { token: H.token });
assert.equal(hj.tradeSlug, TRADE);
assert.equal(hj.serviceSlug, 'plumber', 'service derived from trade');
assert.deepEqual(hj.trade, { slug: TRADE, name: 'Domestic Plumber' });
assert.deepEqual(hj.service, { slug: 'plumber', name: 'Plumber' });
const myJobs = await call('GET', '/jobs', { token: H.token });
assert.equal(myJobs.data.find((j) => j.id === job.id).trade.slug, TRADE);
step(`job #${job.jobNumber} posted (tradeSlug required, service derived), matched ${job.matchedCount}`);

// Matching: tier 1 exact trade, tier 2 same service with related leads on
const lead = await leadFor(T, job.id);
assert.ok(lead, 'lead visible to trade');
assert.equal(lead.matchType, 'TRADE', 'tier 1 = exact trade');
assert.equal(lead.trade.slug, TRADE);
assert.equal(lead.service.slug, 'plumber');
assert.equal(lead.job.trade.slug, TRADE);
const fee = tradeBySlug.get(TRADE).leadFeeCredits;
assert.equal(lead.creditCost, fee, 'lead fee = trade fee');
const related = await leadFor(T2, job.id);
assert.equal(related?.matchType, 'SERVICE', 'tier 2 = related trade in the same service');
assert.equal(await leadFor(T3, job.id), undefined, 'relatedLeads=false gets no tier-2 lead');
step(`matching: TRADE for ${TRADE}, SERVICE fallback for ${RELATED}, none with relatedLeads=false; fee ${fee}`);

// Invite someone who doesn't list the job's trade: allowed, flagged
const inv = await call('POST', `/jobs/${job.id}/invites`, { token: H.token, body: { username: theo.username } });
assert.equal(inv.tradeMatch, false, 'invite tradeMatch=false');
const invLead = await leadFor(T3, job.id);
assert.equal(invLead.matchType, 'SERVICE');
assert.equal(invLead.invited, true);
step('invite to a non-matching trade allowed (tradeMatch=false, matchType SERVICE)');

// Admin: per-trade fees apply to new jobs only; bulk set by service; audit-logged
const plumbing = (await call('GET', '/admin/trades?service=plumber', { token: A })).data;
assert.ok(plumbing.length === 6 && plumbing.every((t) => t.serviceName === 'Plumber'));
await expectStatus(404, call('PATCH', '/admin/trades/no-such-trade', { token: A, body: { leadFeeCredits: 5 } }));
try {
  const patched = await call('PATCH', `/admin/trades/${TRADE}`, { token: A, body: { leadFeeCredits: fee + 1 } });
  assert.equal(patched.leadFeeCredits, fee + 1);
  const job2 = await postJob(H.token, { tradeSlug: TRADE, title: 'Second leaking tap' });
  assert.equal((await leadFor(T, job2.id)).creditCost, fee + 1, 'new job uses the new fee');
  assert.equal((await leadFor(T, job.id)).creditCost, fee, 'existing job keeps its fee');
  const bulk = await call('POST', '/admin/services/plumber/lead-fee', { token: A, body: { leadFeeCredits: 9 } });
  assert.equal(bulk.updated, 6);
  assert.ok((await call('GET', '/admin/trades?service=plumber', { token: A })).data.every((t) => t.leadFeeCredits === 9));
} finally {
  for (const t of plumbing) await call('PATCH', `/admin/trades/${t.slug}`, { token: A, body: { leadFeeCredits: t.leadFeeCredits } });
}
const audit = (await call('GET', '/admin/audit-log?q=lead_fee', { token: A })).data.map((a) => a.action);
assert.ok(audit.includes('trade.lead_fee') && audit.includes('service.lead_fee_bulk'), 'fee changes audit-logged');
const adminJobs = await call('GET', `/admin/jobs?trade=${TRADE}`, { token: A });
assert.ok(adminJobs.data.some((j) => j.id === job.id && j.service.slug === 'plumber'), 'admin jobs carry trade/service');
step('admin trade fee: new jobs only; bulk by service; restored; audit-logged');

// Interest → reserve
await call('POST', `/leads/${lead.id}/express-interest`, {
  token: T.token,
  body: { message: 'Hi, I can fit a new tap this week.', quoteAmountPence: 12000 },
});
bal = await call('GET', '/payments/balance', { token: T.token });
assert.equal(bal.reserved, fee, 'credits reserved on interest');
assert.equal(bal.balance, 20 - fee);
step(`interest expressed, ${fee} credits reserved`);

// Homeowner shortlists → fee charged, contacts exchanged
hj = await call('GET', `/jobs/${job.id}`, { token: H.token });
let resp = hj.responses.find((r) => r.leadId === lead.id);
assert.equal(resp.tradesperson.phone, null, 'contacts hidden before shortlist');
assert.equal(resp.tradesperson.offersJobTrade, true);
assert.equal(resp.tradesperson.trades[0].serviceSlug, 'plumber');
await call('POST', `/jobs/${job.id}/leads/${lead.id}/shortlist`, { token: H.token });
hj = await call('GET', `/jobs/${job.id}`, { token: H.token });
resp = hj.responses.find((r) => r.leadId === lead.id);
assert.ok(resp.tradesperson.email, 'contacts shared after shortlist');
assert.ok(resp.conversationId, 'conversation opened');
bal = await call('GET', '/payments/balance', { token: T.token });
assert.equal(bal.reserved, 0);
assert.equal(bal.balance, 20 - fee, 'fee charged from reserve');
step('shortlisted: fee charged, contacts + chat unlocked');

await call('POST', `/conversations/${resp.conversationId}/messages`, { token: T.token, body: { body: 'When suits you?' } });
const msgs = await call('GET', `/conversations/${resp.conversationId}/messages`, { token: H.token });
assert.equal(msgs.data.at(-1)?.body ?? msgs.data[0]?.body, 'When suits you?');
const convs = await call('GET', '/conversations', { token: H.token });
assert.equal(convs.conversations.find((c) => c.id === resp.conversationId).otherParty.id, T.user.id);
step('messaging works');

await call('POST', `/jobs/${job.id}/leads/${lead.id}/hire`, { token: H.token });
await call('POST', `/jobs/${job.id}/complete`, { token: H.token });
await call('POST', '/reviews', {
  token: H.token,
  body: { jobId: job.id, tradespersonId: T.user.id, rating: 5, comment: 'Quick, tidy and fairly priced. Would hire again.' },
});
const pub = await call('GET', `/users/${detail.profile.username}`);
assert.equal(pub.reviewCount ?? pub.profile?.reviewCount, 1);
assert.deepEqual((pub.trades ?? pub.profile?.trades).map((t) => t.slug), [TRADE]);
step('hired → completed → reviewed (public profile shows review + trades)');

// Search by trade / service
const byTrade = await call('GET', `/search/tradespeople?trade=${TRADE}&postcode=SW1A%201AA&perPage=50`);
const hit = byTrade.data.find((r) => r.username === detail.profile.username);
assert.ok(hit, 'search by trade finds Tom');
assert.equal(hit.trades[0].slug, TRADE);
const byService = await call('GET', '/search/tradespeople?service=plumber&perPage=50');
assert.ok(byService.data.some((r) => r.username === detail.profile.username), 'search by service');
const byOther = await call('GET', `/search/tradespeople?trade=${RELATED}&perPage=50`);
assert.ok(!byOther.data.some((r) => r.username === detail.profile.username), 'another trade excludes Tom');
step('search by trade and by service');

// Credit request → admin approves → credits back
await call('POST', `/leads/${lead.id}/credit-request`, {
  token: T.token,
  body: { reason: 'WRONG_WORK_TYPE', details: 'Smoke test credit request — please ignore.' },
});
const crs = await call('GET', '/admin/credit-requests', { token: A });
const cr = crs.data.find((c) => c.lead.id === lead.id);
await call('POST', `/admin/credit-requests/${cr.id}/approve`, { token: A, body: {} });
await expectStatus(409, call('POST', `/admin/credit-requests/${cr.id}/approve`, { token: A, body: {} }));
bal = await call('GET', '/payments/balance', { token: T.token });
assert.equal(bal.balance, 20, 'credit request refunded');
step('credit request approved once, credits returned');

// Q&A: question tagged with a trade (service derived); trade answers by question number
await expectStatus(400, call('POST', '/questions', { token: H.token, body: { title: 'Bad trade question', body: 'This one should be rejected.', tradeSlug: 'no-such-trade' } }));
const q = await call('POST', '/questions', {
  token: H.token,
  body: { title: 'How long does a tap replacement take?', body: 'Roughly how long does it take to replace a kitchen mixer tap?', tradeSlug: TRADE },
});
const qd = await call('GET', `/questions/${q.questionNumber ?? q.id}`);
assert.deepEqual(qd.trade, { slug: TRADE, name: 'Domestic Plumber' });
assert.deepEqual(qd.service, { slug: 'plumber', name: 'Plumber' });
const ql = await call('GET', `/questions?trade=${TRADE}`);
assert.ok(ql.data.some((x) => x.id === q.id), 'questions filter by trade');
await call('POST', `/questions/${q.questionNumber ?? q.id}/answers`, {
  token: T.token,
  body: { body: 'Usually about an hour if the isolation valves work.' },
});
step('Q&A: question with tradeSlug (service derived), filter by trade, answer posted');

// Account management
const cp = await call('POST', '/auth/change-password', {
  token: H.token,
  body: { currentPassword: PASSWORD, newPassword: PASSWORD + 'x' },
});
assert.ok(cp.accessToken);
await call('POST', '/users/me/delete', { token: T2.token, body: { password: PASSWORD } });
await expectStatus(401, call('POST', '/auth/login', { body: { email: T2.user.email, password: PASSWORD } }));
step('change password + delete account');

console.log('\nAll lifecycle checks passed.');
