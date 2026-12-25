# Leaving Day

**Tagline:** Drag the day you leave. See what the contract charges you.

## The problem

You rent a flat for RM 1,800 a month and sign for two years. In month five you have to move out without notice, and it costs you RM 11,300.

Nothing in the contract says "RM 11,300". It's spread over four clauses:

- Clause 6: leave in the first 12 months and pay 2 months' rent. RM 3,600.
- Clause 7: leave in the first 12 months and lose the deposit. RM 3,600.
- Clause 8: leave without notice and pay 2 more months' rent. RM 3,600.
- Clause 9: leave at any time before the end and pay a re-letting fee. RM 500.

This is the sample tenancy in the app. It's fictional and was written for this demo. Each clause looks normal when you read it alone. The total is never written down, and nothing tells you how far it falls at month 12, when the same exit costs RM 4,100. Job training bonds and 24-month fibre plans can work the same way.

I'm a first-year student. Rooms, first jobs and phone plans are the contracts people my age sign, so I wanted a tool that shows the total before you sign.

## What it does

Leaving Day reads a contract and shows what leaving costs in every month of the term.

1. Paste a contract, or open one of the three samples.
2. The app highlights the clauses that charge you for leaving.
3. Drag the exit sign along the chart to the month you leave.
4. The total, the receipt and the highlighted clauses change as you drag.

The receipt shows the sum behind each line, such as `2 × RM 1,800`. Click a line to see the clause it came from. The app also points out the biggest drops, so you can see when waiting a little longer cuts the leaving charge. That figure doesn't count the rent or fees you pay while you wait, and the page says so. You can say whether you gave notice, because that often changes the total.

If a clause looks harsh, the app can draft a short, polite message asking the other side to soften it before you sign.

The tenancy sample is already open when the page loads, so you can drag straight away.

## How the AI is used

The AI finds the clauses. Code checks them and does the maths.

**Reading.** gpt-oss-120b, running on Groq, reads the contract and answers in a fixed JSON schema. It sorts each clause into one of six rule types and has to quote the clause word for word. It also lists clauses that could cost you money without saying how much. If gpt-oss-120b fails, the Worker tries the smaller gpt-oss-20b, and the reading records which model answered.

**Checking.** Plain JavaScript looks for every quote in the contract text. If a quote isn't there, the clause is dropped and counted as rejected. If the quote is there but the code can't find the rule's number inside it, the clause stays and is marked "check".

**Arithmetic.** Every total comes from ordinary JavaScript functions. The model is never asked for a total.

**Drafting.** gpt-oss-20b writes the message asking to change a clause. Code compares the numbers in the message with the ones the model was given, and warns about most new ones. It ignores the word "one" and can miss large numbers written as words. The app doesn't send it. You read it and decide.

**The person stays in charge.** You can switch a clause off if the AI got it wrong. You can also correct the facts it read, such as the rent, the deposit or the length of the term. The total updates either way.

## How I built it

- One Cloudflare Worker serves the page and a small API. The Groq key stays on the server.
- The page is static HTML, CSS and JavaScript. It has no framework and no build step.
- The cost engine is one JavaScript module, shared by the page, the Worker and the tests.
- The tests run on Node's built-in test runner.
- The API has a rate limit per IP address. Pasting the same contract again within a day can use a cached reading, which saves quota.
- The samples come with saved readings from gpt-oss-120b, so they still work if the AI is down or out of quota. The tests compare each one with a separate reading written by the coding agent, without gpt-oss, and check that both give the same cost in every month, with and without notice. I kept runs that matched, so this checks the samples. It doesn't measure how accurate the model is.
- The look comes from exit signs: one strong green, a sign typeface, and red for money you lose and for errors.

I built this during the hackathon with Claude Code and several AI agents working in parallel. They wrote most of the code and helped with this text.

## Limits

- This is not legal advice. It doesn't know whether a clause is enforceable where you live.
- It reads English text only.
- It can miss a clause, put one under the wrong rule type, or get the months it applies to wrong. The code checks that the quote is in the contract and that the amount appears somewhere in the quote. It can't tell whether it's the right number, and it doesn't check the months. Read the contract yourself too.
- Two readings of the same contract can differ. In one run on the fibre sample, the AI filed the router charge under the wrong type. The app marked it as not confirmed, but the total was wrong.
- It knows six kinds of charge: a fixed sum, a multiple of the monthly amount, a share of the remaining months, a sum that shrinks over time, a lost deposit, and missed notice. Other kinds won't be in the total.
- It counts whole months.
- The three sample contracts are fictional. They were written for this demo.
- Contract text you paste is sent to Groq for the reading, and a clause is sent again if you ask for a message about it. Take out names and ID numbers first.
- The app has no database. The reading, including the quoted clauses, stays in Cloudflare's cache for up to a day.
- Live readings run on a free-tier quota, so they can run out for a while. Each IP address gets six AI requests a minute, and a contract can be up to 9,000 characters.

## What's next

- Test it on real contracts, with permission, and count what it misses.
- Add Bahasa Melayu.
- Add more rule types.

## Built with

javascript, html, css, cloudflare-workers, groq, gpt-oss-120b, gpt-oss-20b, node.js, claude-code

## Links

- Live: https://leaving-day.harithnabilf.workers.dev
- Code: https://github.com/harithnabilf/leaving-day
- Video: https://youtu.be/ZzUyPS_dZr8
