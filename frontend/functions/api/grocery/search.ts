import type { DmartPincodeInfo } from "../../../src/types/grocery.ts";
import {
  resolveDmartPincode,
  searchLiveGrocerySuggestions,
} from "../../../src/utils/groceryProviders.ts";

/** Handles debounced live grocery suggestions across stores for a pincode + query. */
export async function onRequestGet(context: {
  request: Request;
}): Promise<Response> {
  try {
    const url = new URL(context.request.url);
    const query = String(url.searchParams.get("q") || "").trim().slice(0, 80);
    const pincode = String(url.searchParams.get("pincode") || "").trim();
    const dmartStoreId = String(url.searchParams.get("dmartStoreId") || "").trim();

    if (query.length < 2) {
      return new Response(
        JSON.stringify({ error: "Enter at least 2 characters to search" }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }
    if (!/^\d{6}$/.test(pincode)) {
      return new Response(
        JSON.stringify({ error: "Enter a valid 6-digit Indian pincode" }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    const dmartInfo: DmartPincodeInfo = dmartStoreId
      ? {
          serviceable: true,
          storeId: dmartStoreId,
          area: null,
          pickupEnabled: true,
          homeDeliveryEnabled: true,
        }
      : await resolveDmartPincode(pincode);

    const suggestions = await searchLiveGrocerySuggestions(query, pincode, dmartInfo);
    return new Response(
      JSON.stringify({ query, pincode, dmartInfo, suggestions }),
      {
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: `Grocery search failed: ${String(err)}` }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
}
