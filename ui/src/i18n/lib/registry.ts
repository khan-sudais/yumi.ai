import type { TranslationMap } from "./types.ts";

type LocaleModule = Record<string, TranslationMap>;

export const DEFAULT_LOCALE = "en";

// YUMI AI: dashboard languages are English (built in) and Simplified Chinese only.
const LAZY_LOCALE_REGISTRY = {
  "zh-CN": () => import("../locales/zh-CN.ts"),
} satisfies Record<string, () => Promise<LocaleModule>>;
type LazyLocale = keyof typeof LAZY_LOCALE_REGISTRY;
export type Locale = typeof DEFAULT_LOCALE | LazyLocale;
// SAFETY: The record contract guarantees every own key is a LazyLocale.
const LAZY_LOCALES = Object.keys(LAZY_LOCALE_REGISTRY) as LazyLocale[];

export const SUPPORTED_LOCALES: ReadonlyArray<Locale> = [DEFAULT_LOCALE, ...LAZY_LOCALES];

export function isSupportedLocale(value: string | null | undefined): value is Locale {
  return SUPPORTED_LOCALES.some((locale) => locale === value);
}

export function resolveNavigatorLocale(browserLanguage: string): Locale {
  const navLang = browserLanguage.toLowerCase();
  if (navLang.startsWith("zh")) {
    // YUMI AI: every Chinese browser (also zh-TW / zh-HK) gets Simplified Chinese.
    return "zh-CN";
  }
  return (
    LAZY_LOCALES.find((locale) => navLang.startsWith(locale.split("-")[0]!.toLowerCase())) ??
    DEFAULT_LOCALE
  );
}

export async function loadLazyLocaleTranslation(locale: Locale): Promise<TranslationMap | null> {
  if (locale === DEFAULT_LOCALE) {
    return null;
  }
  const module: LocaleModule = await LAZY_LOCALE_REGISTRY[locale]();
  return module[locale.replaceAll("-", "_")] ?? null;
}
