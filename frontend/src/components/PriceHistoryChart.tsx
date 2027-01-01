import { formatInr } from "../api/client";
import { useI18n } from "../i18n";
import type { PricePoint } from "../types/api";

interface PriceHistoryChartProps {
  history: PricePoint[];
  targetPaise?: number | null;
}

export function PriceHistoryChart({
  history,
  targetPaise,
}: PriceHistoryChartProps) {
  const { t } = useI18n();

  if (history.length < 2) {
    return (
      <div
        className="flex h-44 items-center justify-center border border-dashed px-4 text-center text-xs font-semibold"
        style={{
          backgroundColor: "var(--sd-surface-muted)",
          borderColor: "var(--sd-border-strong)",
          color: "var(--sd-text-muted)",
          borderRadius: "var(--sd-radius-lg)",
        }}
      >
        {t("notEnoughData")}
      </div>
    );
  }

  const width = 640;
  const height = 220;
  const padL = 66;
  const padR = 16;
  const padT = 18;
  const padB = 28;

  const prices = history.map((p) => p.price_paise);
  if (targetPaise && targetPaise > 0) prices.push(targetPaise);

  const minP = Math.min(...prices);
  const maxP = Math.max(...prices);
  const span = Math.max(maxP - minP, 100);
  const plotMin = Math.max(0, minP - span * 0.12);
  const plotMax = maxP + span * 0.12;
  const plotSpan = Math.max(plotMax - plotMin, 1);

  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const toX = (i: number) =>
    padL + (i / (history.length - 1)) * innerW;
  const toY = (paise: number) =>
    padT + innerH - ((paise - plotMin) / plotSpan) * innerH;

  const pointsAttr = history
    .map((pt, idx) => `${toX(idx).toFixed(1)},${toY(pt.price_paise).toFixed(1)}`)
    .join(" ");

  const areaAttr = `${padL},${padT + innerH} ${pointsAttr} ${toX(history.length - 1).toFixed(1)},${padT + innerH}`;
  const targetY =
    targetPaise && targetPaise > 0 ? toY(targetPaise) : null;

  const fmtDate = (iso: string) =>
    new Date(iso).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
    });

  return (
    <div
      className="w-full overflow-hidden border p-3"
      style={{
        backgroundColor: "var(--sd-surface)",
        borderColor: "var(--sd-border)",
        borderRadius: "var(--sd-radius-lg)",
      }}
    >
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-52 w-full"
        role="img"
        aria-label={t("priceHistoryTitle")}
      >
        {[0, 0.5, 1].map((frac) => {
          const val = plotMin + plotSpan * (1 - frac);
          const y = padT + innerH * frac;
          return (
            <g key={frac}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke="var(--sd-chart-grid)"
                strokeDasharray="3 3"
              />
              <text
                x={padL - 8}
                y={y + 4}
                textAnchor="end"
                style={{ fill: "var(--sd-text-muted)", fontSize: "10px" }}
              >
                {formatInr(Math.round(val))}
              </text>
            </g>
          );
        })}

        {targetY !== null && (
          <g>
            <line
              x1={padL}
              y1={targetY}
              x2={width - padR}
              y2={targetY}
              stroke="var(--sd-chart-target)"
              strokeWidth="1.5"
              strokeDasharray="5 4"
            />
            <text
              x={width - padR}
              y={Math.max(targetY - 5, 12)}
              textAnchor="end"
              style={{
                fill: "var(--sd-accent-text)",
                fontSize: "10px",
                fontWeight: 700,
              }}
            >
              {t("targetLineLabel")}: {formatInr(targetPaise)}
            </text>
          </g>
        )}

        <polygon points={areaAttr} fill="var(--sd-chart-area)" />
        <polyline
          fill="none"
          stroke="var(--sd-chart-line)"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={pointsAttr}
        />

        {history.map((pt, idx) => (
          <circle
            key={pt.id}
            cx={toX(idx)}
            cy={toY(pt.price_paise)}
            r="3.4"
            fill="var(--sd-surface)"
            stroke="var(--sd-chart-line)"
            strokeWidth="2"
          >
            <title>
              {fmtDate(pt.recorded_at)}: {formatInr(pt.price_paise)}
            </title>
          </circle>
        ))}

        <text
          x={padL}
          y={height - 6}
          style={{ fill: "var(--sd-text-muted)", fontSize: "10px" }}
        >
          {fmtDate(history[0].recorded_at)}
        </text>
        <text
          x={width - padR}
          y={height - 6}
          textAnchor="end"
          style={{ fill: "var(--sd-text-muted)", fontSize: "10px" }}
        >
          {fmtDate(history[history.length - 1].recorded_at)}
        </text>
      </svg>
    </div>
  );
}
