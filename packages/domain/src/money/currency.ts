export const CURRENCY_EXPONENTS = {
    ARS: 2,
    USD: 2,
    EUR: 2,
} as const;

export type CurrencyCode = keyof typeof CURRENCY_EXPONENTS;

export function isCurrencyCode(value: string): value is CurrencyCode {
    return Object.hasOwn(CURRENCY_EXPONENTS, value);
}
