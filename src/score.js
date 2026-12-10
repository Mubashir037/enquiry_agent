// Lead scoring with plain rules, so the score is consistent and explainable.
const SOON = /\b(asap|immediately|as soon as|this week|next week|this month|subito|prima possibile|menjehere|sa me shpejt)\b/i;

function movesSoon(moveDate, now) {
  if (!moveDate) return false;
  if (SOON.test(moveDate)) return true;
  const d = new Date(moveDate);
  if (isNaN(d)) return false;
  const days = (d - now) / 86400000;
  return days >= -1 && days <= 28;
}

function scoreLead({ intent, extracted, wantsViewing, listing, now = new Date() }) {
  if (intent === 'complaint') return { score: 'Cold', reason: 'This is a complaint rather than a new lead.' };
  if (listing && listing.status !== 'available') {
    return { score: 'Cold', reason: `The property is ${listing.status}, so there is nothing to book unless they pick an alternative.` };
  }

  let points = 0;
  const good = [];
  const bad = [];

  if (wantsViewing) { points += 2; good.push('asked for a viewing'); }
  if (extracted.phone) { points += 1; good.push('left a phone number'); }
  if (extracted.name) { points += 1; good.push('gave their name'); }
  if (movesSoon(extracted.move_date, now)) { points += 1; good.push('wants to move soon'); }

  if (listing && extracted.budget != null && listing.price != null) {
    if (listing.price <= extracted.budget * 1.05) { points += 1; good.push('the budget fits'); }
    else if (listing.price > extracted.budget * 1.2) { points -= 2; bad.push('the price is well above their budget'); }
  }

  const score = points >= 4 ? 'Hot' : points >= 2 ? 'Warm' : 'Cold';
  let reason;
  if (good.length) {
    reason = `They ${good.join(', ')}${bad.length ? `, but ${bad.join(' and ')}` : ''}.`.replace(/, ([^,]+)$/, ' and $1');
  } else if (bad.length) {
    reason = `${bad[0][0].toUpperCase()}${bad[0].slice(1)}.`;
  } else {
    reason = 'Only general interest so far, with no contact details, viewing request or timeline.';
  }
  return { score, reason };
}

module.exports = { scoreLead };