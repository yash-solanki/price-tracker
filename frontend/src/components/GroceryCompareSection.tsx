import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  ExternalLink,
  Info,
  Loader2,
  MapPin,
  Plus,
  RotateCcw,
  Search,
  ShoppingBasket,
  Store,
  Trash2,
} from "lucide-react";
import { formatInr } from "../api/client";
import { compareGroceryBasket, searchGrocerySuggestions } from "../api/grocery";
import { useI18n } from "../i18n";
import type {
  DmartPincodeInfo,
  GroceryBasketItem,
  GroceryItemResult,
  GroceryStoreId,
  GroceryStoreOffer,
  GrocerySuggestion,
} from "../types/grocery";
import {
  calculateStoreFees,
  STORE_FEE_POLICIES,
  type BaseUnit,
} from "../utils/groceryMath";
import { PriceTag } from "./PriceTag";

const DEFAULT_BASKET: GroceryBasketItem[] = [
  { id: "1", query: "Amul Taaza Milk", targetQtyValue: 1000, targetQtyUnit: "ml" },
  { id: "2", query: "Aashirvaad Atta", targetQtyValue: 5000, targetQtyUnit: "g" },
  { id: "3", query: "Tata Salt", targetQtyValue: 1000, targetQtyUnit: "g" },
  { id: "4", query: "Amul Butter", targetQtyValue: 100, targetQtyUnit: "g" },
  { id: "5", query: "Fortune Sunflower Oil", targetQtyValue: 1000, targetQtyUnit: "ml" },
  { id: "6", query: "Broccoli", targetQtyValue: 250, targetQtyUnit: "g" },
  { id: "7", query: "Onion", targetQtyValue: 1000, targetQtyUnit: "g" },
  { id: "8", query: "Tata Tea Gold", targetQtyValue: 250, targetQtyUnit: "g" },
  { id: "9", query: "Toor Dal", targetQtyValue: 1000, targetQtyUnit: "g" },
  { id: "10", query: "Maggi Noodles", targetQtyValue: 280, targetQtyUnit: "g" },
];

const PINCODE_PRESETS = [
  { pin: "400001", city: "Mumbai" },
  { pin: "110001", city: "Delhi" },
  { pin: "560001", city: "Bengaluru" },
  { pin: "700001", city: "Kolkata" },
];

function formatTargetQty(val: number, unit: BaseUnit): string {
  if (unit === "g" && val >= 1000 && val % 1000 === 0) return `${val / 1000} kg`;
  if (unit === "ml" && val >= 1000 && val % 1000 === 0) return `${val / 1000} L`;
  return `${val} ${unit}`;
}

const SEARCH_DEBOUNCE_MS = 350;

export function GroceryCompareSection() {
  const { t } = useI18n();
  const [pincode, setPincode] = useState("400001");
  const [dmartMode, setDmartMode] = useState<"delivery" | "pickup">("delivery");
  const [items, setItems] = useState<GroceryBasketItem[]>(DEFAULT_BASKET);

  const [newName, setNewName] = useState("");
  const [newQty, setNewQty] = useState("500");
  const [newUnit, setNewUnit] = useState<BaseUnit>("g");

  const [suggestions, setSuggestions] = useState<GrocerySuggestion[]>([]);
  const [suggestLoading, setSuggestLoading] = useState(false);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [suggestQuery, setSuggestQuery] = useState("");
  const searchBoxRef = useRef<HTMLDivElement | null>(null);

  const [loading, setLoading] = useState(false);
  const [doneCount, setDoneCount] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [dmartInfo, setDmartInfo] = useState<DmartPincodeInfo | null>(null);
  const dmartCacheRef = useRef<{ pincode: string; storeId: string | null } | null>(null);
  const [results, setResults] = useState<GroceryItemResult[]>([]);

  // Dismiss autocomplete when clicking outside the add-item search container.
  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(event.target as Node)) {
        setSuggestOpen(false);
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, []);

  // Reset cached DMart store info whenever the delivery pincode changes.
  useEffect(() => {
    if (dmartCacheRef.current && dmartCacheRef.current.pincode !== pincode.trim()) {
      dmartCacheRef.current = null;
      setDmartInfo(null);
    }
  }, [pincode]);

  // Debounce live store product search while the user types into the add-item input.
  useEffect(() => {
    const trimmed = newName.trim();
    const cleanPin = pincode.trim();
    if (trimmed.length < 2 || !/^\d{6}$/.test(cleanPin)) {
      setSuggestions([]);
      setSuggestLoading(false);
      setSuggestOpen(false);
      setSuggestQuery("");
      return;
    }

    const controller = new AbortController();
    setSuggestOpen(true);
    setSuggestLoading(true);

    const timer = window.setTimeout(async () => {
      try {
        const cachedStoreId =
          dmartCacheRef.current?.pincode === cleanPin ? dmartCacheRef.current.storeId : null;
        const data = await searchGrocerySuggestions(
          trimmed,
          cleanPin,
          cachedStoreId,
          controller.signal
        );
        if (controller.signal.aborted) return;
        setSuggestions(data.suggestions);
        setSuggestQuery(trimmed);
        if (data.dmartInfo) {
          dmartCacheRef.current = { pincode: cleanPin, storeId: data.dmartInfo.storeId };
          setDmartInfo(data.dmartInfo);
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        if (!(err instanceof DOMException && err.name === "AbortError")) {
          setSuggestions([]);
          setSuggestQuery(trimmed);
        }
      } finally {
        if (!controller.signal.aborted) {
          setSuggestLoading(false);
        }
      }
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [newName, pincode]);

  const appendBasketItem = (query: string, qtyValue: number, qtyUnit: BaseUnit) => {
    const cleaned = query.trim();
    if (!cleaned || items.length >= 20) return;
    const safeQty = Math.max(1, Math.round(qtyValue || 1));
    setItems((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${prev.length + 1}`,
        query: cleaned,
        targetQtyValue: safeQty,
        targetQtyUnit: qtyUnit,
      },
    ]);
    setNewName("");
    setSuggestions([]);
    setSuggestOpen(false);
    setSuggestQuery("");
  };

  const handleAddItem = (e: FormEvent) => {
    e.preventDefault();
    appendBasketItem(newName, Number(newQty) || 1, newUnit);
  };

  const handleSelectSuggestion = (suggestion: GrocerySuggestion) => {
    const nextQty = suggestion.baseQty ?? (Number(newQty) || 1);
    const nextUnit = suggestion.baseUnit ?? newUnit;
    appendBasketItem(suggestion.cleanQuery || suggestion.title, nextQty, nextUnit);
  };

  const handleRemoveItem = (id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  };

  const handleRunCompare = async () => {
    const cleanPin = pincode.trim();
    if (!/^\d{6}$/.test(cleanPin) || items.length === 0) {
      setErrorMsg(t("groceryNeedOneItem"));
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    setDoneCount(0);
    setResults([]);
    try {
      await compareGroceryBasket(cleanPin, items, (progress) => {
        setDoneCount(progress.doneCount);
        setDmartInfo(progress.dmartInfo);
        setResults(progress.items);
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t("errGeneric"));
    } finally {
      setLoading(false);
    }
  };

  const hasAmazonFallback = useMemo(
    () => results.some((r) => r.offers.amazon_in?.status === "found"),
    [results]
  );

  const visibleStores = useMemo<GroceryStoreId[]>(() => {
    const base: GroceryStoreId[] = ["dmart", "spencers", "jiomart"];
    if (hasAmazonFallback) base.push("amazon_in");
    return base;
  }, [hasAmazonFallback]);

  const storeSummaries = useMemo(() => {
    if (results.length === 0) return [];
    const primaryIds: GroceryStoreId[] = ["dmart", "spencers", "jiomart"];
    const maxPrimaryMatched = Math.max(
      1,
      ...primaryIds.map(
        (id) => results.filter((r) => r.offers[id]?.status === "found").length
      )
    );

    const summaries = visibleStores.map((storeId) => {
      let subtotalPaise = 0;
      let matchedCount = 0;
      for (const row of results) {
        const offer = row.offers[storeId];
        if (offer?.status === "found" && offer.pricePaise) {
          subtotalPaise += offer.pricePaise;
          matchedCount += 1;
        }
      }
      const fees = calculateStoreFees(storeId, subtotalPaise, matchedCount, dmartMode);
      return {
        storeId,
        name: STORE_FEE_POLICIES[storeId].name,
        matchedCount,
        subtotalPaise,
        ...fees,
      };
    });

    // Pick cheapest total among primary stores with reasonable basket coverage (>= 60% of max matched).
    const eligible = summaries.filter(
      (s) =>
        s.storeId !== "amazon_in" &&
        s.matchedCount > 0 &&
        s.matchedCount >= Math.ceil(maxPrimaryMatched * 0.6)
    );
    const bestTotal =
      eligible.length > 0
        ? Math.min(...eligible.map((s) => s.totalPaise))
        : null;

    return summaries.map((s) => ({
      ...s,
      isBest:
        bestTotal !== null &&
        s.storeId !== "amazon_in" &&
        eligible.some((e) => e.storeId === s.storeId) &&
        s.totalPaise === bestTotal,
    }));
  }, [results, visibleStores, dmartMode]);

  return (
    <div className="space-y-5">
      {/* Hero + Controls Card */}
      <section
        className="border p-4 sm:p-6"
        style={{
          backgroundColor: "var(--sd-surface)",
          borderColor: "var(--sd-border)",
          borderRadius: "var(--sd-radius-xl)",
          boxShadow: "var(--sd-shadow-card)",
        }}
      >
        <div
          className="mb-3 inline-flex items-center gap-2 px-3 py-1 text-xs font-bold"
          style={{
            backgroundColor: "var(--sd-brand-soft)",
            color: "var(--sd-brand-text)",
            borderRadius: "var(--sd-radius-pill)",
          }}
        >
          <ShoppingBasket className="h-3.5 w-3.5" />
          <span>{t("groceryBadge")}</span>
        </div>

        <h1
          className="text-xl font-extrabold tracking-tight sm:text-2xl"
          style={{ color: "var(--sd-text)" }}
        >
          {t("groceryTitle")}
        </h1>
        <p
          className="mt-1.5 text-sm leading-relaxed"
          style={{ color: "var(--sd-text-secondary)" }}
        >
          {t("grocerySubtitle")}
        </p>

        {/* Pincode + DMart Mode + Compare CTA */}
        <div className="mt-4 grid gap-3 sm:grid-cols-12 sm:items-end">
          <div className="sm:col-span-4">
            <label
              htmlFor="grocery-pincode"
              className="mb-1 flex items-center gap-1.5 text-xs font-bold"
              style={{ color: "var(--sd-text-secondary)" }}
            >
              <MapPin className="h-3.5 w-3.5" style={{ color: "var(--sd-brand)" }} />
              {t("groceryPincodeLabel")}
            </label>
            <input
              id="grocery-pincode"
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={pincode}
              onChange={(e) => setPincode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder={t("groceryPincodePlaceholder")}
              className="tap-target w-full border px-3.5 text-base font-bold outline-none transition"
              style={{
                backgroundColor: "var(--sd-surface-muted)",
                borderColor: "var(--sd-border-strong)",
                color: "var(--sd-text)",
                borderRadius: "var(--sd-radius-md)",
              }}
            />
          </div>

          <div className="sm:col-span-5">
            <div
              className="mb-1 text-xs font-bold"
              style={{ color: "var(--sd-text-secondary)" }}
            >
              {t("groceryDmartModeLabel")}
            </div>
            <div
              className="grid grid-cols-2 gap-1 p-1"
              style={{
                backgroundColor: "var(--sd-surface-muted)",
                borderRadius: "var(--sd-radius-md)",
              }}
            >
              {(["delivery", "pickup"] as const).map((modeOpt) => {
                const active = dmartMode === modeOpt;
                return (
                  <button
                    key={modeOpt}
                    type="button"
                    onClick={() => setDmartMode(modeOpt)}
                    className="tap-target px-2 text-xs font-bold transition"
                    style={{
                      backgroundColor: active ? "var(--sd-surface)" : "transparent",
                      color: active ? "var(--sd-brand-text)" : "var(--sd-text-secondary)",
                      borderRadius: "var(--sd-radius-sm)",
                      boxShadow: active ? "var(--sd-shadow-card)" : "none",
                    }}
                  >
                    {modeOpt === "delivery"
                      ? t("groceryDmartDelivery")
                      : t("groceryDmartPickup")}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="sm:col-span-3">
            <button
              type="button"
              disabled={loading || items.length === 0}
              onClick={handleRunCompare}
              className="tap-target flex w-full items-center justify-center gap-2 px-4 text-sm font-extrabold transition disabled:opacity-60"
              style={{
                backgroundColor: "var(--sd-brand)",
                color: "var(--sd-text-inverse)",
                borderRadius: "var(--sd-radius-md)",
                boxShadow: "var(--sd-shadow-elevated)",
              }}
            >
              {loading
                ? t("groceryComparingBtn", {
                    done: String(doneCount),
                    total: String(items.length),
                  })
                : t("groceryCompareBtn")}
            </button>
          </div>
        </div>

        {/* Metro quick pincodes */}
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          {PINCODE_PRESETS.map((preset) => (
            <button
              key={preset.pin}
              type="button"
              onClick={() => setPincode(preset.pin)}
              className="border px-2.5 py-1 text-[11px] font-semibold transition"
              style={{
                backgroundColor:
                  pincode === preset.pin ? "var(--sd-brand-soft)" : "var(--sd-surface-muted)",
                borderColor:
                  pincode === preset.pin ? "var(--sd-brand)" : "var(--sd-border)",
                color:
                  pincode === preset.pin ? "var(--sd-brand-text)" : "var(--sd-text-secondary)",
                borderRadius: "var(--sd-radius-pill)",
              }}
            >
              {preset.pin} • {preset.city}
            </button>
          ))}
        </div>

        {errorMsg && (
          <div
            className="mt-3 border p-3 text-xs font-semibold"
            style={{
              backgroundColor: "var(--sd-danger-soft)",
              borderColor: "var(--sd-danger-border)",
              color: "var(--sd-danger-text)",
              borderRadius: "var(--sd-radius-md)",
            }}
          >
            {errorMsg}
          </div>
        )}
      </section>

      {/* Grocery List Builder (10-20 Items) */}
      <section
        className="space-y-3 border p-4 sm:p-5"
        style={{
          backgroundColor: "var(--sd-surface)",
          borderColor: "var(--sd-border)",
          borderRadius: "var(--sd-radius-xl)",
          boxShadow: "var(--sd-shadow-card)",
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-extrabold" style={{ color: "var(--sd-text)" }}>
              {t("groceryListTitle")}
            </h2>
            <span
              className="px-2 py-0.5 text-[11px] font-bold"
              style={{
                backgroundColor: "var(--sd-brand-soft)",
                color: "var(--sd-brand-text)",
                borderRadius: "var(--sd-radius-pill)",
              }}
            >
              {t("groceryCountBadge", { count: String(items.length) })}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setItems(DEFAULT_BASKET)}
            className="tap-target inline-flex items-center gap-1.5 border px-3 text-xs font-bold transition"
            style={{
              backgroundColor: "var(--sd-surface-muted)",
              borderColor: "var(--sd-border)",
              color: "var(--sd-text-secondary)",
              borderRadius: "var(--sd-radius-md)",
            }}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {t("groceryPresetBtn")}
          </button>
        </div>

        {/* Add Custom Item Form with Debounced Live Search */}
        <div ref={searchBoxRef} className="relative">
          <form onSubmit={handleAddItem} className="grid grid-cols-12 gap-2">
            <div className="relative col-span-12 sm:col-span-6">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2"
                style={{ color: "var(--sd-text-muted)" }}
              />
              <input
                type="text"
                value={newName}
                onFocus={() => {
                  if (newName.trim().length >= 2) setSuggestOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setSuggestOpen(false);
                }}
                onChange={(e) => setNewName(e.target.value)}
                placeholder={t("groceryItemPlaceholder")}
                aria-label={t("groceryItemPlaceholder")}
                className="tap-target w-full border pr-9 pl-9 text-sm outline-none"
                style={{
                  backgroundColor: "var(--sd-surface-muted)",
                  borderColor: "var(--sd-border-strong)",
                  color: "var(--sd-text)",
                  borderRadius: "var(--sd-radius-md)",
                }}
              />
              {suggestLoading && (
                <Loader2
                  className="absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 animate-spin"
                  style={{ color: "var(--sd-brand)" }}
                />
              )}
            </div>
            <input
              type="number"
              min={1}
              value={newQty}
              onChange={(e) => setNewQty(e.target.value)}
              placeholder={t("groceryQtyPlaceholder")}
              className="tap-target col-span-4 border px-3 text-sm outline-none sm:col-span-2"
              style={{
                backgroundColor: "var(--sd-surface-muted)",
                borderColor: "var(--sd-border-strong)",
                color: "var(--sd-text)",
                borderRadius: "var(--sd-radius-md)",
              }}
            />
            <select
              value={newUnit}
              onChange={(e) => setNewUnit(e.target.value as BaseUnit)}
              className="tap-target col-span-4 border px-2 text-sm font-semibold outline-none sm:col-span-2"
              style={{
                backgroundColor: "var(--sd-surface-muted)",
                borderColor: "var(--sd-border-strong)",
                color: "var(--sd-text)",
                borderRadius: "var(--sd-radius-md)",
              }}
            >
              <option value="g">g</option>
              <option value="ml">ml</option>
              <option value="pcs">pcs</option>
            </select>
            <button
              type="submit"
              disabled={items.length >= 20 || !newName.trim()}
              className="tap-target col-span-4 inline-flex items-center justify-center gap-1 text-xs font-extrabold transition disabled:opacity-50 sm:col-span-2"
              style={{
                backgroundColor: "var(--sd-accent)",
                color: "var(--sd-text-inverse)",
                borderRadius: "var(--sd-radius-md)",
              }}
            >
              <Plus className="h-4 w-4" />
              {t("groceryAddBtn")}
            </button>
          </form>

          {suggestOpen && newName.trim().length >= 2 && (
            <div
              className="mt-2 overflow-hidden border"
              style={{
                backgroundColor: "var(--sd-surface)",
                borderColor: "var(--sd-border-strong)",
                borderRadius: "var(--sd-radius-lg)",
                boxShadow: "var(--sd-shadow-elevated)",
              }}
            >
              {/* Always let the user add their typed search term directly alongside live matches */}
              <button
                type="button"
                disabled={items.length >= 20}
                onClick={() =>
                  appendBasketItem(newName.trim(), Number(newQty) || 1, newUnit)
                }
                className="tap-target flex w-full items-center justify-between gap-3 border-b px-3.5 py-2.5 text-left transition disabled:opacity-50"
                style={{
                  backgroundColor: "var(--sd-brand-soft)",
                  borderColor: "var(--sd-border)",
                }}
              >
                <div className="min-w-0 flex-1">
                  <div
                    className="truncate text-xs font-extrabold sm:text-sm"
                    style={{ color: "var(--sd-brand-text)" }}
                  >
                    {t("grocerySearchAddTerm", { term: newName.trim() })}
                  </div>
                  <div
                    className="text-[11px] font-semibold"
                    style={{ color: "var(--sd-text-secondary)" }}
                  >
                    {t("groceryTypedTermHint")} •{" "}
                    {formatTargetQty(Math.max(1, Math.round(Number(newQty) || 1)), newUnit)}
                  </div>
                </div>
                <span
                  className="inline-flex shrink-0 items-center gap-1 px-2.5 py-1 text-xs font-extrabold"
                  style={{
                    backgroundColor: "var(--sd-brand)",
                    color: "var(--sd-text-inverse)",
                    borderRadius: "var(--sd-radius-md)",
                  }}
                >
                  <Plus className="h-3.5 w-3.5" />
                  {t("groceryAddBtn")}
                </span>
              </button>

              <div className="max-h-72 overflow-y-auto divide-y" style={{ borderColor: "var(--sd-border)" }}>
                {suggestLoading ? (
                  <div className="space-y-2 p-3">
                    <div
                      className="flex items-center gap-2 text-xs font-semibold"
                      style={{ color: "var(--sd-text-secondary)" }}
                    >
                      <Loader2 className="h-3.5 w-3.5 animate-spin" style={{ color: "var(--sd-brand)" }} />
                      <span>{t("grocerySearchingSuggestions", { term: newName.trim() })}</span>
                    </div>
                    <div className="sd-skeleton h-11" style={{ borderRadius: "var(--sd-radius-md)" }} />
                    <div className="sd-skeleton h-11" style={{ borderRadius: "var(--sd-radius-md)" }} />
                  </div>
                ) : suggestions.length > 0 ? (
                  <>
                    <div
                      className="px-3.5 py-1.5 text-[11px] font-bold"
                      style={{
                        backgroundColor: "var(--sd-surface-muted)",
                        color: "var(--sd-text-muted)",
                      }}
                    >
                      {t("grocerySuggestionsHeading", { pin: pincode.trim() })}
                    </div>
                    {suggestions.map((suggestion) => (
                      <button
                        key={suggestion.id}
                        type="button"
                        disabled={items.length >= 20}
                        onClick={() => handleSelectSuggestion(suggestion)}
                        className="tap-target flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition hover:opacity-90 disabled:opacity-50"
                        style={{ backgroundColor: "var(--sd-surface)" }}
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-2.5">
                          {suggestion.imageUrl ? (
                            <img
                              src={suggestion.imageUrl}
                              alt=""
                              className="h-9 w-9 shrink-0 border object-contain p-0.5"
                              style={{
                                backgroundColor: "var(--sd-surface-muted)",
                                borderColor: "var(--sd-border)",
                                borderRadius: "var(--sd-radius-sm)",
                              }}
                            />
                          ) : (
                            <div
                              className="flex h-9 w-9 shrink-0 items-center justify-center border"
                              style={{
                                backgroundColor: "var(--sd-surface-muted)",
                                borderColor: "var(--sd-border)",
                                borderRadius: "var(--sd-radius-sm)",
                                color: "var(--sd-text-muted)",
                              }}
                            >
                              <ShoppingBasket className="h-4 w-4" />
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div
                              className="line-clamp-2 text-xs font-bold sm:text-sm"
                              style={{ color: "var(--sd-text)" }}
                            >
                              {suggestion.title}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                              <span
                                className="px-1.5 py-0.5 font-bold"
                                style={{
                                  backgroundColor: "var(--sd-surface-muted)",
                                  color: "var(--sd-text-secondary)",
                                  borderRadius: "var(--sd-radius-sm)",
                                }}
                              >
                                {suggestion.storeName}
                              </span>
                              {suggestion.packLabel && (
                                <span
                                  className="font-semibold"
                                  style={{ color: "var(--sd-brand-text)" }}
                                >
                                  {suggestion.packLabel}
                                </span>
                              )}
                              <span
                                className="font-extrabold"
                                style={{ color: "var(--sd-text)" }}
                              >
                                {formatInr(suggestion.pricePaise)}
                              </span>
                              {suggestion.unitPricePaise && suggestion.rateUnit && (
                                <span style={{ color: "var(--sd-text-muted)" }}>
                                  (
                                  {t("groceryPerUnit", {
                                    price: formatInr(suggestion.unitPricePaise).replace("₹", ""),
                                    unit: suggestion.rateUnit,
                                  })}
                                  )
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        <span
                          className="inline-flex shrink-0 items-center gap-1 border px-2.5 py-1 text-xs font-bold"
                          style={{
                            backgroundColor: "var(--sd-surface-muted)",
                            borderColor: "var(--sd-border-strong)",
                            color: "var(--sd-text)",
                            borderRadius: "var(--sd-radius-md)",
                          }}
                        >
                          <Plus className="h-3.5 w-3.5" />
                          {t("groceryAddBtn")}
                        </span>
                      </button>
                    ))}
                  </>
                ) : (
                  <div
                    className="p-3.5 text-xs"
                    style={{ color: "var(--sd-text-muted)" }}
                  >
                    {t("groceryNoSuggestions", {
                      term: suggestQuery || newName.trim(),
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Basket Items Chips */}
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item, idx) => (
            <div
              key={item.id}
              className="flex items-center justify-between gap-2 border px-3 py-2"
              style={{
                backgroundColor: "var(--sd-surface-muted)",
                borderColor: "var(--sd-border)",
                borderRadius: "var(--sd-radius-md)",
              }}
            >
              <div className="min-w-0 flex-1">
                <span
                  className="mr-1.5 text-[11px] font-bold"
                  style={{ color: "var(--sd-text-muted)" }}
                >
                  {idx + 1}.
                </span>
                <span
                  className="text-xs font-bold"
                  style={{ color: "var(--sd-text)" }}
                >
                  {item.query}
                </span>
                <span
                  className="ml-1.5 text-[11px] font-semibold"
                  style={{ color: "var(--sd-brand-text)" }}
                >
                  • {formatTargetQty(item.targetQtyValue, item.targetQtyUnit)}
                </span>
              </div>
              <button
                type="button"
                aria-label={`Remove ${item.query}`}
                onClick={() => handleRemoveItem(item.id)}
                className="flex h-8 w-8 shrink-0 items-center justify-center transition"
                style={{ color: "var(--sd-text-muted)" }}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
        <p className="text-[11px]" style={{ color: "var(--sd-text-muted)" }}>
          {t("groceryMaxItemsHint")}
        </p>
      </section>

      {/* Loading Skeleton */}
      {loading && results.length === 0 && (
        <section
          className="space-y-3 border p-5"
          style={{
            backgroundColor: "var(--sd-surface)",
            borderColor: "var(--sd-border)",
            borderRadius: "var(--sd-radius-xl)",
          }}
        >
          <div className="text-sm font-bold" style={{ color: "var(--sd-brand)" }}>
            {t("groceryComparingBtn", {
              done: String(doneCount),
              total: String(items.length),
            })}
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="sd-skeleton h-28"
                style={{ borderRadius: "var(--sd-radius-lg)" }}
              />
            ))}
          </div>
        </section>
      )}

      {/* Store Basket Summary Cards */}
      {results.length > 0 && (
        <section
          className="space-y-4 border p-4 sm:p-6"
          style={{
            backgroundColor: "var(--sd-surface)",
            borderColor: "var(--sd-border)",
            borderRadius: "var(--sd-radius-xl)",
            boxShadow: "var(--sd-shadow-card)",
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Store className="h-4 w-4" style={{ color: "var(--sd-brand)" }} />
              <h2 className="text-base font-extrabold" style={{ color: "var(--sd-text)" }}>
                {t("grocerySummaryTitle")}
              </h2>
            </div>
          </div>

          <div
            className={`grid gap-3 ${
              visibleStores.length === 4 ? "sm:grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-3"
            }`}
          >
            {storeSummaries.map((s) => {
              const dmartUnavailable =
                s.storeId === "dmart" && dmartInfo && !dmartInfo.serviceable;
              return (
                <div
                  key={s.storeId}
                  className="flex flex-col justify-between gap-2 border p-4"
                  style={{
                    backgroundColor: s.isBest
                      ? "var(--sd-brand-soft)"
                      : "var(--sd-surface-muted)",
                    borderColor: s.isBest
                      ? "var(--sd-brand)"
                      : "var(--sd-border)",
                    borderRadius: "var(--sd-radius-lg)",
                  }}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="text-sm font-extrabold"
                        style={{ color: "var(--sd-text)" }}
                      >
                        {s.storeId === "amazon_in"
                          ? t("groceryAmazonFallbackLabel")
                          : s.name}
                      </span>
                      {s.isBest && (
                        <span
                          className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-extrabold"
                          style={{
                            backgroundColor: "var(--sd-brand)",
                            color: "var(--sd-text-inverse)",
                            borderRadius: "var(--sd-radius-pill)",
                          }}
                        >
                          <CheckCircle2 className="h-3 w-3" />
                          {t("groceryBestBadge")}
                        </span>
                      )}
                    </div>
                    <div
                      className="mt-0.5 text-xs font-semibold"
                      style={{ color: "var(--sd-text-muted)" }}
                    >
                      {dmartUnavailable
                        ? t("groceryNotServiceable", { pin: pincode })
                        : t("groceryMatchedCount", {
                            matched: String(s.matchedCount),
                            total: String(results.length),
                          })}
                    </div>
                  </div>

                  {s.matchedCount > 0 && (
                    <div className="space-y-1 pt-1 text-xs">
                      <div className="flex justify-between">
                        <span style={{ color: "var(--sd-text-secondary)" }}>
                          {t("grocerySubtotalLabel")}
                        </span>
                        <span className="font-price font-bold">
                          {formatInr(s.subtotalPaise)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span style={{ color: "var(--sd-text-secondary)" }}>
                          {t("groceryDeliveryLabel")}
                        </span>
                        <span className="font-price font-bold">
                          {s.storeId === "dmart" && dmartMode === "pickup"
                            ? t("groceryPickupTag")
                            : s.deliveryFeePaise === 0
                              ? t("groceryFreeDeliveryTag")
                              : formatInr(s.deliveryFeePaise)}
                        </span>
                      </div>
                      {s.freeDeliveryGapPaise !== null &&
                        s.freeDeliveryGapPaise > 0 && (
                          <div
                            className="text-[11px] font-semibold"
                            style={{ color: "var(--sd-accent-text)" }}
                          >
                            {t("groceryFreeGapHint", {
                              amount: formatInr(s.freeDeliveryGapPaise),
                            })}
                          </div>
                        )}
                      <div
                        className="mt-1 flex items-baseline justify-between border-t pt-2"
                        style={{ borderColor: "var(--sd-border)" }}
                      >
                        <span
                          className="font-bold"
                          style={{ color: "var(--sd-text)" }}
                        >
                          {t("groceryTotalLabel")}
                        </span>
                        <PriceTag paise={s.totalPaise} size="md" />
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div
            className="flex items-start gap-2 border p-3 text-xs leading-relaxed"
            style={{
              backgroundColor: "var(--sd-warning-soft)",
              borderColor: "var(--sd-warning-border)",
              color: "var(--sd-warning-text)",
              borderRadius: "var(--sd-radius-md)",
            }}
          >
            <Info className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{t("groceryFeeNote")}</span>
          </div>

          {/* Item-by-Item Breakdown */}
          <div className="space-y-3 pt-1">
            {results.map((row) => {
              const lowestUnit = Math.min(
                ...visibleStores
                  .map((id) => row.offers[id]?.unitPricePaise ?? Infinity)
                  .filter((v) => Number.isFinite(v) && v > 0)
              );

              return (
                <div
                  key={row.id}
                  className="space-y-2.5 border p-3.5 sm:p-4"
                  style={{
                    backgroundColor: "var(--sd-surface-muted)",
                    borderColor: "var(--sd-border)",
                    borderRadius: "var(--sd-radius-lg)",
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div
                      className="text-sm font-extrabold"
                      style={{ color: "var(--sd-text)" }}
                    >
                      {row.query}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className="text-[11px] font-semibold"
                        style={{ color: "var(--sd-text-muted)" }}
                      >
                        {t("groceryQuickCompareRow")}
                      </span>
                      {row.quickLinks.map((ql) => (
                        <a
                          key={ql.siteId}
                          href={ql.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 border px-2 py-0.5 text-[11px] font-bold transition"
                          style={{
                            backgroundColor: "var(--sd-surface)",
                            borderColor: "var(--sd-border)",
                            color: "var(--sd-text-secondary)",
                            borderRadius: "var(--sd-radius-pill)",
                          }}
                        >
                          {ql.siteName}
                          <ExternalLink className="h-2.5 w-2.5" />
                        </a>
                      ))}
                    </div>
                  </div>

                  <div
                    className={`grid gap-2 ${
                      visibleStores.length === 4
                        ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4"
                        : "grid-cols-1 sm:grid-cols-3"
                    }`}
                  >
                    {visibleStores.map((storeId) => {
                      const offer = row.offers[storeId] as
                        | GroceryStoreOffer
                        | undefined;
                      const storeLabel =
                        storeId === "amazon_in"
                          ? t("groceryAmazonFallbackLabel")
                          : STORE_FEE_POLICIES[storeId].name;
                      const isCheapestRate =
                        offer?.status === "found" &&
                        Boolean(offer.unitPricePaise) &&
                        offer.unitPricePaise === lowestUnit;

                      return (
                        <div
                          key={storeId}
                          className="flex flex-col justify-between gap-1.5 border p-3"
                          style={{
                            backgroundColor: "var(--sd-surface)",
                            borderColor: isCheapestRate
                              ? "var(--sd-brand)"
                              : "var(--sd-border)",
                            borderRadius: "var(--sd-radius-md)",
                          }}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span
                              className="text-[11px] font-extrabold"
                              style={{ color: "var(--sd-brand-text)" }}
                            >
                              {storeLabel}
                            </span>
                            {offer?.packLabel && (
                              <span
                                className="px-1.5 py-0.5 text-[10px] font-bold"
                                style={{
                                  backgroundColor: "var(--sd-surface-muted)",
                                  color: "var(--sd-text-secondary)",
                                  borderRadius: "var(--sd-radius-sm)",
                                }}
                              >
                                {offer.packLabel}
                              </span>
                            )}
                          </div>

                          {offer?.status === "found" && offer.pricePaise ? (
                            <>
                              <div
                                className="line-clamp-2 text-xs font-semibold"
                                style={{ color: "var(--sd-text)" }}
                              >
                                {offer.title}
                              </div>
                              <div className="flex items-end justify-between gap-2 pt-1">
                                <div>
                                  <PriceTag paise={offer.pricePaise} size="sm" />
                                  {offer.unitPricePaise && offer.rateUnit && (
                                    <div
                                      className="mt-0.5 text-[11px] font-bold"
                                      style={{
                                        color: isCheapestRate
                                          ? "var(--sd-brand-text)"
                                          : "var(--sd-text-muted)",
                                      }}
                                    >
                                      {t("groceryUnitRateLabel")}{" "}
                                      {formatInr(offer.unitPricePaise)}/{offer.rateUnit}
                                    </div>
                                  )}
                                </div>
                                {offer.url && (
                                  <a
                                    href={offer.url}
                                    target="_blank"
                                    rel="noreferrer"
                                    aria-label={`Open on ${storeLabel}`}
                                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center border"
                                    style={{
                                      borderColor: "var(--sd-border)",
                                      color: "var(--sd-text-secondary)",
                                      borderRadius: "var(--sd-radius-sm)",
                                    }}
                                  >
                                    <ExternalLink className="h-3.5 w-3.5" />
                                  </a>
                                )}
                              </div>
                            </>
                          ) : (
                            <div
                              className="py-2 text-xs font-medium"
                              style={{ color: "var(--sd-text-muted)" }}
                            >
                              {offer?.status === "not_serviceable"
                                ? t("groceryNotServiceable", { pin: pincode })
                                : offer?.status === "blocked"
                                  ? t("groceryBlocked")
                                  : t("groceryNotFound")}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
