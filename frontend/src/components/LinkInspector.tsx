import { FormEvent, useState } from "react";
import { AlertTriangle, Loader2, Search, ShieldAlert } from "lucide-react";
import { useI18n } from "../i18n";
import type { ApiErrorPayload, SiteInfo } from "../types/api";

interface LinkInspectorProps {
  sites: SiteInfo[];
  loading: boolean;
  error: ApiErrorPayload | null;
  onInspect: (url: string) => Promise<void>;
}

export function LinkInspector({
  sites,
  loading,
  error,
  onInspect,
}: LinkInspectorProps) {
  const { t } = useI18n();
  const [url, setUrl] = useState("");

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!url.trim() || loading) return;
    await onInspect(url.trim());
  };

  const renderErrorMessage = (err: ApiErrorPayload) => {
    switch (err.code) {
      case "invalid_url":
        return t("errInvalidUrl");
      case "unsupported_site":
        return t("errUnsupportedSite");
      case "site_blocked":
        return t("errSiteBlocked", { site: err.site ?? "Store" });
      case "out_of_stock":
        return t("errOutOfStock", { site: err.site ?? "Store" });
      case "parse_error":
        return t("errParseError", { site: err.site ?? "Store" });
      default:
        return err.message || t("errGeneric");
    }
  };

  return (
    <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-xs sm:p-8">
      <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-orange-50 px-3 py-1 text-xs font-semibold text-orange-700">
        {t("heroBadge")}
      </div>
      <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
        {t("heroTitle")}
      </h1>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
        {t("heroSubtitle")}
      </p>

      <form
        onSubmit={handleSubmit}
        className="mt-5 flex flex-col gap-2.5 sm:flex-row"
      >
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder={t("urlPlaceholder")}
            className="w-full rounded-xl border border-stone-300 bg-stone-50/70 py-3 pr-4 pl-10 text-sm text-slate-900 outline-none transition focus:border-orange-500 focus:bg-white focus:ring-2 focus:ring-orange-500/20"
            required
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-orange-600 px-5 py-3 text-sm font-bold text-white shadow-xs transition hover:bg-orange-700 disabled:opacity-60"
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              {t("inspectingBtn")}
            </>
          ) : (
            t("inspectBtn")
          )}
        </button>
      </form>

      <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-slate-500">
        <span className="font-semibold text-slate-600">
          {t("supportedSitesLabel")}
        </span>
        {sites.map((site) => (
          <span
            key={site.id}
            className="rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 font-medium text-slate-700"
          >
            {site.display_name}
          </span>
        ))}
      </div>

      {error && (
        <div
          className={`mt-4 flex items-start gap-3 rounded-2xl border p-4 text-sm ${
            error.code === "site_blocked" || error.code === "parse_error"
              ? "border-amber-200 bg-amber-50 text-amber-900"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          {error.code === "site_blocked" ? (
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          ) : (
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
          )}
          <div>
            <div className="font-semibold">{renderErrorMessage(error)}</div>
            {error.title && (
              <div className="mt-1 text-xs opacity-80">{error.title}</div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
