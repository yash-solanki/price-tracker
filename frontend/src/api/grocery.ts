import type {
  DmartPincodeInfo,
  GroceryBasketItem,
  GroceryCompareBatchResponse,
  GroceryItemResult,
  GrocerySearchResponse,
} from "../types/grocery";

async function fetchBatch(
  pincode: string,
  items: GroceryBasketItem[],
  dmartStoreId: string | null
): Promise<GroceryCompareBatchResponse> {
  const res = await fetch("/api/grocery/compare", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pincode, items, dmartStoreId }),
  });
  const text = await res.text();
  let json: unknown = {};
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`Invalid grocery response (${res.status})`);
  }
  if (!res.ok) {
    const msg =
      (json as { error?: string })?.error || `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return json as GroceryCompareBatchResponse;
}

/** Searches live grocery product matches for debounced add-item autocomplete. */
export async function searchGrocerySuggestions(
  query: string,
  pincode: string,
  dmartStoreId: string | null,
  signal?: AbortSignal
): Promise<GrocerySearchResponse> {
  const params = new URLSearchParams({ q: query, pincode });
  if (dmartStoreId) {
    params.set("dmartStoreId", dmartStoreId);
  }
  const res = await fetch(`/api/grocery/search?${params.toString()}`, {
    method: "GET",
    signal,
  });
  const text = await res.text();
  let json: unknown = {};
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`Invalid grocery search response (${res.status})`);
  }
  if (!res.ok) {
    const msg =
      (json as { error?: string })?.error || `Search failed (${res.status})`;
    throw new Error(msg);
  }
  return json as GrocerySearchResponse;
}

/** Compare 10-20 items in chunks of 5 so Cloudflare Edge stays well under its subrequest cap. */
export async function compareGroceryBasket(
  pincode: string,
  items: GroceryBasketItem[],
  onProgress: (state: {
    doneCount: number;
    edgeColo: string;
    dmartInfo: DmartPincodeInfo;
    items: GroceryItemResult[];
  }) => void
): Promise<void> {
  const chunks: GroceryBasketItem[][] = [];
  for (let i = 0; i < items.length; i += 5) {
    chunks.push(items.slice(i, i + 5));
  }
  if (chunks.length === 0) return;

  const first = await fetchBatch(pincode, chunks[0], null);
  let accumulated = [...first.items];
  onProgress({
    doneCount: accumulated.length,
    edgeColo: first.edgeColo,
    dmartInfo: first.dmartInfo,
    items: accumulated,
  });

  if (chunks.length === 1) return;

  const dmartStoreId = first.dmartInfo.storeId;
  const remaining = await Promise.all(
    chunks.slice(1).map((chunk) => fetchBatch(pincode, chunk, dmartStoreId))
  );
  for (const batch of remaining) {
    accumulated = [...accumulated, ...batch.items];
  }
  onProgress({
    doneCount: accumulated.length,
    edgeColo: first.edgeColo,
    dmartInfo: first.dmartInfo,
    items: accumulated,
  });
}
