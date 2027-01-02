import {
  computePerKgOrLiterRate,
  parseQuantityFromText,
  type ParsedQuantity,
} from "../../../src/utils/groceryMath";
import { withAmazonAffiliateTag } from "../../../src/utils/affiliate";

type OfferStatus =
  | {
      site_id: string;
      site_name: string;
      status: "found";
      title: string;
      price_paise: number;
      url: string;
      image_url: string | null;
      in_stock: boolean;
      quantity_label?: string;
      unit_value?: number;
      unit_kind?: "g" | "ml";
      rate_per_unit_paise?: number;
      rate_unit_label?: "kg" | "L";
    }
  | {
      site_id: string;
      site_name: string;
      status: "blocked";
      reason: string;
      search_url: string;
    }
  | {
      site_id: string;
      site_name: string;
      status: "no_match";
      search_url: string;
    };

interface Candidate {
  title: string;
  pricePaise: number;
  url: string;
  imageUrl: string | null;
  inStock: boolean;
  extraMatchText?: string;
}

interface StoreSearchPool {
  siteId: string;
  siteName: string;
  searchUrl: string;
  blockedReason?: string;
  candidates: Candidate[];
}

interface ScoredCandidate {
  cand: Candidate;
  score: number;
  qty: ParsedQuantity | null;
}

const HEADERS: Record<string, string> = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Accept: "text/html,application/json,*/*",
  "Accept-Language": "en-IN,en;q=0.9",
};

const STOPWORDS = new Set([
  "buy", "online", "india", "for", "with", "and", "the", "best", "active",
  "noise", "cancelling", "wireless", "bluetooth", "over", "ear", "vegetarian",
  "pack", "new", "original", "price", "in", "of", "on", "to", "from", "at",
  "by", "or",
]);

function expandShorthand(raw: string): string {
  const lower = raw.toLowerCase();
  const isNutrition = [
    "whey", "protein", "creatine", "bcaa", "eaa", "casein", "isolate", "gold",
    "standard", "gainer", "amino", "glutamine",
  ].some((kw) => lower.includes(kw));

  return raw
    .split(/\s+/)
    .flatMap((tok) => {
      const bare = tok.replace(/[^a-zA-Z0-9]/g, "");
      if (bare === "ON" || (bare.toLowerCase() === "on" && isNutrition)) {
        return ["Optimum", "Nutrition"];
      }
      return [tok];
    })
    .join(" ");
}

function buildQuery(raw: string): string {
  const expanded = expandShorthand(raw);
  const tokens = expanded
    .replace(/[^a-zA-Z0-9.\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => w && !STOPWORDS.has(w.toLowerCase()));
  return (tokens.length > 0 ? tokens : expanded.split(/\s+/)).slice(0, 7).join(" ");
}

function tokenize(text: string): Set<string> {
  const out = new Set<string>();
  for (const w of text.toLowerCase().split(/[^a-z0-9]+/)) {
    if (w.length >= 2 && !STOPWORDS.has(w)) out.add(w);
  }
  return out;
}

function parsePricePaise(val: unknown): number | null {
  if (typeof val === "number" && Number.isFinite(val) && val > 0) {
    return Math.round(val * 100);
  }
  if (typeof val === "string") {
    const cleaned = val.replace(/[^0-9.]/g, "");
    const n = Number(cleaned);
    if (Number.isFinite(n) && n > 0) return Math.round(n * 100);
  }
  return null;
}

function unitsCompatible(a: ParsedQuantity | null, b: ParsedQuantity | null): boolean {
  if (!a || !b) return true;
  if (a.baseUnit !== b.baseUnit) return false;
  const hi = Math.max(a.baseValue, b.baseValue);
  const lo = Math.min(a.baseValue, b.baseValue);
  return (hi - lo) / hi <= 0.10;
}

const BRAND_TOKENS = new Set([
  "optimum", "muscleblaze", "myprotein", "isopure", "dymatize", "asitis", "nakpro",
  "avvatar", "apple", "samsung", "sony", "oneplus", "philips", "bajaj", "prestige",
  "nike", "adidas", "puma", "jbl", "bose", "sennheiser", "dell", "hp", "lenovo", "asus",
]);

function qualifyCandidates(query: string, candidates: Candidate[]): ScoredCandidate[] {
  const expanded = expandShorthand(query);
  const targetTokens = tokenize(expanded);
  const rawLen = targetTokens.size;
  if (rawLen === 0) return [];
  const requiredBrands = Array.from(targetTokens).filter((t) => BRAND_TOKENS.has(t));
  const targetUnit = parseQuantityFromText(expanded);

  const queryLower = expanded.toLowerCase();
  const wantsSachet = queryLower.includes("sachet") || queryLower.includes("sample");
  const wantsCombo =
    queryLower.includes("combo") ||
    queryLower.includes("creatine") ||
    queryLower.includes("shaker");

  const out: ScoredCandidate[] = [];
  for (const cand of candidates) {
    if (cand.pricePaise <= 0) continue;
    const combined = `${cand.title} ${cand.extraMatchText || ""}`;
    if (!wantsSachet && /\bsachets?\b|\bsamples?\b|\bshakers?\b/i.test(combined)) {
      continue;
    }
    const cTokens = tokenize(combined);
    if (!requiredBrands.every((b) => cTokens.has(b))) {
      continue;
    }
    let overlap = 0;
    for (const t of targetTokens) {
      if (cTokens.has(t)) overlap += 1;
    }
    const minReq = rawLen <= 1 ? 1 : rawLen <= 3 ? 2 : 3;
    if (overlap < minReq) continue;

    const cUnit = parseQuantityFromText(combined);
    if (targetUnit && cUnit && !unitsCompatible(targetUnit, cUnit)) {
      continue;
    }
    if (targetUnit && targetUnit.baseValue >= 500 && !cUnit) {
      continue;
    }

    let score = overlap * 20;
    const cLower = combined.toLowerCase();
    if (
      !wantsCombo &&
      (cLower.includes("combo") ||
        cLower.includes("with micronised creatine") ||
        cLower.includes("with creatine") ||
        cLower.includes("with bcaa"))
    ) {
      score -= 35;
    }
    if (targetUnit && cUnit) score += 45;
    if (cand.inStock) score += 5;

    out.push({ cand, score, qty: cUnit });
  }
  return out;
}

/** Find a common pack size shared by >= 2 stores when user didn't type a weight. */
function findCommonAnchorUnit(pools: Array<{ siteId: string; scored: ScoredCandidate[] }>): ParsedQuantity | null {
  const candidates: Array<{ siteId: string; qty: ParsedQuantity }> = [];
  for (const p of pools) {
    for (const sc of p.scored) {
      if (sc.qty && sc.qty.baseUnit !== "pcs" && sc.qty.baseValue >= 200) {
        candidates.push({ siteId: p.siteId, qty: sc.qty });
      }
    }
  }
  if (candidates.length === 0) return null;

  let bestBucket: { storeCount: number; standardScore: number; qty: ParsedQuantity } | null = null;
  for (const anchor of candidates) {
    const stores = new Set<string>();
    for (const other of candidates) {
      if (unitsCompatible(anchor.qty, other.qty)) {
        stores.add(other.siteId);
      }
    }
    if (stores.size < 2) continue;
    // Prefer popular ~900g-2500g (2lb/1kg/5lb) packs when store coverage ties.
    const standardScore =
      anchor.qty.baseValue >= 800 && anchor.qty.baseValue <= 2500
        ? 2
        : anchor.qty.baseValue >= 400
          ? 1
          : 0;
    if (
      !bestBucket ||
      stores.size > bestBucket.storeCount ||
      (stores.size === bestBucket.storeCount && standardScore > bestBucket.standardScore)
    ) {
      bestBucket = { storeCount: stores.size, standardScore, qty: anchor.qty };
    }
  }
  return bestBucket?.qty || null;
}

function finalizePoolOffer(
  pool: StoreSearchPool,
  scored: ScoredCandidate[],
  anchorUnit: ParsedQuantity | null
): OfferStatus {
  if (pool.blockedReason) {
    return {
      site_id: pool.siteId,
      site_name: pool.siteName,
      status: "blocked",
      reason: pool.blockedReason,
      search_url: pool.searchUrl,
    };
  }

  let eligible = scored;
  if (anchorUnit) {
    eligible = scored.filter((s) => s.qty !== null && unitsCompatible(anchorUnit, s.qty));
  }

  let best: { score: number; item: ScoredCandidate } | null = null;
  for (const item of eligible) {
    const sizePenalty =
      anchorUnit && item.qty
        ? Math.round(Math.abs(anchorUnit.baseValue - item.qty.baseValue) / 50)
        : 0;
    const effectiveScore = item.score - sizePenalty;
    if (
      !best ||
      effectiveScore > best.score ||
      (effectiveScore === best.score && item.cand.pricePaise < best.item.cand.pricePaise)
    ) {
      best = { score: effectiveScore, item };
    }
  }
  const picked = best?.item ?? null;

  if (!picked) {
    return {
      site_id: pool.siteId,
      site_name: pool.siteName,
      status: "no_match",
      search_url: pool.searchUrl,
    };
  }

  const rate = computePerKgOrLiterRate(picked.cand.pricePaise, picked.qty);
  return {
    site_id: pool.siteId,
    site_name: pool.siteName,
    status: "found",
    title: picked.cand.title,
    price_paise: picked.cand.pricePaise,
    url: picked.cand.url,
    image_url: picked.cand.imageUrl,
    in_stock: picked.cand.inStock,
    quantity_label: rate?.quantityLabel,
    unit_value: rate?.unitValue,
    unit_kind: rate?.unitKind,
    rate_per_unit_paise: rate?.ratePerUnitPaise,
    rate_unit_label: rate?.rateUnitLabel,
  };
}

function extractNextData(html: string): Record<string, unknown> | null {
  const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) return null;
  try {
    return JSON.parse(m[1]) as Record<string, unknown>;
  } catch {
    return null;
  }
}

async function fetchAmazon(rawQuery: string): Promise<StoreSearchPool> {
  const q = buildQuery(rawQuery);
  const searchUrl = withAmazonAffiliateTag(
    `https://www.amazon.in/s?k=${encodeURIComponent(q)}`
  );
  try {
    const res = await fetch(searchUrl, { headers: HEADERS, signal: AbortSignal.timeout(7000) });
    const html = await res.text();
    const lower = html.toLowerCase();
    if (res.status === 403 || res.status === 429 || res.status === 503 || lower.includes("validatecaptcha")) {
      return { siteId: "amazon_in", siteName: "Amazon.in", searchUrl, blockedReason: `HTTP ${res.status}`, candidates: [] };
    }
    const candidates: Candidate[] = [];
    for (const chunk of html.split('data-asin="').slice(1, 12)) {
      const asin = chunk.slice(0, 10);
      if (!/^[A-Z0-9]{10}$/.test(asin)) continue;
      const titleM = chunk.match(/<h2[^>]*>[\s\S]*?<span[^>]*>([^<]{4,180})<\/span>/i);
      const priceM = chunk.match(/a-price-whole">([0-9,]+)</i);
      if (!titleM || !priceM) continue;
      const pricePaise = parsePricePaise(priceM[1]);
      if (!pricePaise) continue;
      const imgM = chunk.match(/class="[^"]*s-image[^"]*"[^>]+src="([^"]+)"/i);
      candidates.push({
        title: titleM[1].trim(),
        pricePaise,
        url: withAmazonAffiliateTag(`https://www.amazon.in/dp/${asin}`),
        imageUrl: imgM?.[1] || null,
        inStock: true,
      });
    }
    return { siteId: "amazon_in", siteName: "Amazon.in", searchUrl, candidates };
  } catch {
    return { siteId: "amazon_in", siteName: "Amazon.in", searchUrl, candidates: [] };
  }
}

async function fetchFlipkart(rawQuery: string): Promise<StoreSearchPool> {
  const q = buildQuery(rawQuery);
  const searchUrl = `https://www.flipkart.com/search?q=${encodeURIComponent(q)}`;
  try {
    const res = await fetch(searchUrl, { headers: HEADERS, signal: AbortSignal.timeout(7000) });
    const html = await res.text();
    const lower = html.toLowerCase();
    if (res.status === 403 || res.status === 429 || res.status === 503 || (html.includes("E002") && lower.includes("something went wrong"))) {
      return { siteId: "flipkart", siteName: "Flipkart", searchUrl, blockedReason: `HTTP ${res.status}`, candidates: [] };
    }
    const candidates: Candidate[] = [];
    for (const chunk of html.split('data-id="').slice(1, 16)) {
      const linkM = chunk.match(/href="([^"]*\/p\/itm[^"]*)"/i);
      if (!linkM) continue;
      const titleM =
        chunk.match(/title="([^"]{4,180})"/i) ||
        chunk.match(/alt="([^"]{4,180})"/i);
      const priceM = chunk.match(/₹\s*([0-9,]+)/);
      if (!titleM || !priceM) continue;
      const pricePaise = parsePricePaise(priceM[1]);
      if (!pricePaise) continue;
      const cardText = chunk.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      // Preserve ?pid= because Flipkart loads the default tiny variant when pid is stripped.
      const cleanHref = linkM[1].replace(/&amp;/g, "&");
      const cleanPath = cleanHref.split("?")[0];
      const pidMatch = cleanHref.match(/[?&]pid=([A-Z0-9]+)/i);
      const pidSuffix = pidMatch ? `?pid=${pidMatch[1]}` : "";
      const fullUrl = cleanPath.startsWith("http")
        ? `${cleanPath}${pidSuffix}`
        : `https://www.flipkart.com${cleanPath}${pidSuffix}`;
      candidates.push({
        title: titleM[1].trim(),
        pricePaise,
        url: fullUrl,
        imageUrl: null,
        inStock: true,
        extraMatchText: cardText,
      });
    }
    return { siteId: "flipkart", siteName: "Flipkart", searchUrl, candidates };
  } catch {
    return { siteId: "flipkart", siteName: "Flipkart", searchUrl, candidates: [] };
  }
}

async function fetchHealthKart(rawQuery: string): Promise<StoreSearchPool> {
  const q = buildQuery(rawQuery);
  const searchUrl = `https://www.healthkart.com/search?txtQ=${encodeURIComponent(q)}`;
  try {
    const res = await fetch(searchUrl, { headers: HEADERS, signal: AbortSignal.timeout(7000) });
    const html = await res.text();
    if (res.status === 403 || res.status === 429 || res.status === 503 || html.toLowerCase().includes("cf-challenge")) {
      return { siteId: "healthkart", siteName: "HealthKart", searchUrl, blockedReason: `HTTP ${res.status}`, candidates: [] };
    }
    const next = extractNextData(html) as {
      props?: { pageProps?: { catL2ResultsSSRData?: { _loadVariant?: Array<Array<Record<string, unknown>>> } } };
    } | null;
    const outer = next?.props?.pageProps?.catL2ResultsSSRData?._loadVariant || [];
    const candidates: Candidate[] = [];
    for (const grp of outer) {
      if (!Array.isArray(grp)) continue;
      for (const item of grp) {
        const title = typeof item.nm === "string" ? item.nm.trim() : "";
        const pricePaise = parsePricePaise(item.offerPrice);
        const rel = typeof item.url === "string" ? item.url : "";
        if (!title || !pricePaise || !rel) continue;
        candidates.push({
          title,
          pricePaise,
          url: rel.startsWith("http") ? rel : `https://www.healthkart.com${rel}`,
          imageUrl: typeof item.img === "string" ? item.img : null,
          inStock: !item.oos,
        });
      }
    }
    return { siteId: "healthkart", siteName: "HealthKart", searchUrl, candidates };
  } catch {
    return { siteId: "healthkart", siteName: "HealthKart", searchUrl, candidates: [] };
  }
}

async function fetchNutrabay(rawQuery: string): Promise<StoreSearchPool> {
  const q = buildQuery(rawQuery);
  const searchUrl = `https://nutrabay.com/search/?q=${encodeURIComponent(q)}`;
  try {
    const res = await fetch(searchUrl, { headers: HEADERS, signal: AbortSignal.timeout(7000) });
    const html = await res.text();
    if (res.status === 403 || res.status === 429 || res.status === 503) {
      return { siteId: "nutrabay", siteName: "Nutrabay", searchUrl, blockedReason: `HTTP ${res.status}`, candidates: [] };
    }
    const next = extractNextData(html) as {
      props?: { pageProps?: { initialState?: { searchPage?: { ProductSearchListing?: { data?: { results?: Array<Record<string, unknown>> } } } } } };
    } | null;
    const results = next?.props?.pageProps?.initialState?.searchPage?.ProductSearchListing?.data?.results || [];
    const candidates: Candidate[] = [];
    for (const item of results) {
      const title = typeof item.name === "string" ? item.name.trim() : "";
      const pricePaise = parsePricePaise(item.discounted_price ?? item.price);
      if (!title || !pricePaise || !item.slug || !item.pid || !item.vid) continue;
      candidates.push({
        title,
        pricePaise,
        url: `https://nutrabay.com/product/${item.slug}/?pId=${item.pid}&vId=${item.vid}`,
        imageUrl: typeof item.thumbnail_image === "string" ? item.thumbnail_image : null,
        inStock: item.stock_status !== false,
        extraMatchText: typeof item.variant_slug === "string" ? item.variant_slug : "",
      });
    }
    return { siteId: "nutrabay", siteName: "Nutrabay", searchUrl, candidates };
  } catch {
    return { siteId: "nutrabay", siteName: "Nutrabay", searchUrl, candidates: [] };
  }
}

async function fetchCroma(rawQuery: string): Promise<StoreSearchPool> {
  const q = buildQuery(rawQuery);
  const searchUrl = `https://www.croma.com/searchB?q=${encodeURIComponent(q)}`;
  const apiUrl = `https://api.croma.com/searchservices/v1/search?currentPage=0&query=${encodeURIComponent(q)}%3Arelevance&fields=FULL&channel=WEB&channelCode=400049`;
  try {
    const res = await fetch(apiUrl, {
      headers: { ...HEADERS, Origin: "https://www.croma.com", Referer: "https://www.croma.com/" },
      signal: AbortSignal.timeout(7000),
    });
    if (res.status === 403 || res.status === 429 || res.status === 503) {
      return { siteId: "croma", siteName: "Croma", searchUrl, blockedReason: `HTTP ${res.status}`, candidates: [] };
    }
    const body = (await res.json()) as { products?: Array<{ name?: string; url?: string; plpImage?: string; price?: { value?: number } }> };
    const candidates: Candidate[] = [];
    for (const p of body.products || []) {
      const title = p.name?.trim() || "";
      const pricePaise = parsePricePaise(p.price?.value);
      if (!title || !pricePaise || !p.url) continue;
      candidates.push({
        title,
        pricePaise,
        url: p.url.startsWith("http") ? p.url : `https://www.croma.com${p.url}`,
        imageUrl: p.plpImage || null,
        inStock: true,
      });
    }
    return { siteId: "croma", siteName: "Croma", searchUrl, candidates };
  } catch {
    return { siteId: "croma", siteName: "Croma", searchUrl, candidates: [] };
  }
}

function isAutomotiveQuery(query: string): boolean {
  const lower = query.toLowerCase();
  const autoWords = [
    "car", "cars", "suv", "sedan", "hatchback", "motorcycle", "scooter",
    "ktm", "duke", "nexon", "creta", "thar", "swift", "royal enfield",
  ];
  return autoWords.some((w) => new RegExp(`\\b${w}\\b`, "i").test(lower));
}

export async function onRequestPost(context: { request: Request }): Promise<Response> {
  try {
    const body = (await context.request.json()) as { query?: string; excludeSite?: string };
    const query = String(body.query || "").trim();
    if (query.length < 2) {
      return new Response(JSON.stringify({ error: "Query too short" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (isAutomotiveQuery(query)) {
      return new Response(JSON.stringify({ query, offers: [] }), {
        headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
      });
    }

    const exclude = String(body.excludeSite || "").toLowerCase();
    const tasks: Array<Promise<StoreSearchPool>> = [];
    if (exclude !== "amazon_in") tasks.push(fetchAmazon(query));
    if (exclude !== "flipkart") tasks.push(fetchFlipkart(query));
    if (exclude !== "healthkart") tasks.push(fetchHealthKart(query));
    if (exclude !== "nutrabay") tasks.push(fetchNutrabay(query));
    if (exclude !== "croma") tasks.push(fetchCroma(query));

    const pools = await Promise.all(tasks);
    const qualified = pools.map((pool) => ({
      pool,
      scored: qualifyCandidates(query, pool.candidates),
    }));

    const explicitTargetUnit = parseQuantityFromText(expandShorthand(query));
    const anchorUnit =
      explicitTargetUnit ||
      findCommonAnchorUnit(qualified.map((q) => ({ siteId: q.pool.siteId, scored: q.scored })));

    const offers = qualified.map(({ pool, scored }) =>
      finalizePoolOffer(pool, scored, anchorUnit)
    );

    offers.sort((a, b) => {
      if (a.status === "found" && b.status === "found") return a.price_paise - b.price_paise;
      if (a.status === "found") return -1;
      if (b.status === "found") return 1;
      return 0;
    });

    return new Response(JSON.stringify({ query, offers }), {
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
