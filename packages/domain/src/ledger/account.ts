import type { CurrencyCode } from '../money/currency.ts';

export type AccountKind = 'user' | 'system';

export class Account {
    readonly id: string;
    readonly kind: AccountKind;
    readonly ownerId: string | null;
    readonly currency: CurrencyCode;

    private constructor(
        id: string,
        kind: AccountKind,
        ownerId: string | null,
        currency: CurrencyCode,
    ) {
        this.id = id;
        this.kind = kind;
        this.ownerId = ownerId;
        this.currency = currency;
        Object.freeze(this);
    }

    /** A wallet account that belongs to a user. */
    static user(id: string, ownerId: string, currency: CurrencyCode): Account {
        return new Account(id, 'user', ownerId, currency);
    }

    /** An account owned by the system, such as the outside world that income comes from. */
    static system(id: string, currency: CurrencyCode): Account {
        return new Account(id, 'system', null, currency);
    }

    /** Entities are equal by identity, not by their data. */
    equals(other: Account): boolean {
        return this.id === other.id;
    }
}
