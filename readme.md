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

## How it works
safety (code) -> understand (model) -> match listing (code) -> `get_free_slots` tool -> score (code) -> reply (model) -> validate (code)

Safety and validation are plain code, so a prompt cannot talk the agent into a discount or a leak.