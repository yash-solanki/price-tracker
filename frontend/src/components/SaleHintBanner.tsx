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
    <div className="rounded-2xl border border-amber-300/80 bg-gradient-to-r from-amber-50 to-orange-50 p-4 text-amber-950">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 text-amber-700">
          <Sparkles className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-bold">
              {isActive ? t("saleActiveHeadline") : t("saleBannerHeadline")}
            </span>
            {first.status.kind === "upcoming" && (
              <span className="rounded-full bg-amber-600 px-2 py-0.5 text-[11px] font-bold text-white">
                {t("saleDaysLeft", { days: first.status.days_until_start })}
              </span>
            )}
          </div>
          <div className="mt-1 text-xs font-semibold text-amber-900">
            {saleName} •{" "}
            {t("saleWindowLabel", {
              start: first.expected_start,
              end: first.expected_end,
            })}
          </div>
          <p className="mt-0.5 text-xs text-amber-800/90">{notes}</p>
        </div>
      </div>
    </div>
  );
}
