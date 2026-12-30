# Hotsourced Dev Performance Dashboard Enhanced

Internal dashboard that pulls delivered-task data from Trello and tracks it against quarterly targets.

## Setup

1. Copy the env file and fill in real values:
   ```bash
   cp .env.example .env
   ```
   - `DATABASE_URL` — Neon Postgres connection string
   - `DASHBOARD_PASSWORD` — shared password for the login gate
   - `TRELLO_API_KEY` / `TRELLO_TOKEN` — from https://trello.com/power-ups/admin. The token needs read *and* write scope, because the QA feedback form posts comments to cards.
   - `TRELLO_BOARD_ID` / `TRELLO_DELIVERED_LIST_ID` — the board and "Delivered" list to sync from

2. Push the schema to Neon:
   ```bash
   npm run db:push
   ```

3. Run the dev server:
   ```bash
   npm run dev
   ```

Open [http://localhost:3000](http://localhost:3000) — you'll be redirected to `/login`.

**QA feedback:** the QA feedback page (`/qa`) lists the cards in Trello's "In QA" list live. "Copy message + link" copies a team-chat message ending in a signed `/feedback/<card>/<signature>` link that anyone can open without logging in. Each submission is posted to that card as a comment headed with the reviewer's name. Links keep working after the card leaves QA (only archiving the card closes them), and changing `DASHBOARD_PASSWORD` invalidates every link.

**Code audits and Delivery Quality Score:** the Audits page (`/audits`) logs each weekly audit (Major and Minor counts, notes) with any number of reviewed tickets, or none. Tickets are picked from the cards in QA (live from Trello) or delivered in the last 120 days, and are stored by Trello card, so a card reviewed in QA links up with its delivered task once synced. Each ticket can be scored on understanding, build quality and scope thinking (1 to 3 each, out of 9); the dashboard averages the scores per developer.

**Days off:** the Days off page (`/days-off`) logs leave per developer and public holidays for everyone. They're taken out of points per working day and the pace projection. The QA feedback page also shows how many working days each card has been waiting in QA.

**Hotsourced hub:** `/api/hub/<HUB_KEY>` is a read-only connector (MCP server) for claude.ai that gives the company hub the Tech team totals: story points, bugs by severity and audit issues. It never returns names or per-developer figures. `HUB_KEY` is a random secret of at least 32 characters; without it the endpoint is off. Anyone with the full URL can read the totals, so treat it like a password.

Optional: set `GOOGLE_CHAT_WEBHOOK_URL` to a Google Chat incoming webhook to get a message for every submission. Use a space that only you are in, so the alerts stay private. Without it, no alerts are sent.

`npm run check` runs the self-checks: cycle-time and working-day maths, days off and pace, quarter navigation, and the Google Chat alert.

## Deploying

Import the GitHub repo into Vercel and set all six env vars above in the Vercel project settings (Settings → Environment Variables). Every push to `main` then deploys to production.

If the schema changes, run `npm run db:push` locally against the same `DATABASE_URL` before or right after deploying.
