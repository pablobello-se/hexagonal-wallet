import { Money } from '../money/money.ts';
import { err, ok, type Result } from '../shared/result.ts';
import type { Account } from './account.ts';
import type { Hold } from './hold.ts';
import type { JournalEntry } from './journal-entry.ts';

export type InsufficientFunds = {
    readonly type: 'insufficient-funds';
    readonly available: Money;
    readonly requested: Money;
};

/** What an account has (ledger), what is set aside (hold), and what can be spent (available) */
export class Balance {
    readonly ledger: Money;
    readonly held: Money;
    readonly available: Money;

    private constructor(ledger: Money, held: Money) {
        this.ledger = ledger;
        this.held = held;
        this.available = ledger.subtract(held);
        Object.freeze(this);
    }

    static of(ledger: Money, held: Money): Balance {
        if (held.isNegative()) {
            throw new RangeError('A held amount cannot be negative');
        }

        return new Balance(ledger, held);
    }

    /** The reference definition: the ledger is the sum of the account's postings, never a stored number. */
    static compute(
        account: Account,
        entries: readonly JournalEntry[],
        holds: readonly Hold[],
    ): Balance {
        const zero = Money.zero(account.currency);

        const ledger = entries
            .flatMap((entry) => entry.postings)
            .filter((posting) => posting.accountId === account.id)
            .reduce((sum, posting) => sum.add(posting.amount), zero);

        const held = holds
            .filter((hold) => hold.accountId === account.id)
            .reduce((sum, hold) => sum.add(hold.amount), zero);

        return Balance.of(ledger, held);
    }

    /** Spending exactly the available amount is allowed. */
    checkFunds(amount: Money): Result<void, InsufficientFunds> {
        if (!amount.isPositive()) {
            throw new RangeError('A requested amount must be positive');
        }

        if (amount.compare(this.available) > 0) {
            return err({
                type: 'insufficient-funds',
                available: this.available,
                requested: amount,
            });
        }

        return ok(undefined);
    }
}
