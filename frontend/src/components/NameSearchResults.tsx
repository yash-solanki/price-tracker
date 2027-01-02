import { Info } from "lucide-react";
import { useI18n } from "../i18n";
import type { CrossStoreOffer } from "../types/api";
import { CrossStoreOffers } from "./CrossStoreOffers";

interface NameSearchResultsProps {
  query: string;
  offers: CrossStoreOffer[];
  loading: boolean;
}

export function NameSearchResults({
  query,
  offers,
  loading,
}: NameSearchResultsProps) {
  const { t } = useI18n();

  return (
    <section
      className="space-y-4 border p-4 sm:p-6"
      style={{
        backgroundColor: "var(--sd-surface)",
        borderColor: "var(--sd-border)",
        borderRadius: "var(--sd-radius-xl)",
        boxShadow: "var(--sd-shadow-card)",
      }}
    >
      <CrossStoreOffers
        offers={offers}
        loading={loading}
        currentPricePaise={null}
        titleOverride={t("nameSearchTitle", { query })}
        subtitleOverride={t("nameSearchSubtitle")}
      />

      <div
        className="flex items-center gap-2 px-1 text-xs"
        style={{ color: "var(--sd-text-muted)" }}
      >
        <Info className="h-3.5 w-3.5 shrink-0" />
        <span>{t("nameSearchNewHint")}</span>
      </div>
    </section>
  );
}
