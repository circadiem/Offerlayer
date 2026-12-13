# Offerlayer v0.3 Acceptance — Shop Pay / Muse Checkout Attach

Status: **Automated checks passing; live Shopify dev-store & Muse checkout verification pending.**

This table tracks every requirement from the archived v0.3 acceptance checklist
(`archive/docs/ACCEPTANCE_V03.md`) against the current test suite and CI smoke
checks. Items marked **Automated + Needs live shop** pass against fixtures and
in-memory/Postgres databases, but still require end-to-end verification on a
real Shopify dev store (and Muse × Shop Pay checkout) per
`docs/spikes/checkout-paths.md`.

Run locally:

```bash
pnpm test
OFFERLAYER_DEMO=1 pnpm demo:agentic
```

Mandates, role separation (`ROLE_MISMATCH`), HMAC `olt_` tokens, and the
hold/clear machine are unchanged.

## Checkout response

| # | Requirement | Status | Proof | Notes |
| --- | --- | --- | --- | --- |
| 1 | `POST /v1/checkouts` 201 includes `token`, `offer_id`, `disclosure`, and `checkout.permalink` + `checkout.agentic` | Automated | `apps/api/src/api.test.ts` → `offerlayer v0.3 shop pay attach > POST /v1/checkouts returns permalink + agentic and keeps checkout_url` | Validated with `trackedCheckoutSchema.parse` |
| 2 | `checkout_url` remains the permalink (back-compat) | Automated | `apps/api/src/api.test.ts` → `POST /v1/checkouts returns permalink + agentic and keeps checkout_url`; `scripts/demo-agentic.ts` | Asserts `checkout_url === checkout.permalink` |
| 3 | Permalink contains `attributes[agent_ref]=olt_…`, `utm_source=offerlayer`, `utm_medium=agentic_commerce`, `utm_campaign=off_…`, `utm_content=olt_…` | Automated | `apps/api/src/checkout-attach.test.ts` → `permalink stamps agent_ref, utm, and shop_pay`; `apps/api/src/api.test.ts` → `POST /v1/checkouts returns permalink + agentic and keeps checkout_url` | Single-use `discount=OL…` also verified in `a one-time code is on that checkout only` |
| 4 | Permalink on a `*.myshopify.com` shop also has `payment=shop_pay` | Automated + **Needs live shop** | `apps/api/src/checkout-attach.test.ts` → `myshopify.com shops get payment=shop_pay`, `permalink stamps agent_ref, utm, and shop_pay`, `non-myshopify shops omit payment=shop_pay` | **Needs live shop:** verify `payment=shop_pay` keeps the discount code and attributes in a live Shopify store |
| 5 | Seed `Product/1001`: `agentic.line_items` omitted and `agentic.warning` is `NO_VARIANT_GID` | Automated | `apps/api/src/checkout-attach.test.ts` → `seed Product/1001 has no variant gid`, `seed handoff omits line_items and warns`; `apps/api/src/api.test.ts` → `POST /v1/checkouts returns permalink + agentic and keeps checkout_url` | |
| 6 | Real variant gid (or cart numeric id distinct from product gid): `agentic.line_items[0].item.id` is `gid://shopify/ProductVariant/…` | Automated | `apps/api/src/checkout-attach.test.ts` → `distinct cart numeric id becomes a ProductVariant gid`, `explicit ProductVariant gid wins`, `real variant produces agentic line_items`, `distinct cart numeric id handoff resolves line_items without warning`; `apps/api/src/api.test.ts` → `real variant gid is used in agentic.line_items` | |
| 7 | `agentic.attributes` includes `agent_ref` and `offerlayer_offer`; `agentic.note` contains the token | Automated | `apps/api/src/checkout-attach.test.ts` → `seed handoff omits line_items and warns`, `distinct cart numeric id handoff resolves line_items without warning`; `apps/api/src/api.test.ts` → `POST /v1/checkouts returns permalink + agentic and keeps checkout_url` | `agentic.utm` fields also asserted |
| 8 | `GET /v1/offers/:id` returns `checkout.ucp` + `tracked_url_template`; `ucp` is `true` only after a real Shopify bind (`access_token` stored) | Automated + **Needs live shop** | `apps/api/src/api.test.ts` → `GET /v1/offers/:id keeps checkout.ucp + tracked_url_template; seed ucp is false`; `apps/api/src/shopify-oauth.test.ts` → `GET offer checkout.ucp is true only after a real Shopify bind` | **Needs live shop:** verify real Shopify OAuth install on a dev store flips `ucp` to `true` |

## Webhooks

| # | Requirement | Status | Proof | Notes |
| --- | --- | --- | --- | --- |
| 9 | `orders/paid` with `note_attributes` `agent_ref=olt_…` → `pending_hold` | Automated + **Needs live shop** | `apps/api/src/api.test.ts` → `orders/paid note_attributes agent_ref → pending_hold`; `apps/api/src/checkout-attach.test.ts` → `prefers note_attributes agent_ref` | **Needs live shop:** confirm Shopify delivers `note_attributes` from permalink / Shop Pay checkout (see also discount-code attribution in `apps/api/src/security.test.ts` → `attribution by single-use discount code`) |
| 10 | `orders/paid` with only `landing_site: "/?utm_content=olt_…"` → `pending_hold` | Automated + **Needs live shop** | `apps/api/src/api.test.ts` → `orders/paid landing_site utm_content → pending_hold`; `apps/api/src/checkout-attach.test.ts` → `reads landing_site utm_content` | **Needs live shop:** confirm `landing_site` persists on live checkout |
| 11 | `orders/paid` with order `note` containing `olt_…` → `pending_hold` | Automated + **Needs live shop** | `apps/api/src/api.test.ts` → `orders/paid order note containing olt_ → pending_hold`; `apps/api/src/checkout-attach.test.ts` → `reads order note when attributes missing` | **Needs live shop:** confirm order note survival when passed via agentic checkout |
| 12 | `orders/paid` with line-item property `agent_ref` → `pending_hold` | Automated + **Needs live shop** | `apps/api/src/api.test.ts` → `orders/paid line-item property agent_ref → pending_hold`; `apps/api/src/checkout-attach.test.ts` → `reads line item property agent_ref`; `apps/api/src/shopify-oauth.test.ts` → `orders/paid with line-item properties agent_ref still attributes` | **Needs live shop:** confirm line-item properties on live checkout |
| 13 | `orders/paid` with `offerlayer_offer` but no token → ignored, no conversion; logs `UNATTRIBUTED_PAID_ORDER` | Automated | `apps/api/src/api.test.ts` → `orders/paid with offerlayer_offer but no token is ignored and logged`; `apps/api/src/checkout-attach.test.ts` → `does not attribute offerlayer_offer without a token` | |
| 14 | Refund / cancel during hold still claws back | Automated + **Needs live shop** | `apps/api/src/api.test.ts` → `refund during hold still claws back`, `refunds/create during hold claws back with no ready payouts`; `apps/api/src/checkout-attach.test.ts` → `orders/cancelled during hold claws back conversion`; `apps/api/src/security.test.ts` → `handles partial refunds proportionally and full refunds as clawback` | **Needs live shop:** verify live Shopify `refunds/create` (partial + full) and `orders/cancelled` webhook delivery |

## Connector / demo

| # | Requirement | Status | Proof | Notes |
| --- | --- | --- | --- | --- |
| 15 | Shopper CONNECTOR recipe prefers `checkout.agentic` for Muse / Shop Pay; permalink if the tool only takes a URL; no second unpaid cart | Verified in docs + **Needs live shop** | `protocol/CONNECTOR.md` (Shopper flow step 5) | **Needs live shop:** confirm Muse connector behavior against live Shop Pay (`docs/spikes/checkout-paths.md`) |
| 16 | `pnpm demo:agentic` prints permalink + agentic JSON, attributes two paid fixtures, exits 0 | Automated (CI) | `scripts/demo-agentic.ts`, enforced in `.github/workflows/ci.yml` (`Demo smoke checks`) | All five `pnpm demo*` scripts run on every PR |

## What must not change

| # | Requirement | Status | Proof | Notes |
| --- | --- | --- | --- | --- |
| 17 | Mandate math, roles (`ROLE_MISMATCH`), token HMAC, payout stubs unchanged | Automated | `apps/api/src/mandate.test.ts`; `apps/api/src/seller.test.ts` (`seller key cannot checkout`, `shopper key cannot hit seller routes`); `packages/token/src/token.test.ts`; `apps/api/src/api.test.ts` (`clear hold stubs buyer 10% and agent $0.64`) | |
| 18 | No hosted Offerlayer checkout page; no second payment rail | Verified | Site routes (`src/routes/`: `/`, `/demo`, `/sell`, `/publish`, `/connector`) and `apps/api/src/app.ts` only return Shopify permalinks and agentic handoff payloads | |
