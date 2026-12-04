import languages from "../data/languages.json" with { type: "json" };

export type UiLang = "ar" | "en" | "fr";
export interface ContentLanguage {
  code: string;
  native: string;
  quran: string[];
  hadith: boolean;
  tafsir: string | null;
}

export const LANGUAGES = languages as ContentLanguage[];
const byCode = new Map(LANGUAGES.map((l) => [l.code, l]));

export const isSupportedLang = (code: string | null | undefined): code is string => !!code && byCode.has(code);
export const languageInfo = (code: string): ContentLanguage | undefined => byCode.get(code);
export const nativeName = (code: string) => byCode.get(code)?.native ?? code;

/** UI strings exist for ar/en/fr; every other content language uses English UI. */
export const uiLang = (code: string | null | undefined): UiLang => (code === "ar" || code === "fr" ? code : "en");

/** Map a Discord locale (e.g. "fr", "es-ES", "pt-BR", "sv-SE") to a supported content language. */
export function localeToLang(locale: string | null | undefined): string {
  if (!locale) return "en";
  const base = locale.toLowerCase().split("-")[0]!;
  return isSupportedLang(base) ? base : "en";
}

export function resolveLang(
  userLang: string | null | undefined,
  guildLang: string | null | undefined,
  locale: string | null | undefined,
): string {
  if (isSupportedLang(userLang)) return userLang;
  if (isSupportedLang(guildLang)) return guildLang;
  return localeToLang(locale);
}

/** Search languages by code or native name, for autocomplete. */
export function searchLanguages(query: string, limit = 25): ContentLanguage[] {
  const q = query.trim().toLowerCase();
  const popular = ["ar", "en", "fr", "es", "id", "tr", "ur", "bn", "ru", "de", "fa", "zh", "ms", "ha", "sw", "pt"];
  if (!q)
    return popular
      .map((c) => byCode.get(c))
      .filter((l): l is ContentLanguage => !!l)
      .slice(0, limit);
  return LANGUAGES.filter((l) => l.code === q || l.code.startsWith(q) || l.native.toLowerCase().includes(q)).slice(
    0,
    limit,
  );
}
