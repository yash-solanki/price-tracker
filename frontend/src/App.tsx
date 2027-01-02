import { useEffect, useState } from "react";
import { BellRing, Link2, ShieldCheck } from "lucide-react";
import { api, ApiClientError, mergeStoreOffers } from "./api/client";
import { AuthModal } from "./components/AuthModal";
import { ExampleProducts } from "./components/ExampleProducts";
import { GroceryCompareSection } from "./components/GroceryCompareSection";
import { LinkInspector } from "./components/LinkInspector";
import { NameSearchResults } from "./components/NameSearchResults";
import { Navbar, type ActiveTab } from "./components/Navbar";
import { ProductView, ProductViewSkeleton } from "./components/ProductView";
import { SaleCalendarSection } from "./components/SaleCalendarSection";
import { SaleHintBanner } from "./components/SaleHintBanner";
import { TrackedList } from "./components/TrackedList";
import { TrustPages, type TrustPageId } from "./components/TrustPages";
import { useI18n } from "./i18n";
import type {
  ApiErrorPayload,
  AuthSession,
  CrossStoreOffer,
  ProductDetailView,
  SaleEvent,
  SaleHint,
  SiteInfo,
  TargetMode,
  TrackedItemView,
} from "./types/api";

const TOKEN_KEY = "sahidaam_token";
const EMAIL_KEY = "sahidaam_email";

const TRUST_PATHS: Record<TrustPageId, string> = {
  about: "/about",
  terms: "/terms",
  privacy: "/privacy",
  contact: "/contact",
};

function parseTrustPath(pathname: string): TrustPageId | null {
  const clean = pathname.replace(/\/+$/, "") || "/";
  if (clean === "/about") return "about";
  if (clean === "/terms") return "terms";
  if (clean === "/privacy") return "privacy";
  if (clean === "/contact") return "contact";
  return null;
}

export function App() {
  const { t } = useI18n();
  const [activeTab, setActiveTab] = useState<ActiveTab>("track");
  const [trustPage, setTrustPage] = useState<TrustPageId | null>(() =>
    parseTrustPath(window.location.pathname)
  );
  const [sites, setSites] = useState<SiteInfo[]>([]);
  const [upcomingSales, setUpcomingSales] = useState<SaleHint[]>([]);
  const [allSales, setAllSales] = useState<SaleEvent[]>([]);

  const [inspectLoading, setInspectLoading] = useState(false);
  const [inspectError, setInspectError] = useState<ApiErrorPayload | null>(null);
  const [productDetail, setProductDetail] = useState<ProductDetailView | null>(
    null
  );
  const [nameSearchResult, setNameSearchResult] = useState<{
    query: string;
    offers: CrossStoreOffer[];
  } | null>(null);
  const [selectedExampleUrl, setSelectedExampleUrl] = useState<string>("");

  const [token, setToken] = useState<string | null>(() =>
    localStorage.getItem(TOKEN_KEY)
  );
  const [userEmail, setUserEmail] = useState<string | null>(() =>
    localStorage.getItem(EMAIL_KEY)
  );
  const [authOpen, setAuthOpen] = useState(false);
  const [tracks, setTracks] = useState<TrackedItemView[]>([]);
  const [tracksLoading, setTracksLoading] = useState(false);
  const [savingTrack, setSavingTrack] = useState(false);
  const [trackSaved, setTrackSaved] = useState(false);

  useEffect(() => {
    api.getSites().then(setSites).catch(() => {});
    api
      .getSalesCalendar()
      .then((res) => {
        setUpcomingSales(res.upcoming);
        setAllSales(res.all);
      })
      .catch(() => {});

    // Allow deep-linking directly to a tracked product (?product=<uuid>).
    const pid = new URLSearchParams(window.location.search).get("product");
    if (pid) {
      setInspectLoading(true);
      api
        .getProduct(pid)
        .then((detail) => setProductDetail(detail))
        .catch(() => {})
        .finally(() => setInspectLoading(false));
    }

    const onPopState = () => {
      setTrustPage(parseTrustPath(window.location.pathname));
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    const titleKey =
      trustPage === "about"
        ? "aboutMetaTitle"
        : trustPage === "terms"
          ? "termsMetaTitle"
          : trustPage === "privacy"
            ? "privacyMetaTitle"
            : trustPage === "contact"
              ? "contactMetaTitle"
              : "homeMetaTitle";
    const descKey =
      trustPage === "about"
        ? "aboutMetaDesc"
        : trustPage === "terms"
          ? "termsMetaDesc"
          : trustPage === "privacy"
            ? "privacyMetaDesc"
            : trustPage === "contact"
              ? "contactMetaDesc"
              : "homeMetaDesc";
    document.title = t(titleKey);
    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) {
      metaDesc.setAttribute("content", t(descKey));
    }
    const canonicalLink = document.querySelector('link[rel="canonical"]');
    if (canonicalLink) {
      const path = trustPage ? TRUST_PATHS[trustPage] : "/";
      canonicalLink.setAttribute("href", `https://sahidaam.yashss.com${path}`);
    }
  }, [trustPage, t]);

  const navigateToTrustPage = (page: TrustPageId) => {
    const targetPath = TRUST_PATHS[page];
    if (window.location.pathname !== targetPath) {
      window.history.pushState({ trustPage: page }, "", targetPath);
    }
    setTrustPage(page);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const navigateHomeFromTrust = () => {
    if (window.location.pathname !== "/") {
      window.history.pushState({}, "", "/");
    }
    setTrustPage(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleTabChange = (tab: ActiveTab) => {
    if (trustPage !== null || window.location.pathname !== "/") {
      window.history.pushState({}, "", "/");
      setTrustPage(null);
    }
    setActiveTab(tab);
  };

  useEffect(() => {
    if (!token) {
      setTracks([]);
      return;
    }
    setTracksLoading(true);
    api
      .listTracks(token)
      .then(setTracks)
      .catch((err) => {
        if (err instanceof ApiClientError && err.status === 401) {
          localStorage.removeItem(TOKEN_KEY);
          localStorage.removeItem(EMAIL_KEY);
          setToken(null);
          setUserEmail(null);
        }
      })
      .finally(() => setTracksLoading(false));
  }, [token]);

  const handleInspect = async (url: string) => {
    setInspectLoading(true);
    setInspectError(null);
    setTrackSaved(false);
    setNameSearchResult(null);
    try {
      const detail = await api.inspectProduct(url);
      setProductDetail(detail);
      setActiveTab("track");
    } catch (err) {
      if (err instanceof ApiClientError) {
        setInspectError(err.payload);
      } else {
        setInspectError({ code: "internal_error", message: t("errGeneric") });
      }
    } finally {
      setInspectLoading(false);
    }
  };

  const handleSearchName = async (query: string) => {
    setInspectLoading(true);
    setInspectError(null);
    setTrackSaved(false);
    setProductDetail(null);
    setNameSearchResult({ query, offers: [] });
    try {
      let backendOk = false;
      const [backendRes, edgeOffers] = await Promise.all([
        api
          .searchByName(query)
          .then((res) => {
            backendOk = true;
            return res;
          })
          .catch(() => ({ query, offers: [] as CrossStoreOffer[] })),
        api.compareAcrossEdge(query).catch(() => [] as CrossStoreOffer[]),
      ]);
      const allowedIds = new Set(backendRes.offers.map((o) => o.site_id));
      const merged = !backendOk
        ? edgeOffers
        : allowedIds.size > 0
          ? mergeStoreOffers(
              edgeOffers.filter((o) => allowedIds.has(o.site_id)),
              backendRes.offers
            )
          : backendRes.offers;
      setNameSearchResult({ query: backendRes.query, offers: merged });
      setActiveTab("track");
    } catch (err) {
      setNameSearchResult(null);
      if (err instanceof ApiClientError) {
        setInspectError(err.payload);
      } else {
        setInspectError({ code: "internal_error", message: t("errGeneric") });
      }
    } finally {
      setInspectLoading(false);
    }
  };

  const handleSelectProduct = async (productId: string) => {
    setInspectLoading(true);
    setInspectError(null);
    setTrackSaved(false);
    setNameSearchResult(null);
    setActiveTab("track");
    try {
      const detail = await api.getProduct(productId);
      setProductDetail(detail);
    } finally {
      setInspectLoading(false);
    }
  };

  const handleSaveTrack = async (
    targetMode: TargetMode,
    targetPricePaise: number | null
  ) => {
    if (!token || !productDetail) return;
    setSavingTrack(true);
    setTrackSaved(false);
    try {
      await api.createTrack(token, {
        product_id: productDetail.product.id,
        target_mode: targetMode,
        target_price_paise: targetPricePaise,
      });
      setTrackSaved(true);
      setTracks(await api.listTracks(token));
    } finally {
      setSavingTrack(false);
    }
  };

  const handleTogglePause = async (id: string, paused: boolean) => {
    if (!token) return;
    await api.updateTrack(token, id, { paused });
    setTracks(await api.listTracks(token));
  };

  const handleDeleteTrack = async (id: string) => {
    if (!token) return;
    await api.deleteTrack(token, id);
    setTracks((prev) => prev.filter((item) => item.track.id !== id));
  };

  const handleAuthenticated = (session: AuthSession) => {
    localStorage.setItem(TOKEN_KEY, session.token);
    localStorage.setItem(EMAIL_KEY, session.user.email);
    setToken(session.token);
    setUserEmail(session.user.email);
  };

  const handleSignOut = async () => {
    if (token) {
      await api.logout(token).catch(() => {});
    }
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(EMAIL_KEY);
    setToken(null);
    setUserEmail(null);
  };

  return (
    <div className="flex min-h-screen flex-col">
      <Navbar
        activeTab={activeTab}
        onTabChange={handleTabChange}
        userEmail={userEmail}
        trackCount={tracks.length}
        onOpenAuth={() => setAuthOpen(true)}
        onSignOut={handleSignOut}
      />

      <main className="mx-auto w-full max-w-5xl flex-1 space-y-6 px-4 pt-6 pb-10 sm:pt-8 sm:pb-12">
        {trustPage ? (
          <TrustPages page={trustPage} onNavigateHome={navigateHomeFromTrust} />
        ) : (
          <>
            {activeTab === "track" && (
          <>
            <LinkInspector
              sites={sites}
              loading={inspectLoading}
              error={inspectError}
              externalUrl={selectedExampleUrl}
              onInspect={handleInspect}
              onSearchName={handleSearchName}
              onClearError={() => setInspectError(null)}
            />

            {inspectLoading && <ProductViewSkeleton />}

            {!inspectLoading && !productDetail && !nameSearchResult && (
              <div className="space-y-5">
                <ExampleProducts
                  disabled={inspectLoading}
                  onSelectExample={(url) => {
                    setSelectedExampleUrl(url);
                    void handleInspect(url);
                  }}
                />

                {upcomingSales.length > 0 && (
                  <SaleHintBanner hints={upcomingSales} />
                )}

                <section
                  className="border p-5 sm:p-7"
                  style={{
                    backgroundColor: "var(--sd-surface)",
                    borderColor: "var(--sd-border)",
                    borderRadius: "var(--sd-radius-xl)",
                    boxShadow: "var(--sd-shadow-card)",
                  }}
                >
                  <h2
                    className="text-base font-extrabold sm:text-lg"
                    style={{ color: "var(--sd-text)" }}
                  >
                    {t("emptyHomeTitle")}
                  </h2>
                  <p
                    className="mt-1 text-xs sm:text-sm"
                    style={{ color: "var(--sd-text-muted)" }}
                  >
                    {t("emptyHomeSub")}
                  </p>

                  <div className="mt-5 grid gap-3 sm:grid-cols-3">
                    {[
                      {
                        icon: Link2,
                        title: t("emptyStep1Title"),
                        desc: t("emptyStep1Desc"),
                      },
                      {
                        icon: ShieldCheck,
                        title: t("emptyStep2Title"),
                        desc: t("emptyStep2Desc"),
                      },
                      {
                        icon: BellRing,
                        title: t("emptyStep3Title"),
                        desc: t("emptyStep3Desc"),
                      },
                    ].map((card) => (
                      <div
                        key={card.title}
                        className="border p-4"
                        style={{
                          backgroundColor: "var(--sd-surface-muted)",
                          borderColor: "var(--sd-border)",
                          borderRadius: "var(--sd-radius-lg)",
                        }}
                      >
                        <card.icon
                          className="h-5 w-5"
                          style={{ color: "var(--sd-brand)" }}
                        />
                        <div
                          className="mt-2 text-sm font-extrabold"
                          style={{ color: "var(--sd-text)" }}
                        >
                          {card.title}
                        </div>
                        <p
                          className="mt-1 text-xs leading-relaxed"
                          style={{ color: "var(--sd-text-secondary)" }}
                        >
                          {card.desc}
                        </p>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            )}

            {!inspectLoading && nameSearchResult && !productDetail && (
              <NameSearchResults
                query={nameSearchResult.query}
                offers={nameSearchResult.offers}
                loading={inspectLoading}
              />
            )}

            {!inspectLoading && productDetail && (
              <ProductView
                key={productDetail.product.id}
                detail={productDetail}
                isSignedIn={Boolean(token)}
                savingTrack={savingTrack}
                trackSaved={trackSaved}
                onSaveTrack={handleSaveTrack}
                onInspectUrl={handleInspect}
                onRequireAuth={() => setAuthOpen(true)}
              />
            )}
          </>
        )}

        {activeTab === "grocery" && <GroceryCompareSection />}

        {activeTab === "watchlist" && (
          <TrackedList
            items={tracks}
            loading={tracksLoading}
            isSignedIn={Boolean(token)}
            onOpenAuth={() => setAuthOpen(true)}
            onGoInspect={() => setActiveTab("track")}
            onSelectProduct={handleSelectProduct}
            onTogglePause={handleTogglePause}
            onDelete={handleDeleteTrack}
          />
        )}

            {activeTab === "sales" && (
              <SaleCalendarSection upcoming={upcomingSales} allSales={allSales} />
            )}
          </>
        )}
      </main>

      <footer
        className="border-t px-4 py-6 text-center text-xs font-medium"
        style={{
          backgroundColor: "var(--sd-surface)",
          borderColor: "var(--sd-border)",
          color: "var(--sd-text-muted)",
        }}
      >
        <div className="mx-auto flex max-w-5xl flex-col items-center gap-3">
          <nav
            aria-label="Footer"
            className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1"
          >
            {(
              [
                { id: "about", label: t("footerAbout") },
                { id: "terms", label: t("footerTerms") },
                { id: "privacy", label: t("footerPrivacy") },
                { id: "contact", label: t("footerContact") },
              ] as Array<{ id: TrustPageId; label: string }>
            ).map((item) => {
              const active = trustPage === item.id;
              return (
                <a
                  key={item.id}
                  href={TRUST_PATHS[item.id]}
                  onClick={(e) => {
                    e.preventDefault();
                    navigateToTrustPage(item.id);
                  }}
                  className="tap-target inline-flex items-center px-3 text-xs font-bold transition"
                  style={{
                    color: active ? "var(--sd-brand-text)" : "var(--sd-text-secondary)",
                    textDecoration: active ? "underline" : "none",
                  }}
                >
                  {item.label}
                </a>
              );
            })}
          </nav>
          <div>{t("footerText")}</div>
          <div className="text-[11px]" style={{ color: "var(--sd-text-muted)" }}>
            {t("amazonDisclosure")}
          </div>
        </div>
      </footer>

      <AuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        onAuthenticated={handleAuthenticated}
      />
    </div>
  );
}
export default App;
