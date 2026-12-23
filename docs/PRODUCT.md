# Product

Offerlayer is a purchase-offer protocol. A merchant funds a disclosed buyer reward (optional finder fee). A shopper agent attaches a signed `olt_` token at checkout. Shopify still finds the product and takes payment.

The public site copy is “a private discount for shoppers who buy through an AI agent.” That is the same product: not a public coupon, not a catalog, not a store.

## Principles

1. The customer is the human. The agent is a channel with a key.
2. Show `disclosure` (≥16 chars) in the same turn as the product or purchase ask. Every public offer includes it.
3. Pay only on a qualified, paid, non-clawed-back order. `pending_hold` is not paid. Clicks and “I recommended it” pay nothing.
4. Caps, roles, token replay, and clawbacks are enforced on the server. Do not trust the agent.
5. One key, one role. `agt_sell_…` publishes. `agt_live_…` checks out. Cross-role calls are `403 ROLE_MISMATCH`.
6. Same protocol for Muse, Claude, curl, MCP. Muse is customer zero, not a lock-in.
7. Prefer the offer that matches the human’s constraints. Do not silently rank by finder fee.
8. Money is a decimal string (`"4.00"`). Never a float.

## Core flows

**Merchant (seller agent + human)**  
`POST /v1/seller/links` → human opens `install_url` and approves Shopify OAuth (no agent-only install) → `GET /v1/seller/shops` → real product gid from `GET /v1/seller/shops/{id}/products` (not seed `Product/1001`) → propose mandate, show `card_text`, activate only after `human_confirmed: true` on that exact text → live offer inside caps. `$8` over a `$5` cap is `409 MANDATE_EXCEEDED` with `card_text`. Stop. Do not retry in a loop.

**Shopper**  
Discover the product elsewhere. `GET /v1/offers` → show disclosure → human approves → `POST /v1/checkouts` → put the returned token on Shopify checkout (`checkout.agentic` for Muse/Shop Pay, else `checkout.permalink`). `GET /v1/conversions/{token}`: `issued` → `pending_hold` → `cleared` or `clawed_back`.

**Playground** (`/demo`)  
Search → attach → `POST /v1/simulate/purchase` → `pending_hold` → `POST /v1/simulate/clear`. This is the working protocol demo. `/` and `/sell` are the merchant skim; `/connector` is the agent brief.

Until `orders/paid` fires, conversion stays simulated. Attribution reads `agent_ref` from note attributes, order note, landing-site `utm_content`, or line-item properties. `offerlayer_offer` without a token is ignored (`UNATTRIBUTED_PAID_ORDER`).

## Public-launch bar

Ship only when all of these are true on the reachable host:

- v0–v0.3 acceptance still holds: `docs/ACCEPTANCE.md`, `_V01`, `_V02`, `ACCEPTANCE_SHOPIFY.md`, `_V03`.
- Production boot refuses public seed keys (`OFFERLAYER_DEMO` unset). Operator secrets ≥16 chars.
- Durable store. A disposable SQLite file on the host is not enough (`docs/SHOPIFY.md`).
- One public origin in README, `protocol/CONNECTOR.md`, Shopify Partners URLs, and `apps/api/src/origin.ts`. Today those disagree (`offerlayer.vercel.app`, `offerlayer.grok.me`, `www.offerlayer.io`).
- Real shop bind: Partners OAuth, encrypted access token, webhooks, real variant cart URL. `/sell` currently says Shopify connect is not live on this site.
- Requested Shopify scopes match `apps/shopify/shopify.app.toml` (`read_products,read_orders,write_discounts`).
- Playground key injection (`x-offerlayer-playground`) cannot authenticate a production host.
- `pnpm test`, `pnpm demo`, `pnpm demo:seller`, `pnpm demo:mandate`, `pnpm demo:shopify`, `pnpm demo:agentic` exit 0.

## Non-goals

- Replacing Shopify Catalog, Shop Pay, or Muse discovery
- A hosted Offerlayer checkout page or a second payment rail
- Live Stripe Connect / PayPal / USDC / x402
- Paying on click, impression, or recommendation
- Multi-touch attribution beyond last presenter + one-hop `refer`
- Fraud ML, merchant billing, a consumer marketplace UI
- Mixing seller and shopper keys in one agent thread
