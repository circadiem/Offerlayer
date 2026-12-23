# Design

Keep the protocol small. UI, API, MCP, and the Shopify publisher all speak the same offer document (`protocol/offer.schema.json`, Zod in `packages/schema`). Tighten schemas; do not drop fields.

## UI

Public pages are a merchant skim plus an agent brief, not a dashboard.

| Route | Job |
|---|---|
| `/` | Pitch: private discount, three steps, copy-instructions CTA |
| `/sell` | Merchant handoff. Shopify connect is not live here yet |
| `/publish` | Redirects to `/sell` |
| `/connector` | Agent brief. Origin from the page. No API keys on the site |
| `/demo` | Playground: search, disclose, simulate pay, clear hold |

Visual system (`src/styles.css`): dark `#0a0a0b`, Fraunces display, Source Sans 3 body, IBM Plex Mono for ids. Cards, 44px min tap targets, `prefers-reduced-motion`. Shopify install HTML in `apps/api/src/shopify-auth.ts` uses the same palette.

Rules:

- Header nav stays merchant-facing: How it works, For merchants, Builder docs. Playground lives in the footer.
- Never print production keys, seed keys, or `olt_` tokens in page copy. `/connector` says the old public seeds are dead on the live host.
- Playground talks to `/v1` with `x-offerlayer-playground: shopper|seller` so the browser never holds the demo key (`src/lib/offerlayer.ts`). That header is a demo affordance.
- Empty search is `[]`, not an error. Playground may fall back to `SEED_OFFER` for `q=towel` when the API is down; the API itself must not invent offers.
- Do not add a consumer catalog, cart, or Offerlayer-hosted checkout.

## API

Hono app in `apps/api`. JSON. Errors: `{ "error": { "code", "message", ... } }`. Auth is `Authorization: Bearer` only. Shopify HMAC is for OAuth callbacks and webhooks, not for agent calls.

- Public: `GET /health`, `GET /v1/offers`, `GET /v1/offers/:id`, `GET /.well-known/agent-offers.json`, `GET /openapi.yaml`
- Shopper: `POST /v1/checkouts`, `POST /v1/refer`, `GET /v1/conversions/:token`
- Seller: `/v1/seller/*` (links, shops, products, offers, mandates, performance)
- Demo/internal: `x-demo-key` / `x-internal-key` for simulate, seed, `/v1/internal/offers`
- Webhooks: `POST /v1/webhooks/shopify`

Checkout `201` returns `token`, `disclosure`, `checkout_url` (permalink, back-compat), and `checkout.permalink` + `checkout.agentic`. Permalink carries `attributes[agent_ref]`, utm, and `payment=shop_pay` on `*.myshopify.com`. Seed `Product/1001` omits `agentic.line_items` and sets `warning: NO_VARIANT_GID`.

Tokens: HMAC-SHA256 via `issueToken` / `verifyToken`, prefix `olt_`, bind offer + agent + principal + exp + nonce, default TTL 60 minutes, one successful conversion. Caps and clawback run in `conversion-machine.ts`. Live seller writes need an active mandate (`mandate.ts`).

MCP (`apps/mcp`) wraps the same HTTP API. Tool lists follow the key that is set. Descriptions must keep the disclosure / human-yes / `pending_hold` language.

## Architecture

```
packages/schema   offer + money + request Zod
packages/token    issue / verify olt_ tokens
packages/db       SQLite (Drizzle + better-sqlite3), env, hash, AES
apps/api          protocol
apps/mcp          shopper and/or seller tools
apps/shopify      install + offer form
apps/demo-agent   CLI used by pnpm demo*
src/ + server/    TanStack Start console; Nitro mounts the API on deploy
```

Local: `pnpm api` on `:8787`, `pnpm dev` on `:8080` (Vite proxies `/v1`, `/health`, `/auth`, `/.well-known`, `/mcp`, `/openapi.yaml`). Deploy: `server/middleware/offerlayer-api.ts` serves those paths on the same origin. `GET /health` there skips SQLite so liveness survives a store failure.

Protocol state is SQLite. If `DATABASE_URL` is postgres, the process snapshots the SQLite file into `offerlayer_store` (`packages/db/src/persist.ts`). That is not a relational Postgres schema. Better Auth / PGLite under `src/lib/auth` and `migrations/` is the Grok app-builder shell; public routes do not use it for merchant or agent identity.

`loadEnv()` in `packages/db/src/env.ts` is the only place demo defaults apply. Production entrypoints (`apps/api`, `apps/mcp`, `apps/shopify`, the Nitro middleware) must not set `OFFERLAYER_DEMO=1`. Demo CLIs and `startup.sh` may.

Change protocol behavior in `apps/api` + `packages/*` first, then MCP, then UI. Do not invent a second conversion machine.
