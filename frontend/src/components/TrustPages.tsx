import {
  ArrowLeft,
  BellRing,
  CheckCircle2,
  FileText,
  Info,
  Mail,
  Scale,
  Search,
  ShieldCheck,
  ShoppingBasket,
  TrendingDown,
} from "lucide-react";
import { useI18n } from "../i18n";

export type TrustPageId = "about" | "terms" | "privacy" | "contact";

export const CONTACT_EMAIL = "thesahidaam@gmail.com";

interface TrustPagesProps {
  page: TrustPageId;
  onNavigateHome: () => void;
}

export function TrustPages({ page, onNavigateHome }: TrustPagesProps) {
  const { t } = useI18n();

  return (
    <article className="space-y-5">
      <div>
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            onNavigateHome();
          }}
          className="tap-target inline-flex items-center gap-2 border px-4 text-xs font-bold transition"
          style={{
            backgroundColor: "var(--sd-surface)",
            borderColor: "var(--sd-border-strong)",
            color: "var(--sd-text)",
            borderRadius: "var(--sd-radius-md)",
          }}
        >
          <ArrowLeft className="h-4 w-4 shrink-0" />
          {t("trustBackHome")}
        </a>
      </div>

      {page === "about" && (
        <section
          className="space-y-6 border p-5 sm:p-8"
          style={{
            backgroundColor: "var(--sd-surface)",
            borderColor: "var(--sd-border)",
            borderRadius: "var(--sd-radius-xl)",
            boxShadow: "var(--sd-shadow-card)",
          }}
        >
          <div className="space-y-2.5">
            <span
              className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold"
              style={{
                backgroundColor: "var(--sd-brand-soft)",
                color: "var(--sd-brand-text)",
                borderRadius: "var(--sd-radius-pill)",
              }}
            >
              <Info className="h-3.5 w-3.5" />
              {t("aboutBadge")}
            </span>
            <h1
              className="text-2xl font-extrabold leading-tight tracking-tight sm:text-3xl"
              style={{ color: "var(--sd-text)" }}
            >
              {t("aboutTitle")}
            </h1>
            <p
              className="text-sm leading-relaxed sm:text-base"
              style={{ color: "var(--sd-text-secondary)" }}
            >
              {t("aboutIntro")}
            </p>
          </div>

          <div
            className="space-y-2 border p-4 sm:p-5"
            style={{
              backgroundColor: "var(--sd-surface-muted)",
              borderColor: "var(--sd-border)",
              borderRadius: "var(--sd-radius-lg)",
            }}
          >
            <h2 className="text-base font-extrabold" style={{ color: "var(--sd-text)" }}>
              {t("aboutWhyTitle")}
            </h2>
            <p
              className="text-sm leading-relaxed"
              style={{ color: "var(--sd-text-secondary)" }}
            >
              {t("aboutWhyBody")}
            </p>
          </div>

          <div className="space-y-3">
            <h2 className="text-base font-extrabold" style={{ color: "var(--sd-text)" }}>
              {t("aboutHowTitle")}
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                {
                  icon: Search,
                  title: t("aboutFeature1Title"),
                  body: t("aboutFeature1Body"),
                },
                {
                  icon: Scale,
                  title: t("aboutFeature2Title"),
                  body: t("aboutFeature2Body"),
                },
                {
                  icon: TrendingDown,
                  title: t("aboutFeature3Title"),
                  body: t("aboutFeature3Body"),
                },
                {
                  icon: BellRing,
                  title: t("aboutFeature4Title"),
                  body: t("aboutFeature4Body"),
                },
                {
                  icon: ShoppingBasket,
                  title: t("aboutFeature5Title"),
                  body: t("aboutFeature5Body"),
                },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.title}
                    className="space-y-1.5 border p-4"
                    style={{
                      backgroundColor: "var(--sd-surface-muted)",
                      borderColor: "var(--sd-border)",
                      borderRadius: "var(--sd-radius-md)",
                    }}
                  >
                    <div className="flex items-center gap-2">
                      <Icon
                        className="h-4 w-4 shrink-0"
                        style={{ color: "var(--sd-brand)" }}
                      />
                      <h3
                        className="text-sm font-extrabold"
                        style={{ color: "var(--sd-text)" }}
                      >
                        {item.title}
                      </h3>
                    </div>
                    <p
                      className="text-xs leading-relaxed sm:text-sm"
                      style={{ color: "var(--sd-text-secondary)" }}
                    >
                      {item.body}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          <div
            className="space-y-2 border p-4 sm:p-5"
            style={{
              backgroundColor: "var(--sd-warning-soft)",
              borderColor: "var(--sd-warning-border)",
              color: "var(--sd-warning-text)",
              borderRadius: "var(--sd-radius-lg)",
            }}
          >
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <h2 className="text-sm font-extrabold sm:text-base">
                {t("aboutLimitsTitle")}
              </h2>
            </div>
            <p className="text-xs leading-relaxed sm:text-sm">{t("aboutLimitsBody1")}</p>
            <p className="text-xs leading-relaxed sm:text-sm">{t("aboutLimitsBody2")}</p>
          </div>

          <div
            className="border p-4 text-xs font-medium leading-relaxed sm:text-sm"
            style={{
              backgroundColor: "var(--sd-surface-muted)",
              borderColor: "var(--sd-border)",
              color: "var(--sd-text-secondary)",
              borderRadius: "var(--sd-radius-md)",
            }}
          >
            {t("amazonDisclosure")}
          </div>
        </section>
      )}

      {page === "terms" && (
        <section
          className="space-y-5 border p-5 sm:p-8"
          style={{
            backgroundColor: "var(--sd-surface)",
            borderColor: "var(--sd-border)",
            borderRadius: "var(--sd-radius-xl)",
            boxShadow: "var(--sd-shadow-card)",
          }}
        >
          <div className="space-y-2">
            <span
              className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold"
              style={{
                backgroundColor: "var(--sd-brand-soft)",
                color: "var(--sd-brand-text)",
                borderRadius: "var(--sd-radius-pill)",
              }}
            >
              <FileText className="h-3.5 w-3.5" />
              {t("termsBadge")}
            </span>
            <h1
              className="text-2xl font-extrabold tracking-tight sm:text-3xl"
              style={{ color: "var(--sd-text)" }}
            >
              {t("termsTitle")}
            </h1>
            <p className="text-xs font-semibold" style={{ color: "var(--sd-text-muted)" }}>
              {t("termsUpdated")}
            </p>
          </div>

          <div className="space-y-4">
            {[
              { title: t("termsS1Title"), body: t("termsS1Body") },
              { title: t("termsS2Title"), body: t("termsS2Body") },
              { title: t("termsS3Title"), body: t("termsS3Body") },
              { title: t("termsS4Title"), body: t("termsS4Body") },
              { title: t("termsS5Title"), body: t("termsS5Body") },
              { title: t("termsS6Title"), body: t("termsS6Body") },
              { title: t("termsS7Title"), body: t("termsS7Body") },
              { title: t("termsS8Title"), body: t("termsS8Body") },
            ].map((sec) => (
              <div
                key={sec.title}
                className="space-y-1.5 border p-4"
                style={{
                  backgroundColor: "var(--sd-surface-muted)",
                  borderColor: "var(--sd-border)",
                  borderRadius: "var(--sd-radius-md)",
                }}
              >
                <h2 className="text-sm font-extrabold" style={{ color: "var(--sd-text)" }}>
                  {sec.title}
                </h2>
                <p
                  className="text-xs leading-relaxed sm:text-sm"
                  style={{ color: "var(--sd-text-secondary)" }}
                >
                  {sec.body}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {page === "privacy" && (
        <section
          className="space-y-5 border p-5 sm:p-8"
          style={{
            backgroundColor: "var(--sd-surface)",
            borderColor: "var(--sd-border)",
            borderRadius: "var(--sd-radius-xl)",
            boxShadow: "var(--sd-shadow-card)",
          }}
        >
          <div className="space-y-2">
            <span
              className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold"
              style={{
                backgroundColor: "var(--sd-brand-soft)",
                color: "var(--sd-brand-text)",
                borderRadius: "var(--sd-radius-pill)",
              }}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              {t("privacyBadge")}
            </span>
            <h1
              className="text-2xl font-extrabold tracking-tight sm:text-3xl"
              style={{ color: "var(--sd-text)" }}
            >
              {t("privacyTitle")}
            </h1>
            <p className="text-xs font-semibold" style={{ color: "var(--sd-text-muted)" }}>
              {t("privacyUpdated")}
            </p>
          </div>

          <div className="space-y-4">
            {[
              { title: t("privacyS1Title"), body: t("privacyS1Body") },
              { title: t("privacyS2Title"), body: t("privacyS2Body") },
              { title: t("privacyS3Title"), body: t("privacyS3Body") },
              { title: t("privacyS4Title"), body: t("privacyS4Body") },
              { title: t("privacyS5Title"), body: t("privacyS5Body") },
              { title: t("privacyS6Title"), body: t("privacyS6Body") },
            ].map((sec) => (
              <div
                key={sec.title}
                className="space-y-1.5 border p-4"
                style={{
                  backgroundColor: "var(--sd-surface-muted)",
                  borderColor: "var(--sd-border)",
                  borderRadius: "var(--sd-radius-md)",
                }}
              >
                <h2 className="text-sm font-extrabold" style={{ color: "var(--sd-text)" }}>
                  {sec.title}
                </h2>
                <p
                  className="text-xs leading-relaxed sm:text-sm"
                  style={{ color: "var(--sd-text-secondary)" }}
                >
                  {sec.body}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {page === "contact" && (
        <section
          className="space-y-6 border p-5 sm:p-8"
          style={{
            backgroundColor: "var(--sd-surface)",
            borderColor: "var(--sd-border)",
            borderRadius: "var(--sd-radius-xl)",
            boxShadow: "var(--sd-shadow-card)",
          }}
        >
          <div className="space-y-2.5">
            <span
              className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold"
              style={{
                backgroundColor: "var(--sd-brand-soft)",
                color: "var(--sd-brand-text)",
                borderRadius: "var(--sd-radius-pill)",
              }}
            >
              <Mail className="h-3.5 w-3.5" />
              {t("contactBadge")}
            </span>
            <h1
              className="text-2xl font-extrabold tracking-tight sm:text-3xl"
              style={{ color: "var(--sd-text)" }}
            >
              {t("contactTitle")}
            </h1>
            <p
              className="text-sm leading-relaxed sm:text-base"
              style={{ color: "var(--sd-text-secondary)" }}
            >
              {t("contactIntro")}
            </p>
          </div>

          <div
            className="flex flex-col justify-between gap-4 border p-4 sm:flex-row sm:items-center sm:p-5"
            style={{
              backgroundColor: "var(--sd-brand-soft)",
              borderColor: "var(--sd-brand)",
              borderRadius: "var(--sd-radius-lg)",
            }}
          >
            <div className="min-w-0">
              <div
                className="text-xs font-bold"
                style={{ color: "var(--sd-brand-text)" }}
              >
                {t("contactEmailLabel")}
              </div>
              <a
                href={`mailto:${CONTACT_EMAIL}`}
                className="mt-0.5 block break-all text-base font-extrabold underline sm:text-lg"
                style={{ color: "var(--sd-text)" }}
              >
                {CONTACT_EMAIL}
              </a>
            </div>
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="tap-target inline-flex shrink-0 items-center justify-center gap-2 px-5 text-xs font-extrabold sm:text-sm"
              style={{
                backgroundColor: "var(--sd-brand)",
                color: "var(--sd-text-inverse)",
                borderRadius: "var(--sd-radius-md)",
              }}
            >
              <Mail className="h-4 w-4 shrink-0" />
              {t("contactEmailBtn")}
            </a>
          </div>

          <div className="space-y-3">
            <h2 className="text-base font-extrabold" style={{ color: "var(--sd-text)" }}>
              {t("contactTopicsTitle")}
            </h2>
            <div className="grid gap-3 sm:grid-cols-3">
              {[
                {
                  title: t("contactTopic1Title"),
                  desc: t("contactTopic1Desc"),
                },
                {
                  title: t("contactTopic2Title"),
                  desc: t("contactTopic2Desc"),
                },
                {
                  title: t("contactTopic3Title"),
                  desc: t("contactTopic3Desc"),
                },
              ].map((topic) => (
                <div
                  key={topic.title}
                  className="space-y-1.5 border p-4"
                  style={{
                    backgroundColor: "var(--sd-surface-muted)",
                    borderColor: "var(--sd-border)",
                    borderRadius: "var(--sd-radius-md)",
                  }}
                >
                  <h3 className="text-sm font-extrabold" style={{ color: "var(--sd-text)" }}>
                    {topic.title}
                  </h3>
                  <p
                    className="text-xs leading-relaxed"
                    style={{ color: "var(--sd-text-secondary)" }}
                  >
                    {topic.desc}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div
            className="border p-3.5 text-xs leading-relaxed"
            style={{
              backgroundColor: "var(--sd-surface-muted)",
              borderColor: "var(--sd-border)",
              color: "var(--sd-text-muted)",
              borderRadius: "var(--sd-radius-md)",
            }}
          >
            {t("contactNote")}
          </div>
        </section>
      )}
    </article>
  );
}
