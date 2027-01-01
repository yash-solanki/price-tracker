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
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-xs"
      style={{ backgroundColor: "var(--sd-backdrop)" }}
    >
      <div
        className="w-full max-w-md border p-6"
        style={{
          backgroundColor: "var(--sd-surface)",
          borderColor: "var(--sd-border)",
          borderRadius: "var(--sd-radius-xl)",
          boxShadow: "var(--sd-shadow-elevated)",
        }}
      >
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <span
              className="flex h-10 w-10 items-center justify-center"
              style={{
                backgroundColor: "var(--sd-brand-soft)",
                color: "var(--sd-brand)",
                borderRadius: "var(--sd-radius-md)",
              }}
            >
              <Mail className="h-5 w-5" />
            </span>
            <div>
              <h3
                className="text-base font-extrabold"
                style={{ color: "var(--sd-text)" }}
              >
                {t("authTitle")}
              </h3>
              <p className="text-xs" style={{ color: "var(--sd-text-muted)" }}>
                {t("authSub")}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("closeBtn")}
            className="tap-target flex w-12 items-center justify-center"
            style={{
              color: "var(--sd-text-muted)",
              borderRadius: "var(--sd-radius-md)",
            }}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {step === "email" ? (
          <form onSubmit={handleRequestOtp} className="mt-5 space-y-3.5">
            <div>
              <label
                className="text-xs font-bold"
                style={{ color: "var(--sd-text-secondary)" }}
              >
                {t("emailLabel")}
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={t("emailPlaceholder")}
                className="mt-1.5 min-h-[48px] w-full border px-3.5 text-sm outline-none"
                style={{
                  backgroundColor: "var(--sd-surface-muted)",
                  borderColor: "var(--sd-border-strong)",
                  color: "var(--sd-text)",
                  borderRadius: "var(--sd-radius-md)",
                }}
                required
              />
            </div>
            {error && (
              <p
                className="text-xs font-bold"
                style={{ color: "var(--sd-danger-text)" }}
              >
                {error}
              </p>
            )}
            <button
              type="submit"
              disabled={loading}
              className="min-h-[48px] w-full text-sm font-extrabold disabled:opacity-60"
              style={{
                backgroundColor: "var(--sd-brand)",
                color: "var(--sd-text-inverse)",
                borderRadius: "var(--sd-radius-md)",
              }}
            >
              {loading ? t("sendingOtpBtn") : t("sendOtpBtn")}
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} className="mt-5 space-y-3.5">
            {devOtp && (
              <div
                className="border p-3 text-xs font-bold"
                style={{
                  backgroundColor: "var(--sd-warning-bg)",
                  borderColor: "var(--sd-warning-border)",
                  color: "var(--sd-warning-text)",
                  borderRadius: "var(--sd-radius-md)",
                }}
              >
                {t("devOtpNotice", { code: devOtp })}
              </div>
            )}
            <div>
              <label
                className="text-xs font-bold"
                style={{ color: "var(--sd-text-secondary)" }}
              >
                {t("otpLabel")}
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder={t("otpPlaceholder")}
                className="font-price mt-1.5 min-h-[52px] w-full border px-3.5 text-center text-lg font-bold tracking-widest outline-none"
                style={{
                  backgroundColor: "var(--sd-surface-muted)",
                  borderColor: "var(--sd-border-strong)",
                  color: "var(--sd-text)",
                  borderRadius: "var(--sd-radius-md)",
                }}
                required
              />
            </div>
            {error && (
              <p
                className="text-xs font-bold"
                style={{ color: "var(--sd-danger-text)" }}
              >
                {error}
              </p>
            )}
            <button
              type="submit"
              disabled={loading}
              className="min-h-[48px] w-full text-sm font-extrabold disabled:opacity-60"
              style={{
                backgroundColor: "var(--sd-brand)",
                color: "var(--sd-text-inverse)",
                borderRadius: "var(--sd-radius-md)",
              }}
            >
              {loading ? t("verifyingOtpBtn") : t("verifyOtpBtn")}
            </button>
            <button
              type="button"
              onClick={() => {
                setStep("email");
                setError(null);
              }}
              className="tap-target w-full text-center text-xs font-bold"
              style={{ color: "var(--sd-text-muted)" }}
            >
              {t("changeEmailBtn")}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
