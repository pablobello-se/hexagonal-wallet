import { describe, expect, it } from 'vitest';
import { CURRENCY_EXPONENTS, isCurrencyCode } from './currency.ts';

describe('currency', () => {
    it('has an ISO 4217 exponent per currency', () => {
        expect(CURRENCY_EXPONENTS).toEqual({ ARS: 2, USD: 2, EUR: 2 });
    });

    it.each(['ARS', 'USD', 'EUR'])('accepts %s', (code) => {
        expect(isCurrencyCode(code)).toBe(true);
    });

    it.each(['ars', 'XXXX', '', 'toString'])('rejects %j', (code) => {
        expect(isCurrencyCode(code)).toBe(false);
    });
});
