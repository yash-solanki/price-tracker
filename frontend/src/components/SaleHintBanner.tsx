import { Sparkles } from "lucide-react";
import { useI18n } from "../i18n";
import type { SaleHint } from "../types/api";

interface SaleHintBannerProps {
  hints: SaleHint[];
}

export function SaleHintBanner({ hints }: SaleHintBannerProps) {
  const { lang, t } = useI18n();
  if (hints.length === 0) return null;

  const first = hints[0];
  const isActive = first.status.kind === "active_now";
  const saleName = lang === "hi" ? first.event.name_hi : first.event.name_en;
  const notes = lang === "hi" ? first.event.notes_hi : first.event.notes_en;

  return (
    <div
      className="border p-4"
      style={{
        backgroundColor: "var(--sd-warning-bg)",
        borderColor: "var(--sd-warning-border)",
        color: "var(--sd-warning-text)",
        borderRadius: "var(--sd-radius-lg)",
      }}
    >
      <div className="flex items-start gap-3">
        <span
          className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center"
          style={{
            backgroundColor: "var(--sd-accent-soft)",
            color: "var(--sd-accent)",
            borderRadius: "var(--sd-radius-md)",
          }}
        >
          <Sparkles className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-extrabold">
              {isActive ? t("saleActiveHeadline") : t("saleBannerHeadline")}
            </span>
            {first.status.kind === "upcoming" && (
              <span
                className="px-2.5 py-0.5 text-[11px] font-bold"
                style={{
                  backgroundColor: "var(--sd-accent)",
                  color: "var(--sd-text-inverse)",
                  borderRadius: "var(--sd-radius-pill)",
                }}
              >
                {t("saleDaysLeft", { days: first.status.days_until_start })}
              </span>
            )}
          </div>
          <div className="mt-1 text-xs font-bold">
            {saleName} •{" "}
            {t("saleWindowLabel", {
              start: first.expected_start,
              end: first.expected_end,
            })}
          </div>
          <p className="mt-0.5 text-xs opacity-90">{notes}</p>
        </div>
      </div>
    </div>
  );
}
