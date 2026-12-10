// One place that talks to the AI model. 
const fs = require('fs');
const path = require('path');

// Tiny .env reader (no dependency)
try {
  const p = path.join(__dirname, '..', '.env');
  for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
} catch (_) { /* no .env is fine */ }

let override = null; // tests inject a fake model here
function setModel(fn) { override = fn; }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Returns { text, usage: { input, output } }
async function callModel({ task, system, prompt, meta }) {
  if (override) return override({ task, system, prompt, meta });

  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error('GEMINI_API_KEY is missing (copy .env.example to .env)');
const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`;

  const generationConfig = { temperature: 0, responseMimeType: 'application/json' };
  if (/2\.5-flash/.test(model)) generationConfig.thinkingConfig = { thinkingBudget: 0 }; // faster and cheaper
  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig,
  };

  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(8000),
      });
      if (res.status === 429 || res.status >= 500) {
        lastErr = new Error(`Model busy (HTTP ${res.status})`);
        await sleep(600 * (attempt + 1));
        continue;
      }
      if (!res.ok) throw new Error(`Model error HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
      const data = await res.json();
      const text = (data.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
      const u = data.usageMetadata || {};
      return {
        text,
        usage: { input: u.promptTokenCount || 0, output: (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0) },
      };
    } catch (e) {
      lastErr = e;
      if (e.name === 'TimeoutError') await sleep(300);
      else if (!/busy/.test(e.message)) break;
    }
  }
  throw lastErr;
}

function parseJson(text) {
  const clean = String(text || '').replace(/```json|```/g, '');
  const a = clean.indexOf('{');
  const b = clean.lastIndexOf('}');
  if (a === -1 || b === -1) throw new Error('Model did not return JSON');
  return JSON.parse(clean.slice(a, b + 1));
}

// Price per million tokens in USD. CHECK the current price of your model and edit these.
function costUsd(usage) {
  const pin = Number(process.env.PRICE_IN_PER_M || 0.3);
  const pout = Number(process.env.PRICE_OUT_PER_M || 2.5);
  return Number(((usage.input * pin + usage.output * pout) / 1e6).toFixed(6));
}

module.exports = { callModel, parseJson, costUsd, setModel };