# Offerlayer v0.3 — Shop Pay / Muse checkout attach

**Archived prototype brief — implemented on `main` (v0.3.0 preview).** See
`docs/ACCEPTANCE_V03.md` for current test coverage and `protocol/CONNECTOR.md`
for the live shopper recipe. Live verification on a real Shopify dev store and
Muse × Shop Pay checkout remains pending (`docs/spikes/checkout-paths.md`).

`POST /v1/checkouts` returns `checkout.permalink` (cart URL + `attributes[agent_ref]` + `payment=shop_pay` + utm) and `checkout.agentic` (variant gid line items, attributes, note, utm). Webhooks accept the token from single-use `OL…` discount codes, note attributes, order note, landing-site `utm_content`, or line-item properties.
