# PotentialClients — sales intelligence platform for web development services

## Layout
- `crm/` — the product: Next.js 16 + TypeScript + Tailwind 4 + Drizzle (Postgres / PGlite locally). Read `crm/AGENTS.md` before touching Next.js code (Next 16: `proxy.ts`, async `params`).
- `crm/bridge/sellbird-bridge.mjs` — local bridge: reads Sellbird's SQLite read-only, pushes HMAC-signed batches to the CRM, runs queued commands through Sellbird's own CLI.
- `engines/sellbird/` — upstream Sellbird (AGPL-3.0), unmodified clone. Do not edit it; integrate through the bridge, webhooks and CLI.
- `investigacion/`, `negocios.csv`, `research.json`, `entrega.json`, `demos/`, `capturas/` — research done before the CRM; imported by `npm run import:legacy`.
- `graphify-out/` — Graphify knowledge graph of this repo (`engines/sellbird/graphify-out/` for Sellbird).

## Graphify (use it before grepping)
- `graphify explain "<symbol>"`, `graphify path "A" "B"`, open `graphify-out/graph.html`.
- After significant code changes: `graphify update . && graphify cluster-only . --no-label` from the repo root.

## Rules that must hold
- Nothing is sent without an explicit approval + click (`messages.status` must be `approved`; `canSend` guards duplicates, suppressions, do-not-contact).
- Never invent research data: every fact goes in `facts` with status confirmed / estimated / unavailable and a source.
- Scores: missing data earns 0 points for that criterion (see `crm/src/lib/scoring/score.ts`).
- Untrusted web text reaches the model only through `untrusted()` in `crm/src/lib/ai/client.ts`; AI spend is capped by `AI_MONTHLY_BUDGET_USD`.
- Sellbird's dashboard/token never leave the local machine; the CRM never calls Sellbird directly.

## Commands (in `crm/`)
`npm run dev` · `npm test` · `npm run typecheck` · `npx eslint src` · `npm run import:legacy` · `npm run bridge` · `npm run worker -- audit-all 20`
