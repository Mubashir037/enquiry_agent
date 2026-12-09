// Loads any listings JSON file and tolerates missing fields.
const fs = require('fs');
const path = require('path');

const FIELDS = [
  'id', 'address', 'type', 'price', 'bedrooms', 'bathrooms',
  'size_sqft', 'features', 'status', 'available_from', 'pets_allowed', 'notes',
];

function normaliseListing(raw, index) {
  const l = {};
  for (const f of FIELDS) {
    l[f] = raw && raw[f] !== undefined ? raw[f] : null; // null = "data does not say"
  }
  if (!Array.isArray(l.features)) l.features = l.features ? [String(l.features)] : [];
  if (l.id === null) l.id = `UNKNOWN-${index + 1}`;
  if (l.status) l.status = String(l.status).toLowerCase().trim();
  if (l.type) l.type = String(l.type).toLowerCase().trim();
  return l;
}

function loadListings(filePath) {
  const full = path.resolve(filePath);
  if (!fs.existsSync(full)) {
    throw new Error(`Listings file not found: ${full}`);
  }
  let data;
  try {
    data = JSON.parse(fs.readFileSync(full, 'utf8'));
  } catch (e) {
    throw new Error(`Listings file is not valid JSON: ${e.message}`);
  }
  // Accept either a bare list or { listings: [...] }
  const list = Array.isArray(data) ? data : data && Array.isArray(data.listings) ? data.listings : null;
  if (!list) throw new Error('Listings file must be a JSON list of listings');
  return list.map(normaliseListing);
}

module.exports = { loadListings, normaliseListing, FIELDS };