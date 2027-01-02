import { Languages, LogIn, LogOut, Moon, Sun, TrendingDown } from "lucide-react";
import { useI18n } from "../i18n";
import { useTheme } from "../styles/theme";

export type ActiveTab = "track" | "grocery" | "watchlist" | "sales";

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
  const { theme, toggleTheme } = useTheme();

  return (
    <header
      className="sticky top-0 z-30 border-b backdrop-blur-md"
      style={{
        backgroundColor: "var(--sd-surface-glass)",
        borderColor: "var(--sd-border)",
      }}
    >
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-4 py-2.5">
        <button
          type="button"
          onClick={() => onTabChange("track")}
          className="tap-target flex items-center gap-2.5 text-left"
        >
          <span
            className="flex h-10 w-10 items-center justify-center shadow-xs"
            style={{
              backgroundColor: "var(--sd-brand)",
              color: "var(--sd-text-inverse)",
              borderRadius: "var(--sd-radius-md)",
            }}
          >
            <TrendingDown className="h-5 w-5" />
          </span>
          <div>
            <div
              className="text-base font-extrabold tracking-tight sm:text-lg"
              style={{ color: "var(--sd-text)" }}
            >
              {t("brandName")}
            </div>
            <div
              className="hidden text-[11px] font-medium sm:block"
              style={{ color: "var(--sd-text-muted)" }}
            >
              {t("brandTagline")}
            </div>
          </div>
        </button>

        <nav
          className="hidden items-center gap-1 p-1 sm:flex"
          style={{
            backgroundColor: "var(--sd-surface-muted)",
            borderRadius: "var(--sd-radius-md)",
          }}
        >
          {(["track", "grocery", "watchlist", "sales"] as ActiveTab[]).map((tab) => {
            const label =
              tab === "track"
                ? t("navHome")
                : tab === "grocery"
                  ? t("navGrocery")
                  : tab === "watchlist"
                    ? t("navMyTracks")
                    : t("navSales");
            const active = activeTab === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => onTabChange(tab)}
                className="tap-target flex items-center gap-1.5 px-3.5 text-xs font-bold transition"
                style={{
                  backgroundColor: active ? "var(--sd-surface)" : "transparent",
                  color: active ? "var(--sd-brand-text)" : "var(--sd-text-secondary)",
                  borderRadius: "var(--sd-radius-sm)",
                  boxShadow: active ? "var(--sd-shadow-card)" : "none",
                }}
              >
                {label}
                {tab === "watchlist" && trackCount > 0 && (
                  <span
                    className="px-1.5 py-0.5 text-[10px] font-extrabold"
                    style={{
                      backgroundColor: "var(--sd-accent)",
                      color: "var(--sd-text-inverse)",
                      borderRadius: "var(--sd-radius-pill)",
                    }}
                  >
                    {trackCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={
              theme === "light" ? t("themeToggleDark") : t("themeToggleLight")
            }
            title={
              theme === "light" ? t("themeToggleDark") : t("themeToggleLight")
            }
            className="tap-target flex w-11 shrink-0 items-center justify-center border transition sm:w-12"
            style={{
              backgroundColor: "var(--sd-surface)",
              borderColor: "var(--sd-border)",
              color: "var(--sd-text-secondary)",
              borderRadius: "var(--sd-radius-md)",
            }}
          >
            {theme === "light" ? (
              <Moon className="h-4 w-4" />
            ) : (
              <Sun className="h-4 w-4" />
            )}
          </button>

          <button
            type="button"
            onClick={toggleLang}
            className="tap-target flex shrink-0 items-center gap-1 whitespace-nowrap border px-2.5 text-xs font-bold transition sm:gap-1.5 sm:px-3"
            style={{
              backgroundColor: "var(--sd-surface)",
              borderColor: "var(--sd-border)",
              color: "var(--sd-text)",
              borderRadius: "var(--sd-radius-md)",
            }}
          >
            <Languages
              className="h-4 w-4 shrink-0"
              style={{ color: "var(--sd-brand)" }}
            />
            {t("langToggleLabel")}
          </button>

          {userEmail ? (
            <button
              type="button"
              onClick={onSignOut}
              title={userEmail}
              className="tap-target flex shrink-0 items-center gap-1.5 whitespace-nowrap border px-3 text-xs font-bold transition"
              style={{
                backgroundColor: "var(--sd-surface)",
                borderColor: "var(--sd-border)",
                color: "var(--sd-text)",
                borderRadius: "var(--sd-radius-md)",
              }}
            >
              <LogOut className="h-4 w-4 shrink-0" />
              <span className="hidden sm:inline">{t("navSignOut")}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="tap-target flex shrink-0 items-center gap-1.5 whitespace-nowrap px-3 text-xs font-bold transition sm:px-3.5"
              style={{
                backgroundColor: "var(--sd-brand)",
                color: "var(--sd-text-inverse)",
                borderRadius: "var(--sd-radius-md)",
              }}
            >
              <LogIn className="h-4 w-4 shrink-0" />
              <span>{t("navSignIn")}</span>
            </button>
          )}
        </div>
      </div>

      {/* Mobile-first 48px tab strip */}
      <div
        className="flex gap-1 border-t px-2 py-1.5 sm:hidden"
        style={{
          backgroundColor: "var(--sd-surface)",
          borderColor: "var(--sd-border)",
        }}
      >
        {(["track", "grocery", "watchlist", "sales"] as ActiveTab[]).map((tab) => {
          const label =
            tab === "track"
              ? t("navHome")
              : tab === "grocery"
                ? t("navGrocery")
                : tab === "watchlist"
                  ? t("navMyTracks")
                  : t("navSales");
          const active = activeTab === tab;
          return (
            <button
              key={tab}
              type="button"
              onClick={() => onTabChange(tab)}
              className="tap-target flex flex-1 items-center justify-center gap-1 px-1 text-[11px] font-bold transition"
              style={{
                backgroundColor: active ? "var(--sd-brand)" : "transparent",
                color: active
                  ? "var(--sd-text-inverse)"
                  : "var(--sd-text-secondary)",
                borderRadius: "var(--sd-radius-md)",
              }}
            >
              {label}
              {tab === "watchlist" && trackCount > 0 && (
                <span
                  className="px-1.5 py-0.5 text-[10px] font-extrabold"
                  style={{
                    backgroundColor: "var(--sd-accent)",
                    color: "var(--sd-text-inverse)",
                    borderRadius: "var(--sd-radius-pill)",
                  }}
                >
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
