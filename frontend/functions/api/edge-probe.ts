// Temporary allowlisted Cloudflare edge probe to verify Indian PoP reachability before Phase 2 coding.
interface EdgeTarget {
  key: string;
  url: string;
  extraHeaders?: Record<string, string>;
}

const TARGETS: EdgeTarget[] = [
  { key: "jiomart_html", url: "https://www.jiomart.com/search/milk" },
  {
    key: "jiomart_catalog",
    url: "https://www.jiomart.com/service/application/catalog/v1.0/products/?q=milk&page_size=5&pincode=400001",
    extraHeaders: { pincode: "400001" },
  },
  {
    key: "spencers_search",
    url: "https://www.spencers.in/catalogsearch/result/?q=milk",
  },
  {
    key: "natures_basket",
    url: "https://www.naturesbasket.co.in/Online-grocery-shopping/milk",
  },
  {
    key: "dmart_pincode",
    url: "https://digital.dmart.in/api/v1/pincodes?pincode=400001",
  },
  {
    key: "dmart_search",
    url: "https://digital.dmart.in/api/v3/search/milk?page=1&size=5&storeId=10736",
    extraHeaders: { storeId: "10736" },
  },
  {
    key: "starquik_suggest",
    url: "https://www.starquik.com/search/suggest.json?q=milk&resources[type]=product",
  },
];

export async function onRequestGet(context: {
  request: Request & { cf?: { colo?: string; country?: string } };
}): Promise<Response> {
  const cf = context.request.cf || {};
  const baseHeaders: Record<string, string> = {
    "User-Agent":
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    Accept: "text/html,application/json,*/*",
    "Accept-Language": "en-IN,en;q=0.9",
  };

  const results = await Promise.all(
    TARGETS.map(async (target) => {
      try {
        const res = await fetch(target.url, {
          headers: { ...baseHeaders, ...(target.extraHeaders || {}) },
          signal: AbortSignal.timeout(8000),
        });
        const text = await res.text();
        const lower = text.toLowerCase();
        const blocked =
          res.status === 403 ||
          res.status === 429 ||
          lower.includes("access denied") ||
          lower.includes("cf-challenge") ||
          lower.includes("just a moment");
        return {
          key: target.key,
          status: res.status,
          blocked,
          contentType: (res.headers.get("content-type") || "").split(";")[0],
          bytes: text.length,
          hasRupee: text.includes("₹"),
          hasAmul: lower.includes("amul"),
          preview: text.slice(0, 140).replace(/\s+/g, " "),
        };
      } catch (err) {
        return {
          key: target.key,
          status: 0,
          blocked: true,
          error: String(err),
        };
      }
    })
  );

  return new Response(
    JSON.stringify(
      {
        edge_colo: cf.colo || "unknown",
        edge_country: cf.country || "unknown",
        results,
      },
      null,
      2
    ),
    {
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    }
  );
}
