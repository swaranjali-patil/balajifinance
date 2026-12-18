import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { trText, type UiLang } from "./i18nLabels";

interface I18nContextValue {
  lang: UiLang;
  setLang: (next: UiLang) => void;
  toggleLang: () => void;
  tr: (en: string, mr: string) => string;
}

const STORAGE_KEY = "balaji_ui_lang";

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<UiLang>(() =>
    localStorage.getItem(STORAGE_KEY) === "mr" ? "mr" : "en",
  );

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, lang);
    document.documentElement.lang = lang;
  }, [lang]);

  function setLang(next: UiLang) {
    setLangState(next);
  }

  function toggleLang() {
    setLangState((prev) => (prev === "en" ? "mr" : "en"));
  }

  return (
    <I18nContext.Provider
      value={{
        lang,
        setLang,
        toggleLang,
        tr: (en, mr) => trText(lang, en, mr),
      }}
    >
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error("useI18n must be used inside I18nProvider");
  }
  return ctx;
}

export type { UiLang };
