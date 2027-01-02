import { CheckCircle2, ExternalLink, Store } from "lucide-react";
import { formatInr } from "../api/client";
import { useI18n } from "../i18n";
import type { CrossStoreOffer } from "../types/api";
import { PriceTag } from "./PriceTag";

interface CrossStoreOffersProps {
  offers: CrossStoreOffer[];
  loading: boolean;
  currentPricePaise: number | null;
  currentSiteName?: string;
  titleOverride?: string;
  subtitleOverride?: string;
}

export function CrossStoreOffers({
  offers,
  loading,
  currentPricePaise,
  currentSiteName,
  titleOverride,
  subtitleOverride,
}: CrossStoreOffersProps) {
  const { t } = useI18n();

  if (!loading && offers.length === 0) {
    return null;
  }

  const foundOffers = offers
    .filter(
      (o): o is Extract<CrossStoreOffer, { status: "found" }> =>
        o.status === "found"
    )
    .sort((a, b) => a.price_paise - b.price_paise);

  const unavailableOffers = offers.filter((o) => o.status !== "found");
  const sortedOffers: CrossStoreOffer[] = [...foundOffers, ...unavailableOffers];

  // Compare cheapest offer across all found prices (and current store price if viewing a link).
  const allPrices = foundOffers.map((o) => o.price_paise);
  if (currentPricePaise !== null && currentPricePaise > 0) {
    allPrices.push(currentPricePaise);
  }
  const minPricePaise = allPrices.length > 0 ? Math.min(...allPrices) : null;
  const maxPricePaise = allPrices.length > 0 ? Math.max(...allPrices) : null;
  const maxSavingsPaise =
    minPricePaise !== null && maxPricePaise !== null && maxPricePaise > minPricePaise
      ? maxPricePaise - minPricePaise
      : 0;

  const cheapestOffer = foundOffers[0] ?? null;
  const bestWinner =
    cheapestOffer &&
    (currentPricePaise === null || cheapestOffer.price_paise <= currentPricePaise)
      ? { siteName: cheapestOffer.site_name, pricePaise: cheapestOffer.price_paise }
      : currentPricePaise !== null && currentSiteName
        ? { siteName: currentSiteName, pricePaise: currentPricePaise }
        : cheapestOffer
          ? { siteName: cheapestOffer.site_name, pricePaise: cheapestOffer.price_paise }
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

      {!loading && bestWinner && maxSavingsPaise > 0 && (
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
              price: formatInr(bestWinner.pricePaise),
              site: bestWinner.siteName,
              savings: formatInr(maxSavingsPaise),
            })}
          </span>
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
          {sortedOffers.map((offer) => {
            if (offer.status === "found") {
              const isCheapest =
                minPricePaise !== null && offer.price_paise === minPricePaise;
              const savingsVsReference =
                currentPricePaise !== null
                  ? currentPricePaise - offer.price_paise
                  : maxPricePaise !== null
                    ? maxPricePaise - offer.price_paise
                    : 0;

              return (
                <div
                  key={offer.site_id}
                  className="flex flex-col justify-between gap-3 border p-3.5 sm:flex-row sm:items-center"
                  style={{
                    backgroundColor: isCheapest
                      ? "var(--sd-brand-soft)"
                      : "var(--sd-surface)",
                    borderColor: isCheapest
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
                      {isCheapest && (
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
                      {savingsVsReference > 0 && (
                        <span
                          className="text-[11px] font-extrabold"
                          style={{ color: "var(--sd-success-text)" }}
                        >
                          {t("compareSaveBadge", {
                            amount: formatInr(savingsVsReference),
                          })}
                        </span>
                      )}
                      {currentPricePaise !== null &&
                        offer.price_paise > currentPricePaise && (
                          <span
                            className="text-[11px] font-semibold"
                            style={{ color: "var(--sd-text-muted)" }}
                          >
                            {t("compareHigherBadge", {
                              amount: formatInr(offer.price_paise - currentPricePaise),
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
                    <PriceTag paise={offer.price_paise} size="md" />
                    <a
                      href={offer.url}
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

            return (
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
            );
          })}
        </div>
      )}
    </div>
  );
}
