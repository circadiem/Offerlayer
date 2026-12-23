---
name: verify
description: End-to-end Offerlayer verification before opening or updating a PR. Runs install, typecheck, pnpm test, pnpm audit --prod, build, boot/smoke, and protocol edge cases using the commands that work on this repo.
---

# Verify Offerlayer

Use this before opening or updating a PR. Work from the repo root. Package manager is **pnpm** (`packageManager`: `pnpm@10.15.1`). Node 22.

Do not publish, deploy, or merge. Do not treat a green UI screenshot as verification.

Commands below were run on `main` at `1d729e9`. If a command’s behavior changes, trust the current `package.json` and record the new result.

## 1. Install

```bash
pnpm install
```

`better-sqlite3` must finish its native build. There is no committed `.env`; demo defaults apply only when `OFFERLAYER_DEMO=1`.

## 2. Typecheck

```bash
pnpm typecheck
```

This is `tsc --noEmit`. Root `tsconfig.json` includes `src` and `server` only. Protocol packages are covered by `pnpm test`, not by this script.

## 3. Protocol tests

```bash
pnpm test
```

Vitest (`vitest.config.ts`) sets `OFFERLAYER_DEMO=1` and runs `packages/*/src/**/*.test.ts` and `apps/*/src/**/*.test.ts`. On `main` this was 9 files, 91 tests, exit 0.

`pnpm test` does **not** run `src/**` or `scripts/**`. Those live under `pnpm test:platform`. On current `main` that script fails (missing `.grok/skills` fixtures and other app-builder template assertions). Run it when you touch `src/` or `scripts/`, and report failures; do not rewrite platform tests to force green unless that is the task.

## 4. Production dependency audit

```bash
pnpm audit --prod
```

On current `main` this exits 1 with existing advisories. Always run it. Paste the severity summary into the PR. A docs-only or unrelated PR must not “fix” audit by bumping the lockfile. A dependency PR must not add new critical/high findings without calling them out.

## 5. Build

```bash
pnpm build
```

Runs `vite build` then `db:migrate`. With no `DATABASE_URL`, migrate logs that it is skipping (PGLite migrates itself). Success writes `.vercel/output` (gitignored).

## 6. Demo CLIs (protocol happy paths)

These boot an in-process API, set `OFFERLAYER_DEMO=1`, and must exit 0:

```bash
pnpm demo
pnpm demo:seller
pnpm demo:mandate
pnpm demo:shopify
pnpm demo:agentic
```

Expect: seed towel search, `olt_` token, `pending_hold`, then clear or clawback as the script specifies. `demo:mandate` must print `MANDATE_EXCEEDED` for the $8 offer. `demo:shopify` must use a non-seed shop and claw back on refund.

`pnpm seed` is optional locally; it writes `data/dev.db` and prints the public demo keys.

## 7. Boot and smoke

Local demo host needs demo mode. Production entrypoints must not set it.

```bash
export OFFERLAYER_DEMO=1
pnpm seed
pnpm api          # :8787
pnpm dev          # :8080, proxies /v1 and /health to :8787
```

Then:

```bash
curl -sf http://127.0.0.1:8787/health
curl -sf 'http://127.0.0.1:8787/v1/offers?q=towel&ship_to=US'
curl -sf -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8080/
curl -sf -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8080/sell
curl -sf -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8080/connector
curl -sf -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8080/demo
curl -sf http://127.0.0.1:8080/health
```

`/health` is `{ ok: true, version }` (`0.3.0` on this tree). Home HTML must mention Offerlayer and the private-discount pitch. `/publish` redirects to `/sell`.

Built preview (after `pnpm build`):

```bash
OFFERLAYER_DEMO=1 pnpm preview    # :8081
curl -sf -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8081/
curl -sf http://127.0.0.1:8081/health
```

On deploy, Nitro middleware answers `/health` without opening SQLite (`shopify_oauth` may be absent). The standalone API `/health` includes `shopify_oauth`.

Leave servers running if someone may keep testing. Stop them only if a port is wedged.

## 8. Edge cases

Hit the demo API (`OFFERLAYER_DEMO=1`). Each line is a required behavior:

```bash
# empty search is 200 []
curl -sf 'http://127.0.0.1:8787/v1/offers?q=lawnmower'

# checkout without bearer → 401 UNAUTHORIZED
curl -s -o /tmp/ol.json -w '%{http_code}' -X POST http://127.0.0.1:8787/v1/checkouts \
  -H 'content-type: application/json' -d '{"offer_id":"off_towel_organic_set"}'

# seller key cannot checkout → 403 ROLE_MISMATCH
curl -s -o /tmp/ol.json -w '%{http_code}' -X POST http://127.0.0.1:8787/v1/checkouts \
  -H 'content-type: application/json' \
  -H 'authorization: Bearer agt_sell_demo_v0_offerlayer_seed' \
  -d '{"offer_id":"off_towel_organic_set"}'

# playground header may checkout in demo; body must not contain the raw key
curl -s -X POST http://127.0.0.1:8787/v1/checkouts \
  -H 'content-type: application/json' \
  -H 'x-offerlayer-playground: shopper' \
  -d '{"offer_id":"off_towel_organic_set"}'

# bad Shopify HMAC → 401 HMAC_INVALID
curl -s -o /tmp/ol.json -w '%{http_code}' -X POST http://127.0.0.1:8787/v1/webhooks/shopify \
  -H 'content-type: application/json' -H 'x-shopify-topic: orders/paid' \
  -H 'x-shopify-hmac-sha256: nope' -d '{}'
```

Also confirm production fail-closed (must throw / exit 1, not listen):

```bash
env -u OFFERLAYER_DEMO -u TOKEN_SECRET -u INTERNAL_API_KEY -u DEMO_KEY \
  -u DEMO_AGENT_KEY -u MUSE_AGENT_KEY -u SELLER_AGENT_KEY pnpm api
```

If you changed conversion, tokens, mandates, or webhooks, re-run the matching `pnpm demo*` plus `pnpm test`. Replay of a consumed token is `409`. Expired tokens are rejected. Live seller writes without a mandate are `403 MANDATE_REQUIRED`. Offer payloads keep `disclosure` and string money.

## 9. UI

If the change affects pages, layout, or playground calls, open `/`, `/sell`, `/connector`, and `/demo` in a browser at desktop and ~390px width. Exercise search → attach → simulate pay → clear on `/demo`. `/sell` should still say Shopify connect is not live unless that is the change. Do not paste keys into the UI.

## PR gate

A PR is unverified unless you can report:

| Check | Command | `main` baseline |
|---|---|---|
| Types | `pnpm typecheck` | exit 0 |
| Protocol tests | `pnpm test` | 91 passed |
| Audit | `pnpm audit --prod` | exit 1, existing vulns |
| Build | `pnpm build` | exit 0 |
| Demos | `pnpm demo` … `demo:agentic` | exit 0 |
| Smoke | API + UI curls above | `/health` ok, pages 200 |
| Fail-closed | `pnpm api` without secrets or demo | exit 1 |

Skip a row only with a reason (docs-only still runs typecheck, test, audit, and a quick `/health` if the tree already builds). Never claim `pnpm audit --prod` or `pnpm test:platform` passed on this baseline without re-running them.
