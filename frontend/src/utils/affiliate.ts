export const AMAZON_AFFILIATE_TAG = "sahidaam21-21";

function isAmazonIndiaHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return lower === "amazon.in" || lower.endsWith(".amazon.in");
}

/** Appends SahiDaam's Amazon Associates tag cleanly to Amazon.in product links. */
export function withAmazonAffiliateTag(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return rawUrl;
    }
    if (!isAmazonIndiaHost(parsed.hostname)) {
      return rawUrl;
    }
    parsed.searchParams.set("tag", AMAZON_AFFILIATE_TAG);
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}
