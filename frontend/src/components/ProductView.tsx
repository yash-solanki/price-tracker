import { FormEvent, useState } from "react";
import { Bell, CheckCircle2, ExternalLink, Package } from "lucide-react";
import { formatInr } from "../api/client";
import { useI18n } from "../i18n";
import type { ProductDetailView, TargetMode } from "../types/api";
import { PriceHistoryChart } from "./PriceHistoryChart";
import { SaleHintBanner } from "./SaleHintBanner";

interface ProductViewProps {
  detail: ProductDetailView;
  isSignedIn: boolean;
  savingTrack: boolean;
  trackSaved: boolean;
  onSaveTrack: (mode: TargetMode, targetPricePaise: number | null) => Promise<void>;
  onRequireAuth: () => void;
}

export function ProductView({
  detail,
  isSignedIn,
  savingTrack,
  trackSaved,
  onSaveTrack,
  onRequireAuth,
}: ProductViewProps) {
  const { t } = useI18n();
  const { product, stats, history, sale_hints } = detail;

  const suggestedRupees = product.current_price_paise
    ? Math.max(1, Math.floor((product.current_price_paise * 0.9) / 100))
    : 999;

  const [mode, setMode] = useState<TargetMode>("exact_price");
  const [targetRupees, setTargetRupees] = useState(String(suggestedRupees));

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
    <section className="space-y-5">
      <SaleHintBanner hints={sale_hints} />

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Product info + stats + chart */}
        <div className="space-y-5 rounded-3xl border border-stone-200 bg-white p-5 shadow-xs sm:p-6 lg:col-span-8">
          <div className="flex flex-col gap-4 sm:flex-row">
            <div className="flex h-28 w-28 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-stone-200 bg-stone-50 p-2">
              {product.image_url ? (
                <img
                  src={product.image_url}
                  alt={product.title}
                  className="h-full w-full object-contain"
                />
              ) : (
                <Package className="h-9 w-9 text-slate-300" />
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md bg-slate-900 px-2 py-0.5 text-[11px] font-bold text-white">
                  {product.site_name}
                </span>
                <span
                  className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                    product.in_stock
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-rose-50 text-rose-700"
                  }`}
                >
                  {product.in_stock ? t("inStock") : t("outOfStock")}
                </span>
              </div>

              <h2 className="mt-2 text-lg font-bold leading-snug text-slate-900 sm:text-xl">
                {product.title}
              </h2>

              <div className="mt-3 flex flex-wrap items-baseline justify-between gap-3">
                <div>
                  <div className="text-xs font-medium text-slate-500">
                    {t("currentPrice")}
                  </div>
                  <div className="font-mono-num text-3xl font-extrabold tracking-tight text-slate-900">
                    {formatInr(product.current_price_paise)}
                  </div>
                </div>

                <a
                  href={product.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-stone-100"
                >
                  {t("openStore", { site: product.site_name })}
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <StatPill label={t("lowestAllTime")} value={formatInr(stats.lowest_all_time_paise)} accent />
            <StatPill label={t("highestAllTime")} value={formatInr(stats.highest_all_time_paise)} />
            <StatPill label={t("lowest3m")} value={formatInr(stats.lowest_3m_paise)} />
            <StatPill label={t("lowest6m")} value={formatInr(stats.lowest_6m_paise)} />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {t("priceHistoryTitle")}
                </h3>
                <p className="text-xs text-slate-500">{t("priceHistorySub")}</p>
              </div>
              <span className="rounded-lg bg-stone-100 px-2 py-1 text-[11px] font-semibold text-slate-600">
                {t("pointsLabel", { count: history.length })}
              </span>
            </div>
            <PriceHistoryChart history={history} targetPaise={chartTargetLine} />
          </div>
        </div>

        {/* Target Price / Alert Configurator */}
        <form
          onSubmit={handleSubmit}
          className="flex flex-col justify-between rounded-3xl border border-stone-200 bg-white p-5 shadow-xs sm:p-6 lg:col-span-4"
        >
          <div>
            <div className="flex items-center gap-2 text-slate-900">
              <Bell className="h-5 w-5 text-orange-600" />
              <h3 className="text-base font-extrabold">{t("targetCardTitle")}</h3>
            </div>

            <div className="mt-4 space-y-2.5">
              {(
                [
                  ["exact_price", t("targetModeExact")],
                  ["below_three_month_lowest", t("targetMode3m")],
                  ["below_six_month_lowest", t("targetMode6m")],
                ] as [TargetMode, string][]
              ).map(([m, label]) => (
                <label
                  key={m}
                  className={`flex cursor-pointer items-center gap-3 rounded-2xl border p-3 text-sm font-semibold transition ${
                    mode === m
                      ? "border-orange-500 bg-orange-50/70 text-slate-900"
                      : "border-stone-200 bg-stone-50/50 text-slate-600 hover:border-stone-300"
                  }`}
                >
                  <input
                    type="radio"
                    name="targetMode"
                    checked={mode === m}
                    onChange={() => setMode(m)}
                    className="accent-orange-600"
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>

            {mode === "exact_price" ? (
              <div className="mt-4">
                <div className="relative">
                  <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 font-bold text-slate-500">
                    ₹
                  </span>
                  <input
                    type="number"
                    min={1}
                    step="1"
                    value={targetRupees}
                    onChange={(e) => setTargetRupees(e.target.value)}
                    placeholder={t("targetInputPlaceholder")}
                    className="font-mono-num w-full rounded-xl border border-stone-300 bg-stone-50 py-2.5 pr-3 pl-8 text-base font-bold text-slate-900 outline-none focus:border-orange-500 focus:bg-white"
                    required
                  />
                </div>
              </div>
            ) : (
              <p className="mt-4 rounded-xl bg-stone-100 p-3 text-xs leading-relaxed text-slate-600">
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

          <div className="mt-6 space-y-2.5">
            {!isSignedIn && (
              <p className="text-xs font-medium text-slate-500">
                {t("loginToTrackPrompt")}
              </p>
            )}
            <button
              type="submit"
              disabled={savingTrack}
              className="w-full rounded-xl bg-slate-900 px-4 py-3 text-sm font-bold text-white transition hover:bg-slate-800 disabled:opacity-60"
            >
              {savingTrack ? t("savingAlertBtn") : t("saveAlertBtn")}
            </button>

            {trackSaved && (
              <div className="flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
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
  value,
  accent,
}: {
  label: string;
  value: string;
  accent?: boolean;
}) {
  return (
    <div className="rounded-2xl border border-stone-200 bg-stone-50/70 p-3">
      <div className="text-[11px] font-semibold text-slate-500">{label}</div>
      <div
        className={`font-mono-num mt-1 text-base font-bold ${
          accent ? "text-emerald-700" : "text-slate-900"
        }`}
      >
        {value}
      </div>
    </div>
  );
}
