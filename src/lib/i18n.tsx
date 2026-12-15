import { useEffect, useState, type ReactNode } from "react";
import {
  LanguageContext,
  UI_LANGUAGE_KEY,
  parseUiLanguage,
  useUiLanguage,
  type UiLanguage,
} from "./i18n-context";

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, update] = useState<UiLanguage>("tr");
  useEffect(() => {
    try {
      update(parseUiLanguage(localStorage.getItem(UI_LANGUAGE_KEY)));
    } catch {
      // Storage is optional.
    }
  }, []);
  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);
  function setLanguage(value: UiLanguage) {
    update(value);
    try {
      localStorage.setItem(UI_LANGUAGE_KEY, value);
    } catch {
      // Still switch for the current session.
    }
  }
  return (
    <LanguageContext.Provider value={{ language, setLanguage }}>
      {children}
    </LanguageContext.Provider>
  );
}
export function LanguagePicker() {
  const { language, setLanguage, pick } = useUiLanguage();
  return (
    <select
      aria-label={pick("Arayüz dili", "Interface language")}
      className="shrink-0 rounded border bg-background px-1 py-1 text-xs"
      value={language}
      onChange={(event) => setLanguage(parseUiLanguage(event.target.value))}
    >
      <option value="tr">Türkçe</option>
      <option value="en">English</option>
    </select>
  );
}
