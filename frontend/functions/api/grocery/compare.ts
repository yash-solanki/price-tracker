import {
  computeUnitPricePaise,
  parseQuantityFromText,
  scoreGroceryCandidate,
  type ParsedQuantity,
} from "../../../src/utils/groceryMath";
import { withAmazonAffiliateTag } from "../../../src/utils/affiliate";

export interface GroceryQueryItem {
  id: string;
  query: string;
  targetQtyValue?: number | null;
  targetQtyUnit?: "g" | "ml" | "pcs" | null;
}

export interface StoreOfferResult {
  storeId: "dmart" | "spencers" | "jiomart" | "amazon_in";
  status: "found" | "not_found" | "not_serviceable" | "blocked";
  title?: string;
  pricePaise?: number;
  mrpPaise?: number | null;
  packLabel?: string | null;
  baseQty?: number | null;
  baseUnit?: "g" | "ml" | "pcs" | null;
  unitPricePaise?: number | null;
  rateUnit?: "100g" | "100ml" | "1pc" | null;
  url?: string;
  imageUrl?: string | null;
  reason?: string;
}

export interface QuickCommerceDeepLink {
  siteId: "blinkit" | "zepto" | "instamart" | "bigbasket";
  siteName: string;
  url: string;
}

export interface DmartPincodeInfo {
  serviceable: boolean;
  storeId: string | null;
  area: string | null;
  pickupEnabled: boolean;
  homeDeliveryEnabled: boolean;
}

const BROWSER_HEADERS: Record<string, string> = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Accept: "text/html,application/json,*/*",
  "Accept-Language": "en-IN,en;q=0.9",
};

interface Candidate {
  title: string;
  pricePaise: number;
  mrpPaise: number | null;
  packLabel: string | null;
  qty: ParsedQuantity | null;
  url: string;
  imageUrl: string | null;
}

function rupeesToPaise(val: unknown): number | null {
  if (typeof val === "number" && Number.isFinite(val) && val > 0) {
    return Math.round(val * 100);
  }
  if (typeof val === "string") {
    const cleaned = val.replace(/[^0-9.]/g, "");
    const num = Number(cleaned);
    if (Number.isFinite(num) && num > 0) return Math.round(num * 100);
  }
  return null;
}

function buildTargetQty(item: GroceryQueryItem): ParsedQuantity | null {
  if (item.targetQtyValue && item.targetQtyUnit) {
    return parseQuantityFromText(`${item.targetQtyValue} ${item.targetQtyUnit}`);
  }
  return parseQuantityFromText(item.query);
}

function pickBestStoreOffer(
  storeId: StoreOfferResult["storeId"],
  item: GroceryQueryItem,
  candidates: Candidate[]
): StoreOfferResult {
  const targetQty = buildTargetQty(item);
  // Strip explicit weight tokens from query when scoring title words.
  const cleanQuery = item.query
    .replace(/\b\d+(?:\.\d+)?\s*(?:kgs?|gms?|grams?|g|ltrs?|litres?|l|ml|pcs?|pieces?)\b/gi, " ")
    .trim();

  let best: Candidate | null = null;
  let bestScore = -1;
  for (const cand of candidates) {
    const score = scoreGroceryCandidate(
      cleanQuery || item.query,
      cand.title,
      cand.qty,
      targetQty
    );
    if (score > bestScore) {
      bestScore = score;
      best = cand;
    }
  }

  if (!best) {
    return { storeId, status: "not_found" };
  }

  const unit = computeUnitPricePaise(best.pricePaise, best.qty);
  return {
    storeId,
    status: "found",
    title: best.title,
    pricePaise: best.pricePaise,
    mrpPaise: best.mrpPaise,
    packLabel: best.packLabel || best.qty?.rawLabel || null,
    baseQty: best.qty?.baseValue ?? null,
    baseUnit: best.qty?.baseUnit ?? null,
    unitPricePaise: unit?.unitPricePaise ?? null,
    rateUnit: unit?.rateUnit ?? null,
    url: best.url,
    imageUrl: best.imageUrl,
  };
}

async function resolveDmartPincode(pincode: string): Promise<DmartPincodeInfo> {
  try {
    const res = await fetch(
      `https://digital.dmart.in/api/v1/pincodes?pincode=${encodeURIComponent(pincode)}`,
      { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(7000) }
    );
    if (!res.ok) {
      return {
        serviceable: false,
        storeId: null,
        area: null,
        pickupEnabled: false,
        homeDeliveryEnabled: false,
      };
    }
    const data = (await res.json()) as {
      StorePincodeDetails?: Array<Record<string, string>>;
    };
    const list = data.StorePincodeDetails || [];
    const exact = list.filter((row) => String(row.Pincode || "").trim() === pincode);
    const chosen =
      exact.find((row) => row.isHDEnabled === "true") || exact[0] || null;
    if (!chosen?.StoreId) {
      return {
        serviceable: false,
        storeId: null,
        area: null,
        pickupEnabled: false,
        homeDeliveryEnabled: false,
      };
    }
    return {
      serviceable: true,
      storeId: String(chosen.StoreId),
      area: chosen.Area || chosen.Region || null,
      pickupEnabled: chosen.isPUPEnabled === "true",
      homeDeliveryEnabled: chosen.isHDEnabled === "true",
    };
  } catch {
    return {
      serviceable: false,
      storeId: null,
      area: null,
      pickupEnabled: false,
      homeDeliveryEnabled: false,
    };
  }
}

async function searchDmart(
  item: GroceryQueryItem,
  dmartInfo: DmartPincodeInfo
): Promise<StoreOfferResult> {
  if (!dmartInfo.serviceable || !dmartInfo.storeId) {
    return { storeId: "dmart", status: "not_serviceable" };
  }
  try {
    const res = await fetch(
      `https://digital.dmart.in/api/v3/search/${encodeURIComponent(item.query)}?page=1&size=6&storeId=${encodeURIComponent(dmartInfo.storeId)}`,
      {
        headers: { ...BROWSER_HEADERS, storeId: dmartInfo.storeId },
        signal: AbortSignal.timeout(7000),
      }
    );
    if (res.status === 403 || res.status === 429) {
      return { storeId: "dmart", status: "blocked", reason: `HTTP ${res.status}` };
    }
    if (!res.ok) return { storeId: "dmart", status: "not_found" };

    const body = (await res.json()) as {
      products?: Array<{
        name?: string;
        seo_token_ntk?: string;
        sKUs?: Array<{
          name?: string;
          buyable?: string;
          invStatus?: string;
          priceSALE?: string | number;
          priceMRP?: string | number;
          variantTextValue?: string;
          imageKey?: string;
        }>;
      }>;
    };

    const candidates: Candidate[] = [];
    for (const prod of body.products || []) {
      for (const sku of prod.sKUs || []) {
        if (sku.buyable !== "true" || sku.invStatus === "0") continue;
        const pricePaise = rupeesToPaise(sku.priceSALE);
        if (!pricePaise) continue;
        const title = (sku.name || prod.name || "").trim();
        if (!title) continue;
        const packLabel = sku.variantTextValue?.trim() || null;
        const qty =
          (packLabel && parseQuantityFromText(packLabel)) ||
          parseQuantityFromText(title);
        const slug = prod.seo_token_ntk ? `/product/${prod.seo_token_ntk}` : "/";
        const img = sku.imageKey
          ? `https://cdn.dmart.in/images/products/${sku.imageKey}_5_P.jpg`
          : null;
        candidates.push({
          title,
          pricePaise,
          mrpPaise: rupeesToPaise(sku.priceMRP),
          packLabel,
          qty,
          url: `https://www.dmart.in${slug}`,
          imageUrl: img,
        });
      }
    }
    return pickBestStoreOffer("dmart", item, candidates);
  } catch {
    return { storeId: "dmart", status: "not_found" };
  }
}

async function searchSpencers(item: GroceryQueryItem): Promise<StoreOfferResult> {
  try {
    const res = await fetch(
      `https://www.spencers.in/search?q=${encodeURIComponent(item.query)}`,
      { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(8000) }
    );
    if (res.status === 403 || res.status === 429) {
      return { storeId: "spencers", status: "blocked", reason: `HTTP ${res.status}` };
    }
    if (!res.ok) return { storeId: "spencers", status: "not_found" };

    const html = await res.text();
    const candidates: Candidate[] = [];
    const cardRegex =
      /<a[^>]+href="(\/product-detail\/[^"]+\?id=PRD[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
    let match: RegExpExecArray | null;
    while ((match = cardRegex.exec(html)) !== null && candidates.length < 10) {
      const href = match[1];
      const inner = match[2];
      const altMatch = inner.match(/alt="([^"]+)"/i);
      const textOnly = inner
        .replace(/<!--[\s\S]*?-->/g, " ")
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim();

      const priceMatch = textOnly.match(/₹\s*([0-9,]+(?:\.[0-9]+)?)/);
      const pricePaise = priceMatch ? rupeesToPaise(priceMatch[1]) : null;
      if (!pricePaise) continue;

      const title = (altMatch?.[1] || textOnly.split("₹")[0] || "").trim();
      if (title.length < 3) continue;

      const mrpMatch = textOnly.match(/₹\s*[0-9,]+(?:\.[0-9]+)?\s+₹\s*([0-9,]+(?:\.[0-9]+)?)/);
      const mrpPaise = mrpMatch ? rupeesToPaise(mrpMatch[1]) : null;
      const qty = parseQuantityFromText(textOnly) || parseQuantityFromText(title);
      const srcMatch =
        inner.match(/src="(https:\/\/[^"]+)"/i) ||
        inner.match(/srcSet="(https:\/\/[^\s,"]+)/i);

      candidates.push({
        title,
        pricePaise,
        mrpPaise,
        packLabel: qty?.rawLabel || null,
        qty,
        url: `https://www.spencers.in${href}`,
        imageUrl: srcMatch?.[1] || null,
      });
    }
    return pickBestStoreOffer("spencers", item, candidates);
  } catch {
    return { storeId: "spencers", status: "not_found" };
  }
}

async function searchJioMart(
  item: GroceryQueryItem,
  pincode: string
): Promise<StoreOfferResult> {
  const locationHeader = JSON.stringify({ pincode });
  const cookieHeader = `pincode=${pincode}; NMS_PINCODE=${pincode}`;
  const blockedCategories = new Set([
    "Beauty",
    "Personal Care",
    "Garden & Outdoor",
    "Home & Kitchen",
    "Fashion",
  ]);

  try {
    const apiRes = await fetch(
      `https://www.jiomart.com/service/application/catalog/v1.0/products/?q=${encodeURIComponent(item.query)}&page_size=24&pin_code=${encodeURIComponent(pincode)}`,
      {
        headers: {
          ...BROWSER_HEADERS,
          "x-location-detail": locationHeader,
          cookie: cookieHeader,
        },
        signal: AbortSignal.timeout(8000),
      }
    );

    if (apiRes.status === 403 || apiRes.status === 429) {
      return { storeId: "jiomart", status: "blocked", reason: `HTTP ${apiRes.status}` };
    }

    const candidates: Candidate[] = [];
    if (apiRes.ok) {
      const body = (await apiRes.json()) as {
        items?: Array<{
          name?: string;
          slug?: string;
          sellable?: boolean;
          price?: { effective?: { min?: number }; marked?: { min?: number } };
          attributes?: {
            "product-size"?: string;
            "l1-category"?: string[];
          };
          medias?: Array<{ url?: string }>;
        }>;
      };

      for (const entry of body.items || []) {
        if (entry.sellable === false) continue;
        const l1 = entry.attributes?.["l1-category"]?.[0] || "";
        if (blockedCategories.has(l1)) continue;
        const title = entry.name?.trim();
        const pricePaise = rupeesToPaise(entry.price?.effective?.min);
        if (!title || !pricePaise || !entry.slug) continue;

        const packLabel = entry.attributes?.["product-size"]?.trim() || null;
        const qty =
          (packLabel && parseQuantityFromText(packLabel)) ||
          parseQuantityFromText(title);
        candidates.push({
          title,
          pricePaise,
          mrpPaise: rupeesToPaise(entry.price?.marked?.min),
          packLabel,
          qty,
          url: `https://www.jiomart.com/p/groceries/${entry.slug}`,
          imageUrl: entry.medias?.[0]?.url || null,
        });
      }
    }

    if (candidates.length > 0) {
      const picked = pickBestStoreOffer("jiomart", item, candidates);
      if (picked.status === "found") return picked;
    }

    // Fallback to SSR HTML for core 1P staples embedded on search page.
    const res = await fetch(
      `https://www.jiomart.com/search/${encodeURIComponent(item.query)}`,
      {
        headers: { ...BROWSER_HEADERS, cookie: cookieHeader },
        signal: AbortSignal.timeout(8000),
      }
    );
    if (!res.ok) return { storeId: "jiomart", status: "not_found" };

    const html = await res.text();
    const ssrCandidates: Candidate[] = [];
    const blocks = html.split('"sellable":true');
    for (const block of blocks.slice(1, 20)) {
      const nameMatch = block.match(/"name":"([^"]{3,160})"/);
      const slugMatch = block.match(/"slug":"([^"]{3,180})"/);
      const effMatch = block.match(/"effective":\{"min":([0-9.]+)/);
      if (!nameMatch || !slugMatch || !effMatch) continue;

      const pricePaise = rupeesToPaise(effMatch[1]);
      if (!pricePaise) continue;
      const markedMatch = block.match(/"marked":\{"min":([0-9.]+)/);
      const sizeMatch = block.match(/"product-size":"([^"]+)"/);
      const mediaMatch = block.match(/"medias":\[\{"url":"([^"]+)"/);

      const title = nameMatch[1].replace(/\\u002F/g, "/").trim();
      const packLabel = sizeMatch?.[1]?.trim() || null;
      const qty =
        (packLabel && parseQuantityFromText(packLabel)) ||
        parseQuantityFromText(title);
      const imageUrl = mediaMatch ? mediaMatch[1].replace(/\\u002F/g, "/") : null;

      ssrCandidates.push({
        title,
        pricePaise,
        mrpPaise: markedMatch ? rupeesToPaise(markedMatch[1]) : null,
        packLabel,
        qty,
        url: `https://www.jiomart.com/p/groceries/${slugMatch[1]}`,
        imageUrl,
      });
    }
    return pickBestStoreOffer("jiomart", item, ssrCandidates);
  } catch {
    return { storeId: "jiomart", status: "not_found" };
  }
}

async function searchAmazonFallback(
  item: GroceryQueryItem
): Promise<StoreOfferResult> {
  try {
    const res = await fetch(
      `https://www.amazon.in/s?k=${encodeURIComponent(item.query)}`,
      { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(8000) }
    );
    const html = await res.text();
    const lower = html.toLowerCase();
    if (
      res.status === 403 ||
      res.status === 429 ||
      res.status === 503 ||
      lower.includes("validatecaptcha") ||
      lower.includes("robot check")
    ) {
      return {
        storeId: "amazon_in",
        status: "blocked",
        reason: `HTTP ${res.status}`,
      };
    }

    const candidates: Candidate[] = [];
    const chunks = html.split('data-asin="');
    for (const chunk of chunks.slice(1, 10)) {
      const asin = chunk.slice(0, 10);
      if (!/^[A-Z0-9]{10}$/.test(asin)) continue;
      const titleMatch = chunk.match(/<h2[^>]*>[\s\S]*?<span[^>]*>([^<]{4,180})<\/span>/i);
      const priceMatch = chunk.match(/a-price-whole">([0-9,]+)</i);
      if (!titleMatch || !priceMatch) continue;
      const pricePaise = rupeesToPaise(priceMatch[1]);
      if (!pricePaise) continue;

      const title = titleMatch[1].trim();
      const qty = parseQuantityFromText(title);
      const imgMatch = chunk.match(/<img[^>]+class="[^"]*s-image[^"]*"[^>]+src="([^"]+)"/i);

      candidates.push({
        title,
        pricePaise,
        mrpPaise: null,
        packLabel: qty?.rawLabel || null,
        qty,
        url: withAmazonAffiliateTag(`https://www.amazon.in/dp/${asin}`),
        imageUrl: imgMatch?.[1] || null,
      });
    }
    return pickBestStoreOffer("amazon_in", item, candidates);
  } catch {
    return { storeId: "amazon_in", status: "not_found" };
  }
}

function buildQuickLinks(query: string): QuickCommerceDeepLink[] {
  const q = encodeURIComponent(query);
  return [
    {
      siteId: "blinkit",
      siteName: "Blinkit",
      url: `https://blinkit.com/s/?q=${q}`,
    },
    {
      siteId: "zepto",
      siteName: "Zepto",
      url: `https://www.zeptonow.com/search?query=${q}`,
    },
    {
      siteId: "instamart",
      siteName: "Swiggy Instamart",
      url: `https://www.swiggy.com/instamart/search?custom_back=true&query=${q}`,
    },
    {
      siteId: "bigbasket",
      siteName: "BigBasket",
      url: `https://www.bigbasket.com/ps/?q=${q}`,
    },
  ];
}

export async function onRequestPost(context: {
  request: Request & { cf?: { colo?: string; country?: string } };
}): Promise<Response> {
  try {
    const body = (await context.request.json()) as {
      pincode?: string;
      dmartStoreId?: string | null;
      items?: GroceryQueryItem[];
    };

    const pincode = String(body.pincode || "").trim();
    if (!/^\d{6}$/.test(pincode)) {
      return new Response(
        JSON.stringify({ error: "Enter a valid 6-digit Indian pincode" }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    const items = Array.isArray(body.items) ? body.items.slice(0, 5) : [];
    if (items.length === 0) {
      return new Response(
        JSON.stringify({ error: "Add at least one grocery item" }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    const dmartInfo = body.dmartStoreId
      ? {
          serviceable: true,
          storeId: body.dmartStoreId,
          area: null,
          pickupEnabled: true,
          homeDeliveryEnabled: true,
        }
      : await resolveDmartPincode(pincode);

    const itemResults = await Promise.all(
      items.map(async (item) => {
        const cleanItem: GroceryQueryItem = {
          id: item.id,
          query: String(item.query || "").trim().slice(0, 80),
          targetQtyValue: item.targetQtyValue ?? null,
          targetQtyUnit: item.targetQtyUnit ?? null,
        };
        if (!cleanItem.query) {
          return {
            id: item.id,
            query: "",
            targetQty: null,
            offers: {} as Record<string, StoreOfferResult>,
            quickLinks: [] as QuickCommerceDeepLink[],
          };
        }

        const [dmart, spencers, jiomart] = await Promise.all([
          searchDmart(cleanItem, dmartInfo),
          searchSpencers(cleanItem),
          searchJioMart(cleanItem, pincode),
        ]);

        // Query Amazon.in Grocery fallback only if any primary store missed this item.
        const anyMissing =
          dmart.status !== "found" ||
          spencers.status !== "found" ||
          jiomart.status !== "found";
        const amazon_in = anyMissing
          ? await searchAmazonFallback(cleanItem)
          : ({ storeId: "amazon_in", status: "not_found" } as StoreOfferResult);

        return {
          id: cleanItem.id,
          query: cleanItem.query,
          targetQty: buildTargetQty(cleanItem),
          offers: { dmart, spencers, jiomart, amazon_in },
          quickLinks: buildQuickLinks(cleanItem.query),
        };
      })
    );

    const cf = context.request.cf || {};
    return new Response(
      JSON.stringify({
        pincode,
        edgeColo: cf.colo || "edge",
        dmartInfo,
        items: itemResults,
      }),
      {
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: `Grocery compare failed: ${String(err)}` }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
}
