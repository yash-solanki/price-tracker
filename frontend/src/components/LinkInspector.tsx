import { FormEvent, useEffect, useState } from "react";
import {
  AlertTriangle,
  Loader2,
  PackageX,
  RotateCcw,
  Search,
  ShieldAlert,
} from "lucide-react";
import { useI18n } from "../i18n";
import type { ApiErrorPayload, SiteInfo } from "../types/api";

interface LinkInspectorProps {
  sites: SiteInfo[];
  loading: boolean;
  error: ApiErrorPayload | null;
  externalUrl?: string;
  onInspect: (url: string) => Promise<void>;
  onSearchName: (query: string) => Promise<void>;
  onClearError: () => void;
}

export function looksLikeProductUrl(raw: string): boolean {
  const s = raw.trim();
  if (/^https?:\/\//i.test(s)) return true;
  if (!/\s/.test(s) && /^[a-z0-9.-]+\.[a-z]{2,}(\/|$)/i.test(s)) return true;
  return false;
}

export function LinkInspector({
  sites,
  loading,
  error,
  externalUrl,
  onInspect,
  onSearchName,
  onClearError,
}: LinkInspectorProps) {
  const { t } = useI18n();
  const [url, setUrl] = useState("");

  useEffect(() => {
    if (externalUrl) setUrl(externalUrl);
  }, [externalUrl]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = url.trim();
    if (!cleaned || loading) return;
    if (looksLikeProductUrl(cleaned)) {
      const normalized = /^https?:\/\//i.test(cleaned)
        ? cleaned
        : `https://${cleaned}`;
      await onInspect(normalized);
    } else {
      await onSearchName(cleaned);
    }
  };

  const renderError = (err: ApiErrorPayload) => {
    const isOutOfStock = err.code === "out_of_stock";
    const isBlocked = err.code === "site_blocked" || err.code === "parse_error";

    let message = err.message || t("errGeneric");
    if (err.code === "invalid_url") message = t("errInvalidUrl");
    else if (err.code === "unsupported_site") message = t("errUnsupportedSite");
    else if (err.code === "site_blocked")
      message = t("errSiteBlocked", { site: err.site ?? "Store" });
    else if (err.code === "out_of_stock")
      message = t("errOutOfStock", { site: err.site ?? "Store" });
    else if (err.code === "parse_error")
      message = t("errParseError", { site: err.site ?? "Store" });

    return (
      <div
        className="mt-4 flex flex-col gap-3 border p-4 sm:flex-row sm:items-center sm:justify-between"
        style={{
          backgroundColor: isBlocked
            ? "var(--sd-warning-bg)"
            : "var(--sd-danger-bg)",
          borderColor: isBlocked
            ? "var(--sd-warning-border)"
            : "var(--sd-danger-border)",
          color: isBlocked
            ? "var(--sd-warning-text)"
            : "var(--sd-danger-text)",
          borderRadius: "var(--sd-radius-lg)",
        }}
      >
        <div className="flex items-start gap-3">
          {isOutOfStock ? (
            <PackageX className="mt-0.5 h-5 w-5 shrink-0" />
          ) : isBlocked ? (
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
          ) : (
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          )}
          <div>
            {isOutOfStock && (
              <div className="text-sm font-extrabold">
                {t("errOutOfStockTitle")}
              </div>
            )}
            <div className="text-sm font-semibold leading-snug">{message}</div>
            {err.title && (
              <div className="mt-1 text-xs opacity-85">{err.title}</div>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setUrl("");
            onClearError();
          }}
          className="tap-target inline-flex shrink-0 items-center justify-center gap-1.5 border px-3.5 text-xs font-bold transition"
          style={{
            backgroundColor: "var(--sd-surface)",
            borderColor: "var(--sd-border)",
            color: "var(--sd-text)",
            borderRadius: "var(--sd-radius-md)",
          }}
        >
          <RotateCcw className="h-3.5 w-3.5" />
          {t("retryHintBtn")}
        </button>
      </div>
    );
  };

  return (
    <section
      className="border p-5 sm:p-8"
      style={{
        backgroundColor: "var(--sd-surface)",
        borderColor: "var(--sd-border)",
        borderRadius: "var(--sd-radius-xl)",
        boxShadow: "var(--sd-shadow-card)",
      }}
    >
      <div
        className="mb-3 inline-flex items-center gap-2 px-3 py-1 text-xs font-bold"
        style={{
          backgroundColor: "var(--sd-brand-soft)",
          color: "var(--sd-brand-text)",
          borderRadius: "var(--sd-radius-pill)",
        }}
      >
        {t("heroBadge")}
      </div>

      <h1
        className="text-2xl font-extrabold leading-tight tracking-tight sm:text-3xl"
        style={{ color: "var(--sd-text)" }}
      >
        {t("heroTitle")}
      </h1>
      <p
        className="mt-2 max-w-2xl text-sm leading-relaxed"
        style={{ color: "var(--sd-text-secondary)" }}
      >
        {t("heroSubtitle")}
      </p>

      <form
        onSubmit={handleSubmit}
        className="mt-5 flex flex-col gap-3 sm:flex-row"
      >
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-4 h-5 w-5 -translate-y-1/2"
            style={{ color: "var(--sd-text-muted)" }}
          />
          <input
            type="text"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder={t("urlPlaceholder")}
            className="min-h-[54px] w-full border pr-4 pl-12 text-sm font-medium outline-none transition sm:text-base"
            style={{
              backgroundColor: "var(--sd-surface-muted)",
              borderColor: "var(--sd-border-strong)",
              color: "var(--sd-text)",
              borderRadius: "var(--sd-radius-md)",
            }}
            required
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="inline-flex min-h-[54px] items-center justify-center gap-2 px-6 text-sm font-extrabold transition disabled:opacity-60 sm:text-base"
          style={{
            backgroundColor: "var(--sd-brand)",
            color: "var(--sd-text-inverse)",
            borderRadius: "var(--sd-radius-md)",
          }}
        >
          {loading ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin" />
              {t("inspectingBtn")}
            </>
          ) : (
            t("inspectBtn")
          )}
        </button>
      </form>

      <div
        className="mt-4 flex flex-wrap items-center gap-2 text-xs"
        style={{ color: "var(--sd-text-muted)" }}
      >
        <span
          className="font-bold"
          style={{ color: "var(--sd-text-secondary)" }}
        >
          {t("supportedSitesLabel")}
        </span>
        {sites.map((site) => (
          <span
            key={site.id}
            className="border px-2.5 py-1 font-semibold"
            style={{
              backgroundColor: "var(--sd-surface-muted)",
              borderColor: "var(--sd-border)",
              color: "var(--sd-text-secondary)",
              borderRadius: "var(--sd-radius-sm)",
            }}
          >
            {site.display_name}
          </span>
        ))}
      </div>

      {error && renderError(error)}
    </section>
  );
}
