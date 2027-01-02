import test from "node:test";
import assert from "node:assert/strict";
import { AMAZON_AFFILIATE_TAG, withAmazonAffiliateTag } from "../src/utils/affiliate.ts";

test("withAmazonAffiliateTag appends ?tag when Amazon.in URL has no query params", () => {
  assert.equal(
    withAmazonAffiliateTag("https://www.amazon.in/dp/B0DL9T1PMQ"),
    `https://www.amazon.in/dp/B0DL9T1PMQ?tag=${AMAZON_AFFILIATE_TAG}`
  );
  assert.equal(
    withAmazonAffiliateTag("https://amazon.in/dp/B0DL9T1PMQ"),
    `https://amazon.in/dp/B0DL9T1PMQ?tag=${AMAZON_AFFILIATE_TAG}`
  );
});

test("withAmazonAffiliateTag appends &tag when Amazon.in URL already has parameters", () => {
  assert.equal(
    withAmazonAffiliateTag("https://www.amazon.in/dp/B0DL9T1PMQ?psc=1&th=1"),
    `https://www.amazon.in/dp/B0DL9T1PMQ?psc=1&th=1&tag=${AMAZON_AFFILIATE_TAG}`
  );
});

test("withAmazonAffiliateTag replaces an existing tag parameter cleanly", () => {
  assert.equal(
    withAmazonAffiliateTag("https://www.amazon.in/dp/B0DL9T1PMQ?tag=oldtag-21&th=1"),
    `https://www.amazon.in/dp/B0DL9T1PMQ?tag=${AMAZON_AFFILIATE_TAG}&th=1`
  );
});

test("withAmazonAffiliateTag leaves non-Amazon URLs unchanged", () => {
  assert.equal(
    withAmazonAffiliateTag("https://www.flipkart.com/item/p/123?pid=ABC"),
    "https://www.flipkart.com/item/p/123?pid=ABC"
  );
  assert.equal(
    withAmazonAffiliateTag("https://example.com/?ref=amazon.in"),
    "https://example.com/?ref=amazon.in"
  );
});
