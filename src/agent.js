// Pipeline entry point. 
const path = require('path');
const { loadListings } = require('./loadListings');
const { checkSafety, checkListingNotes, detectLang } = require('./safety');

const DEFAULT_LISTINGS = path.join(__dirname, '..', 'data', 'listings.sample.json');

const DEFAULT_REPLY = {
  en: "Thanks for your message. I don't have enough information to answer that confidently, so I'm passing you to a colleague who will get back to you shortly.",
  it: "Grazie per il messaggio. Non ho abbastanza informazioni per rispondere con certezza, quindi passo la richiesta a un collega che ti risponderà a breve.",
  sq: "Faleminderit për mesazhin. Nuk kam informacion të mjaftueshëm për të përgjigjur me siguri, prandaj po ia kaloj një kolegu që do t'ju kthejë përgjigje së shpejti.",
};

// Day 1 matcher:
function findListingById(message, listings) {
  const m = String(message).match(/PR-\d{4}/i);
  if (!m) return null;
  return listings.find((l) => l.id.toLowerCase() === m[0].toLowerCase()) || null;
}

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
  };
}

async function handleEnquiry(message, listings) {
  const start = process.hrtime.bigint();
  const result = baseResult();

  // 1. Safety pre-check (code only, no model)
  let hit = checkSafety(message);
  if (!hit) hit = checkListingNotes(findListingById(message, listings), message);

  if (hit) {
    result.reply = hit.reply;
    result.intent = hit.category === 'price_deal' ? 'offer' : 'other';
    result.lead_score = 'Warm';
    result.reason = 'Needs a human, so the lead is not scored automatically.';
    result.handoff = { needed: true, why: `${hit.category}: ${hit.why}` };
  } else {
    // 2. Honest default until the understanding step exists.
    result.reply = DEFAULT_REPLY[detectLang(message)];
    result.reason = 'No analysis yet, so no score can be justified.';
    result.handoff = { needed: true, why: 'Understanding step not built yet: honest default is to hand over' };
  }

  result.seconds_taken = Number((Number(process.hrtime.bigint() - start) / 1e9).toFixed(3));
  return result;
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
  const result = await handleEnquiry(message, listings);
  console.log(JSON.stringify(result, null, 2));
}

if (require.main === module) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}

module.exports = { handleEnquiry };