import { BookmarkX, ExternalLink, Pause, Play, Sparkles, Trash2 } from "lucide-react";
import { formatInr } from "../api/client";
import { withAmazonAffiliateTag } from "../utils/affiliate";
import { useI18n } from "../i18n";
import type { TrackedItemView } from "../types/api";
import { PriceTag } from "./PriceTag";

interface TrackedListProps {
  items: TrackedItemView[];
  loading: boolean;
  isSignedIn: boolean;
  onOpenAuth: () => void;
  onGoInspect: () => void;
  onSelectProduct: (productId: string) => void;
  onTogglePause: (id: string, paused: boolean) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

export function TrackedList({
  items,
  loading,
  isSignedIn,
  onOpenAuth,
  onGoInspect,
  onSelectProduct,
  onTogglePause,
  onDelete,
}: TrackedListProps) {
  const { lang, t } = useI18n();

  if (!isSignedIn) {
    return (
      <section
        className="border p-8 text-center"
        style={{
          backgroundColor: "var(--sd-surface)",
          borderColor: "var(--sd-border)",
          borderRadius: "var(--sd-radius-xl)",
          boxShadow: "var(--sd-shadow-card)",
        }}
      >
        <h2
          className="text-lg font-extrabold"
          style={{ color: "var(--sd-text)" }}
        >
          {t("watchlistLoginTitle")}
        </h2>
        <p
          className="mx-auto mt-1.5 max-w-md text-sm"
          style={{ color: "var(--sd-text-muted)" }}
        >
          {t("watchlistLoginSub")}
        </p>
        <button
          type="button"
          onClick={onOpenAuth}
          className="mt-5 min-h-[48px] px-6 text-sm font-extrabold"
          style={{
            backgroundColor: "var(--sd-brand)",
            color: "var(--sd-text-inverse)",
            borderRadius: "var(--sd-radius-md)",
          }}
        >
          {t("navSignIn")}
        </button>
      </section>
    );
  }

  return (
    <section className="space-y-4">
      <div>
        <h2
          className="text-xl font-extrabold"
          style={{ color: "var(--sd-text)" }}
        >
          {t("watchlistTitle")}
        </h2>
        <p className="text-sm" style={{ color: "var(--sd-text-muted)" }}>
          {t("watchlistSub")}
        </p>
      </div>

      {loading ? (
        <div className="space-y-3">
          <div className="text-xs font-bold" style={{ color: "var(--sd-brand)" }}>
            {t("watchlistLoading")}
          </div>
          {[1, 2].map((i) => (
            <div
              key={i}
              className="sd-skeleton h-24 w-full"
              style={{ borderRadius: "var(--sd-radius-lg)" }}
            />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div
          className="border border-dashed p-8 text-center"
          style={{
            backgroundColor: "var(--sd-surface)",
            borderColor: "var(--sd-border-strong)",
            borderRadius: "var(--sd-radius-xl)",
          }}
        >
          <BookmarkX
            className="mx-auto h-9 w-9"
            style={{ color: "var(--sd-text-muted)" }}
          />
          <div
            className="mt-3 text-base font-extrabold"
            style={{ color: "var(--sd-text)" }}
          >
            {t("watchlistEmptyTitle")}
          </div>
          <p
            className="mx-auto mt-1 max-w-md text-sm"
            style={{ color: "var(--sd-text-muted)" }}
          >
            {t("watchlistEmptySub")}
          </p>
          <button
            type="button"
            onClick={onGoInspect}
            className="mt-5 min-h-[48px] px-5 text-sm font-extrabold"
            style={{
              backgroundColor: "var(--sd-brand)",
              color: "var(--sd-text-inverse)",
              borderRadius: "var(--sd-radius-md)",
            }}
          >
            {t("watchlistGoInspectBtn")}
          </button>
        </div>
      ) : (
        <div className="grid gap-3.5">
          {items.map(({ track, product, sale_hints }) => {
            const targetText =
              track.target_mode === "exact_price"
                ? t("targetLabelExact", {
                    price: formatInr(track.target_price_paise),
                  })
                : track.target_mode === "below_three_month_lowest"
                  ? t("targetLabel3m")
                  : t("targetLabel6m");

            const upcomingSale = sale_hints[0];
            const saleName = upcomingSale
              ? lang === "hi"
                ? upcomingSale.event.name_hi
                : upcomingSale.event.name_en
              : null;

            return (
              <div
                key={track.id}
                className="flex flex-col justify-between gap-4 border p-4 sm:flex-row sm:items-center"
                style={{
                  backgroundColor: "var(--sd-surface)",
                  borderColor: "var(--sd-border)",
                  borderRadius: "var(--sd-radius-lg)",
                  boxShadow: "var(--sd-shadow-card)",
                }}
              >
                <div className="flex min-w-0 items-start gap-3.5">
                  {product.image_url && (
                    <img
                      src={product.image_url}
                      alt={product.title}
                      className="h-16 w-16 shrink-0 border p-1 object-contain"
                      style={{
                        borderColor: "var(--sd-border)",
                        backgroundColor: "var(--sd-surface-muted)",
                        borderRadius: "var(--sd-radius-md)",
                      }}
                    />
                  )}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className="px-2 py-0.5 text-[10px] font-bold"
                        style={{
                          backgroundColor: "var(--sd-brand)",
                          color: "var(--sd-text-inverse)",
                          borderRadius: "var(--sd-radius-sm)",
                        }}
                      >
                        {product.site_name}
                      </span>
                      <span
                        className="px-2 py-0.5 text-[10px] font-bold"
                        style={{
                          backgroundColor: track.paused
                            ? "var(--sd-surface-muted)"
                            : "var(--sd-success-bg)",
                          color: track.paused
                            ? "var(--sd-text-secondary)"
                            : "var(--sd-success-text)",
                          borderRadius: "var(--sd-radius-sm)",
                        }}
                      >
                        {track.paused ? t("pausedBadge") : t("activeBadge")}
                      </span>
                      {!track.alert_armed && track.last_alerted_at && (
                        <span
                          className="px-2 py-0.5 text-[10px] font-bold"
                          style={{
                            backgroundColor: "var(--sd-warning-bg)",
                            color: "var(--sd-warning-text)",
                            borderRadius: "var(--sd-radius-sm)",
                          }}
                        >
                          {t("alertSentBadge")}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => onSelectProduct(product.id)}
                      className="mt-1.5 line-clamp-2 text-left text-sm font-bold transition"
                      style={{ color: "var(--sd-text)" }}
                    >
                      {product.title}
                    </button>

                    <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
                      <PriceTag paise={product.current_price_paise} size="sm" />
                      <span
                        className="font-bold"
                        style={{ color: "var(--sd-success-text)" }}
                      >
                        {targetText}
                      </span>
                      {saleName && (
                        <span
                          className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-bold"
                          style={{
                            backgroundColor: "var(--sd-warning-bg)",
                            color: "var(--sd-warning-text)",
                            borderRadius: "var(--sd-radius-pill)",
                          }}
                        >
                          <Sparkles className="h-3 w-3" />
                          {saleName}
                        </span>
                      )}
                    </div>

                    {product.last_error && (
                      <div
                        className="mt-1 text-[11px] font-medium"
                        style={{ color: "var(--sd-warning-text)" }}
                      >
                        {t("lastErrorLabel", { err: product.last_error })}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <a
                    href={withAmazonAffiliateTag(product.url)}
                    target="_blank"
                    rel="noreferrer"
                    className="tap-target flex w-12 items-center justify-center border"
                    style={{
                      borderColor: "var(--sd-border)",
                      color: "var(--sd-text-secondary)",
                      borderRadius: "var(--sd-radius-md)",
                    }}
                    title={t("openStore", { site: product.site_name })}
                  >
                    <ExternalLink className="h-4 w-4" />
                  </a>
                  <button
                    type="button"
                    onClick={() => onTogglePause(track.id, !track.paused)}
                    className="tap-target inline-flex items-center gap-1.5 border px-3.5 text-xs font-bold"
                    style={{
                      borderColor: "var(--sd-border-strong)",
                      color: "var(--sd-text)",
                      borderRadius: "var(--sd-radius-md)",
                    }}
                  >
                    {track.paused ? (
                      <>
                        <Play className="h-3.5 w-3.5" />
                        {t("resumeBtn")}
                      </>
                    ) : (
                      <>
                        <Pause className="h-3.5 w-3.5" />
                        {t("pauseBtn")}
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(track.id)}
                    className="tap-target inline-flex items-center gap-1.5 border px-3.5 text-xs font-bold"
                    style={{
                      borderColor: "var(--sd-danger-border)",
                      color: "var(--sd-danger-text)",
                      backgroundColor: "var(--sd-danger-bg)",
                      borderRadius: "var(--sd-radius-md)",
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {t("deleteBtn")}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
