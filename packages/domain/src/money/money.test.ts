import { describe, expect, it } from 'vitest';
import type { CurrencyCode } from './currency.ts';
import { CurrencyMismatchError, Money } from './money.ts';

const ars = (minor: number) => Money.of(minor, 'ARS');

describe('Money', () => {
    describe('of', () => {
        it('is created from integer minor units', () => {
            const money = ars(12345);
            expect(money.minor).toBe(12345);
            expect(money.currency).toBe('ARS');
        });

        it.each([1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53])('rejects %s', (minor) => {
            expect(() => ars(minor)).toThrow(RangeError);
        });

        it('normalizes -0 to 0', () => {
            expect(Object.is(ars(-0).minor, 0)).toBe(true);
        });

        it('is immutable', () => {
            expect(Object.isFrozen(ars(100))).toBe(true);
        });
    });

    it.each(['ARS', 'USD', 'EUR'])('zero is 0 in %s currency', (curr) => {
        const currency = curr as CurrencyCode;
        expect(Money.zero(currency).equals(Money.of(0, currency))).toBe(true);
    });

    describe('arithmetic', () => {
        it('adds without changing the operands', () => {
            const a = ars(100);
            const b = ars(250);

            expect(a.add(b).minor).toBe(350);
            expect(a.minor).toBe(100);
            expect(b.minor).toBe(250);
        });

        it('substracts, and can go negative', () => {
            expect(ars(100).substract(ars(250)).minor).toBe(-150);
        });

        it('negates, and the negation of zero is 0, not -0', () => {
            expect(ars(100).negate().minor).toBe(-100);
            expect(Object.is(Money.zero('ARS').negate().minor, 0)).toBe(true);
        });

        it('throws when the result leaves the safe integer range', () => {
            expect(() => ars(Number.MAX_SAFE_INTEGER).add(ars(1))).toThrow(RangeError);
        });

        it('cannot mix currencies', () => {
            expect(() => ars(100).add(Money.of(100, 'USD'))).toThrow(CurrencyMismatchError);
            expect(() => ars(100).substract(Money.of(100, 'USD'))).toThrow(CurrencyMismatchError);
        });
    });

    describe('comparison', () => {
        it('compares amounts of the same currency', () => {
            expect(ars(100).compare(ars(200))).toBe(-1);
            expect(ars(200).compare(ars(200))).toBe(0);
            expect(ars(300).compare(ars(200))).toBe(1);
        });

        it('cannot compare different currencies', () => {
            expect(() => ars(100).compare(Money.of(100, 'USD'))).toThrow(CurrencyMismatchError);
        });

        it('compares by value, not by reference', () => {});

        it('knows its sign', () => {
            expect(ars(0).isZero()).toBe(true);
            expect(ars(1).isPositive()).toBe(true);
            expect(ars(-1).isNegative()).toBe(true);
            expect(ars(0).isPositive() || ars(0).isNegative()).toBe(false);
        });
    });
});
