import { FormEvent, useEffect, useState } from "react";
import { Bell, CheckCircle2, ExternalLink, Layers, Package } from "lucide-react";
import { api, formatInr, mergeStoreOffers } from "../api/client";
import { withAmazonAffiliateTag } from "../utils/affiliate";
import { useI18n } from "../i18n";
import type {
  CrossStoreOffer,
  ProductDetailView,
  TargetMode,
} from "../types/api";
import { CrossStoreOffers } from "./CrossStoreOffers";
import { DiscountVerdictBadge } from "./DiscountVerdictBadge";
import { PriceHistoryChart } from "./PriceHistoryChart";
import { PriceTag } from "./PriceTag";
import { SaleHintBanner } from "./SaleHintBanner";

interface ProductViewProps {
  detail: ProductDetailView;
  isSignedIn: boolean;
  savingTrack: boolean;
  trackSaved: boolean;
  onSaveTrack: (mode: TargetMode, targetPricePaise: number | null) => Promise<void>;
  onInspectUrl?: (url: string) => void;
  onRequireAuth: () => void;
}

export function ProductViewSkeleton() {
  const { t } = useI18n();
  return (
    <section
      className="space-y-4 border p-5 sm:p-6"
      style={{
        backgroundColor: "var(--sd-surface)",
        borderColor: "var(--sd-border)",
        borderRadius: "var(--sd-radius-xl)",
        boxShadow: "var(--sd-shadow-card)",
      }}
    >
      <div className="space-y-1">
        <div className="text-sm font-bold" style={{ color: "var(--sd-brand)" }}>
          {t("loadingTitle")}
        </div>
        <div className="text-xs" style={{ color: "var(--sd-text-muted)" }}>
          {t("loadingSubtitle")}
        </div>
      </div>
      <div className="flex flex-col gap-4 sm:flex-row">
        <div
          className="sd-skeleton h-28 w-28 shrink-0"
          style={{ borderRadius: "var(--sd-radius-lg)" }}
        />
        <div className="flex-1 space-y-3">
          <div
            className="sd-skeleton h-5 w-28"
            style={{ borderRadius: "var(--sd-radius-sm)" }}
          />
          <div
            className="sd-skeleton h-7 w-4/5"
            style={{ borderRadius: "var(--sd-radius-sm)" }}
          />
          <div
            className="sd-skeleton h-9 w-40"
            style={{ borderRadius: "var(--sd-radius-sm)" }}
          />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="sd-skeleton h-16"
            style={{ borderRadius: "var(--sd-radius-md)" }}
          />
        ))}
      </div>
      <div
        className="sd-skeleton h-48 w-full"
        style={{ borderRadius: "var(--sd-radius-lg)" }}
      />
    </section>
  );
}

export function ProductView({
  detail,
  isSignedIn,
  savingTrack,
  trackSaved,
  onSaveTrack,
  onInspectUrl,
  onRequireAuth,
}: ProductViewProps) {
  const { t } = useI18n();
  const { product, stats, history, sale_hints } = detail;

  const suggestedRupees = product.current_price_paise
    ? Math.max(1, Math.floor((product.current_price_paise * 0.9) / 100))
    : 999;

  const [mode, setMode] = useState<TargetMode>("exact_price");
  const [targetRupees, setTargetRupees] = useState(String(suggestedRupees));
  const [compareOffers, setCompareOffers] = useState<CrossStoreOffer[]>([]);
  const [compareLoading, setCompareLoading] = useState(false);
  const [showAllVariants, setShowAllVariants] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setCompareLoading(true);
    setCompareOffers([]);
    Promise.all([
      api.compareProduct(product.id).catch(() => [] as CrossStoreOffer[]),
      api.compareAcrossEdge(product.title, product.site).catch(() => [] as CrossStoreOffer[]),
    ])
      .then(([backendOffers, edgeOffers]) => {
        if (cancelled) return;
        const allowedIds = new Set(backendOffers.map((o) => o.site_id));
        const filteredEdge = edgeOffers.filter((o) => allowedIds.has(o.site_id));
        setCompareOffers(mergeStoreOffers(backendOffers, filteredEdge));
      })
      .finally(() => {
        if (!cancelled) setCompareLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [product.id, product.title, product.site]);

  const parsedTargetPaise =
    mode === "exact_price"
      ? Math.round(Number(targetRupees || 0) * 100) || null
      : null;

  const chartTargetLine =
    mode === "exact_price"
      ? parsedTargetPaise
      : mode === "below_three_month_lowest"
        ? stats.lowest_3m_paise
        : stats.lowest_6m_paise;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!isSignedIn) {
      onRequireAuth();
      return;
    }
    await onSaveTrack(mode, parsedTargetPaise);
  };

  return (
    <section id="product-section" className="scroll-mt-24 space-y-5 pt-1">
      <SaleHintBanner hints={sale_hints} />

      <div className="grid gap-5 lg:grid-cols-12">
        <div
          className="space-y-5 border p-5 sm:p-6 lg:col-span-8"
          style={{
            backgroundColor: "var(--sd-surface)",
            borderColor: "var(--sd-border)",
            borderRadius: "var(--sd-radius-xl)",
            boxShadow: "var(--sd-shadow-card)",
          }}
        >
          {/* Product Header */}
          <div className="flex flex-col gap-4 sm:flex-row">
            <div
              className="flex h-28 w-28 shrink-0 items-center justify-center overflow-hidden border p-2"
              style={{
                backgroundColor: "var(--sd-surface-muted)",
                borderColor: "var(--sd-border)",
                borderRadius: "var(--sd-radius-lg)",
              }}
            >
              {product.image_url ? (
                <img
                  src={product.image_url}
                  alt={product.title}
                  className="h-full w-full object-contain"
                />
              ) : (
                <Package
                  className="h-9 w-9"
                  style={{ color: "var(--sd-text-muted)" }}
                />
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="px-2.5 py-0.5 text-[11px] font-bold"
                  style={{
                    backgroundColor: "var(--sd-brand)",
                    color: "var(--sd-text-inverse)",
                    borderRadius: "var(--sd-radius-sm)",
                  }}
                >
                  {product.site_name}
                </span>
                <span
                  className="px-2.5 py-0.5 text-[11px] font-bold"
                  style={{
                    backgroundColor: product.in_stock
                      ? "var(--sd-success-bg)"
                      : "var(--sd-danger-bg)",
                    color: product.in_stock
                      ? "var(--sd-success-text)"
                      : "var(--sd-danger-text)",
                    borderRadius: "var(--sd-radius-sm)",
                  }}
                >
                  {product.in_stock ? t("inStock") : t("outOfStock")}
                </span>
                {product.quantity && (
                  <span
                    className="border px-2 py-0.5 text-[11px] font-semibold"
                    style={{
                      backgroundColor: "var(--sd-surface-muted)",
                      borderColor: "var(--sd-border)",
                      color: "var(--sd-text-secondary)",
                      borderRadius: "var(--sd-radius-sm)",
                    }}
                  >
                    {product.quantity}
                  </span>
                )}
              </div>

              <h2
                className="mt-2 text-lg font-extrabold leading-snug sm:text-xl"
                style={{ color: "var(--sd-text)" }}
              >
                {product.title}
              </h2>

              <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <div
                    className="text-xs font-semibold"
                    style={{ color: "var(--sd-text-muted)" }}
                  >
                    {t("currentPrice")}
                  </div>
                  <div className="mt-1">
                    <PriceTag paise={product.current_price_paise} size="xl" />
                  </div>
                </div>

                <a
                  href={withAmazonAffiliateTag(product.url)}
                  target="_blank"
                  rel="noreferrer"
                  className="tap-target inline-flex items-center gap-1.5 border px-4 text-xs font-bold transition"
                  style={{
                    backgroundColor: "var(--sd-surface-muted)",
                    borderColor: "var(--sd-border-strong)",
                    color: "var(--sd-text)",
                    borderRadius: "var(--sd-radius-md)",
                  }}
                >
                  {t("openStore", { site: product.site_name })}
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          </div>

          {/* Key Extrema Grid */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <StatPill
              label={t("lowestAllTime")}
              paise={stats.lowest_all_time_paise}
              accent
            />
            <StatPill label={t("avg90dLabel")} paise={stats.avg_90d_paise} />
            <StatPill label={t("lowest3m")} paise={stats.lowest_3m_paise} />
            <StatPill label={t("highestAllTime")} paise={stats.highest_all_time_paise} />
          </div>

          {/* Main Feature: Real / Fake Discount Verdict right above the Graph */}
          <DiscountVerdictBadge
            verdict={stats.verdict}
            avg90dPaise={stats.avg_90d_paise}
          />

          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3
                  className="text-sm font-extrabold"
                  style={{ color: "var(--sd-text)" }}
                >
                  {t("priceHistoryTitle")}
                </h3>
                <p
                  className="text-xs"
                  style={{ color: "var(--sd-text-muted)" }}
                >
                  {t("priceHistorySub")}
                </p>
              </div>
              <span
                className="px-2.5 py-1 text-[11px] font-bold"
                style={{
                  backgroundColor: "var(--sd-surface-muted)",
                  color: "var(--sd-text-secondary)",
                  borderRadius: "var(--sd-radius-sm)",
                }}
              >
                {t("pointsLabel", { count: history.length })}
              </span>
            </div>
            <PriceHistoryChart history={history} targetPaise={chartTargetLine} />
          </div>

          {product.variants && product.variants.length > 0 && (
            <div
              className="space-y-3 border p-4 sm:p-5"
              style={{
                backgroundColor: "var(--sd-surface-muted)",
                borderColor: "var(--sd-border)",
                borderRadius: "var(--sd-radius-lg)",
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Layers className="h-4 w-4" style={{ color: "var(--sd-brand)" }} />
                  <div>
                    <h3
                      className="text-sm font-extrabold"
                      style={{ color: "var(--sd-text)" }}
                    >
                      {t("variantsTitle")}
                    </h3>
                    <p className="text-xs" style={{ color: "var(--sd-text-muted)" }}>
                      {t("variantClickHint")}
                    </p>
                  </div>
                </div>
                <span
                  className="px-2.5 py-0.5 text-[11px] font-bold"
                  style={{
                    backgroundColor: "var(--sd-brand-soft)",
                    color: "var(--sd-brand-text)",
                    borderRadius: "var(--sd-radius-sm)",
                  }}
                >
                  {t("variantsCount", { count: String(product.variants.length) })}
                </span>
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                {(showAllVariants ? product.variants : product.variants.slice(0, 8)).map(
                  (variant, idx) => {
                    const clickable = Boolean(
                      variant.url && onInspectUrl && !variant.is_selected
                    );
                    return (
                      <button
                        key={`${variant.label}-${idx}`}
                        type="button"
                        disabled={!clickable}
                        onClick={() => {
                          if (variant.url && onInspectUrl) {
                            onInspectUrl(variant.url);
                          }
                        }}
                        className="tap-target flex items-center justify-between gap-2 border px-3.5 py-2.5 text-left transition"
                        style={{
                          backgroundColor: variant.is_selected
                            ? "var(--sd-brand-soft)"
                            : "var(--sd-surface)",
                          borderColor: variant.is_selected
                            ? "var(--sd-brand)"
                            : "var(--sd-border)",
                          borderRadius: "var(--sd-radius-md)",
                          cursor: clickable ? "pointer" : "default",
                        }}
                      >
                        <div className="min-w-0 flex-1">
                          <div
                            className="truncate text-xs font-bold"
                            style={{ color: "var(--sd-text)" }}
                          >
                            {variant.label}
                          </div>
                          {variant.is_selected && (
                            <span
                              className="mt-0.5 inline-block text-[11px] font-semibold"
                              style={{ color: "var(--sd-brand-text)" }}
                            >
                              {t("variantSelectedBadge")}
                            </span>
                          )}
                        </div>
                        {variant.price_paise !== null && (
                          <div className="shrink-0">
                            <PriceTag paise={variant.price_paise} size="sm" />
                          </div>
                        )}
                      </button>
                    );
                  }
                )}
              </div>

              {product.variants.length > 8 && (
                <button
                  type="button"
                  onClick={() => setShowAllVariants((prev) => !prev)}
                  className="tap-target inline-flex items-center border px-3.5 text-xs font-bold transition"
                  style={{
                    backgroundColor: "var(--sd-surface)",
                    borderColor: "var(--sd-border-strong)",
                    color: "var(--sd-text)",
                    borderRadius: "var(--sd-radius-md)",
                  }}
                >
                  {showAllVariants
                    ? t("variantsShowLess")
                    : t("variantsShowAll", { count: String(product.variants.length) })}
                </button>
              )}
            </div>
          )}

          <CrossStoreOffers
            offers={compareOffers}
            loading={compareLoading}
            currentPricePaise={product.current_price_paise}
            currentSiteName={product.site_name}
            currentTitle={product.title}
          />
        </div>

        {/* Target Alert Configurator */}
        <form
          onSubmit={handleSubmit}
          className="flex flex-col justify-between border p-5 sm:p-6 lg:col-span-4"
          style={{
            backgroundColor: "var(--sd-surface)",
            borderColor: "var(--sd-border)",
            borderRadius: "var(--sd-radius-xl)",
            boxShadow: "var(--sd-shadow-card)",
          }}
        >
          <div>
            <div className="flex items-center gap-2">
              <Bell
                className="h-5 w-5"
                style={{ color: "var(--sd-brand)" }}
              />
              <h3
                className="text-base font-extrabold"
                style={{ color: "var(--sd-text)" }}
              >
                {t("targetCardTitle")}
              </h3>
            </div>

            <div className="mt-4 space-y-2.5">
              {(
                [
                  ["exact_price", t("targetModeExact")],
                  ["below_three_month_lowest", t("targetMode3m")],
                  ["below_six_month_lowest", t("targetMode6m")],
                ] as [TargetMode, string][]
              ).map(([m, label]) => {
                const selected = mode === m;
                return (
                  <label
                    key={m}
                    className="tap-target flex cursor-pointer items-center gap-3 border px-3.5 py-2.5 text-sm font-bold transition"
                    style={{
                      backgroundColor: selected
                        ? "var(--sd-brand-soft)"
                        : "var(--sd-surface-muted)",
                      borderColor: selected
                        ? "var(--sd-brand)"
                        : "var(--sd-border)",
                      color: selected
                        ? "var(--sd-brand-text)"
                        : "var(--sd-text-secondary)",
                      borderRadius: "var(--sd-radius-md)",
                    }}
                  >
                    <input
                      type="radio"
                      name="targetMode"
                      checked={selected}
                      onChange={() => setMode(m)}
                      style={{ accentColor: "var(--sd-brand)" }}
                    />
                    <span>{label}</span>
                  </label>
                );
              })}
            </div>

            {mode === "exact_price" ? (
              <div className="mt-4">
                <div
                  className="flex min-h-[50px] items-center gap-1 border px-3.5 transition"
                  style={{
                    backgroundColor: "var(--sd-surface-muted)",
                    borderColor: "var(--sd-border-strong)",
                    borderRadius: "var(--sd-radius-md)",
                  }}
                >
                  <span
                    className="font-price select-none text-base font-bold"
                    style={{ color: "var(--sd-text-muted)" }}
                  >
                    ₹
                  </span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    step="1"
                    value={targetRupees}
                    onChange={(e) => setTargetRupees(e.target.value)}
                    placeholder={t("targetInputPlaceholder")}
                    dir="ltr"
                    className="font-price w-full bg-transparent text-left text-base font-bold outline-none"
                    style={{ color: "var(--sd-text)" }}
                    required
                  />
                </div>
              </div>
            ) : (
              <p
                className="mt-4 p-3.5 text-xs leading-relaxed font-medium"
                style={{
                  backgroundColor: "var(--sd-surface-muted)",
                  color: "var(--sd-text-secondary)",
                  borderRadius: "var(--sd-radius-md)",
                }}
              >
                {(() => {
                  const refPrice =
                    mode === "below_three_month_lowest"
                      ? stats.lowest_3m_paise
                      : stats.lowest_6m_paise;
                  if (!refPrice) return t("targetHintNoBaseline");
                  return mode === "below_three_month_lowest"
                    ? t("targetHint3m", { price: formatInr(refPrice) })
                    : t("targetHint6m", { price: formatInr(refPrice) });
                })()}
              </p>
            )}
          </div>

          <div className="mt-6 space-y-3">
            {!isSignedIn && (
              <p
                className="text-xs font-medium"
                style={{ color: "var(--sd-text-muted)" }}
              >
                {t("loginToTrackPrompt")}
              </p>
            )}
            <button
              type="submit"
              disabled={savingTrack}
              className="min-h-[50px] w-full px-4 text-sm font-extrabold transition disabled:opacity-60"
              style={{
                backgroundColor: "var(--sd-brand)",
                color: "var(--sd-text-inverse)",
                borderRadius: "var(--sd-radius-md)",
              }}
            >
              {savingTrack ? t("savingAlertBtn") : t("saveAlertBtn")}
            </button>

            {trackSaved && (
              <div
                className="flex items-center gap-2 border p-3 text-xs font-bold"
                style={{
                  backgroundColor: "var(--sd-success-bg)",
                  borderColor: "var(--sd-success-border)",
                  color: "var(--sd-success-text)",
                  borderRadius: "var(--sd-radius-md)",
                }}
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                {t("alertSavedMsg")}
              </div>
            )}
          </div>
        </form>
      </div>
    </section>
  );
}

function StatPill({
  label,
  paise,
  accent,
}: {
  label: string;
  paise: number | null;
  accent?: boolean;
}) {
  return (
    <div
      className="border p-3"
      style={{
        backgroundColor: "var(--sd-surface-muted)",
        borderColor: "var(--sd-border)",
        borderRadius: "var(--sd-radius-md)",
      }}
    >
      <div
        className="text-[11px] font-bold"
        style={{ color: "var(--sd-text-muted)" }}
      >
        {label}
      </div>
      <div className="mt-1">
        <PriceTag
          paise={paise}
          size="md"
          colorVar={accent ? "var(--sd-success-text)" : "var(--sd-text)"}
        />
      </div>
    </div>
  );
}
