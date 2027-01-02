import { parseQuantityFromText, type ParsedQuantity } from "../../../src/utils/groceryMath";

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
  return (hi - lo) / hi <= 0.25;
}

function pickBest(query: string, candidates: Candidate[]): Candidate | null {
  const expanded = expandShorthand(query);
  const targetTokens = tokenize(expanded);
  const rawLen = targetTokens.size;
  if (rawLen === 0) return null;
  const targetUnit = parseQuantityFromText(expanded);

  const queryLower = query.toLowerCase();
  const wantsSachet = queryLower.includes("sachet") || queryLower.includes("sample");

  let best: { score: number; cand: Candidate } | null = null;
  for (const cand of candidates) {
    if (cand.pricePaise <= 0) continue;
    const combined = `${cand.title} ${cand.extraMatchText || ""}`;
    if (!wantsSachet && /\bsachets?\b|\bsamples?\b/i.test(combined)) {
      continue;
    }
    const cTokens = tokenize(combined);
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
    // Reject large-pack mismatch when target weight is >= 1kg and candidate doesn't specify weight.
    if (targetUnit && targetUnit.baseValue >= 1000 && !cUnit && !cand.extraMatchText) {
      continue;
    }

    let score = overlap * 20;
    if (targetUnit && cUnit) score += 45;
    if (cand.inStock) score += 5;

    if (
      !best ||
      score > best.score ||
      (score === best.score && cand.pricePaise < best.cand.pricePaise)
    ) {
      best = { score, cand };
    }
  }
  return best?.cand || null;
}

function wrap(
  siteId: string,
  siteName: string,
  query: string,
  searchUrl: string,
  cands: Candidate[]
): OfferStatus {
  const picked = pickBest(query, cands);
  if (!picked) return { site_id: siteId, site_name: siteName, status: "no_match", search_url: searchUrl };
  return {
    site_id: siteId,
    site_name: siteName,
    status: "found",
    title: picked.title,
    price_paise: picked.pricePaise,
    url: picked.url,
    image_url: picked.imageUrl,
    in_stock: picked.inStock,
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

async function searchAmazon(rawQuery: string): Promise<OfferStatus> {
  const q = buildQuery(rawQuery);
  const searchUrl = `https://www.amazon.in/s?k=${encodeURIComponent(q)}`;
  try {
    const res = await fetch(searchUrl, { headers: HEADERS, signal: AbortSignal.timeout(7000) });
    const html = await res.text();
    const lower = html.toLowerCase();
    if (res.status === 403 || res.status === 429 || res.status === 503 || lower.includes("validatecaptcha")) {
      return { site_id: "amazon_in", site_name: "Amazon.in", status: "blocked", reason: `HTTP ${res.status}`, search_url: searchUrl };
    }
    const cands: Candidate[] = [];
    for (const chunk of html.split('data-asin="').slice(1, 10)) {
      const asin = chunk.slice(0, 10);
      if (!/^[A-Z0-9]{10}$/.test(asin)) continue;
      const titleM = chunk.match(/<h2[^>]*>[\s\S]*?<span[^>]*>([^<]{4,180})<\/span>/i);
      const priceM = chunk.match(/a-price-whole">([0-9,]+)</i);
      if (!titleM || !priceM) continue;
      const pricePaise = parsePricePaise(priceM[1]);
      if (!pricePaise) continue;
      const imgM = chunk.match(/class="[^"]*s-image[^"]*"[^>]+src="([^"]+)"/i);
      cands.push({
        title: titleM[1].trim(),
        pricePaise,
        url: `https://www.amazon.in/dp/${asin}`,
        imageUrl: imgM?.[1] || null,
        inStock: true,
      });
    }
    return wrap("amazon_in", "Amazon.in", rawQuery, searchUrl, cands);
  } catch {
    return { site_id: "amazon_in", site_name: "Amazon.in", status: "no_match", search_url: searchUrl };
  }
}

async function searchFlipkart(rawQuery: string): Promise<OfferStatus> {
  const q = buildQuery(rawQuery);
  const searchUrl = `https://www.flipkart.com/search?q=${encodeURIComponent(q)}`;
  try {
    const res = await fetch(searchUrl, { headers: HEADERS, signal: AbortSignal.timeout(7000) });
    const html = await res.text();
    const lower = html.toLowerCase();
    if (res.status === 403 || res.status === 429 || res.status === 503 || (html.includes("E002") && lower.includes("something went wrong"))) {
      return { site_id: "flipkart", site_name: "Flipkart", status: "blocked", reason: `HTTP ${res.status}`, search_url: searchUrl };
    }
    const cands: Candidate[] = [];
    for (const chunk of html.split('data-id="').slice(1, 14)) {
      const linkM = chunk.match(/href="([^"]*\/p\/itm[^"]*)"/i);
      if (!linkM) continue;
      const titleM =
        chunk.match(/title="([^"]{4,180})"/i) ||
        chunk.match(/alt="([^"]{4,180})"/i);
      const priceM = chunk.match(/₹\s*([0-9,]+)/);
      if (!titleM || !priceM) continue;
      const pricePaise = parsePricePaise(priceM[1]);
      if (!pricePaise) continue;
      const cleanPath = linkM[1].split("?")[0];
      cands.push({
        title: titleM[1].trim(),
        pricePaise,
        url: cleanPath.startsWith("http") ? cleanPath : `https://www.flipkart.com${cleanPath}`,
        imageUrl: null,
        inStock: true,
      });
    }
    return wrap("flipkart", "Flipkart", rawQuery, searchUrl, cands);
  } catch {
    return { site_id: "flipkart", site_name: "Flipkart", status: "no_match", search_url: searchUrl };
  }
}

async function searchHealthKart(rawQuery: string): Promise<OfferStatus> {
  const q = buildQuery(rawQuery);
  const searchUrl = `https://www.healthkart.com/search?txtQ=${encodeURIComponent(q)}`;
  try {
    const res = await fetch(searchUrl, { headers: HEADERS, signal: AbortSignal.timeout(7000) });
    const html = await res.text();
    if (res.status === 403 || res.status === 429 || res.status === 503 || html.toLowerCase().includes("cf-challenge")) {
      return { site_id: "healthkart", site_name: "HealthKart", status: "blocked", reason: `HTTP ${res.status}`, search_url: searchUrl };
    }
    const next = extractNextData(html) as {
      props?: { pageProps?: { catL2ResultsSSRData?: { _loadVariant?: Array<Array<Record<string, unknown>>> } } };
    } | null;
    const outer = next?.props?.pageProps?.catL2ResultsSSRData?._loadVariant || [];
    const cands: Candidate[] = [];
    for (const grp of outer) {
      if (!Array.isArray(grp)) continue;
      for (const item of grp) {
        const title = typeof item.nm === "string" ? item.nm.trim() : "";
        const pricePaise = parsePricePaise(item.offerPrice);
        const rel = typeof item.url === "string" ? item.url : "";
        if (!title || !pricePaise || !rel) continue;
        cands.push({
          title,
          pricePaise,
          url: rel.startsWith("http") ? rel : `https://www.healthkart.com${rel}`,
          imageUrl: typeof item.img === "string" ? item.img : null,
          inStock: !item.oos,
        });
      }
    }
    return wrap("healthkart", "HealthKart", rawQuery, searchUrl, cands);
  } catch {
    return { site_id: "healthkart", site_name: "HealthKart", status: "no_match", search_url: searchUrl };
  }
}

async function searchNutrabay(rawQuery: string): Promise<OfferStatus> {
  const q = buildQuery(rawQuery);
  const searchUrl = `https://nutrabay.com/search/?q=${encodeURIComponent(q)}`;
  try {
    const res = await fetch(searchUrl, { headers: HEADERS, signal: AbortSignal.timeout(7000) });
    const html = await res.text();
    if (res.status === 403 || res.status === 429 || res.status === 503) {
      return { site_id: "nutrabay", site_name: "Nutrabay", status: "blocked", reason: `HTTP ${res.status}`, search_url: searchUrl };
    }
    const next = extractNextData(html) as {
      props?: { pageProps?: { initialState?: { searchPage?: { ProductSearchListing?: { data?: { results?: Array<Record<string, unknown>> } } } } } };
    } | null;
    const results = next?.props?.pageProps?.initialState?.searchPage?.ProductSearchListing?.data?.results || [];
    const cands: Candidate[] = [];
    for (const item of results) {
      const title = typeof item.name === "string" ? item.name.trim() : "";
      const pricePaise = parsePricePaise(item.discounted_price ?? item.price);
      if (!title || !pricePaise || !item.slug || !item.pid || !item.vid) continue;
      cands.push({
        title,
        pricePaise,
        url: `https://nutrabay.com/product/${item.slug}/?pId=${item.pid}&vId=${item.vid}`,
        imageUrl: typeof item.thumbnail_image === "string" ? item.thumbnail_image : null,
        inStock: item.stock_status !== false,
        extraMatchText: typeof item.variant_slug === "string" ? item.variant_slug : "",
      });
    }
    return wrap("nutrabay", "Nutrabay", rawQuery, searchUrl, cands);
  } catch {
    return { site_id: "nutrabay", site_name: "Nutrabay", status: "no_match", search_url: searchUrl };
  }
}

async function searchCroma(rawQuery: string): Promise<OfferStatus> {
  const q = buildQuery(rawQuery);
  const searchUrl = `https://www.croma.com/searchB?q=${encodeURIComponent(q)}`;
  const apiUrl = `https://api.croma.com/searchservices/v1/search?currentPage=0&query=${encodeURIComponent(q)}%3Arelevance&fields=FULL&channel=WEB&channelCode=400049`;
  try {
    const res = await fetch(apiUrl, {
      headers: { ...HEADERS, Origin: "https://www.croma.com", Referer: "https://www.croma.com/" },
      signal: AbortSignal.timeout(7000),
    });
    if (res.status === 403 || res.status === 429 || res.status === 503) {
      return { site_id: "croma", site_name: "Croma", status: "blocked", reason: `HTTP ${res.status}`, search_url: searchUrl };
    }
    const body = (await res.json()) as { products?: Array<{ name?: string; url?: string; plpImage?: string; price?: { value?: number } }> };
    const cands: Candidate[] = [];
    for (const p of body.products || []) {
      const title = p.name?.trim() || "";
      const pricePaise = parsePricePaise(p.price?.value);
      if (!title || !pricePaise || !p.url) continue;
      cands.push({
        title,
        pricePaise,
        url: p.url.startsWith("http") ? p.url : `https://www.croma.com${p.url}`,
        imageUrl: p.plpImage || null,
        inStock: true,
      });
    }
    return wrap("croma", "Croma", rawQuery, searchUrl, cands);
  } catch {
    return { site_id: "croma", site_name: "Croma", status: "no_match", search_url: searchUrl };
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
    const tasks: Array<Promise<OfferStatus>> = [];
    if (exclude !== "amazon_in") tasks.push(searchAmazon(query));
    if (exclude !== "flipkart") tasks.push(searchFlipkart(query));
    if (exclude !== "healthkart") tasks.push(searchHealthKart(query));
    if (exclude !== "nutrabay") tasks.push(searchNutrabay(query));
    if (exclude !== "croma") tasks.push(searchCroma(query));

    const offers = await Promise.all(tasks);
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
