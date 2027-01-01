import { ExternalLink, Pause, Play, Sparkles, Trash2 } from "lucide-react";
import { formatInr } from "../api/client";
import { useI18n } from "../i18n";
import type { TrackedItemView } from "../types/api";

interface TrackedListProps {
  items: TrackedItemView[];
  isSignedIn: boolean;
  onOpenAuth: () => void;
  onSelectProduct: (productId: string) => void;
  onTogglePause: (id: string, paused: boolean) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

export function TrackedList({
  items,
  isSignedIn,
  onOpenAuth,
  onSelectProduct,
  onTogglePause,
  onDelete,
}: TrackedListProps) {
  const { lang, t } = useI18n();

  if (!isSignedIn) {
    return (
      <section className="rounded-3xl border border-stone-200 bg-white p-8 text-center shadow-xs">
        <h2 className="text-lg font-bold text-slate-900">
          {t("watchlistLoginTitle")}
        </h2>
        <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
          {t("watchlistLoginSub")}
        </p>
        <button
          type="button"
          onClick={onOpenAuth}
          className="mt-5 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-bold text-white hover:bg-slate-800"
        >
          {t("navSignIn")}
        </button>
      </section>
    );
  }

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-xl font-extrabold text-slate-900">
          {t("watchlistTitle")}
        </h2>
        <p className="text-sm text-slate-500">{t("watchlistSub")}</p>
      </div>

      {items.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-stone-300 bg-white p-8 text-center">
          <div className="text-base font-bold text-slate-800">
            {t("watchlistEmptyTitle")}
          </div>
          <p className="mt-1 text-sm text-slate-500">{t("watchlistEmptySub")}</p>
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
                className="flex flex-col justify-between gap-4 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center"
              >
                <div className="flex min-w-0 items-start gap-3.5">
                  {product.image_url && (
                    <img
                      src={product.image_url}
                      alt={product.title}
                      className="h-16 w-16 shrink-0 rounded-xl border border-stone-200 object-contain p-1"
                    />
                  )}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded bg-slate-900 px-2 py-0.5 text-[10px] font-bold text-white">
                        {product.site_name}
                      </span>
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                          track.paused
                            ? "bg-stone-200 text-slate-700"
                            : "bg-emerald-50 text-emerald-700"
                        }`}
                      >
                        {track.paused ? t("pausedBadge") : t("activeBadge")}
                      </span>
                      {!track.alert_armed && track.last_alerted_at && (
                        <span className="rounded bg-orange-50 px-2 py-0.5 text-[10px] font-bold text-orange-700">
                          {t("alertSentBadge")}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => onSelectProduct(product.id)}
                      className="mt-1 line-clamp-2 text-left text-sm font-bold text-slate-900 hover:text-orange-600"
                    >
                      {product.title}
                    </button>

                    <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs">
                      <span className="font-mono-num font-bold text-slate-900">
                        {formatInr(product.current_price_paise)}
                      </span>
                      <span className="font-semibold text-emerald-700">
                        {targetText}
                      </span>
                      {saleName && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                          <Sparkles className="h-3 w-3" />
                          {saleName}
                        </span>
                      )}
                    </div>

                    {product.last_error && (
                      <div className="mt-1 text-[11px] text-amber-700">
                        {t("lastErrorLabel", { err: product.last_error })}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <a
                    href={product.url}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-xl border border-stone-200 p-2 text-slate-600 hover:bg-stone-100"
                    title={t("openStore", { site: product.site_name })}
                  >
                    <ExternalLink className="h-4 w-4" />
                  </a>
                  <button
                    type="button"
                    onClick={() => onTogglePause(track.id, !track.paused)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-stone-100"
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
                    className="inline-flex items-center gap-1 rounded-xl border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"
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
