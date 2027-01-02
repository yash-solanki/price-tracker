import { CheckCircle2, ExternalLink, Store } from "lucide-react";
import { formatInr } from "../api/client";
import { withAmazonAffiliateTag } from "../utils/affiliate";
import { useI18n } from "../i18n";
import type { CrossStoreOffer } from "../types/api";
import {
  computePerKgOrLiterRate,
  parseQuantityFromText,
} from "../utils/groceryMath";
import { PriceTag } from "./PriceTag";

interface CrossStoreOffersProps {
  offers: CrossStoreOffer[];
  loading: boolean;
  currentPricePaise: number | null;
  currentSiteName?: string;
  currentTitle?: string;
  titleOverride?: string;
  subtitleOverride?: string;
}

export function CrossStoreOffers({
  offers,
  loading,
  currentPricePaise,
  currentSiteName,
  currentTitle,
  titleOverride,
  subtitleOverride,
}: CrossStoreOffersProps) {
  const { t } = useI18n();

  if (!loading && offers.length === 0) {
    return null;
  }

  const rawFound = offers.filter(
    (o): o is Extract<CrossStoreOffer, { status: "found" }> =>
      o.status === "found"
  );

  // Ensure size & per-kg/L rate are populated even when fallback sources didn't include them.
  const enrichedFound = rawFound.map((o) => {
    const fallbackRate =
      o.quantity_label && o.rate_per_unit_paise
        ? null
        : computePerKgOrLiterRate(o.price_paise, parseQuantityFromText(o.title));
    return {
      offer: o,
      quantityLabel: o.quantity_label ?? fallbackRate?.quantityLabel ?? null,
      unitValue: o.unit_value ?? fallbackRate?.unitValue ?? null,
      unitKind: o.unit_kind ?? fallbackRate?.unitKind ?? null,
      ratePerUnitPaise: o.rate_per_unit_paise ?? fallbackRate?.ratePerUnitPaise ?? null,
      rateUnitLabel: o.rate_unit_label ?? fallbackRate?.rateUnitLabel ?? null,
    };
  });

  const currentRate =
    currentPricePaise !== null && currentTitle
      ? computePerKgOrLiterRate(currentPricePaise, parseQuantityFromText(currentTitle))
      : null;

  // Check if pack sizes are aligned across offers (within ±30%) or mixed.
  const allUnitValues = enrichedFound
    .map((x) => (x.unitValue ? { v: x.unitValue, k: x.unitKind } : null))
    .filter((x): x is { v: number; k: string | null } => x !== null);
  if (currentRate) {
    allUnitValues.push({ v: currentRate.unitValue, k: currentRate.unitKind });
  }
  const hasAnyUnit = allUnitValues.length > 0;
  const distinctKinds = new Set(allUnitValues.map((u) => u.k));
  const minU = hasAnyUnit ? Math.min(...allUnitValues.map((u) => u.v)) : 0;
  const maxU = hasAnyUnit ? Math.max(...allUnitValues.map((u) => u.v)) : 0;
  const someMissingUnitWhenSized =
    hasAnyUnit && enrichedFound.some((x) => x.unitValue === null);
  const isMixedSizes =
    hasAnyUnit &&
    (distinctKinds.size > 1 ||
      (minU > 0 && maxU / minU > 1.3) ||
      someMissingUnitWhenSized);

  const sortedFound = [...enrichedFound].sort((a, b) => {
    if (isMixedSizes) {
      const ra = a.ratePerUnitPaise ?? Number.MAX_SAFE_INTEGER;
      const rb = b.ratePerUnitPaise ?? Number.MAX_SAFE_INTEGER;
      if (ra !== rb) return ra - rb;
    }
    return a.offer.price_paise - b.offer.price_paise;
  });

  const unavailableOffers = offers.filter((o) => o.status !== "found");

  // Same-size savings banner vs mixed-size per-kg/L best-value banner.
  const allPrices = sortedFound.map((x) => x.offer.price_paise);
  if (currentPricePaise !== null && currentPricePaise > 0) {
    allPrices.push(currentPricePaise);
  }
  const minPricePaise = allPrices.length > 0 ? Math.min(...allPrices) : null;
  const maxPricePaise = allPrices.length > 0 ? Math.max(...allPrices) : null;
  const maxSavingsPaise =
    !isMixedSizes &&
    minPricePaise !== null &&
    maxPricePaise !== null &&
    maxPricePaise > minPricePaise
      ? maxPricePaise - minPricePaise
      : 0;

  const cheapestPackOffer = sortedFound[0]?.offer ?? null;
  const bestPackWinner =
    !isMixedSizes &&
    cheapestPackOffer &&
    (currentPricePaise === null ||
      cheapestPackOffer.price_paise <= currentPricePaise)
      ? {
          siteName: cheapestPackOffer.site_name,
          pricePaise: cheapestPackOffer.price_paise,
        }
      : !isMixedSizes && currentPricePaise !== null && currentSiteName
        ? { siteName: currentSiteName, pricePaise: currentPricePaise }
        : null;

  const ratedEntries = sortedFound.filter(
    (x) => x.ratePerUnitPaise !== null && x.rateUnitLabel !== null
  );
  const minRatePaise =
    ratedEntries.length > 0
      ? Math.min(
          ...ratedEntries.map((x) => x.ratePerUnitPaise!),
          ...(currentRate ? [currentRate.ratePerUnitPaise] : [])
        )
      : null;
  const bestRateEntry = ratedEntries[0] ?? null;
  const bestRateBanner =
    isMixedSizes && bestRateEntry && minRatePaise !== null
      ? currentRate && currentRate.ratePerUnitPaise <= bestRateEntry.ratePerUnitPaise!
        ? {
            rate: formatInr(currentRate.ratePerUnitPaise),
            unit: currentRate.rateUnitLabel,
            site: currentSiteName || "",
            size: currentRate.quantityLabel,
          }
        : {
            rate: formatInr(bestRateEntry.ratePerUnitPaise!),
            unit: bestRateEntry.rateUnitLabel!,
            site: bestRateEntry.offer.site_name,
            size: bestRateEntry.quantityLabel || "",
          }
      : null;

  return (
    <div
      className="space-y-3 border p-4 sm:p-5"
      style={{
        backgroundColor: "var(--sd-surface-muted)",
        borderColor: "var(--sd-border)",
        borderRadius: "var(--sd-radius-lg)",
      }}
    >
      <div className="flex items-center gap-2">
        <Store className="h-4 w-4" style={{ color: "var(--sd-brand)" }} />
        <div>
          <h3
            className="text-sm font-extrabold"
            style={{ color: "var(--sd-text)" }}
          >
            {titleOverride || t("compareTitle")}
          </h3>
          <p className="text-xs" style={{ color: "var(--sd-text-muted)" }}>
            {subtitleOverride || t("compareSubtitle")}
          </p>
        </div>
      </div>

      {!loading && bestPackWinner && maxSavingsPaise > 0 && (
        <div
          className="flex items-center gap-2 border px-3.5 py-2.5 text-xs font-extrabold"
          style={{
            backgroundColor: "var(--sd-success-bg)",
            borderColor: "var(--sd-success-border)",
            color: "var(--sd-success-text)",
            borderRadius: "var(--sd-radius-md)",
          }}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>
            {t("compareBestBanner", {
              price: formatInr(bestPackWinner.pricePaise),
              site: bestPackWinner.siteName,
              savings: formatInr(maxSavingsPaise),
            })}
          </span>
        </div>
      )}

      {!loading && bestRateBanner && (
        <div
          className="flex items-center gap-2 border px-3.5 py-2.5 text-xs font-extrabold"
          style={{
            backgroundColor: "var(--sd-success-bg)",
            borderColor: "var(--sd-success-border)",
            color: "var(--sd-success-text)",
            borderRadius: "var(--sd-radius-md)",
          }}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{t("compareBestRateBanner", bestRateBanner)}</span>
        </div>
      )}

      {loading ? (
        <div className="space-y-2.5">
          <div className="text-xs font-bold" style={{ color: "var(--sd-brand)" }}>
            {t("compareLoading")}
          </div>
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="sd-skeleton h-16 w-full"
              style={{ borderRadius: "var(--sd-radius-md)" }}
            />
          ))}
        </div>
      ) : (
        <div className="space-y-2.5">
          {sortedFound.map(
            ({
              offer,
              quantityLabel,
              ratePerUnitPaise,
              rateUnitLabel,
            }) => {
              const isCheapestPack =
                !isMixedSizes &&
                minPricePaise !== null &&
                offer.price_paise === minPricePaise;
              const isBestRate =
                isMixedSizes &&
                minRatePaise !== null &&
                ratePerUnitPaise === minRatePaise;
              const isWinner = isCheapestPack || isBestRate;

              const savingsVsReference =
                !isMixedSizes
                  ? currentPricePaise !== null
                    ? currentPricePaise - offer.price_paise
                    : maxPricePaise !== null
                      ? maxPricePaise - offer.price_paise
                      : 0
                  : 0;

              return (
                <div
                  key={offer.site_id}
                  className="flex flex-col justify-between gap-3 border p-3.5 sm:flex-row sm:items-center"
                  style={{
                    backgroundColor: isWinner
                      ? "var(--sd-brand-soft)"
                      : "var(--sd-surface)",
                    borderColor: isWinner
                      ? "var(--sd-brand)"
                      : "var(--sd-border)",
                    borderRadius: "var(--sd-radius-md)",
                  }}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className="px-2 py-0.5 text-[11px] font-bold"
                        style={{
                          backgroundColor: "var(--sd-surface)",
                          color: "var(--sd-brand-text)",
                          borderRadius: "var(--sd-radius-sm)",
                        }}
                      >
                        {offer.site_name}
                      </span>
                      {quantityLabel && (
                        <span
                          className="border px-2 py-0.5 text-[11px] font-bold"
                          style={{
                            backgroundColor: "var(--sd-surface-muted)",
                            borderColor: "var(--sd-border)",
                            color: "var(--sd-text)",
                            borderRadius: "var(--sd-radius-sm)",
                          }}
                        >
                          {t("compareSizeLabel", { size: quantityLabel })}
                        </span>
                      )}
                      {isCheapestPack && (
                        <span
                          className="px-2 py-0.5 text-[11px] font-extrabold"
                          style={{
                            backgroundColor: "var(--sd-brand)",
                            color: "var(--sd-text-inverse)",
                            borderRadius: "var(--sd-radius-pill)",
                          }}
                        >
                          {t("compareCheapestBadge")}
                        </span>
                      )}
                      {isBestRate && rateUnitLabel && (
                        <span
                          className="px-2 py-0.5 text-[11px] font-extrabold"
                          style={{
                            backgroundColor: "var(--sd-brand)",
                            color: "var(--sd-text-inverse)",
                            borderRadius: "var(--sd-radius-pill)",
                          }}
                        >
                          {t("compareBestRateBadge", { unit: rateUnitLabel })}
                        </span>
                      )}
                      {savingsVsReference >= 100 && (
                        <span
                          className="text-[11px] font-extrabold"
                          style={{ color: "var(--sd-success-text)" }}
                        >
                          {t("compareSaveBadge", {
                            amount: formatInr(savingsVsReference),
                          })}
                        </span>
                      )}
                      {!isMixedSizes &&
                        currentPricePaise !== null &&
                        offer.price_paise > currentPricePaise && (
                          <span
                            className="text-[11px] font-semibold"
                            style={{ color: "var(--sd-text-muted)" }}
                          >
                            {t("compareHigherBadge", {
                              amount: formatInr(
                                offer.price_paise - currentPricePaise
                              ),
                            })}
                          </span>
                        )}
                    </div>
                    <div
                      className="mt-1 line-clamp-1 text-xs font-semibold"
                      style={{ color: "var(--sd-text-secondary)" }}
                    >
                      {offer.title}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center justify-between gap-3 sm:justify-end">
                    <div className="text-right">
                      <PriceTag paise={offer.price_paise} size="md" />
                      {ratePerUnitPaise !== null && rateUnitLabel && (
                        <div
                          className="text-[11px] font-bold"
                          style={{
                            color: isWinner
                              ? "var(--sd-brand-text)"
                              : "var(--sd-text-muted)",
                          }}
                        >
                          {t("compareRateLabel", {
                            rate: formatInr(ratePerUnitPaise),
                            unit: rateUnitLabel,
                          })}
                        </div>
                      )}
                    </div>
                    <a
                      href={withAmazonAffiliateTag(offer.url)}
                      target="_blank"
                      rel="noreferrer"
                      className="tap-target inline-flex items-center gap-1.5 px-3.5 text-xs font-bold"
                      style={{
                        backgroundColor: "var(--sd-brand)",
                        color: "var(--sd-text-inverse)",
                        borderRadius: "var(--sd-radius-md)",
                      }}
                    >
                      {t("compareOpenOfferBtn")}
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                </div>
              );
            }
          )}

          {unavailableOffers.map((offer) => (
            <div
              key={offer.site_id}
              className="flex items-center justify-between gap-2.5 border p-3"
              style={{
                backgroundColor: "var(--sd-surface)",
                borderColor: "var(--sd-border)",
                borderRadius: "var(--sd-radius-md)",
              }}
            >
              <span
                className="px-2 py-0.5 text-[11px] font-bold"
                style={{
                  backgroundColor: "var(--sd-surface-muted)",
                  color: "var(--sd-text-secondary)",
                  borderRadius: "var(--sd-radius-sm)",
                }}
              >
                {offer.site_name}
              </span>
              <span
                className="text-xs font-semibold"
                style={{ color: "var(--sd-text-muted)" }}
              >
                {t("compareUnavailableHint")}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
