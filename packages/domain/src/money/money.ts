import type { CurrencyCode } from './currency.ts';

export class CurrencyMismatchError extends Error {
    readonly left: CurrencyCode;
    readonly right: CurrencyCode;

    constructor(left: CurrencyCode, right: CurrencyCode) {
        super(`Cannot operate on ${left} and ${right}`);
        this.name = 'CurrencyMismatchError';
        this.left = left;
        this.right = right;
    }
}

export class Money {
    readonly minor: number;
    readonly currency: CurrencyCode;

    private constructor(minor: number, currency: CurrencyCode) {
        this.minor = minor;
        this.currency = currency;
        Object.freeze(this);
    }

    static of(minor: number, currency: CurrencyCode): Money {
        if (!Number.isSafeInteger(minor)) {
            throw new RangeError(`Money needs a safe integer of minor units, got ${minor}`);
        }

        /// -0 === 0, so this turns -0 into 0
        return new Money(minor === 0 ? 0 : minor, currency);
    }

    static zero(currency: CurrencyCode): Money {
        return Money.of(0, currency);
    }

    add(other: Money): Money {
        this.assertSameCurrency(other);
        return Money.of(this.minor + other.minor, this.currency);
    }

    substract(other: Money): Money {
        this.assertSameCurrency(other);
        return Money.of(this.minor - other.minor, this.currency);
    }

    negate(): Money {
        return Money.of(-this.minor, this.currency);
    }

    compare(other: Money): -1 | 0 | 1 {
        this.assertSameCurrency(other);
        if (this.minor < other.minor) return -1;
        if (this.minor > other.minor) return 1;
        return 0;
    }

    equals(other: Money): boolean {
        return this.currency === other.currency && this.minor === other.minor;
    }

    isZero(): boolean {
        return this.minor === 0;
    }

    isPositive(): boolean {
        return this.minor > 0;
    }

    isNegative(): boolean {
        return this.minor < 0;
    }

    private assertSameCurrency(other: Money): void {
        if (this.currency !== other.currency) {
            throw new CurrencyMismatchError(this.currency, other.currency);
        }
    }
}
