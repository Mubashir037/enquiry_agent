// The booking tool. The agent may only offer slots returned by get_free_slots.
// Mock calendar: deterministic, so tests are repeatable. 
const WEEKDAY_TIMES = ['10:00', '12:00', '14:30', '16:00'];
const WEEKEND_TIMES = ['10:00', '11:30'];
const DAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function hash(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
  return h;
}

function cap(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function get_free_slots(listingId, { now = new Date(), days = 10 } = {}) {
  const slots = [];
  for (let d = 1; d <= days; d++) {
    const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + d));
    const dow = day.getUTCDay();
    const date = day.toISOString().slice(0, 10);
    const times = dow === 0 || dow === 6 ? WEEKEND_TIMES : WEEKDAY_TIMES;
    for (const time of times) {
      if (hash(`${listingId}|${date}|${time}`) % 4 === 0) continue; // already booked
      slots.push({
        id: `${listingId}|${date}|${time}`,
        date,
        time,
        weekday: DAY_NAMES[dow],
        label: `${cap(DAY_NAMES[dow])} ${day.getUTCDate()} ${MONTHS[day.getUTCMonth()]} at ${time}`,
      });
    }
  }
  return { listing_id: listingId, slots };
}

// Pick two slots: prefer the requested weekday, then the earliest, on different days.
function pickTwo(slots, preferredDay) {
  const pref = preferredDay ? String(preferredDay).toLowerCase() : null;
  const sorted = slots.slice().sort((a, b) => {
    const pa = pref && a.weekday === pref ? 0 : 1;
    const pb = pref && b.weekday === pref ? 0 : 1;
    return pa - pb || a.date.localeCompare(b.date) || a.time.localeCompare(b.time);
  });
  const first = sorted[0];
  if (!first) return [];
  const second = sorted.find((s) => s.date !== first.date) || sorted[1];
  return second ? [first, second] : [first];
}

module.exports = { get_free_slots, pickTwo };