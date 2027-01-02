import { ArrowRight, Dumbbell, Smartphone, Utensils } from "lucide-react";
import { useI18n } from "../i18n";

interface ExampleProductsProps {
  disabled: boolean;
  onSelectExample: (url: string) => void;
}

export function ExampleProducts({
  disabled,
  onSelectExample,
}: ExampleProductsProps) {
  const { t } = useI18n();

  const examples = [
    {
      id: "protein",
      icon: Dumbbell,
      category: t("exampleProteinCat"),
      title: t("exampleProteinTitle"),
      meta: t("exampleProteinMeta"),
      url: "https://www.amazon.in/dp/B0DL9T1PMQ",
    },
    {
      id: "phone",
      icon: Smartphone,
      category: t("examplePhoneCat"),
      title: t("examplePhoneTitle"),
      meta: t("examplePhoneMeta"),
      url: "https://www.croma.com/samsung-galaxy-s26-ultra-5g-12gb-ram-256gb-black-/p/327244",
    },
    {
      id: "mixer",
      icon: Utensils,
      category: t("exampleMixerCat"),
      title: t("exampleMixerTitle"),
      meta: t("exampleMixerMeta"),
      url: "https://www.croma.com/philips-hr7000-01-750-watt-3-jars-mixer-grinder-21000-rpm-optigrind-motor-technology-blue-/p/322665",
    },
  ];

  return (
    <section
      className="border p-5 sm:p-6"
      style={{
        backgroundColor: "var(--sd-surface)",
        borderColor: "var(--sd-border)",
        borderRadius: "var(--sd-radius-xl)",
        boxShadow: "var(--sd-shadow-card)",
      }}
    >
      <div>
        <h2
          className="text-base font-extrabold sm:text-lg"
          style={{ color: "var(--sd-text)" }}
        >
          {t("examplesTitle")}
        </h2>
        <p
          className="mt-0.5 text-xs sm:text-sm"
          style={{ color: "var(--sd-text-muted)" }}
        >
          {t("examplesSub")}
        </p>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        {examples.map((item) => (
          <button
            key={item.id}
            type="button"
            disabled={disabled}
            onClick={() => onSelectExample(item.url)}
            className="tap-target group flex flex-col justify-between border p-4 text-left transition hover:-translate-y-0.5 disabled:opacity-60"
            style={{
              backgroundColor: "var(--sd-surface-muted)",
              borderColor: "var(--sd-border)",
              borderRadius: "var(--sd-radius-lg)",
            }}
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span
                  className="inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[11px] font-bold"
                  style={{
                    backgroundColor: "var(--sd-brand-soft)",
                    color: "var(--sd-brand-text)",
                    borderRadius: "var(--sd-radius-pill)",
                  }}
                >
                  <item.icon className="h-3.5 w-3.5" />
                  {item.category}
                </span>
              </div>
              <div
                className="mt-2.5 text-sm font-extrabold leading-snug"
                style={{ color: "var(--sd-text)" }}
              >
                {item.title}
              </div>
              <div
                className="mt-1 text-xs font-medium"
                style={{ color: "var(--sd-text-muted)" }}
              >
                {item.meta}
              </div>
            </div>

            <div
              className="mt-3 inline-flex items-center gap-1 text-xs font-extrabold"
              style={{ color: "var(--sd-brand)" }}
            >
              <span>{t("exampleAction")}</span>
              <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
            </div>
          </button>
        ))}
      </div>
    </section>
  );
}
