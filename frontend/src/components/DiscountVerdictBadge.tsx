import { AlertOctagon, BadgeCheck, Clock, ShieldCheck } from "lucide-react";
import { formatInr } from "../api/client";
import { useI18n } from "../i18n";
import type { DiscountVerdict } from "../types/api";

interface DiscountVerdictBadgeProps {
  verdict: DiscountVerdict;
  avg90dPaise: number | null;
}

export function DiscountVerdictBadge({
  verdict,
  avg90dPaise,
}: DiscountVerdictBadgeProps) {
  const { t } = useI18n();
  const avg = formatInr(avg90dPaise);

  if (verdict.kind === "real_discount") {
    return (
      <div
        className="flex items-start gap-3.5 border p-4 sm:p-5"
        style={{
          backgroundColor: "var(--sd-success-bg)",
          borderColor: "var(--sd-success-border)",
          color: "var(--sd-success-text)",
          borderRadius: "var(--sd-radius-lg)",
        }}
      >
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center"
          style={{
            backgroundColor: "var(--sd-success-solid)",
            color: "var(--sd-text-inverse)",
            borderRadius: "var(--sd-radius-md)",
          }}
        >
          <BadgeCheck className="h-5 w-5" />
        </span>
        <div>
          <div className="text-base font-extrabold leading-snug sm:text-lg">
            {t("verdictRealTitle", { pct: verdict.percent_below_avg })}
          </div>
          <p className="mt-1 text-xs font-medium opacity-90 sm:text-sm">
            {t("verdictRealSub", { avg })}
          </p>
        </div>
      </div>
    );
  }

  if (verdict.kind === "fake_sale_warning") {
    const title =
      verdict.percent_above_avg > 0
        ? t("verdictFakeWithPctTitle", { pct: verdict.percent_above_avg })
        : t("verdictFakeTitle");
    return (
      <div
        className="flex items-start gap-3.5 border p-4 sm:p-5"
        style={{
          backgroundColor: "var(--sd-danger-bg)",
          borderColor: "var(--sd-danger-border)",
          color: "var(--sd-danger-text)",
          borderRadius: "var(--sd-radius-lg)",
        }}
      >
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center"
          style={{
            backgroundColor: "var(--sd-danger-solid)",
            color: "var(--sd-text-inverse)",
            borderRadius: "var(--sd-radius-md)",
          }}
        >
          <AlertOctagon className="h-5 w-5" />
        </span>
        <div>
          <div className="text-base font-extrabold leading-snug sm:text-lg">
            {title}
          </div>
          <p className="mt-1 text-xs font-medium opacity-90 sm:text-sm">
            {t("verdictFakeSub", { avg })}
          </p>
        </div>
      </div>
    );
  }

  if (verdict.kind === "fair_price") {
    return (
      <div
        className="flex items-start gap-3.5 border p-4"
        style={{
          backgroundColor: "var(--sd-info-bg)",
          borderColor: "var(--sd-info-border)",
          color: "var(--sd-info-text)",
          borderRadius: "var(--sd-radius-lg)",
        }}
      >
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0" />
        <div>
          <div className="text-sm font-bold sm:text-base">
            {t("verdictFairTitle")}
          </div>
          <p className="mt-0.5 text-xs opacity-90">
            {t("verdictFairSub", { avg })}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      className="flex items-start gap-3.5 border p-4"
      style={{
        backgroundColor: "var(--sd-surface-muted)",
        borderColor: "var(--sd-border)",
        color: "var(--sd-text-secondary)",
        borderRadius: "var(--sd-radius-lg)",
      }}
    >
      <Clock className="mt-0.5 h-5 w-5 shrink-0" />
      <div>
        <div className="text-sm font-bold" style={{ color: "var(--sd-text)" }}>
          {t("verdictBaselineTitle")}
        </div>
        <p className="mt-0.5 text-xs">{t("verdictBaselineSub")}</p>
      </div>
    </div>
  );
}
