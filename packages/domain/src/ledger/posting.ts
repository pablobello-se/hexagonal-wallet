import { CurrencyMismatchError, type Money } from '../money/money.ts';
import type { Account } from './account.ts';

/** One line of a journal entry. A positive amount adds to the account; a negative one takes from it. */
export class Posting {
    readonly accountId: string;
    readonly amount: Money;

    private constructor(accountId: string, amount: Money) {
        this.accountId = accountId;
        this.amount = amount;
        Object.freeze(this);
    }

    static of(account: Account, amount: Money): Posting {
        if (amount.currency !== account.currency) {
            throw new CurrencyMismatchError(account.currency, amount.currency);
        }

        if (amount.isZero()) {
            throw new RangeError(`A posting to ${account.id} cannot be zero`);
        }

        return new Posting(account.id, amount);
    }
}
