# Leaving Day: build spec

**One line:** Drag the day you leave. See what the contract charges you.

**Problem:** Tenancy agreements, job training bonds and phone/gym plans spread the cost of leaving early over several clauses (lock-in, deposit, notice, clawback). People sign without knowing the total. Leaving Day reads the contract, pulls out every clause that costs money when you leave, and turns them into one chart you can drag.

**AI vs code split (the core claim):** the AI only *finds and classifies* clauses and must quote each one word for word. Plain JavaScript checks each quote is really in the contract and does all the arithmetic. The AI never produces a total.

## Files and owners
- `public/engine.js` + `tests/*.test.mjs` + `public/samples.js`: engine agent
- `src/worker.js`, `wrangler.toml`, `package.json`: worker (lead)
- `public/index.html`, `public/style.css`, `public/app.js`: UI agent
- `video/`: video agent
- `README.md`, `LICENSE` (MIT), `submission/devpost.md`: copy agent

Plain ES modules, no frameworks, no build step. Node 24 `node --test`.

## Data shape (the "reading")
```json
{
  "title": "Tenancy agreement",
  "kind": "tenancy | job | subscription | other",
  "currency": "RM",
  "facts": {
    "term_months":    {"value": 24, "quote": "...exact words..."},
    "monthly_amount": {"value": 1800, "quote": "..."},
    "deposit":        {"value": 3600, "quote": "..."}
  },
  "rules": [
    {"id":"r1","label":"Lock-in penalty","type":"fixed","amount":0,"multiple":0,"percent":0,"over_months":0,
     "from_month":0,"to_month":12,"quote":"exact words","plain":"One plain sentence.","status":"verified","enabled":true}
  ],
  "unclear": [{"quote":"exact words","why":"plain sentence"}],
  "rejected": 0,
  "source": "live | cache | saved",
  "model": "openai/gpt-oss-120b"
}
```
Fact `value` is 0 and `quote` "" when the contract doesn't say. `to_month` 0 means "until the term ends". `monthly_amount` = rent, fee or salary per month.

### Rule types (m = whole months completed when you leave; a rule applies when from_month <= m < to_month)
- `fixed`: amount
- `monthly_multiple`: multiple × monthly_amount
- `remaining_months`: percent/100 × monthly_amount × (term − m)
- `prorated`: amount × max(0, over_months − m) / over_months
- `deposit`: percent/100 × deposit (deposit you lose)
- `notice`: multiple × monthly_amount, only when the user has NOT given notice
At m >= term everything is 0 ("you served the full term"). Results are rounded to 2 decimals.

## `public/engine.js` exports (used by browser, Worker and tests)
- `costAt(reading, month, {gaveNotice}) -> {total, lines:[{id,label,amount,formula,quote}]}` (`formula` is human text such as `2 × RM 1,800`; only lines with amount > 0 and enabled !== false)
- `curve(reading, opts) -> [{month,total}]` for month 0..term (term falls back to 24)
- `cliffs(reading, opts) -> [{month, before, after, saves}]`: biggest month-to-month drops, sorted by saves, max 3; `month` is the first month at the lower price
- `normalise(text)`: lower case, collapse whitespace, unify curly quotes/dashes
- `quoteFound(contractText, quote) -> boolean` (normalised substring, quote at least 8 characters)
- `numbersIn(text) -> number[]`: digits with commas/decimals AND English words one..twenty, thirty, forty, fifty, sixty, plus "half" = 50, "full/all/entire/whole" = 100
- `verifyReading(contractText, raw) -> reading`: drops rules/unclear whose quote isn't found (counts them in `rejected`), blanks facts whose quote isn't found (value 0), clamps silly numbers (term 0..120, percent 0..100, no negatives, unknown types dropped), and sets `status`: "verified" when the money/multiple/percent number the rule uses appears in its quote, else "check". Gives ids r1.. and `enabled: true`.
- `money(currency, n)` -> "RM 1,800" (two decimals only when needed)

## Worker API
- `POST /api/read` `{text}` (200 to 9,000 characters) -> verified reading, or `{error}` with 400/429/502
- `POST /api/ask` `{rule:{label,quote,plain}, kind, month, amount, currency}` -> `{message}`: short polite message asking the other side to soften that clause before signing
- `GET /api/health` -> `{ok:true}`
- Rate limit per IP. Responses are cached by contract hash. The contract is sent to Groq for the reading; the app itself has no database, but the reading (including its quotes) stays in Cloudflare's cache for up to a day.

## `public/samples.js`
`export const SAMPLES = [{id, name, blurb, text, reading}]`: three fictional contracts written for this demo (tenancy, job training bond, 24-month fibre/phone plan), 250 to 400 words each, clauses numbered, currency RM, invented party names, each with a surprising cliff. `reading` is a saved result in the shape above (`source:"saved"`), later replaced by a real AI run.

## UI
First view on load: the tenancy sample already open with its saved reading, slider at month 5, so the interaction works in the first second. Left: the contract with charged clauses highlighted. Right: big total, draggable cost chart, printed receipt of line items. Dragging updates total, receipt and highlights at once.
Look: **exit-sign signage**. Cool white page, exit-sign green (#007A3D family) as the one strong colour, near-black green ink, a red only for money lost. Fonts: Overpass (signage) and Overpass Mono (receipt) from Google Fonts. The drag handle is a small green exit sign. No gradients, no glass, no chatbot.
Not legal advice; says so once, plainly.
