import { Calendar } from "lucide-react";
import { useI18n } from "../i18n";
import type { SaleEvent, SaleHint } from "../types/api";
import { SaleHintBanner } from "./SaleHintBanner";

interface SaleCalendarSectionProps {
  upcoming: SaleHint[];
  allSales: SaleEvent[];
}

export function SaleCalendarSection({
  upcoming,
  allSales,
}: SaleCalendarSectionProps) {
  const { lang, t } = useI18n();

  const fmtMonthDay = (m: number, d: number) =>
    new Date(2027, m - 1, d).toLocaleDateString(
      lang === "hi" ? "hi-IN" : "en-IN",
      { month: "short", day: "numeric" }
    );

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-xl font-extrabold text-slate-900">
          {t("saleCalendarTitle")}
        </h2>
        <p className="text-sm text-slate-500">{t("saleCalendarSub")}</p>
      </div>

      {upcoming.length > 0 ? (
        <SaleHintBanner hints={upcoming} />
      ) : (
        <div className="rounded-2xl border border-stone-200 bg-white p-4 text-xs font-medium text-slate-500">
          {t("noUpcomingSales")}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        {allSales.map((ev) => {
          const name = lang === "hi" ? ev.name_hi : ev.name_en;
          const notes = lang === "hi" ? ev.notes_hi : ev.notes_en;
          const sitesLabel = ev.sites.includes("*")
            ? t("saleAllSites")
            : ev.sites.join(", ");

          return (
            <div
              key={ev.id}
              className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Calendar className="h-4 w-4 shrink-0 text-orange-600" />
                  <h3 className="text-sm font-bold text-slate-900">{name}</h3>
                </div>
                <span className="shrink-0 rounded-lg bg-stone-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                  {fmtMonthDay(ev.start_month, ev.start_day)} –{" "}
                  {fmtMonthDay(ev.end_month, ev.end_day)}
                </span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                {notes}
              </p>
              <div className="mt-2 text-[11px] font-semibold text-slate-500">
                {sitesLabel}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
