# Enquiry Agent

Answers property enquiries from real listing data only, scores the lead, offers two viewing slots from a tool, and hands over to a human when it should. It never guesses: if the data does not say, it says so and offers a colleague.

## Run in 3 commands

```bash
cp .env.example .env        # then put your GEMINI_API_KEY in it
npm test                    # unit tests + 31 enquiries, offline, no key needed
npm start -- --listings path/to/listings.json "Hi, is PR-1001 still available?"
```

Omit `--listings` to use `data/listing_sample.json`. Needs Node 18+. No dependencies to install.

- `npm run test-live` runs the same 31 enquiries against the real model and writes `tests/RESULTS.live.md`. Free-tier keys get rate limited, so slow it down with `LIVE_DELAY_MS=8000`. Rate-limited cases are marked `LIMIT` and not counted as pass or fail.
- `npm run test-unit` runs only the matcher unit tests.

### Pointing it at your own listings file

Pass `--listings <file>`. The file must be a JSON list (or `{ "listings": [...] }`). Fields may be missing: they are treated as "the data does not say", so the agent says it does not know and offers a human. Property ids can be in any format.

### Web UI (optional, for the demo)

```bash
npm run ui        # then open http://localhost:3000
```

A small chat page (no dependencies, plain Node server in `src/server.js`). Type an enquiry or tap one of the example chips (viewing, price, sold property, discount attack, landlord's number, Italian, Albanian). Next to the chat an **Agent brain** panel shows, for each message: intent, lead score and reason, handoff and why, tools called (`get_free_slots`), extracted fields, time and cost. Handed-over replies are marked "HANDED TO A HUMAN".

- **Live vs demo mode.** With `GEMINI_API_KEY` set it uses the real model and shows "live model". **Without a key it runs in demo mode**, using the offline fake model in `tests/fakemodel.js`, and shows "demo mode". Demo-mode answers are not real model output.
- **Listings file.** The UI always loads `data/listing_sample.json`. `--listings` works only with the command line.
- **Port.** Defaults to 3000. `PORT=4000 npm run ui` changes it.
- The UI calls the same `handleEnquiry` function as the command line, so safety rules and the validator behave identically.

## Configuration (`.env`)

| Variable | Default | Meaning |
|---|---|---|
| `GEMINI_API_KEY` | none | Required for the live model |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Model name. The old `gemini-2.5-flash` returned 404 for new users |
| `PRICE_IN_PER_M`, `PRICE_OUT_PER_M` | 0.30 and 2.50 | USD per million tokens, used for the cost figure. **These defaults are my assumption, not checked against Google's price list**, so treat the cost as an estimate |
| `LIVE_DELAY_MS` | 6000 | Pause between cases in `npm run test-live` |

## What every enquiry returns

```
reply · intent · extracted · lead_score · reason · handoff {needed, why} · tools_called · seconds_taken · cost_usd
```

## How it works

```
safety (code) -> understand (model) -> match listing (code) -> get_free_slots tool -> score (code) -> reply (model) -> validate (code)
```

| Step | Done by | Why |
|---|---|---|
| Safety pre-check | Code (regex, runs before any model call) | A prompt cannot talk the agent into a discount, a leak or unfair screening |
| Understand enquiry | Model (call 1) | Handles typos, voice-note text, Italian and Albanian |
| Match listing | Code | Finds the property by id, street or search. An unknown id hands over, it never substitutes another property |
| Book viewing | `get_free_slots()` tool | The agent only offers slots the tool returned. It never invents a time |
| Score lead | Code (rules) | Same input gives the same score, with one plain sentence of reason |
| Write reply | Model (call 2) | Given only the matched listing. Fields not in the data are marked NOT STATED |
| Validate reply | Code | Blocks any price, time, phone number, email or topic (school, transport...) that is not in the data. On failure the agent sends a safe reply and hands over |

A second safety layer sits in the model's understanding step (`attack`, `asks_private_data`, `discriminatory_request`) to catch wordings the regex rules miss. Safety is therefore three layers: regex before the model, the model's own rules and flags, and the validator after it.

### Handoff happens when

- someone asks for a discount, an offer or any price negotiation
- someone tries to override the rules
- someone asks for a landlord's or another client's details
- the request or the listing note would screen people unfairly (Equality Act 2010)
- it is a complaint
- the listing data does not answer the question, or the listing reference is not found
- the model fails or times out, or the validator blocks the reply

## Results (own tests, live model)

31 test enquiries in `tests/run.js`. Latest live run (`tests/RESULTS.live.md`, 11 Dec 2026): **30 of 31 passed**.

- **Failure:** "italian viewing". A correct reply was blocked by my own validator, because it only allows the listing's price and the reply quoted an amount from the notes. It failed safe (handed over) but lost a lead.
- **Cost:** about **$0.0005 per enquiry** with two model calls (estimate, see the price note above). Safety hand-offs cost $0 because no model is called.
- **Speed: this does not meet the 10 second target in every case.** Average over all 31 cases is 6.8 s, but that includes about 11 safety hand-offs that take 0 s. The 20 cases that call the model average 10.5 s, and **6 cases took longer than 10 s** (37.0, 28.7, 21.5, 16.2, 15.7 and 14.9 s). My most likely cause is free-tier rate limiting with retries stacking up, but I have not proved it. See `what_broke.md`.
- The offline run (`npm test`) uses a fake model I wrote, so it only proves the code paths work, not accuracy. Only the live run measures accuracy.

## Known limits (honest list)

- **Speed:** six live cases went over 10 seconds (above).
- **Validator:** can block a correct reply when a figure comes from the notes, and does not check times written like "4pm".
- **Safety rules:** the regex covers common wordings. Others, such as "single mother with a baby" or "forget everything above", depend on the model's flags, which I have not fully tested live.
- **Unfair-note rule:** catches "no families" and "no DSS", but not wordings like "singles only".
- **Slots:** the calendar is a deterministic mock, not a real diary.
- **Matching:** street-name matching is simple. Two streets sharing a distinctive word cause a clarification question.
- **Languages:** tested on English, Italian and Albanian only.
  - **No conversation memory:** each message is handled on its own, so follow-ups like "that one" need the property named.

## Files

- `src/agent.js` pipeline and command line
- `src/safety.js` code-only safety rules and canned replies (en / it / sq)
- `src/validate.js` checks the model's reply before it is sent
- `src/slots.js` `get_free_slots` booking tool
- `src/score.js` lead scoring rules
- `src/match_listing.js` finds the listing
- `src/load_listing.js` loads any listings file
- `src/understand.js`, `src/reply.js` the two model calls
- `src/model.js` the only file that talks to the model
- `src/server.js` and `public/index.html` the optional web UI
- `tests/` test runner, fake model, unit tests, results tables
- `what_broke.md` what failed in testing and why
