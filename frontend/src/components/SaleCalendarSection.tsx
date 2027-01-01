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
        <h2
          className="text-xl font-extrabold"
          style={{ color: "var(--sd-text)" }}
        >
          {t("saleCalendarTitle")}
        </h2>
        <p className="text-sm" style={{ color: "var(--sd-text-muted)" }}>
          {t("saleCalendarSub")}
        </p>
      </div>

      {upcoming.length > 0 ? (
        <SaleHintBanner hints={upcoming} />
      ) : (
        <div
          className="border p-4 text-xs font-semibold"
          style={{
            backgroundColor: "var(--sd-surface)",
            borderColor: "var(--sd-border)",
            color: "var(--sd-text-muted)",
            borderRadius: "var(--sd-radius-lg)",
          }}
        >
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
              className="border p-4"
              style={{
                backgroundColor: "var(--sd-surface)",
                borderColor: "var(--sd-border)",
                borderRadius: "var(--sd-radius-lg)",
                boxShadow: "var(--sd-shadow-card)",
              }}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Calendar
                    className="h-4 w-4 shrink-0"
                    style={{ color: "var(--sd-brand)" }}
                  />
                  <h3
                    className="text-sm font-extrabold"
                    style={{ color: "var(--sd-text)" }}
                  >
                    {name}
                  </h3>
                </div>
                <span
                  className="shrink-0 px-2.5 py-0.5 text-[11px] font-bold"
                  style={{
                    backgroundColor: "var(--sd-surface-muted)",
                    color: "var(--sd-text-secondary)",
                    borderRadius: "var(--sd-radius-sm)",
                  }}
                >
                  {fmtMonthDay(ev.start_month, ev.start_day)} –{" "}
                  {fmtMonthDay(ev.end_month, ev.end_day)}
                </span>
              </div>
              <p
                className="mt-2 text-xs leading-relaxed"
                style={{ color: "var(--sd-text-secondary)" }}
              >
                {notes}
              </p>
              <div
                className="mt-2 text-[11px] font-bold"
                style={{ color: "var(--sd-brand-text)" }}
              >
                {sitesLabel}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
