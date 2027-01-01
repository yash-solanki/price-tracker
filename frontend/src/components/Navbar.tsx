import { Languages, LogIn, LogOut, TrendingDown } from "lucide-react";
import { useI18n } from "../i18n";

export type ActiveTab = "track" | "watchlist" | "sales";

interface NavbarProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  userEmail: string | null;
  trackCount: number;
  onOpenAuth: () => void;
  onSignOut: () => void;
}

export function Navbar({
  activeTab,
  onTabChange,
  userEmail,
  trackCount,
  onOpenAuth,
  onSignOut,
}: NavbarProps) {
  const { t, toggleLang } = useI18n();

  return (
    <header className="sticky top-0 z-30 border-b border-stone-200/80 bg-[#fafaf7]/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
        <button
          type="button"
          onClick={() => onTabChange("track")}
          className="flex items-center gap-2.5 text-left"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-orange-400 shadow-sm">
            <TrendingDown className="h-5 w-5" />
          </span>
          <div>
            <div className="text-base font-extrabold tracking-tight text-slate-900">
              {t("brandName")}
            </div>
            <div className="hidden text-[11px] font-medium text-slate-500 sm:block">
              {t("brandTagline")}
            </div>
          </div>
        </button>

        <nav className="hidden items-center gap-1 rounded-xl bg-stone-200/60 p-1 sm:flex">
          {(["track", "watchlist", "sales"] as ActiveTab[]).map((tab) => {
            const label =
              tab === "track"
                ? t("navHome")
                : tab === "watchlist"
                  ? t("navMyTracks")
                  : t("navSales");
            const active = activeTab === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => onTabChange(tab)}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {label}
                {tab === "watchlist" && trackCount > 0 && (
                  <span className="rounded-full bg-orange-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                    {trackCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleLang}
            className="flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-slate-400"
          >
            <Languages className="h-3.5 w-3.5 text-orange-600" />
            {t("langToggleLabel")}
          </button>

          {userEmail ? (
            <div className="flex items-center gap-2">
              <span className="hidden max-w-[140px] truncate rounded-lg bg-stone-200/70 px-2.5 py-1.5 text-xs font-medium text-slate-700 md:inline">
                {userEmail}
              </span>
              <button
                type="button"
                onClick={onSignOut}
                title={t("navSignOut")}
                className="flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-stone-100"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{t("navSignOut")}</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800"
            >
              <LogIn className="h-3.5 w-3.5" />
              {t("navSignIn")}
            </button>
          )}
        </div>
      </div>

      {/* Mobile bottom tab bar inside sticky header for compact one-handed use */}
      <div className="flex border-t border-stone-200/70 bg-white/80 px-2 py-1.5 sm:hidden">
        {(["track", "watchlist", "sales"] as ActiveTab[]).map((tab) => {
          const label =
            tab === "track"
              ? t("navHome")
              : tab === "watchlist"
                ? t("navMyTracks")
                : t("navSales");
          const active = activeTab === tab;
          return (
            <button
              key={tab}
              type="button"
              onClick={() => onTabChange(tab)}
              className={`flex flex-1 items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-semibold ${
                active ? "bg-slate-900 text-white" : "text-slate-600"
              }`}
            >
              {label}
              {tab === "watchlist" && trackCount > 0 && (
                <span className="rounded-full bg-orange-500 px-1.5 text-[10px] text-white">
                  {trackCount}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </header>
  );
}
