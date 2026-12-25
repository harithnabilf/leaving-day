# Leaving Day

Drag the day you leave. See what the contract charges you.

Tenancy agreements, job training bonds and phone plans often spread the cost of leaving early over several clauses. Leaving Day finds those clauses, quotes them, and turns them into one chart you can drag month by month.

**Live:** https://leaving-day.harithnabilf.workers.dev

**Video:** https://youtu.be/ZzUyPS_dZr8

## How it works

1. `gpt-oss-120b` on Groq reads the contract and returns JSON that follows a schema. Every clause needs a word-for-word quote. If that model fails, the Worker tries `gpt-oss-20b`.
2. `public/engine.js` looks for each quote in the contract. A clause whose quote isn't there is dropped. A clause whose number can't be found in its quote is marked "check".
3. The same file does all the arithmetic in plain JavaScript. The AI never produces a total.
4. You can switch a clause off or correct the facts, and the total updates.
5. `gpt-oss-20b` can draft a message asking the other side to change a clause. The app doesn't send it.

## Run it locally

You need Node 24 and a free Groq API key. Put the key in a file called `.dev.vars` in the project root (git ignores it):

```
GROQ_API_KEY=your_key_here
```

```
npx wrangler dev
```

Run the tests:

```
node --test "tests/*.test.mjs"
```

## API

| Route | Body | Returns |
| --- | --- | --- |
| `POST /api/read` | `{text}`, 200 to 9,000 characters | the checked reading, or `{error}` with 400, 429 or 502 |
| `POST /api/ask` | `{rule: {label, quote, plain}, kind, month, amount, currency}` | `{message, newNumbers}`, where `newNumbers` lists most numbers the model wasn't given (never the word "one"), or `{error}` with 400, 429 or 502 |
| `GET /api/health` | none | `{ok: true}` |

AI requests are limited to six a minute per IP address. The data shape and the rule types are in [SPEC.md](SPEC.md).

## Limits

- This is not legal advice.
- English text only, and whole months only.
- It can miss clauses, file one under the wrong type, or get its months wrong, and it only knows the six rule types in the spec. The code checks that the quote is in the contract and that the amount appears somewhere in the quote, not that it's the right number or the right months.
- Two readings of the same contract can differ. In one run on the fibre sample, the AI filed the router charge under the wrong type.
- The sample contracts are fictional and were written for this demo.
- Contract text you paste is sent to Groq. The app has no database, but the reading and its quotes stay in Cloudflare's cache for up to a day.
- Live readings depend on a free-tier quota.

## Services and licences

- [Groq](https://groq.com) runs the models (free tier, under Groq's terms)
- gpt-oss-120b and gpt-oss-20b by OpenAI, Apache-2.0
- Cloudflare Workers for hosting, under Cloudflare's terms
- Overpass and Overpass Mono from Google Fonts, SIL Open Font License

## How it was made

Built with Claude Code and several AI agents, which wrote most of the code and helped with the text.

The code is under the [MIT licence](LICENSE).
