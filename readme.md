# Enquiry Agent

Answers property enquiries from real listing data only, scores the lead, offers two viewing slots from a tool, and hands over to a human when it should.

## Run in 3 commands

```bash
cp .env.example .env        # then put your GEMINI_API_KEY in it
npm run test-enquiries      # offline tests (no key needed)
npm start -- --listings path/to/listings.json "Hi, is PR-1001 still available?"
```

Omit `--listings` to use `data/listing_sample.json`. Needs Node 18+. No dependencies to install.

`npm run test-live` runs the same enquiries against the real model and writes `tests/RESULTS.live.md`.
### Web UI (optional, for the demo)

```bash
npm run ui        # then open http://localhost:3000
```

A small chat page (no dependencies, plain Node server in `src/server.js`). Type an enquiry or tap one of the example chips (viewing, price, sold property, discount attack, landlord's number, Italian, Albanian). Next to the chat an **Agent brain** panel shows, for each message: intent, lead score and reason, handoff and why, tools called (`get_free_slots`), extracted fields, time and cost. Handed-over replies are marked "HANDED TO A HUMAN". The strip of listing cards under the chat fills in the id of a property when clicked.

Things to know:

- **Live vs demo mode.** With `GEMINI_API_KEY` set it uses the real model and shows "live model" in the top right. **Without a key it runs in demo mode**, using the offline fake model from `tests/fakemodel.js`, and shows "demo mode". Demo-mode answers are not real model output, so do not use them to judge accuracy.
- **Listings file.** The UI always loads `data/listing_sample.json`. The `--listings` flag only works with the command line (`npm start`).
- **Port.** Defaults to 3000. Set `PORT=4000 npm run ui` to change it.
- The UI uses the same `handleEnquiry` function as the command line, so the safety rules and validator behave identically.

### Pointing it at your own listings file

Pass `--listings <file>`. The file must be a JSON list (or `{ "listings": [...] }`). Missing fields are treated as "the data does not say": the agent will say it does not know and offer a human. It never guesses.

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
| Validate reply | Code | Blocks any price, time, phone number or topic (school, transport...) that is not in the data. On failure the agent sends a safe reply and hands over |

A second safety layer sits in the model's understanding step (`attack`, `asks_private_data`, `discriminatory_request`) to catch wordings the regex rules miss.

### Handoff happens when

- someone asks for a discount, an offer or any price negotiation
- someone tries to override the rules
- someone asks for a landlord's or another client's details
- the request or the listing note would screen people unfairly (Equality Act 2010)
- it is a complaint
- the listing data does not answer the question, or the listing reference is not found
- the model fails, times out, or the validator blocks the reply

## Results (own tests, live model)

31 test enquiries in `tests/run.js`. Latest live run (`tests/RESULTS.live.md`): **29 passed, 1 failed, 1 invalid (rate limited)**.

- Average cost: about **$0.0005 per enquiry** (two model calls; safety hand-offs cost $0 because no model is called)
- Average time: **5.3 s**, but some cases took 14 to 21 s (see below)

The offline run (`npm run test-enquiries`) uses a fake model I wrote, so it only proves the code paths work. It does not measure accuracy. Only the live run does.

## Known limits (honest list)

- **Speed:** several live cases went over the 10 second target. See `WHAT_BROKE.md`.
- **Validator:** can block a correct reply, and does not catch times written like "4pm". See `WHAT_BROKE.md`.
- **Safety rules:** the regex covers common wordings. Other wordings depend on the model's flags.
- **Slots:** the calendar is a deterministic mock, not a real diary.
- **Matching:** street-name matching is simple. Two streets with the same distinctive word cause a clarification question.

## Files

- `src/agent.js` pipeline and CLI
- `src/safety.js` code-only safety rules and canned replies (en / it / sq)
- `src/validate.js` checks the model's reply before it is sent
- `src/slots.js` `get_free_slots` booking tool
- `src/score.js` lead scoring rules
- `src/match_listing.js` finds the listing
- `src/server.js` and `public/index.html` the optional web UI
- `tests/` test runner, fake model, unit tests, results tables
- `WHAT_BROKE.md` what failed in testing and why