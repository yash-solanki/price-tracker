import { splitInr } from "../api/client";

interface PriceTagProps {
  paise: number | null | undefined;
  size?: "sm" | "md" | "xl";
  colorVar?: string;
}

export function PriceTag({
  paise,
  size = "md",
  colorVar = "var(--sd-text)",
}: PriceTagProps) {
  const parts = splitInr(paise);

  const sizeClasses =
    size === "xl"
      ? "text-3xl sm:text-4xl font-bold tracking-tight"
      : size === "md"
        ? "text-base sm:text-lg font-bold"
        : "text-sm font-semibold";

  if (!parts) {
    return (
      <span
        className={`font-price inline-flex items-baseline ${sizeClasses}`}
        style={{ color: "var(--sd-text-muted)" }}
      >
        —
      </span>
    );
  }

  return (
    <span
      className={`font-price inline-flex items-baseline leading-none ${sizeClasses}`}
      style={{ color: colorVar }}
    >
      <span className="mr-0.5 text-[0.72em] font-semibold opacity-90">
        {parts.symbol}
      </span>
      <span>{parts.amount}</span>
    </span>
  );
}
