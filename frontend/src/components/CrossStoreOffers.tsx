import { ExternalLink, Search, Store } from "lucide-react";
import { formatInr } from "../api/client";
import { useI18n } from "../i18n";
import type { CrossStoreOffer } from "../types/api";
import { PriceTag } from "./PriceTag";

interface CrossStoreOffersProps {
  offers: CrossStoreOffer[];
  loading: boolean;
  currentPricePaise: number | null;
}

export function CrossStoreOffers({
  offers,
  loading,
  currentPricePaise,
}: CrossStoreOffersProps) {
  const { t } = useI18n();

  if (!loading && offers.length === 0) {
    return null;
  }

  const lowestFoundPaise = offers.reduce<number | null>((min, o) => {
    if (o.status !== "found") return min;
    if (min === null || o.price_paise < min) return o.price_paise;
    return min;
  }, null);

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
            {t("compareTitle")}
          </h3>
          <p className="text-xs" style={{ color: "var(--sd-text-muted)" }}>
            {t("compareSubtitle")}
          </p>
        </div>
      </div>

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
          {offers.map((offer) => {
            if (offer.status === "found") {
              const isCheapest =
                lowestFoundPaise !== null &&
                offer.price_paise === lowestFoundPaise &&
                (currentPricePaise === null ||
                  offer.price_paise <= currentPricePaise);
              const diff =
                currentPricePaise !== null
                  ? currentPricePaise - offer.price_paise
                  : null;

              return (
                <div
                  key={offer.site_id}
                  className="flex flex-col justify-between gap-3 border p-3.5 sm:flex-row sm:items-center"
                  style={{
                    backgroundColor: "var(--sd-surface)",
                    borderColor: isCheapest
                      ? "var(--sd-success-border)"
                      : "var(--sd-border)",
                    borderRadius: "var(--sd-radius-md)",
                  }}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className="px-2 py-0.5 text-[11px] font-bold"
                        style={{
                          backgroundColor: "var(--sd-brand-soft)",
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
                            backgroundColor: "var(--sd-success-solid)",
                            color: "var(--sd-text-inverse)",
                            borderRadius: "var(--sd-radius-pill)",
                          }}
                        >
                          {t("compareCheapestBadge")}
                        </span>
                      )}
                      {diff !== null && diff > 0 && (
                        <span
                          className="text-[11px] font-extrabold"
                          style={{ color: "var(--sd-success-text)" }}
                        >
                          {t("compareSaveBadge", { amount: formatInr(diff) })}
                        </span>
                      )}
                      {diff !== null && diff < 0 && (
                        <span
                          className="text-[11px] font-semibold"
                          style={{ color: "var(--sd-text-muted)" }}
                        >
                          {t("compareHigherBadge", {
                            amount: formatInr(-diff),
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
                className="flex flex-col justify-between gap-2.5 border p-3 sm:flex-row sm:items-center"
                style={{
                  backgroundColor: "var(--sd-surface)",
                  borderColor: "var(--sd-border)",
                  borderRadius: "var(--sd-radius-md)",
                }}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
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
                      className="text-xs"
                      style={{ color: "var(--sd-text-muted)" }}
                    >
                      {offer.status === "blocked"
                        ? t("compareBlockedHint")
                        : t("compareNoMatchHint")}
                    </span>
                  </div>
                </div>
                <a
                  href={offer.search_url}
                  target="_blank"
                  rel="noreferrer"
                  className="tap-target inline-flex shrink-0 items-center justify-center gap-1.5 border px-3 text-xs font-bold"
                  style={{
                    borderColor: "var(--sd-border-strong)",
                    color: "var(--sd-text)",
                    borderRadius: "var(--sd-radius-md)",
                  }}
                >
                  <Search className="h-3.5 w-3.5" />
                  {t("compareSearchDirectBtn", { site: offer.site_name })}
                </a>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
