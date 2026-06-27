import { config } from './config.js';
import th from './locales/th.js';
import en from './locales/en.js';

export type Language = 'th' | 'en';
type TranslationKeys = keyof typeof th;

const locales: Record<Language, typeof th> = { th, en };

export function t(key: TranslationKeys, locale?: string | null, params: Record<string, string | number> = {}): string {
    let resolvedLocale: Language = config.language as Language;
    
    if (locale && (locale.startsWith('th') || locale.startsWith('en'))) {
        resolvedLocale = locale.startsWith('th') ? 'th' : 'en';
    }

    if (!locales[resolvedLocale]) {
        resolvedLocale = 'en';
    }

    let text = locales[resolvedLocale][key] || locales['en'][key] || key;

    for (const [pKey, pValue] of Object.entries(params)) {
        text = text.replace(new RegExp(`\\{${pKey}\\}`, 'g'), String(pValue));
    }

    return text;
}
