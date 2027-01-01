import React, { createContext, useContext, useState } from "react";
import { en, type Lang, type TranslationKeys } from "./en";
import { hi } from "./hi";

const DICTS: Record<Lang, Record<TranslationKeys, string>> = { en, hi };
const STORAGE_KEY = "sahidaam_lang";

interface I18nContextValue {
  lang: Lang;
  toggleLang: () => void;
  t: (key: TranslationKeys, vars?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLang] = useState<Lang>(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved === "hi" ? "hi" : "en";
  });

  const toggleLang = () => {
    setLang((prev) => {
      const next = prev === "en" ? "hi" : "en";
      localStorage.setItem(STORAGE_KEY, next);
      return next;
    });
  };

  const t = (key: TranslationKeys, vars?: Record<string, string | number>) => {
    let text = DICTS[lang][key] ?? DICTS.en[key];
    if (vars) {
      for (const [k, v] of Object.entries(vars)) {
        text = text.replaceAll(`{${k}}`, String(v));
      }
    }
    return text;
  };

  return React.createElement(
    I18nContext.Provider,
    { value: { lang, toggleLang, t } },
    children
  );
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be used inside I18nProvider");
  return ctx;
}
