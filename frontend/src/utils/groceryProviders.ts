import type {
  DmartPincodeInfo,
  GroceryStoreId,
  GroceryStoreOffer,
  GrocerySuggestion,
  QuickCommerceLink,
} from "../types/grocery";
import { withAmazonAffiliateTag } from "./affiliate.ts";
import {
  computeUnitPricePaise,
  parseQuantityFromText,
  scoreGroceryCandidate,
  STORE_FEE_POLICIES,
  type BaseUnit,
  type ParsedQuantity,
} from "./groceryMath.ts";

export interface GroceryQueryItem {
  id: string;
  query: string;
  targetQtyValue?: number | null;
  targetQtyUnit?: BaseUnit | null;
}

export interface GroceryCandidate {
  title: string;
  pricePaise: number;
  mrpPaise: number | null;
  packLabel: string | null;
  qty: ParsedQuantity | null;
  url: string;
  imageUrl: string | null;
}

interface ProviderSearchResult {
  storeId: GroceryStoreId;
  status: "ok" | "not_serviceable" | "blocked" | "error";
  reason?: string;
  candidates: GroceryCandidate[];
}

const BROWSER_HEADERS: Record<string, string> = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Accept: "text/html,application/json,*/*",
  "Accept-Language": "en-IN,en;q=0.9",
};

const WEIGHT_SUFFIX_RE =
  /(?:\s*[:\-–|]\s*|\s*\(\s*|\s+)\d+(?:\.\d+)?\s*(?:kgs?|gms?|grams?|g|ltrs?|litres?|liters?|l|ml|pcs?|pieces?)\s*\)?$/i;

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

/** Strips trailing pack-weight labels so selected items still match across other stores. */
export function cleanSuggestedQuery(title: string): string {
  const trimmed = title.replace(WEIGHT_SUFFIX_RE, "").replace(/[:|\-–\s]+$/, "").trim();
  return trimmed.length >= 2 ? trimmed.slice(0, 80) : title.trim().slice(0, 80);
}

/** Extracts target quantity either from explicit form inputs or embedded query text. */
export function buildTargetQty(item: GroceryQueryItem): ParsedQuantity | null {
  if (item.targetQtyValue && item.targetQtyUnit) {
    return parseQuantityFromText(`${item.targetQtyValue} ${item.targetQtyUnit}`);
  }
  return parseQuantityFromText(item.query);
}

/** Resolves a 6-digit Indian pincode into a DMart Ready store id and delivery capabilities. */
export async function resolveDmartPincode(pincode: string): Promise<DmartPincodeInfo> {
  try {
    const res = await fetch(
      `https://digital.dmart.in/api/v1/pincodes?pincode=${encodeURIComponent(pincode)}`,
      { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(6500) }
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
    const chosen = exact.find((row) => row.isHDEnabled === "true") || exact[0] || null;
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

async function fetchDmartCandidates(
  query: string,
  dmartInfo: DmartPincodeInfo,
  timeoutMs = 7000
): Promise<ProviderSearchResult> {
  if (!dmartInfo.serviceable || !dmartInfo.storeId) {
    return { storeId: "dmart", status: "not_serviceable", candidates: [] };
  }
  try {
    const res = await fetch(
      `https://digital.dmart.in/api/v3/search/${encodeURIComponent(query)}?page=1&size=8&storeId=${encodeURIComponent(dmartInfo.storeId)}`,
      {
        headers: { ...BROWSER_HEADERS, storeId: dmartInfo.storeId },
        signal: AbortSignal.timeout(timeoutMs),
      }
    );
    if (res.status === 403 || res.status === 429) {
      return { storeId: "dmart", status: "blocked", reason: `HTTP ${res.status}`, candidates: [] };
    }
    if (!res.ok) return { storeId: "dmart", status: "ok", candidates: [] };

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

    const candidates: GroceryCandidate[] = [];
    for (const prod of body.products || []) {
      for (const sku of prod.sKUs || []) {
        if (sku.buyable !== "true" || sku.invStatus === "0") continue;
        const pricePaise = rupeesToPaise(sku.priceSALE);
        if (!pricePaise) continue;
        const title = (sku.name || prod.name || "").trim();
        if (!title) continue;
        const packLabel = sku.variantTextValue?.trim() || null;
        const qty =
          (packLabel && parseQuantityFromText(packLabel)) || parseQuantityFromText(title);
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
    return { storeId: "dmart", status: "ok", candidates };
  } catch {
    return { storeId: "dmart", status: "error", candidates: [] };
  }
}

async function fetchSpencersCandidates(
  query: string,
  timeoutMs = 7500
): Promise<ProviderSearchResult> {
  try {
    const res = await fetch(
      `https://www.spencers.in/search?q=${encodeURIComponent(query)}`,
      { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(timeoutMs) }
    );
    if (res.status === 403 || res.status === 429) {
      return {
        storeId: "spencers",
        status: "blocked",
        reason: `HTTP ${res.status}`,
        candidates: [],
      };
    }
    if (!res.ok) return { storeId: "spencers", status: "ok", candidates: [] };

    const html = await res.text();
    const candidates: GroceryCandidate[] = [];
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
    return { storeId: "spencers", status: "ok", candidates };
  } catch {
    return { storeId: "spencers", status: "error", candidates: [] };
  }
}

async function fetchJioMartCandidates(
  query: string,
  pincode: string,
  timeoutMs = 7500
): Promise<ProviderSearchResult> {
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
      `https://www.jiomart.com/service/application/catalog/v1.0/products/?q=${encodeURIComponent(query)}&page_size=20&pin_code=${encodeURIComponent(pincode)}`,
      {
        headers: {
          ...BROWSER_HEADERS,
          "x-location-detail": locationHeader,
          cookie: cookieHeader,
        },
        signal: AbortSignal.timeout(timeoutMs),
      }
    );

    if (apiRes.status === 403 || apiRes.status === 429) {
      return { storeId: "jiomart", status: "blocked", reason: `HTTP ${apiRes.status}`, candidates: [] };
    }

    const candidates: GroceryCandidate[] = [];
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
          (packLabel && parseQuantityFromText(packLabel)) || parseQuantityFromText(title);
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
      return { storeId: "jiomart", status: "ok", candidates };
    }

    // Fallback to SSR HTML for core 1P staples embedded on JioMart search pages.
    const res = await fetch(`https://www.jiomart.com/search/${encodeURIComponent(query)}`, {
      headers: { ...BROWSER_HEADERS, cookie: cookieHeader },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return { storeId: "jiomart", status: "ok", candidates: [] };

    const html = await res.text();
    const ssrCandidates: GroceryCandidate[] = [];
    const blocks = html.split('"sellable":true');
    for (const block of blocks.slice(1, 18)) {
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
        (packLabel && parseQuantityFromText(packLabel)) || parseQuantityFromText(title);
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
    return { storeId: "jiomart", status: "ok", candidates: ssrCandidates };
  } catch {
    return { storeId: "jiomart", status: "error", candidates: [] };
  }
}

async function fetchAmazonCandidates(
  query: string,
  timeoutMs = 7500
): Promise<ProviderSearchResult> {
  try {
    const res = await fetch(`https://www.amazon.in/s?k=${encodeURIComponent(query)}`, {
      headers: BROWSER_HEADERS,
      signal: AbortSignal.timeout(timeoutMs),
    });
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
        candidates: [],
      };
    }

    const candidates: GroceryCandidate[] = [];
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
    return { storeId: "amazon_in", status: "ok", candidates };
  } catch {
    return { storeId: "amazon_in", status: "error", candidates: [] };
  }
}

function stripQtyTokens(query: string): string {
  return (
    query
      .replace(/\b\d+(?:\.\d+)?\s*(?:kgs?|gms?|grams?|g|ltrs?|litres?|l|ml|pcs?|pieces?)\b/gi, " ")
      .replace(/\s+/g, " ")
      .trim() || query
  );
}

function pickBestStoreOffer(
  item: GroceryQueryItem,
  provider: ProviderSearchResult
): GroceryStoreOffer {
  if (provider.status === "not_serviceable") {
    return { storeId: provider.storeId, status: "not_serviceable" };
  }
  if (provider.status === "blocked") {
    return { storeId: provider.storeId, status: "blocked", reason: provider.reason };
  }

  const targetQty = buildTargetQty(item);
  const cleanQuery = stripQtyTokens(item.query);

  let best: GroceryCandidate | null = null;
  let bestScore = -1;
  for (const cand of provider.candidates) {
    const score = scoreGroceryCandidate(cleanQuery, cand.title, cand.qty, targetQty);
    if (score > bestScore) {
      bestScore = score;
      best = cand;
    }
  }

  if (!best) {
    return { storeId: provider.storeId, status: "not_found" };
  }

  const unit = computeUnitPricePaise(best.pricePaise, best.qty);
  return {
    storeId: provider.storeId,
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

/** Builds direct quick-commerce search links for platforms requiring login/app. */
export function buildQuickLinks(query: string): QuickCommerceLink[] {
  const q = encodeURIComponent(query);
  return [
    { siteId: "blinkit", siteName: "Blinkit", url: `https://blinkit.com/s/?q=${q}` },
    { siteId: "zepto", siteName: "Zepto", url: `https://www.zeptonow.com/search?query=${q}` },
    {
      siteId: "instamart",
      siteName: "Swiggy Instamart",
      url: `https://www.swiggy.com/instamart/search?custom_back=true&query=${q}`,
    },
    { siteId: "bigbasket", siteName: "BigBasket", url: `https://www.bigbasket.com/ps/?q=${q}` },
  ];
}

/** Compares a single basket line item across DMart, Spencer's, JioMart, and Amazon fallback. */
export async function compareBasketItem(
  item: GroceryQueryItem,
  pincode: string,
  dmartInfo: DmartPincodeInfo
): Promise<Record<GroceryStoreId, GroceryStoreOffer>> {
  const [dmartRes, spencersRes, jioRes] = await Promise.all([
    fetchDmartCandidates(item.query, dmartInfo),
    fetchSpencersCandidates(item.query),
    fetchJioMartCandidates(item.query, pincode),
  ]);

  const dmart = pickBestStoreOffer(item, dmartRes);
  const spencers = pickBestStoreOffer(item, spencersRes);
  const jiomart = pickBestStoreOffer(item, jioRes);

  // Query Amazon.in Grocery fallback only if any primary store missed this item.
  const anyMissing =
    dmart.status !== "found" || spencers.status !== "found" || jiomart.status !== "found";
  const amazon_in = anyMissing
    ? pickBestStoreOffer(item, await fetchAmazonCandidates(item.query))
    : ({ storeId: "amazon_in", status: "not_found" } as GroceryStoreOffer);

  return { dmart, spencers, jiomart, amazon_in };
}

/** Searches live grocery product candidates for the debounced add-item autocomplete. */
export async function searchLiveGrocerySuggestions(
  query: string,
  pincode: string,
  dmartInfo: DmartPincodeInfo,
  limit = 10
): Promise<GrocerySuggestion[]> {
  const [dmartRes, jioRes, spencersRes] = await Promise.all([
    fetchDmartCandidates(query, dmartInfo, 5000),
    fetchJioMartCandidates(query, pincode, 5500),
    fetchSpencersCandidates(query, 5500),
  ]);

  const primaryResults = [dmartRes, jioRes, spencersRes];
  const primaryCandidateCount = primaryResults.reduce(
    (sum, r) => sum + r.candidates.length,
    0
  );
  if (primaryCandidateCount < 3) {
    primaryResults.push(await fetchAmazonCandidates(query, 5500));
  }

  const cleanQuery = stripQtyTokens(query);
  const scored: Array<{ score: number; suggestion: GrocerySuggestion }> = [];
  const seenKeys = new Set<string>();

  for (const res of primaryResults) {
    for (const cand of res.candidates) {
      const score = scoreGroceryCandidate(cleanQuery, cand.title, cand.qty, null);
      if (score < 0) continue;

      const dedupeKey = `${res.storeId}:${cand.title.toLowerCase()}:${cand.packLabel || ""}`;
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);

      const unit = computeUnitPricePaise(cand.pricePaise, cand.qty);
      scored.push({
        score,
        suggestion: {
          id: `${res.storeId}-${seenKeys.size}`,
          storeId: res.storeId,
          storeName: STORE_FEE_POLICIES[res.storeId].name,
          title: cand.title,
          cleanQuery: cleanSuggestedQuery(cand.title),
          pricePaise: cand.pricePaise,
          packLabel: cand.packLabel || cand.qty?.rawLabel || null,
          baseQty: cand.qty?.baseValue ?? null,
          baseUnit: cand.qty?.baseUnit ?? null,
          unitPricePaise: unit?.unitPricePaise ?? null,
          rateUnit: unit?.rateUnit ?? null,
          url: cand.url,
          imageUrl: cand.imageUrl,
        },
      });
    }
  }

  scored.sort(
    (a, b) =>
      b.score - a.score || a.suggestion.pricePaise - b.suggestion.pricePaise
  );
  return scored.slice(0, limit).map((entry) => entry.suggestion);
}
