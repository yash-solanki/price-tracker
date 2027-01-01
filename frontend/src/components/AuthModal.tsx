import { FormEvent, useState } from "react";
import { Mail, X } from "lucide-react";
import { api, ApiClientError } from "../api/client";
import { useI18n } from "../i18n";
import type { AuthSession } from "../types/api";

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (session: AuthSession) => void;
}

export function AuthModal({
  open,
  onClose,
  onAuthenticated,
}: AuthModalProps) {
  const { t } = useI18n();
  const [step, setStep] = useState<"email" | "otp">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [devOtp, setDevOtp] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleRequestOtp = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await api.requestOtp(email.trim());
      setDevOtp(res.dev_otp);
      if (res.dev_otp) setCode(res.dev_otp);
      setStep("otp");
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : t("errGeneric")
      );
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const session = await api.verifyOtp(email.trim(), code.trim());
      onAuthenticated(session);
      onClose();
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : t("errGeneric")
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-3xl border border-stone-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-50 text-orange-600">
              <Mail className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-base font-extrabold text-slate-900">
                {t("authTitle")}
              </h3>
              <p className="text-xs text-slate-500">{t("authSub")}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("closeBtn")}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-stone-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {step === "email" ? (
          <form onSubmit={handleRequestOtp} className="mt-5 space-y-3">
            <div>
              <label className="text-xs font-semibold text-slate-700">
                {t("emailLabel")}
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={t("emailPlaceholder")}
                className="mt-1 w-full rounded-xl border border-stone-300 bg-stone-50 px-3.5 py-2.5 text-sm outline-none focus:border-orange-500 focus:bg-white"
                required
              />
            </div>
            {error && <p className="text-xs font-semibold text-rose-600">{error}</p>}
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-slate-900 py-2.5 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {loading ? t("sendingOtpBtn") : t("sendOtpBtn")}
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} className="mt-5 space-y-3">
            {devOtp && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-900">
                {t("devOtpNotice", { code: devOtp })}
              </div>
            )}
            <div>
              <label className="text-xs font-semibold text-slate-700">
                {t("otpLabel")}
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder={t("otpPlaceholder")}
                className="font-mono-num mt-1 w-full rounded-xl border border-stone-300 bg-stone-50 px-3.5 py-2.5 text-center text-lg font-bold tracking-widest outline-none focus:border-orange-500 focus:bg-white"
                required
              />
            </div>
            {error && <p className="text-xs font-semibold text-rose-600">{error}</p>}
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-orange-600 py-2.5 text-sm font-bold text-white hover:bg-orange-700 disabled:opacity-60"
            >
              {loading ? t("verifyingOtpBtn") : t("verifyOtpBtn")}
            </button>
            <button
              type="button"
              onClick={() => {
                setStep("email");
                setError(null);
              }}
              className="w-full text-center text-xs font-semibold text-slate-500 hover:text-slate-800"
            >
              {t("changeEmailBtn")}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
