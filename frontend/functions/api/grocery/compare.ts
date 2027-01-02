import type { DmartPincodeInfo, GroceryStoreOffer, QuickCommerceLink } from "../../../src/types/grocery.ts";
import {
  buildQuickLinks,
  buildTargetQty,
  compareBasketItem,
  resolveDmartPincode,
  type GroceryQueryItem,
} from "../../../src/utils/groceryProviders.ts";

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

    const dmartInfo: DmartPincodeInfo = body.dmartStoreId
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
            offers: {} as Record<string, GroceryStoreOffer>,
            quickLinks: [] as QuickCommerceLink[],
          };
        }

        const offers = await compareBasketItem(cleanItem, pincode, dmartInfo);
        return {
          id: cleanItem.id,
          query: cleanItem.query,
          targetQty: buildTargetQty(cleanItem),
          offers,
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
