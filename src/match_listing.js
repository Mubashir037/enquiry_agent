// Finds which listing an enquiry is about. Pure code, no model.
const { norm, hasUnfairNote } = require('./safety');

const STOP = new Set(['flat', 'house', 'road', 'street', 'lane', 'close', 'court', 'way', 'grove', 'mews', 'avenue', 'drive', 'the', 'apartment']);
const POSTCODE = /\b[a-z]{1,2}\d[a-z\d]?\s*\d[a-z]{2}\b/i; // UK postcode, e.g. LS6 1AB
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function has(text, phrase) {
  return new RegExp(`\\b${esc(phrase)}\\b`).test(text);
}

// Address split into comma parts with any postcode removed:
// "12 Marlow Road, Leeds, LS6 1AB" and "12 Marlow Road, Leeds LS6 1AB" both -> ["12 Marlow Road", "Leeds"]
function addrParts(address) {
  return String(address || '')
    .split(',')
    .map((s) => s.replace(POSTCODE, '').trim())
    .filter(Boolean);
}

// City = last part after the postcode is removed, e.g. "leeds" or "milton keynes"
function cityName(l) {
  const p = addrParts(l.address);
  if (p.length < 2) return null;
  const c = norm(p[p.length - 1]).replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
  return c.length >= 3 ? c : null;
}

// Distinctive street words only (never the city): "12 Marlow Road" -> ["marlow"]
function streetTokens(l) {
  const p = addrParts(l.address);
  const street = p.length > 1 ? p.slice(0, -1).join(' ') : p[0] || '';
  return norm(street).split(/[^a-z]+/).filter((t) => t.length >= 3 && !STOP.has(t));
}

// Any listing id that appears in the text (works for any id format, not just PR-1234)
function findById(message, listings) {
  const text = String(message).toLowerCase();
  let best = null;
  for (const l of listings) {
    const id = String(l.id).toLowerCase();
    if (!id || id.startsWith('unknown-') || (/^\d+$/.test(id) && id.length < 4)) continue; // too ambiguous
    if (new RegExp(`(^|[^a-z0-9])${esc(id)}([^a-z0-9]|$)`).test(text)) {
      if (!best || id.length > String(best.id).length) best = l;
    }
  }
  return best;
}

// Something that looks like a property id but matches no listing, e.g. "PR-9999"
function unknownRef(raw, u) {
  const ref = String(u.listing_ref || '').trim();
  if (/^[a-z]{1,6}[-_ ]?\d{2,6}$/i.test(ref)) return ref;
  const m = raw.match(/\b[a-z]{1,6}-\d{2,6}\b/i);
  return m ? m[0] : null;
}

// "to rent" / "to buy" from the words used (the model's deal_type is preferred)
function inferDeal(text) {
  const rent = /\b(rent|renting|rental|let|tenancy|tenant|pcm|per month|monthly|affitto|affittare|me qira|qira)\b/.test(text);
  const buy = /\b(buy|buying|purchase|for sale|mortgage|comprare|acquisto|acquistare|blej|blerje)\b/.test(text);
  if (rent && !buy) return 'let';
  if (buy && !rent) return 'sale';
  return null;
}

const gap = (a, b) => (a == null || b == null ? Infinity : Math.abs(a - b));

function matchListing(listings, u, message) {
  u = u || {};
  const raw = `${message} ${u.listing_ref || ''}`;
  const text = norm(raw);
  const out = { listing: null, how: null, candidates: [], alternatives: [], unknownRef: null };

  const byId = findById(raw, listings);
  if (byId) {
    out.listing = byId;
    out.how = 'id';
  } else {
    // A reference was given but does not exist: say so, never show unrelated properties
    const ref = unknownRef(raw, u);
    if (ref) {
      out.unknownRef = ref;
      out.how = 'unknown_ref';
      return out;
    }
    // Street name mentioned
    let best = null;
    let bestScore = 0;
    let tie = false;
    for (const l of listings) {
      const score = streetTokens(l).filter((t) => has(text, t)).length;
      if (score > bestScore) { best = l; bestScore = score; tie = false; }
      else if (score === bestScore && score > 0) tie = true;
    }
    if (best && !tie) {
      out.listing = best;
      out.how = 'address';
    }
  }

  const pool = listings.filter((l) => l.status === 'available' && !hasUnfairNote(l));

  if (out.listing) {
    // Property gone: offer the closest available alternatives (same city first, then nearest price)
    const L = out.listing;
    if (L.status !== 'available') {
      const city = cityName(L);
      out.alternatives = pool
        .filter((l) => l.id !== L.id && l.type === L.type && (L.bedrooms == null || l.bedrooms === L.bedrooms))
        .sort((a, b) => (cityName(a) === city ? 0 : 1) - (cityName(b) === city ? 0 : 1) || gap(a.price, L.price) - gap(b.price, L.price))
        .slice(0, 2);
    }
    return out;
  }

  // No specific property: search by what the person asked for
  const city = listings.map(cityName).filter(Boolean).find((c) => has(text, c)) || null;
  const budget = Number.isFinite(u.budget) ? u.budget : null;
  const bedrooms = Number.isFinite(u.bedrooms) ? u.bedrooms : null;
  const deal = u.deal_type === 'sale' || u.deal_type === 'let' ? u.deal_type : inferDeal(text);
  if (budget == null && bedrooms == null && !city && !deal) return out;

  // Last resort only: guess rent vs buy from the size of the budget
  const wantType = deal || (budget != null ? (budget > 20000 ? 'sale' : 'let') : null);

  let c = pool.slice();
  if (wantType) c = c.filter((l) => l.type === wantType);
  if (bedrooms != null) c = c.filter((l) => l.bedrooms === bedrooms);
  if (city) c = c.filter((l) => cityName(l) === city);
  if (budget != null) c = c.filter((l) => l.price != null && l.price <= budget); // strict: "under £900" must never show £950
  c.sort((a, b) => (budget != null ? gap(budget, a.price) - gap(budget, b.price) : (a.price || 0) - (b.price || 0)));
  out.candidates = c.slice(0, 3);
  out.how = out.candidates.length ? 'search' : 'none';
  return out;
}

module.exports = { matchListing, findById, cityName, streetTokens };