import type { BaseUnit } from "../utils/groceryMath";

export type GroceryStoreId = "dmart" | "spencers" | "jiomart" | "amazon_in";

export interface GroceryBasketItem {
  id: string;
  query: string;
  targetQtyValue: number;
  targetQtyUnit: BaseUnit;
}

export interface GroceryStoreOffer {
  storeId: GroceryStoreId;
  status: "found" | "not_found" | "not_serviceable" | "blocked";
  title?: string;
  pricePaise?: number;
  mrpPaise?: number | null;
  packLabel?: string | null;
  baseQty?: number | null;
  baseUnit?: BaseUnit | null;
  unitPricePaise?: number | null;
  rateUnit?: "100g" | "100ml" | "1pc" | null;
  url?: string;
  imageUrl?: string | null;
  reason?: string;
}

export interface QuickCommerceLink {
  siteId: "blinkit" | "zepto" | "instamart" | "bigbasket";
  siteName: string;
  url: string;
}

export interface GroceryItemResult {
  id: string;
  query: string;
  offers: Record<GroceryStoreId, GroceryStoreOffer>;
  quickLinks: QuickCommerceLink[];
}

export interface DmartPincodeInfo {
  serviceable: boolean;
  storeId: string | null;
  area: string | null;
  pickupEnabled: boolean;
  homeDeliveryEnabled: boolean;
}

export interface GroceryCompareBatchResponse {
  pincode: string;
  edgeColo: string;
  dmartInfo: DmartPincodeInfo;
  items: GroceryItemResult[];
}

export interface GrocerySuggestion {
  id: string;
  storeId: GroceryStoreId;
  storeName: string;
  title: string;
  cleanQuery: string;
  pricePaise: number;
  packLabel: string | null;
  baseQty: number | null;
  baseUnit: BaseUnit | null;
  unitPricePaise: number | null;
  rateUnit: "100g" | "100ml" | "1pc" | null;
  url: string;
  imageUrl: string | null;
}

export interface GrocerySearchResponse {
  query: string;
  pincode: string;
  dmartInfo: DmartPincodeInfo;
  suggestions: GrocerySuggestion[];
}
