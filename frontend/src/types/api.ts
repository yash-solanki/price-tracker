export interface SiteInfo {
  id: string;
  display_name: string;
  domains: string[];
}

export interface ProductVariant {
  label: string;
  price_paise: number | null;
  url: string | null;
  in_stock: boolean | null;
  is_selected: boolean;
}

export interface Product {
  id: string;
  site: string;
  site_name: string;
  url: string;
  canonical_key: string;
  title: string;
  quantity: string | null;
  image_url: string | null;
  current_price_paise: number | null;
  currency: string;
  in_stock: boolean;
  variants: ProductVariant[];
  last_checked_at: string | null;
  last_error: string | null;
  created_at: string;
}

export interface PricePoint {
  id: string;
  product_id: string;
  price_paise: number;
  recorded_at: string;
}

export type DiscountVerdict =
  | { kind: "real_discount"; percent_below_avg: number }
  | { kind: "fake_sale_warning"; percent_above_avg: number }
  | { kind: "fair_price" }
  | { kind: "building_baseline" };

export interface PriceStats {
  current_paise: number | null;
  lowest_all_time_paise: number | null;
  highest_all_time_paise: number | null;
  lowest_3m_paise: number | null;
  lowest_6m_paise: number | null;
  avg_90d_paise: number | null;
  verdict: DiscountVerdict;
}

export interface SaleEvent {
  id: string;
  name_en: string;
  name_hi: string;
  sites: string[];
  start_month: number;
  start_day: number;
  end_month: number;
  end_day: number;
  year_override: number | null;
  notes_en: string;
  notes_hi: string;
}

export interface SaleHint {
  event: SaleEvent;
  status:
    | { kind: "active_now" }
    | { kind: "upcoming"; days_until_start: number };
  expected_start: string;
  expected_end: string;
}

export interface ProductDetailView {
  product: Product;
  stats: PriceStats;
  history: PricePoint[];
  sale_hints: SaleHint[];
}

export type CrossStoreOffer =
  | {
      site_id: string;
      site_name: string;
      status: "found";
      title: string;
      price_paise: number;
      url: string;
      image_url: string | null;
      in_stock: boolean;
      quantity_label?: string | null;
      unit_value?: number | null;
      unit_kind?: string | null;
      rate_per_unit_paise?: number | null;
      rate_unit_label?: string | null;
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

export type TargetMode =
  | "exact_price"
  | "below_three_month_lowest"
  | "below_six_month_lowest";

export interface TrackedItem {
  id: string;
  user_id: string;
  product_id: string;
  target_mode: TargetMode;
  target_price_paise: number | null;
  paused: boolean;
  alert_armed: boolean;
  last_alerted_at: string | null;
  last_alerted_price_paise: number | null;
  created_at: string;
}

export interface TrackedItemView {
  track: TrackedItem;
  product: Product;
  stats: PriceStats;
  sale_hints: SaleHint[];
}

export interface AuthSession {
  token: string;
  user: {
    id: string;
    email: string;
  };
  expires_at: string;
}

export interface ApiErrorPayload {
  code: string;
  message: string;
  site?: string;
  title?: string;
}
