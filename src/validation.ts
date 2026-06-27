import { config } from './config.js';
import { t } from './i18n.js';

export interface FormInput {
    firstname: string;
    lastname: string;
    dob: string;
    height: string;
}

export interface ValidatedForm {
    firstname: string;
    lastname: string;
    age: number;
    dob: string;
    height: number;
}

export type ValidationResult =
    | { ok: true; data: ValidatedForm }
    | { ok: false; error: string };

function isValidName(name: string): boolean {
    const trimmed = name.trim();
    if (trimmed.length === 0 || trimmed.length > config.validation.nameMaxLength) return false;
    return config.validation.namePattern.test(trimmed);
}

function capitalizeName(name: string): string {
    return name.trim().charAt(0).toUpperCase() + name.trim().slice(1).toLowerCase();
}

function parseDob(raw: string): Date | null {
    const cleaned = raw.trim();
    let day: number, month: number, year: number;

    const withSep = cleaned.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{4})$/);
    const noSep   = cleaned.match(/^(\d{2})(\d{2})(\d{4})$/);

    if (withSep) {
        day   = parseInt(withSep[1], 10);
        month = parseInt(withSep[2], 10);
        year  = parseInt(withSep[3], 10);
    } else if (noSep) {
        day   = parseInt(noSep[1], 10);
        month = parseInt(noSep[2], 10);
        year  = parseInt(noSep[3], 10);
    } else {
        return null;
    }

    if (month < 1 || month > 12) return null;
    if (day   < 1 || day   > 31) return null;

    const date = new Date(year, month - 1, day);
    if (
        date.getFullYear() !== year  ||
        date.getMonth()    !== month - 1 ||
        date.getDate()     !== day
    ) return null;

    return date;
}

function calculateAge(dob: Date): number {
    const today = new Date();
    let age = today.getFullYear() - dob.getFullYear();
    const m = today.getMonth() - dob.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) age--;
    return age;
}

export function validateWhitelistForm(input: FormInput, locale?: string): ValidationResult {
    let firstname = input.firstname.trim();
    let lastname  = input.lastname.trim();

    if (config.validation.autoCapitalizeName) {
        firstname = capitalizeName(firstname);
        lastname  = capitalizeName(lastname);
    }

    if (!isValidName(firstname) || !isValidName(lastname)) {
        return {
            ok: false,
            error: t('validationNameError', locale, { max: config.validation.nameMaxLength }),
        };
    }

    const dobDate = parseDob(input.dob);
    if (!dobDate) {
        return {
            ok: false,
            error: t('validationDobError', locale),
        };
    }

    if (dobDate >= new Date()) {
        return { ok: false, error: t('validationPastError', locale) };
    }

    const age = calculateAge(dobDate);
    if (age < config.validation.age.min || age > config.validation.age.max) {
        return {
            ok: false,
            error: t('validationAgeError', locale, { min: config.validation.age.min, max: config.validation.age.max, age }),
        };
    }

    const dd   = String(dobDate.getDate()).padStart(2, '0');
    const mm   = String(dobDate.getMonth() + 1).padStart(2, '0');
    const yyyy = String(dobDate.getFullYear());
    const dob  = `${dd}/${mm}/${yyyy}`;

    const height = Number(input.height);
    if (!Number.isInteger(height) || height < config.validation.height.min || height > config.validation.height.max) {
        return {
            ok: false,
            error: t('validationHeightError', locale, { min: config.validation.height.min, max: config.validation.height.max }),
        };
    }

    return { ok: true, data: { firstname, lastname, age, dob, height } };
}