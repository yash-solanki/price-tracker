import type {
  ApiErrorPayload,
  AuthSession,
  CrossStoreOffer,
  ProductDetailView,
  SaleEvent,
  SaleHint,
  SiteInfo,
  TargetMode,
  TrackedItem,
  TrackedItemView,
} from "../types/api";

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/+$/, "");

export class ApiClientError extends Error {
  payload: ApiErrorPayload;
  status: number;

  constructor(status: number, payload: ApiErrorPayload) {
    super(payload.message);
    this.status = status;
    this.payload = payload;
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  if (res.status === 204) {
    return undefined as T;
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const errPayload: ApiErrorPayload = data?.error ?? {
      code: "internal_error",
      message: `HTTP ${res.status}`,
    };
    throw new ApiClientError(res.status, errPayload);
  }
  return data as T;
}

export function mergeStoreOffers(
  a: CrossStoreOffer[],
  b: CrossStoreOffer[]
): CrossStoreOffer[] {
  const bySite = new Map<string, CrossStoreOffer>();
  for (const offer of [...a, ...b]) {
    const existing = bySite.get(offer.site_id);
    if (!existing || (existing.status !== "found" && offer.status === "found")) {
      bySite.set(offer.site_id, offer);
    }
  }
  return Array.from(bySite.values()).sort((x, y) => {
    if (x.status === "found" && y.status === "found") {
      return x.price_paise - y.price_paise;
    }
    if (x.status === "found") return -1;
    if (y.status === "found") return 1;
    return 0;
  });
}

export const api = {
  getSites: () => request<SiteInfo[]>("/api/sites"),
  inspectProduct: (url: string) =>
    request<ProductDetailView>("/api/products/inspect", {
      method: "POST",
      body: JSON.stringify({ url }),
    }),
  searchByName: (query: string) =>
    request<{ query: string; offers: CrossStoreOffer[] }>("/api/products/search", {
      method: "POST",
      body: JSON.stringify({ query }),
    }),
  compareAcrossEdge: async (
    query: string,
    excludeSite?: string
  ): Promise<CrossStoreOffer[]> => {
    try {
      const res = await fetch("/api/stores/compare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query, excludeSite }),
      });
      if (!res.ok) return [];
      const data = (await res.json()) as { offers?: CrossStoreOffer[] };
      return Array.isArray(data.offers) ? data.offers : [];
    } catch {
      return [];
    }
  },
  getProduct: (id: string) => request<ProductDetailView>(`/api/products/${id}`),
  compareProduct: (id: string) =>
    request<CrossStoreOffer[]>(`/api/products/${id}/compare`),
  getSalesCalendar: (site?: string) => {
    const q = site ? `?site=${encodeURIComponent(site)}` : "";
    return request<{ upcoming: SaleHint[]; all: SaleEvent[] }>(
      `/api/sales/upcoming${q}`
    );
  },
  requestOtp: (email: string) =>
    request<{ sent: boolean; dev_otp: string | null }>("/api/auth/request-otp", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),
  verifyOtp: (email: string, code: string) =>
    request<AuthSession>("/api/auth/verify-otp", {
      method: "POST",
      body: JSON.stringify({ email, code }),
    }),
  me: (token: string) =>
    request<{ id: string; email: string }>("/api/auth/me", {}, token),
  logout: (token: string) =>
    request<void>("/api/auth/logout", { method: "POST" }, token),
  listTracks: (token: string) =>
    request<TrackedItemView[]>("/api/tracks", {}, token),
  createTrack: (
    token: string,
    payload: {
      product_id: string;
      target_mode: TargetMode;
      target_price_paise: number | null;
    }
  ) =>
    request<TrackedItem>(
      "/api/tracks",
      { method: "POST", body: JSON.stringify(payload) },
      token
    ),
  updateTrack: (
    token: string,
    id: string,
    payload: {
      target_mode?: TargetMode;
      target_price_paise?: number | null;
      paused?: boolean;
    }
  ) =>
    request<TrackedItem>(
      `/api/tracks/${id}`,
      { method: "PATCH", body: JSON.stringify(payload) },
      token
    ),
  deleteTrack: (token: string, id: string) =>
    request<void>(`/api/tracks/${id}`, { method: "DELETE" }, token),
};

export interface FormattedInr {
  symbol: string;
  amount: string;
  full: string;
}

/** Splits ₹ symbol from whole rounded rupees using Indian digit grouping (no decimals). */
export function splitInr(paise: number | null | undefined): FormattedInr | null {
  if (paise == null) return null;
  const rupees = Math.round(paise / 100);
  const amount = new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 0,
  }).format(rupees);
  return { symbol: "₹", amount, full: `₹${amount}` };
}

export function formatInr(paise: number | null | undefined): string {
  return splitInr(paise)?.full ?? "—";
}
