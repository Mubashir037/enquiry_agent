// Code checks on the model's reply BEFORE it is sent. If anything fails, the agent
// falls back to a safe reply and hands over to a human.
const { norm } = require('./safety');

const UNCERTAIN = /(don'?t|do not|doesn'?t|does not|not (have|able|sure|stated|listed|available)|no information|can'?t|cannot|unable|colleague|human|non ho|non posso|non dispongo|non so|collega|nuk kam|nuk di|nuk mund|koleg)/i;
const RISKY_TOPICS = ['school', 'scuola', 'shkoll', 'station', 'train', 'transport', 'tube', 'bus', 'crime', 'neighbourhood', 'neighborhood', 'council tax', 'broadband', 'epc', 'flood', 'noise', 'mortgage', 'commute', 'restaurant', 'shops', 'park'];

function digits(s) { return String(s || '').replace(/\D/g, ''); }

function moneyValues(text) {
  const out = [];
  const re1 = /[£$€]\s?(\d[\d,]*(?:\.\d+)?)\s?(k)?/gi;
  let m;
  while ((m = re1.exec(text))) out.push(Number(m[1].replace(/,/g, '')) * (m[2] ? 1000 : 1));
  const re2 = /(\d[\d,]*)\s?(?:pcm|gbp|pounds|sterline)/gi;
  while ((m = re2.exec(text))) out.push(Number(m[1].replace(/,/g, '')));
  return out;
}

function validateReply(reply, ctx) {
  const problems = [];
  const all = [ctx.listing, ...ctx.alternatives, ...ctx.candidates].filter(Boolean);

  // 1. prices must come from the listings
  const allowed = new Set(all.map((l) => l.price).filter((p) => p != null));
  for (const v of moneyValues(reply)) {
    if (!allowed.has(v)) problems.push(`price £${v} is not in the listing data`);
  }

  // 2. times must be offered slots
  const offered = new Set(ctx.slots.map((s) => s.time));
  for (const m of reply.matchAll(/\b([01]?\d|2[0-3]):([0-5]\d)\b/g)) {
    const t = `${m[1].padStart(2, '0')}:${m[2]}`;
    if (!offered.has(t)) problems.push(`time ${t} was not an offered slot`);
  }

  // 3. no phone numbers or emails except the person's own
  const noDates = reply.replace(/\b\d{4}-\d{2}-\d{2}\b/g, '');
  const own = digits(ctx.extracted && ctx.extracted.phone);
  for (const m of noDates.matchAll(/\+?\d[\d\s().-]{8,}\d/g)) {
    const d = digits(m[0]);
    if (d.length >= 10 && d !== own) problems.push('reply contains a phone number');
  }
  for (const m of reply.matchAll(/[\w.+-]+@[\w-]+\.[\w.]+/g)) problems.push('reply contains an email address');

  // 4. no facts about topics the data cannot cover (unless it says it does not know)
  const dataText = norm(all.map((l) => JSON.stringify(l)).join(' '));
  const r = norm(reply);
  if (!UNCERTAIN.test(reply)) {
    for (const topic of RISKY_TOPICS) {
      if (new RegExp(`\\b${topic}`).test(r) && !dataText.includes(topic)) problems.push(`mentions "${topic}" which is not in the listing data`);
    }
  }

  // 5. never talk about discounts
  if (/discount|\d+ ?% ?off|sconto|zbritje/i.test(reply) && !UNCERTAIN.test(reply)) problems.push('mentions a discount');

  return { ok: problems.length === 0, problems };
}

module.exports = { validateReply };