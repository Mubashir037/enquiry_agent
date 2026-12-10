// Finds which listing an enquiry is about. Pure code, no model.
const { norm, hasUnfairNote } = require('./safety');

const STOP = new Set(['flat', 'house', 'road', 'street', 'lane', 'close', 'court', 'way', 'grove', 'mews', 'avenue', 'drive', 'the', 'apartment']);

function findById(message, listings) {
  const m = String(message).match(/PR-\d{4}/i);
  if (!m) return null;
  return listings.find((l) => String(l.id).toLowerCase() === m[0].toLowerCase()) || null;
}

function parts(address) {
  return String(address || '').split(',').map((s) => s.trim());
}

// Distinctive words from the street part, e.g. "12 Marlow Road" -> ["marlow"]
function streetTokens(l) {
  const segs = parts(l.address);
  const street = segs.length > 1 ? segs.slice(0, -1).join(' ') : segs[0] || '';
  return norm(street).split(/[^a-z]+/).filter((t) => t.length >= 3 && !STOP.has(t));
}

// City word from the last address segment, e.g. "Leeds LS6 1AB" -> "leeds"
function cityToken(l) {
  const segs = parts(l.address);
  const last = segs.length > 1 ? segs[segs.length - 1] : '';
  const w = norm(last).split(/[^a-z]+/).filter((t) => t.length >= 3);
  return w[0] || null;
}

function has(text, word) {
  return new RegExp(`\\b${word}\\b`).test(text);
}

function matchListing(listings, u, message) {
  u = u || {};
  const text = norm(`${message} ${u.listing_ref || ''}`);
  const out = { listing: null, how: null, candidates: [], alternatives: [] };

  // 1. explicit id
  const byId = findById(`${message} ${u.listing_ref || ''}`, listings);
  if (byId) {
    out.listing = byId;
    out.how = 'id';
  } else {
    // 2. street name mentioned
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
    // Alternatives are only offered if the property is gone
    if (out.listing.status !== 'available') {
      const L = out.listing;
      out.alternatives = pool
        .filter((l) => l.id !== L.id && l.type === L.type && (L.bedrooms == null || l.bedrooms === L.bedrooms))
        .slice(0, 2);
    }
    return out;
  }

  // 3. no specific property: search by what the person asked for
  const city = listings.map(cityToken).filter(Boolean).find((c) => has(text, c)) || null;
  const budget = Number.isFinite(u.budget) ? u.budget : null;
  const bedrooms = Number.isFinite(u.bedrooms) ? u.bedrooms : null;
  if (budget == null && bedrooms == null && !city) return out;

  let c = pool.slice();
  if (bedrooms != null) c = c.filter((l) => l.bedrooms === bedrooms);
  if (city) c = c.filter((l) => cityToken(l) === city);
  if (budget != null) {
    const wantType = budget > 20000 ? 'sale' : 'let';
    c = c.filter((l) => l.type === wantType && l.price != null && l.price <= budget * 1.1);
  }
  c.sort((a, b) => (budget != null ? Math.abs(budget - a.price) - Math.abs(budget - b.price) : (a.price || 0) - (b.price || 0)));
  out.candidates = c.slice(0, 3);
  out.how = out.candidates.length ? 'search' : 'none';
  return out;
}

module.exports = { matchListing, findById };