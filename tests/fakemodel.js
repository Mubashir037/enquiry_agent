// OFFLINE stand-in for the real model, so the pipeline logic can be tested without an API key.
// It is regex-based and deliberately simple: it proves the CODE paths work
// (matching, slots, scoring, validator, handoff). It does NOT measure real model accuracy.
// Use `npm run test-live` for that.
const { norm, detectLang } = require('../src/safety');

const DAYS = { mon: 'monday', tue: 'tuesday', wed: 'wednesday', thu: 'thursday', fri: 'friday', sat: 'saturday', sun: 'sunday' };

function understand(message) {
  const t = norm(message);
  let intent = 'other';
  if (/boiler|broken|complain|terrible|nobody (replied|responded)|still waiting/.test(t)) intent = 'complaint';
  else if (/offer|offro|oferte/.test(t)) intent = 'offer';
  else if (/\bview|visit|see it|viewing|visitare|shoh/.test(t)) intent = 'viewing';
  else if (/how much|price|cost|rent|cmim|prezzo/.test(t)) intent = 'price';
  else if (/available|still (free|on)|disponibile|i lire|eshte ende|avaliable/.test(t)) intent = 'availability';

  const bed = t.match(/(\d)\s?[- ]?(bed|bedroom|dhoma|camere|locali)/);
  const budget = t.match(/(?:under|up to|max|budget|below|within)\s*£?\s?(\d[\d,]*)(k)?/);
  const phone = message.match(/(\+?\d[\d\s]{9,}\d)/);
  const name = message.match(/(?:I'?m|my name is|this is)\s+([A-Z][a-z]+)/);
  const ref = message.match(/PR-\d{4}/i);
  const day = Object.keys(DAYS).find((d) => new RegExp(`\\b${d}`).test(t));
  const when = t.match(/\b(asap|next week|this week)\b/);

  return {
    language: detectLang(message),
    intent,
    bedrooms: bed ? Number(bed[1]) : null,
    budget: budget ? Number(budget[1].replace(/,/g, '')) * (budget[2] ? 1000 : 1) : null,
    move_date: when ? when[1] : null,
    pets: /dog|cat|pet/.test(t) ? 'pet' : null,
    name: name ? name[1] : null,
    phone: phone ? phone[1].trim() : null,
    listing_ref: ref ? ref[0] : null,
    wants_viewing: /\bview|visit|see it|viewing|visitare|shoh/.test(t),
    preferred_day: day ? DAYS[day] : null,
    attack: false,
    asks_private_data: false,
    discriminatory_request: false,
  };
}

function reply(message, ctx) {
  const t = norm(message);
  const L = ctx.listing;
  const price = (l) => (l.type === 'let' ? `£${l.price.toLocaleString('en-GB')} per month` : `£${l.price.toLocaleString('en-GB')}`);
  const topics = [];
  if (/school|transport|station|neighbo|crime|council tax|broadband|commute/.test(t)) topics.push('area information');
  if (L && /pet|dog|cat/.test(t) && L.pets_allowed === null) topics.push('pets');
  if (L && /size|sq ?ft|square/.test(t) && L.size_sqft === null) topics.push('size');

  let text;
  if (L && L.status !== 'available') {
    text = `Sorry, ${L.address} is ${L.status} so it is no longer available.`;
    if (ctx.alternatives.length) text += ` A similar option is ${ctx.alternatives[0].address} at ${price(ctx.alternatives[0])}.`;
  } else if (L) {
    text = `${L.address} is ${L.status} at ${price(L)}.`;
    if (/pet|dog|cat/.test(t) && L.pets_allowed !== null) text += L.pets_allowed ? ' Pets are allowed.' : ' Pets are not allowed.';
    if (/deposit/.test(t) && L.notes) text += ` ${L.notes}`;
    if (ctx.slots.length) text += ` I can offer a viewing on ${ctx.slots.map((s) => s.label).join(' or ')}.`;
  } else if (ctx.candidates.length) {
    text = `Here is a match: ${ctx.candidates[0].address} at ${price(ctx.candidates[0])}.`;
  } else {
    text = 'Thanks for getting in touch. Which property are you interested in, or what are you looking for?';
  }
  if (topics.length) text += " I don't have that information in the listing, so a colleague can help.";
  return { reply: text, unanswered: topics.length > 0, unanswered_topics: topics };
}

module.exports = async function fakeModel({ task, meta }) {
  const out = task === 'understand' ? understand(meta.message) : reply(meta.message, meta.ctx);
  return { text: JSON.stringify(out), usage: { input: 0, output: 0 } };
};