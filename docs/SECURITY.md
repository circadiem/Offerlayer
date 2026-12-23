# Security

Practical threat model for this repo. Fail closed. Do not add a second auth system.

## Demo vs production

`OFFERLAYER_DEMO=1` is the only switch that may use `SEED_DEFAULTS` in `packages/db/src/env.ts` (public README keys, `offerlayer_demo_v0`, the v0 token secret). `pnpm seed`, `pnpm demo*`, Vitest, and `startup.sh` set it. `apps/api`, MCP, Shopify, and the Nitro middleware do not.

Without demo mode, `loadEnv()` refuses to boot unless `TOKEN_SECRET`, `INTERNAL_API_KEY`, `DEMO_KEY`, `DEMO_AGENT_KEY`, `MUSE_AGENT_KEY`, and `SELLER_AGENT_KEY` are set and ≥16 characters. If `SHOPIFY_API_KEY` is set, `SHOPIFY_API_SECRET` is required (forged `orders/paid` would mint conversions). Confirmed on `main`: `pnpm api` with those unset exits 1.

Public seed strings authenticate only demo hosts. Production keys live in the host environment. Never paste them into docs, chat, screenshots, or the site.

## Secrets and env boundaries

| Secret | Role |
|---|---|
| `TOKEN_SECRET` | Signs `olt_` tokens; AES-256-GCM key for Shopify access tokens |
| `INTERNAL_API_KEY` | `/v1/internal/*` |
| `DEMO_KEY` | `x-demo-key` simulate/admin |
| `*_AGENT_KEY` | Seeded shopper/seller bearers, stored as SHA-256 |
| `SHOPIFY_API_SECRET` | OAuth + webhook HMAC |
| `DATABASE_URL` | `file:` SQLite locally; postgres URL means snapshot target, not “open this as SQLite” |

`.env` is gitignored. `.env.example` may show public demo values only. `scripts/with-app-env.mjs` carries `VITE_*` build flags, not secrets. Client code must not import `src/lib/auth/server.ts` or `@offerlayer/db` env.

Logs go through `logJson` (`apps/api/src/logger.ts`): redact `olt_`, `agt_live_`, Bearer, and token fields. Extend that redaction to `agt_sell_` if you touch logging. Middleware errors already strip postgres URLs.

## Auth, database, dependencies

**Protocol auth.** Bearer keys, one role. Timing-safe compares for demo/internal keys. Tokens verify HMAC with `timingSafeEqual`, reject expiry and replay (`TOKEN_CONSUMED`). Shopify webhooks: HMAC on the raw body or `401 HMAC_INVALID`. Mandates: `human_confirmed: true` after the human saw `card_text`. Access tokens stored as `enc1.` AES-GCM blobs.

**Playground header.** `x-offerlayer-playground` injects the seeded shopper/seller key server-side (`apps/api/src/app.ts`). Tests require that the response body does not contain the key. This must stay demo-only. A production host that still honors it is an auth bypass.

**Two data planes.** Protocol SQLite can fall back to `/tmp` or `:memory:` and, on postgres `DATABASE_URL`, snapshot the file (`persist.ts`). Treat snapshot + `/tmp` as current deploy reality, not as a finished multi-tenant DB. The Grok Better Auth / PGLite path (`src/lib/auth`) is unused by `/`, `/sell`, `/connector`, `/demo`. `requireUserId` already refuses a shared dev user when auth is off and `DATABASE_URL` is set. Do not “fix” protocol auth by wiring Better Auth into checkout.

**Dependencies.** Pin with `pnpm-lock.yaml`. After dependency changes run `pnpm audit --prod` and `pnpm test`. On current `main`, `pnpm audit --prod` reports existing findings (including `better-auth`, Vite, MCP SDK, Hono). Record them; do not hide a red audit, and do not bump unrelated packages in a docs or feature PR unless the change is the security fix.

## Future agents: enforce

- Production never boots on seed defaults; demo never ships as production
- Role separation, hashed keys, no raw tokens/keys in logs or UI
- Disclosure on every public offer; server-side caps, mandates, clawback, webhook HMAC
- Human OAuth + human mandate confirm + human purchase approval
- Real product/variant gids on a live shop; seed `Product/1001` stays demo
- `pending_hold` is not paid
- CORS is `*` today because agents call from many hosts; do not treat that as a reason to put secrets in query strings

## Avoid over-engineering

- Ed25519 tokens, OAuth for shopper agents, fraud ML, WAF rules, per-route RBAC beyond the two roles
- Rewriting SQLite onto a new ORM “for security”
- Hosted checkout, extra payment rails, or encrypting public offer documents
- Turning on Better Auth / email-password for the merchant site unless the task is console identity
- Rotating demo seed strings in README without keeping `OFFERLAYER_DEMO` fail-closed

If a change touches boot, keys, webhooks, playground auth, or token verify, add or extend a test next to `packages/db/src/env.test.ts` and `apps/api/src/*.test.ts`.
