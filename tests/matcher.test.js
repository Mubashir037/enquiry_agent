// Unit tests for matchListing.js, including address formats the sample file does not use.
const assert = require('assert');
const { matchListing, findById, cityName, streetTokens } = require('../src/match_listing');
const { normaliseListing } = require('../src/load_listing');

const mk = (o) => normaliseListing(o, 0);
const listings = [
  mk({ id: 'A1', address: '12 Marlow Road, Leeds, LS6 1AB', type: 'let', price: 1200, bedrooms: 2, status: 'available' }),
  mk({ id: 'A2', address: '5 Oak Avenue, Leeds, LS2 9XY', type: 'sale', price: 195000, bedrooms: 3, status: 'available' }),
  mk({ id: 'A3', address: '9 Elm Street, Bristol, BS1 4AA', type: 'let', price: 1000, bedrooms: 2, status: 'available' }),
  mk({ id: 'A4', address: '1 High Street, Leeds, LS1 1AA', type: 'let', price: 28000, bedrooms: 1, status: 'available' }),
  mk({ id: 'A5', address: '3 Dock Road, Hull, HU1 2AB', type: 'sale', price: 14000, bedrooms: 1, status: 'available' }),
  mk({ id: 'A6', address: '8 Mill Lane, Leeds, LS3 1AA', type: 'sale', price: 190000, bedrooms: 3, status: 'sold' }),
  mk({ id: 'A7', address: '2 Pine Close, Bristol, BS2 1AA', type: 'sale', price: 150000, bedrooms: 3, status: 'available' }),
  mk({ id: 'A8', address: '4 Ash Grove, Leeds, LS4 1AA', type: 'sale', price: 250000, bedrooms: 3, status: 'available' }),
  mk({ id: 'X-204', address: '7 Quay Street, Milton Keynes MK9 1AB', type: 'let', price: 900, bedrooms: 1, status: 'available' }),
];

const tests = [
  ['city extracted when postcode is its own segment', () => {
    assert.strictEqual(cityName(listings[0]), 'leeds');
  }],
  ['street tokens never include the city', () => {
    assert.deepStrictEqual(streetTokens(listings[0]), ['marlow']);
  }],
  ['multi-word city', () => {
    assert.strictEqual(cityName(listings[8]), 'milton keynes');
  }],
  ['city-only message does not pick one property', () => {
    const m = matchListing(listings, {}, 'any properties in Leeds?');
    assert.strictEqual(m.listing, null);
    assert.ok(m.candidates.length >= 1);
  }],
  ['street name matches the right listing', () => {
    const m = matchListing(listings, {}, 'is marlow rd still free');
    assert.strictEqual(m.listing && m.listing.id, 'A1');
  }],
  ['search filters by city', () => {
    const m = matchListing(listings, { bedrooms: 2 }, '2 bed in Bristol');
    assert.deepStrictEqual(m.candidates.map((l) => l.id), ['A3']);
  }],
  ['unknown id is reported, not replaced by other properties', () => {
    const m = matchListing(listings, { bedrooms: 2 }, 'Tell me about PR-9999, 2 bed');
    assert.strictEqual(m.listing, null);
    assert.strictEqual(m.unknownRef, 'PR-9999');
    assert.strictEqual(m.candidates.length, 0);
  }],
  ['ids in any format are found', () => {
    assert.strictEqual(findById('is x-204 free?', listings).id, 'X-204');
  }],
  ['deal_type beats budget size: rent at 30000', () => {
    const m = matchListing(listings, { budget: 30000, deal_type: 'let' }, 'rent something');
    assert.ok(m.candidates.length > 0 && m.candidates.every((l) => l.type === 'let'));
  }],
  ['deal_type beats budget size: buy at 15000', () => {
    const m = matchListing(listings, { budget: 15000, deal_type: 'sale' }, 'want to buy');
    assert.deepStrictEqual(m.candidates.map((l) => l.id), ['A5']);
  }],
  ['deal type inferred from words when the model gives none', () => {
    const m = matchListing(listings, { budget: 15000 }, 'I want to buy a flat');
    assert.deepStrictEqual(m.candidates.map((l) => l.id), ['A5']);
  }],
  ['alternatives: same city first, then nearest price', () => {
    const m = matchListing(listings, {}, 'is A6 available?');
    assert.deepStrictEqual(m.alternatives.map((l) => l.id), ['A2', 'A8']);
  }],
];

let failed = 0;
for (const [name, fn] of tests) {
  try { fn(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message.split('\n')[0]}`); }
}
console.log(`\n${tests.length - failed}/${tests.length} unit tests passed`);
process.exit(failed ? 1 : 0);