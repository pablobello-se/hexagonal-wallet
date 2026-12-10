import { CurrencyMismatchError, type Money } from '../money/money.ts';
import type { Account } from './account.ts';

/** Money set aside on an account for an operation that has not settled yet. It moves nothing. */
export class Hold {
    readonly id: string;
    readonly accountId: string;
    readonly amount: Money;

    private constructor(id: string, accountId: string, amount: Money) {
        this.id = id;
        this.accountId = accountId;
        this.amount = amount;
        Object.freeze(this);
    }

    static of(id: string, account: Account, amount: Money): Hold {
        if (amount.currency !== account.currency) {
            throw new CurrencyMismatchError(account.currency, amount.currency);
        }

        if (!amount.isPositive()) {
            throw new RangeError(`A hold on ${account.id} must be positive`);
        }

        return new Hold(id, account.id, amount);
    }
}
