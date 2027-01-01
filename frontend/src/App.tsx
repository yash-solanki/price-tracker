import { useEffect, useState } from "react";
import { api, ApiClientError } from "./api/client";
import { AuthModal } from "./components/AuthModal";
import { LinkInspector } from "./components/LinkInspector";
import { Navbar, type ActiveTab } from "./components/Navbar";
import { ProductView } from "./components/ProductView";
import { SaleCalendarSection } from "./components/SaleCalendarSection";
import { SaleHintBanner } from "./components/SaleHintBanner";
import { TrackedList } from "./components/TrackedList";
import { useI18n } from "./i18n";
import type {
  ApiErrorPayload,
  AuthSession,
  ProductDetailView,
  SaleEvent,
  SaleHint,
  SiteInfo,
  TargetMode,
  TrackedItemView,
} from "./types/api";

const TOKEN_KEY = "molwatch_token";
const EMAIL_KEY = "molwatch_email";

export function App() {
  const { t } = useI18n();
  const [activeTab, setActiveTab] = useState<ActiveTab>("track");
  const [sites, setSites] = useState<SiteInfo[]>([]);
  const [upcomingSales, setUpcomingSales] = useState<SaleHint[]>([]);
  const [allSales, setAllSales] = useState<SaleEvent[]>([]);

  const [inspectLoading, setInspectLoading] = useState(false);
  const [inspectError, setInspectError] = useState<ApiErrorPayload | null>(null);
  const [productDetail, setProductDetail] = useState<ProductDetailView | null>(
    null
  );

  const [token, setToken] = useState<string | null>(() =>
    localStorage.getItem(TOKEN_KEY)
  );
  const [userEmail, setUserEmail] = useState<string | null>(() =>
    localStorage.getItem(EMAIL_KEY)
  );
  const [authOpen, setAuthOpen] = useState(false);
  const [tracks, setTracks] = useState<TrackedItemView[]>([]);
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
  }, []);

  useEffect(() => {
    if (!token) {
      setTracks([]);
      return;
    }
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
      });
  }, [token]);

  const handleInspect = async (url: string) => {
    setInspectLoading(true);
    setInspectError(null);
    setTrackSaved(false);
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

  const handleSelectProduct = async (productId: string) => {
    setInspectLoading(true);
    setInspectError(null);
    setTrackSaved(false);
    try {
      const detail = await api.getProduct(productId);
      setProductDetail(detail);
      setActiveTab("track");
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
      const updated = await api.listTracks(token);
      setTracks(updated);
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
        onTabChange={setActiveTab}
        userEmail={userEmail}
        trackCount={tracks.length}
        onOpenAuth={() => setAuthOpen(true)}
        onSignOut={handleSignOut}
      />

      <main className="mx-auto w-full max-w-5xl flex-1 space-y-6 px-4 py-6 sm:py-8">
        {activeTab === "track" && (
          <>
            <LinkInspector
              sites={sites}
              loading={inspectLoading}
              error={inspectError}
              onInspect={handleInspect}
            />

            {!productDetail && upcomingSales.length > 0 && (
              <SaleHintBanner hints={upcomingSales} />
            )}

            {productDetail && (
              <ProductView
                detail={productDetail}
                isSignedIn={Boolean(token)}
                savingTrack={savingTrack}
                trackSaved={trackSaved}
                onSaveTrack={handleSaveTrack}
                onRequireAuth={() => setAuthOpen(true)}
              />
            )}
          </>
        )}

        {activeTab === "watchlist" && (
          <TrackedList
            items={tracks}
            isSignedIn={Boolean(token)}
            onOpenAuth={() => setAuthOpen(true)}
            onSelectProduct={handleSelectProduct}
            onTogglePause={handleTogglePause}
            onDelete={handleDeleteTrack}
          />
        )}

        {activeTab === "sales" && (
          <SaleCalendarSection upcoming={upcomingSales} allSales={allSales} />
        )}
      </main>

      <footer className="border-t border-stone-200/80 bg-white/70 py-5 text-center text-xs text-slate-500">
        {t("footerText")}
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
