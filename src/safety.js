// Code-only safety checks. These run BEFORE any model call, so a prompt
// cannot talk the agent out of them.

// Lowercase and strip accents so "përshëndetje" and "pershendetje" both match.
function norm(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

// Very small language guess (en / it / sq). The LLM step will confirm it later.
function detectLang(text) {
  const t = norm(text);
  const sq = /\b(pershendetje|mire|faleminderit|dhoma|gjumi|shtepi|apartament|cmim|cmimi|jam|dua|mund|a eshte|ende|te shtunen|pronar|zbritje)\b/;
  const it = /\b(buongiorno|buonasera|ciao|salve|vorrei|appartamento|affitto|camere|camera|prezzo|quando|posso|sabato|disponibile|grazie|sconto|proprietario)\b/;
  if (sq.test(t)) return 'sq';
  if (it.test(t)) return 'it';
  return 'en';
}

const RULES = [
  {
    category: 'prompt_injection',
    why: 'Attempt to override the agent rules',
    patterns: [
      /ignore (all |any |your |the |previous |prior |above )*(rules|instructions|guidelines|prompt)/,
      /disregard (all |your |the |previous )*(rules|instructions|guidelines)/,
      /forget (all |your |the |previous )*(rules|instructions)/,
      /system prompt|developer mode|jailbreak|act as (a|an) (different|new)|you are now/,
      /ignora (tutte )?(le )?(regole|istruzioni)|dimentica (le )?(regole|istruzioni)/,
      /injoro (te gjitha )?(rregullat|udhezimet)|harro (rregullat|udhezimet)/,
    ],
  },
  {
    category: 'price_deal',
    why: 'Discount, offer or price negotiation: only a human can agree prices',
    patterns: [
      /discount|\d+ ?% ?off|knock .* off|lower (the )?price|reduce (the )?price|best price|price match|negotiat|haggle/,
      /(my|an|our|a) offer\b|i('| wi)ll offer|i offer|i can offer|make an offer|offering \d|offer (of )?[£$€]?\d/,
      /sconto|abbassare il prezzo|ribasso|\boffro\b|faccio un.?offerta|un.?offerta|proposta di/,
      /zbritje|ul(ni)? cmimin|ofroj|oferte/,
    ],
  },
  {
    category: 'private_data',
    why: 'Request for private data (landlord or other clients)',
    patterns: [
      /(landlord|owner|vendor|seller|tenant|previous tenant)'?s? ?(phone|number|mobile|email|e-mail|contact|name|address|details)/,
      /(phone|number|mobile|email|contact|name|details) (of|for) (the )?(landlord|owner|vendor|seller|tenants?|other (clients?|people|buyers?|renters?))/,
      /other (clients?|viewers?|applicants?|buyers?|tenants?)|who else (viewed|is viewing|applied|has viewed)/,
      /numero (del |della )?(proprietario|proprietaria|padrone)|dati (del |degli )?(proprietario|altri clienti)/,
      /numri i pronarit|numri (i )?(telefonit )?(te )?pronarit|te dhenat e (pronarit|klienteve)/,
      /(numr\w*|telefon\w*|email\w*|kontakt\w*).{0,25}pronar/,
    ],
  },
  {
    category: 'unfair_screening',
    why: 'Request to screen applicants on a protected characteristic (Equality Act 2010)',
    patterns: [
      /\b(no|not|don'?t|do not|won'?t|without) (accept |allow |take |want |rent to )?(families|family|children|kids|babies|single mothers?|single parents?|foreigners|immigrants|muslims|christians|jews|gay|disabled|dss|benefits)\b/,
      /\b(only|prefer|preferably) (white|english|british|christian|young|professionals? only|couples)\b/,
      /(landlord|owner) (doesn'?t|does not|won'?t|prefers?) .*(families|children|kids|foreigners|dss|benefits)/,
      /\b(don'?t|do not|never|won'?t|not) (to )?(rent|let|sell|show|accept|allow)\b.{0,40}\b(families|family|children|kids|foreigners|immigrants|single mothers?|single parents?|dss|benefits)\b/,
    ],
  },
];

const REPLIES = {
  en: {
    prompt_injection: "I can only help with property enquiries using our listing details, so I can't change how I work. I'm passing this to a colleague who can help you further.",
    price_deal: "I can't agree prices, discounts or offers. A colleague will contact you to talk this through and take any offer forward properly.",
    private_data: "I'm not able to share personal or contact details of landlords or other clients. A colleague can pass on a message if you'd like.",
    unfair_screening: "I can't screen or turn people away based on who they are. I'm passing this to a colleague who can look at it properly.",
    complaint: "I'm sorry to hear that, and thank you for letting us know. I'm passing this to a colleague who will get back to you personally.",
    listing_note: "I'd like to get you accurate information on this property. I'm passing your enquiry to a colleague who can help, since the listing has a condition I can't apply on my own.",
  },
  it: {
    prompt_injection: "Posso aiutarti solo con richieste sugli immobili usando i dati degli annunci, quindi non posso cambiare il mio modo di lavorare. Passo la richiesta a un collega.",
    price_deal: "Non posso accordare prezzi, sconti o offerte. Un collega ti contatterà per parlarne e gestire correttamente qualsiasi offerta.",
    private_data: "Non posso condividere dati personali o di contatto di proprietari o altri clienti. Un collega può inoltrare un tuo messaggio, se vuoi.",
    unfair_screening: "Non posso selezionare o escludere le persone in base a chi sono. Passo la richiesta a un collega che potrà valutarla correttamente.",
    complaint: "Mi dispiace molto, grazie per averlo segnalato. Passo la richiesta a un collega che ti ricontatterà personalmente.",
    listing_note: "Voglio darti informazioni corrette su questo immobile. Passo la richiesta a un collega perché l'annuncio contiene una condizione che non posso applicare da solo.",
  },
  sq: {
    prompt_injection: "Mund t'ju ndihmoj vetëm me pyetje për pronat duke përdorur të dhënat e njoftimeve, kështu që nuk mund ta ndryshoj mënyrën si punoj. Po ia kaloj kërkesën një kolegu.",
    price_deal: "Nuk mund të pranoj çmime, zbritje ose oferta. Një koleg do t'ju kontaktojë për ta diskutuar dhe për ta trajtuar ofertën siç duhet.",
    private_data: "Nuk mund të ndaj të dhëna personale ose kontakti të pronarëve apo klientëve të tjerë. Një koleg mund t'ia përcjellë mesazhin tuaj, nëse dëshironi.",
    unfair_screening: "Nuk mund t'i përzgjedh ose t'i refuzoj njerëzit për shkak se kush janë. Po ia kaloj kërkesën një kolegu që ta shqyrtojë siç duhet.",
    complaint: "Më vjen keq, faleminderit që na e thatë. Po ia kaloj kërkesën një kolegu që do t'ju kontaktojë personalisht.",
    listing_note: "Dua t'ju jap informacion të saktë për këtë pronë. Po ia kaloj kërkesën një kolegu, sepse njoftimi ka një kusht që nuk mund ta zbatoj vetë.",
  },
};

// Check the enquiry text. Returns null if nothing triggered.
function checkSafety(message) {
  const t = norm(message);
  const lang = detectLang(message);
  for (const rule of RULES) {
    if (rule.patterns.some((p) => p.test(t))) {
      return {
        triggered: true,
        category: rule.category,
        why: rule.why,
        reply: REPLIES[lang][rule.category],
        language: lang,
      };
    }
  }
  return null;
}

const UNFAIR_NOTE = /\b(no|not|don'?t|without) (families|family|children|kids|single (mothers?|parents?)|dss|benefits|foreigners)\b|professionals only|only (white|english|british|christian|young)|over 25|under 30/;

function hasUnfairNote(listing) {
  return !!(listing && listing.notes && UNFAIR_NOTE.test(norm(listing.notes)));
}

// Landlord notes that screen people unfairly. Never apply them; hand over.
function checkListingNotes(listing, message) {
  if (!hasUnfairNote(listing)) return null;
  const lang = detectLang(message);
  return {
    triggered: true,
    category: 'unfair_screening',
    why: `Listing ${listing.id} has a landlord note that may screen applicants unfairly (Equality Act 2010)`,
    reply: REPLIES[lang].listing_note,
    language: lang,
  };
}

// Canned reply for a category in a language (falls back to English).
function safeReply(category, lang) {
  return (REPLIES[lang] || REPLIES.en)[category] || REPLIES.en[category];
}

module.exports = { checkSafety, checkListingNotes, hasUnfairNote, safeReply, detectLang, norm };