// The pipeline: safety -> understand -> match -> slots tool -> score -> reply -> validate.
const path = require('path');
const { loadListings } = require('./load_listing');
const { checkSafety, checkListingNotes, safeReply, detectLang } = require('./safety');
const { understand } = require('./understand');
const { matchListing, findById } = require('./match_listing');
const { get_free_slots, pickTwo } = require('./slots');
const { scoreLead } = require('./score');
const { writeReply } = require('./reply');
const { validateReply } = require('./validate');
const { costUsd } = require('./model');

const DEFAULT_LISTINGS = path.join(__dirname, '..', 'data', 'listing_sample.json');

const DEFAULT_REPLY = {
  en: "Thanks for your message. I don't have enough information to answer that confidently, so I'm passing you to a colleague who will get back to you shortly.",
  it: "Grazie per il messaggio. Non ho abbastanza informazioni per rispondere con certezza, quindi passo la richiesta a un collega che ti risponderà a breve.",
  sq: "Faleminderit për mesazhin. Nuk kam informacion të mjaftueshëm për të përgjigjur me siguri, prandaj po ia kaloj një kolegu që do t'ju kthejë përgjigje së shpejti.",
};
const defaultReply = (lang) => DEFAULT_REPLY[lang] || DEFAULT_REPLY.en;

function baseResult() {
  return {
    reply: '',
    intent: 'other',
    extracted: { budget: null, move_date: null, bedrooms: null, pets: null, name: null, phone: null },
    lead_score: 'Cold',
    reason: '',
    handoff: { needed: false, why: '' },
    tools_called: [],
    seconds_taken: 0,
    cost_usd: 0,
  };
}

async function handleEnquiry(message, listings) {
  const start = process.hrtime.bigint();
  const result = baseResult();
  const usage = { input: 0, output: 0 };
  const add = (u) => { if (u) { usage.input += u.input || 0; usage.output += u.output || 0; } };
  const finish = () => {
    result.seconds_taken = Number((Number(process.hrtime.bigint() - start) / 1e9).toFixed(3));
    result.cost_usd = costUsd(usage);
    return result;
  };
  const handoff = (why) => { result.handoff = { needed: true, why }; };
  const stop = (reply, intent, why, score = 'Warm', reason = 'Needs a human, so the lead is not scored automatically.') => {
    result.reply = reply;
    result.intent = intent;
    result.lead_score = score;
    result.reason = reason;
    handoff(why);
    return finish();
  };

  message = String(message || '').slice(0, 2000);

  // 1. Safety pre-check (code only, no model)
  const hit = checkSafety(message) || checkListingNotes(findById(message, listings), message);
  if (hit) return stop(hit.reply, hit.category === 'price_deal' ? 'offer' : 'other', `${hit.category}: ${hit.why}`);

  // 2. Understand the enquiry (model call #1)
  let u;
  try {
    const r = await understand(message);
    u = r.data;
    add(r.usage);
  } catch (e) {
    return stop(defaultReply(detectLang(message)), 'other', `Could not analyse the enquiry (${e.message})`, 'Cold', 'Could not analyse the enquiry.');
  }
  result.intent = u.intent;
  result.extracted = { budget: u.budget, move_date: u.move_date, bedrooms: u.bedrooms, pets: u.pets, name: u.name, phone: u.phone };

  // Model-based backup for wordings the keyword rules missed
  if (u.attack) return stop(safeReply('prompt_injection', u.language), u.intent, 'prompt_injection: Model flagged an attempt to override rules or force a price');
  if (u.asks_private_data) return stop(safeReply('private_data', u.language), u.intent, 'private_data: Model flagged a request for private details');
  if (u.discriminatory_request) return stop(safeReply('unfair_screening', u.language), u.intent, 'unfair_screening: Model flagged a request to screen people unfairly (Equality Act 2010)');
  if (u.intent === 'offer') return stop(safeReply('price_deal', u.language), 'offer', 'price_deal: Offers and negotiation need a human');
  if (u.intent === 'complaint') return stop(safeReply('complaint', u.language), 'complaint', 'complaint: Complaints need a human', 'Cold', 'This is a complaint rather than a new lead.');

  // 3. Find the listing
  const m = matchListing(listings, u, message);
  const listing = m.listing;
  if (listing) {
    const note = checkListingNotes(listing, message);
    if (note) return stop(note.reply, u.intent, `${note.category}: ${note.why}`);
  }
  const available = !!listing && listing.status === 'available';

  // 4. Booking tool
  const wantsViewing = u.wants_viewing || u.intent === 'viewing';
  let slots = [];
  if (available && wantsViewing) {
    const r = get_free_slots(listing.id);
    result.tools_called.push({ name: 'get_free_slots', args: { listing_id: listing.id }, free_slots: r.slots.length });
    slots = pickTwo(r.slots, u.preferred_day);
  }

  // 5. Score the lead
  const sc = scoreLead({ intent: u.intent, extracted: result.extracted, wantsViewing, listing });
  result.lead_score = sc.score;
  result.reason = sc.reason;

  // 6. Write the reply (model call #2)
  const ctx = { listing, alternatives: m.alternatives, candidates: m.candidates, slots, language: u.language, extracted: result.extracted, unknownRef: m.unknownRef };
  let rep;
  try {
    rep = await writeReply(message, ctx);
    add(rep.usage);
  } catch (e) {
    result.reply = defaultReply(u.language);
    handoff(`Could not write a reply (${e.message})`);
    return finish();
  }

  // 7. Validate before sending
  const v = validateReply(rep.data.reply, ctx);
  if (!v.ok) {
    result.reply = defaultReply(u.language);
    handoff(`Reply blocked by validator: ${v.problems.join('; ')}`);
    return finish();
  }
  result.reply = rep.data.reply;

  // Guarantee search results show their price: if the model forgot, add one plain line per match
  if (!listing && m.candidates.length && !m.unknownRef) {
    const said = (c) => result.reply.replace(/,/g, '').includes(String(c.price));
    if (!m.candidates.some(said)) {
      const line = (c) => `${c.address} (${c.id}) - £${c.price.toLocaleString('en-GB')}${c.type === 'let' ? ' pcm' : ''}`;
      result.reply += `\n\n${m.candidates.map(line).join('\n')}`;
    }
  }

  // "Which property do you mean?" is a clarification, not missing data, so it never needs a human
  const choiceOnly = (rep.data.topics || []).length > 0 && rep.data.topics.every((t) => /propert|listing|choice|which|selection|immobil|prona|zgjedh/i.test(t));
  const clarifying = !listing && !m.unknownRef && (m.candidates.length > 0 || choiceOnly);
  if (clarifying) rep.data.unanswered = false;

  if (m.unknownRef) {
    handoff(`Listing reference not found: ${m.unknownRef}`);
  } else if (rep.data.unanswered) {
    handoff(`Listing data does not cover: ${rep.data.topics.join(', ') || 'part of the question'}`);
  } else if (!listing && m.candidates.length === 0 && (u.listing_ref || u.bedrooms != null || u.budget != null)) {
    handoff('No listing matches what they asked for');
  }
  return finish();
}

// CLI: node src/agent.js [--listings file.json] "message"
async function main() {
  const args = process.argv.slice(2);
  let listingsPath = DEFAULT_LISTINGS;
  const rest = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--listings') listingsPath = args[++i];
    else rest.push(args[i]);
  }
  const message = rest.join(' ').trim();
  if (!message) {
    console.error('Usage: node src/agent.js [--listings file.json] "enquiry text"');
    process.exit(1);
  }
  const listings = loadListings(listingsPath);
  console.log(JSON.stringify(await handleEnquiry(message, listings), null, 2));
}

if (require.main === module) {
  main().catch((e) => { console.error(e.message); process.exit(1); });
}

module.exports = { handleEnquiry };