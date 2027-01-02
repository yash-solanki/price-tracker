import test from "node:test";
import assert from "node:assert/strict";
import {
  cleanSuggestedQuery,
  compareBasketItem,
  searchLiveGrocerySuggestions,
} from "../src/utils/groceryProviders.ts";
import { onRequestGet as searchHandler } from "../functions/api/grocery/search.ts";

test("cleanSuggestedQuery strips trailing pack weights while keeping product names", () => {
  assert.equal(cleanSuggestedQuery("Amul Pasteurised Butter : 500 gms"), "Amul Pasteurised Butter");
  assert.equal(cleanSuggestedQuery("Fortune Sunlite Oil (1 L)"), "Fortune Sunlite Oil");
  assert.equal(cleanSuggestedQuery("Aashirvaad Shudh Chakki Atta 5 kg"), "Aashirvaad Shudh Chakki Atta");
  assert.equal(cleanSuggestedQuery("Tata Salt"), "Tata Salt");
});

test("searchLiveGrocerySuggestions ranks and normalizes matching products across stores", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("digital.dmart.in/api/v3/search")) {
      return new Response(
        JSON.stringify({
          products: [
            {
              name: "Amul Butter",
              seo_token_ntk: "amul-butter-500g",
              sKUs: [
                {
                  name: "Amul Pasteurised Butter : 500 gms",
                  buyable: "true",
                  invStatus: "1",
                  priceSALE: "275",
                  priceMRP: "295",
                  variantTextValue: "500 g",
                },
              ],
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (url.includes("jiomart.com/service/application/catalog")) {
      return new Response(
        JSON.stringify({
          items: [
            {
              name: "Amul Butter 100 g",
              slug: "amul-butter-100g",
              sellable: true,
              price: { effective: { min: 58 }, marked: { min: 60 } },
              attributes: { "product-size": "100 g", "l1-category": ["Dairy & Bakery"] },
            },
            {
              name: "Chocolate Almond Gift Box",
              slug: "choco-box",
              sellable: true,
              price: { effective: { min: 199 } },
              attributes: { "product-size": "200 g", "l1-category": ["Snacks"] },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    return new Response("<html></html>", { status: 200 });
  }) as typeof fetch;

  try {
    const results = await searchLiveGrocerySuggestions("amul butter", "400001", {
      serviceable: true,
      storeId: "10709",
      area: "Mumbai",
      pickupEnabled: true,
      homeDeliveryEnabled: true,
    });

    assert.equal(results.length, 2);
    assert.equal(results[0].storeId, "jiomart");
    assert.equal(results[0].cleanQuery, "Amul Butter");
    assert.equal(results[0].baseQty, 100);
    assert.equal(results[0].baseUnit, "g");
    assert.equal(results[1].storeId, "dmart");
    assert.equal(results[1].cleanQuery, "Amul Pasteurised Butter");
    assert.equal(results[1].unitPricePaise, 5500);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("compareBasketItem finds matching offer and skips Amazon fallback when all primary stores hit", async () => {
  const originalFetch = globalThis.fetch;
  let amazonCalled = false;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("amazon.in")) {
      amazonCalled = true;
      return new Response("", { status: 200 });
    }
    if (url.includes("digital.dmart.in/api/v3/search")) {
      return new Response(
        JSON.stringify({
          products: [
            {
              name: "Tata Salt",
              seo_token_ntk: "tata-salt-1kg",
              sKUs: [
                {
                  name: "Tata Salt : 1 kg",
                  buyable: "true",
                  invStatus: "1",
                  priceSALE: "25",
                  variantTextValue: "1 kg",
                },
              ],
            },
          ],
        }),
        { status: 200 }
      );
    }
    if (url.includes("spencers.in/search")) {
      return new Response(
        `<a href="/product-detail/tata-salt?id=PRD1"><img alt="Tata Salt 1kg" src="https://img.test/salt.jpg" /><span>₹27</span></a>`,
        { status: 200 }
      );
    }
    if (url.includes("jiomart.com/service/application/catalog")) {
      return new Response(
        JSON.stringify({
          items: [
            {
              name: "Tata Salt 1 kg",
              slug: "tata-salt-1kg",
              sellable: true,
              price: { effective: { min: 26 } },
              attributes: { "product-size": "1 kg", "l1-category": ["Staples"] },
            },
          ],
        }),
        { status: 200 }
      );
    }
    return new Response("", { status: 404 });
  }) as typeof fetch;

  try {
    const offers = await compareBasketItem(
      { id: "1", query: "Tata Salt", targetQtyValue: 1000, targetQtyUnit: "g" },
      "400001",
      {
        serviceable: true,
        storeId: "10709",
        area: "Mumbai",
        pickupEnabled: true,
        homeDeliveryEnabled: true,
      }
    );
    assert.equal(offers.dmart.status, "found");
    assert.equal(offers.spencers.status, "found");
    assert.equal(offers.jiomart.status, "found");
    assert.equal(amazonCalled, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("grocery search endpoint validates minimum query length", async () => {
  const res = await searchHandler({
    request: new Request("https://sahidaam.yashss.com/api/grocery/search?q=a&pincode=400001"),
  });
  assert.equal(res.status, 400);
});
