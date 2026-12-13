import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { loadEnv, openTestDatabase, SEED_OFFER, seedDatabase } from "@offerlayer/db";
import type { Offer } from "@offerlayer/schema";
import { createApp } from "./app.ts";
import {
  buildCheckoutHandoff,
  buildPermalink,
  resolveVariantGid,
  shopSupportsShopPay,
} from "./checkout-attach.ts";
import { extractOrderToken } from "./webhooks.ts";

const seed = SEED_OFFER as Offer;
const TOKEN = "olt_testtokenvalue";

describe("checkout attach v0.3", () => {
  it("seed Product/1001 has no variant gid", async () => {
    expect(resolveVariantGid(seed)).toBeNull();
  });

  it("distinct cart numeric id becomes a ProductVariant gid", async () => {
    const offer: Offer = {
      ...seed,
      selector: { ...seed.selector, ids: ["gid://shopify/Product/9001001"] },
      checkout: {
        ucp: true,
        tracked_url_template:
          "https://towels-dev.myshopify.com/cart/9002001:1?attributes[agent_ref]={token}",
      },
    };
    expect(resolveVariantGid(offer)).toBe("gid://shopify/ProductVariant/9002001");
  });

  it("explicit ProductVariant gid wins", async () => {
    const offer: Offer = {
      ...seed,
      selector: {
        ...seed.selector,
        ids: ["gid://shopify/Product/9001001", "gid://shopify/ProductVariant/9002001"],
      },
    };
    expect(resolveVariantGid(offer)).toBe("gid://shopify/ProductVariant/9002001");
  });

  it("myshopify.com shops get payment=shop_pay", async () => {
    expect(shopSupportsShopPay("demo-towels.myshopify.com")).toBe(true);
    expect(shopSupportsShopPay("https://demo-towels.myshopify.com/cart")).toBe(true);
    expect(shopSupportsShopPay("merchant.example.com")).toBe(false);
  });

  it("permalink stamps agent_ref, utm, and shop_pay", async () => {
    const url = buildPermalink({
      template: seed.checkout.tracked_url_template,
      token: TOKEN,
      offerId: seed.id,
      shopDomain: seed.merchant.shop_domain,
    });
    expect(url).toContain(`attributes[agent_ref]=${TOKEN}`);
    expect(url).toContain("utm_source=offerlayer");
    expect(url).toContain("utm_medium=agentic_commerce");
    expect(url).toContain(`utm_campaign=${seed.id}`);
    expect(url).toContain(`utm_content=${TOKEN}`);
    expect(url).toContain("payment=shop_pay");
    expect(url).not.toContain("discount=");
  });

  it("non-myshopify shops omit payment=shop_pay", async () => {
    const url = buildPermalink({
      template: "https://merchant.example.com/cart/9002001:1?attributes[agent_ref]={token}",
      token: TOKEN,
      offerId: seed.id,
      shopDomain: "merchant.example.com",
    });
    expect(url).toContain(`attributes[agent_ref]=${TOKEN}`);
    expect(url).toContain("utm_source=offerlayer");
    expect(url).not.toContain("payment=shop_pay");
  });

  it("a one-time code is on that checkout only", async () => {
    const url = buildPermalink({
      template: seed.checkout.tracked_url_template,
      token: TOKEN,
      offerId: seed.id,
      shopDomain: seed.merchant.shop_domain,
      discountCode: "OLABC123",
    });
    expect(url).toContain("discount=OLABC123");
    expect(url).not.toContain("discount=OLABC123&discount=");
  });

  it("seed handoff omits line_items and warns", async () => {
    const handoff = buildCheckoutHandoff({ offer: seed, token: TOKEN });
    expect(handoff.agentic.line_items).toBeUndefined();
    expect(handoff.agentic.warning).toBe("NO_VARIANT_GID");
    expect(handoff.agentic.attributes).toEqual([
      { key: "agent_ref", value: TOKEN },
      { key: "offerlayer_offer", value: seed.id },
    ]);
    expect(handoff.agentic.note).toContain(TOKEN);
    expect(handoff.permalink).toBe(buildPermalink({
      template: seed.checkout.tracked_url_template,
      token: TOKEN,
      offerId: seed.id,
      shopDomain: seed.merchant.shop_domain,
    }));
  });

  it("real variant produces agentic line_items", async () => {
    const offer: Offer = {
      ...seed,
      merchant: { ...seed.merchant, shop_domain: "towels-dev.myshopify.com" },
      selector: {
        ...seed.selector,
        ids: ["gid://shopify/Product/9001001", "gid://shopify/ProductVariant/9002001"],
      },
      checkout: {
        ucp: true,
        tracked_url_template:
          "https://towels-dev.myshopify.com/cart/9002001:1?attributes[agent_ref]={token}",
      },
    };
    const handoff = buildCheckoutHandoff({ offer, token: TOKEN });
    expect(handoff.agentic.line_items?.[0].item.id).toBe("gid://shopify/ProductVariant/9002001");
    expect(handoff.agentic.warning).toBeUndefined();
    expect(handoff.permalink).toContain("9002001:1");
  });

  it("distinct cart numeric id handoff resolves line_items without warning", async () => {
    const offer: Offer = {
      ...seed,
      merchant: { ...seed.merchant, shop_domain: "towels-dev.myshopify.com" },
      selector: { ...seed.selector, ids: ["gid://shopify/Product/9001001"] },
      checkout: {
        ucp: true,
        tracked_url_template:
          "https://towels-dev.myshopify.com/cart/9002001:1?attributes[agent_ref]={token}",
      },
    };
    const handoff = buildCheckoutHandoff({ offer, token: TOKEN });
    expect(handoff.agentic.line_items).toEqual([
      { quantity: 1, item: { id: "gid://shopify/ProductVariant/9002001" } },
    ]);
    expect(handoff.agentic.warning).toBeUndefined();
    expect(handoff.agentic.utm).toEqual({
      utm_source: "offerlayer",
      utm_medium: "agentic_commerce",
      utm_campaign: seed.id,
      utm_content: TOKEN,
    });
  });
});

describe("webhook token extract v0.3", () => {
  const token = "olt_abc.def-ghi";

  it("prefers note_attributes agent_ref", async () => {
    expect(
      extractOrderToken({
        note_attributes: [{ name: "agent_ref", value: token }],
        note: "offerlayer olt_other",
        landing_site: "/?utm_content=olt_land",
      }),
    ).toBe(token);
  });

  it("reads order note when attributes missing", async () => {
    expect(extractOrderToken({ note: `please use offerlayer ${token} thanks` })).toBe(token);
  });

  it("reads landing_site utm_content", async () => {
    expect(extractOrderToken({ landing_site: `/?utm_content=${token}` })).toBe(token);
  });

  it("reads referring_site agent_ref", async () => {
    expect(
      extractOrderToken({ referring_site: `https://demo-towels.myshopify.com/?agent_ref=${token}` }),
    ).toBe(token);
  });

  it("reads line item property agent_ref", async () => {
    expect(
      extractOrderToken({
        line_items: [{ properties: [{ name: "agent_ref", value: token }] }],
      }),
    ).toBe(token);
  });

  it("does not attribute offerlayer_offer without a token", async () => {
    expect(
      extractOrderToken({
        note_attributes: [{ name: "offerlayer_offer", value: "off_towel_organic_set" }],
      }),
    ).toBeNull();
  });

  it("orders/cancelled during hold claws back conversion", async () => {
    const env = loadEnv({ DATABASE_URL: "memory:", OFFERLAYER_DEMO: "1" });
    const handle = await openTestDatabase(env);
    try {
      const keys = await seedDatabase(handle);
      const app = createApp(handle);
      const checkoutRes = await app.request("/v1/checkouts", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${keys.demoAgentKey}`,
        },
        body: JSON.stringify({ offer_id: "off_towel_organic_set" }),
      });
      const checkoutBody = (await checkoutRes.json()) as { token: string };

      const sign = (raw: string) =>
        createHmac("sha256", env.shopifyApiSecret).update(raw, "utf8").digest("base64");

      const paidRaw = JSON.stringify({
        id: 9407,
        total_price: "32.00",
        currency: "USD",
        note_attributes: [{ name: "agent_ref", value: checkoutBody.token }],
      });
      const paidRes = await app.request("/v1/webhooks/shopify", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-shopify-topic": "orders/paid",
          "x-shopify-shop-domain": "demo-towels.myshopify.com",
          "x-shopify-hmac-sha256": sign(paidRaw),
        },
        body: paidRaw,
      });
      expect(((await paidRes.json()) as { conversion: { status: string } }).conversion.status).toBe(
        "pending_hold",
      );

      const cancelRaw = JSON.stringify({
        id: 9407,
        note_attributes: [{ name: "agent_ref", value: checkoutBody.token }],
      });
      const cancelRes = await app.request("/v1/webhooks/shopify", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-shopify-topic": "orders/cancelled",
          "x-shopify-shop-domain": "demo-towels.myshopify.com",
          "x-shopify-hmac-sha256": sign(cancelRaw),
        },
        body: cancelRaw,
      });
      expect(cancelRes.status).toBe(200);
      expect(((await cancelRes.json()) as { conversion: { status: string } }).conversion.status).toBe(
        "clawed_back",
      );
    } finally {
      await handle.close();
    }
  });
});
