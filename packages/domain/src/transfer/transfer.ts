import type { Account } from '../ledger/account.ts';
import type { Balance, InsufficientFunds } from '../ledger/balance.ts';
import { Hold } from '../ledger/hold.ts';
import { JournalEntry } from '../ledger/journal-entry.ts';
import { Posting } from '../ledger/posting.ts';
import type { CurrencyCode } from '../money/currency.ts';
import { CurrencyMismatchError, type Money } from '../money/money.ts';
import { err, ok, type Result } from '../shared/result.ts';

export type TransferStatus = 'pending' | 'completed' | 'failed';
export type TransferFailureReason = 'destination-unavailable';

export type SameAccount = { readonly type: 'same-account' };
export type CrossCurrency = {
    readonly type: 'cross-currency';
    readonly from: CurrencyCode;
    readonly to: CurrencyCode;
};

export type TransferRejection = SameAccount | CrossCurrency | InsufficientFunds;

export type TransferNotPending = {
    readonly type: 'transfer-not-pending';
    readonly status: TransferStatus;
};

export type Settlement = {
    readonly transfer: Transfer;
    readonly entry: JournalEntry;
};

type TransferProps = {
    id: string;
    from: Account;
    to: Account;
    amount: Money;
    status: TransferStatus;
    entryId: string | null;
    failureReason: TransferFailureReason | null;
    requestedAt: Date;
    closedAt: Date | null;
};

/** Money on its way between two accounts: pending -> completed | failed. Transitions return a new transfer. */
export class Transfer {
    readonly id: string;
    readonly from: Account;
    readonly to: Account;
    readonly amount: Money;
    readonly status: TransferStatus;
    readonly entryId: string | null;
    readonly failureReason: TransferFailureReason | null;
    readonly #requestedAt: Date;
    readonly #closedAt: Date | null;

    private constructor(props: TransferProps) {
        this.id = props.id;
        this.from = props.from;
        this.to = props.to;
        this.amount = props.amount;
        this.status = props.status;
        this.entryId = props.entryId;
        this.failureReason = props.failureReason;
        this.#requestedAt = new Date(props.requestedAt.getTime());
        this.#closedAt = props.closedAt === null ? null : new Date(props.closedAt.getTime());
        Object.freeze(this);
    }

    /** `balance` muest be the sender's: the caller loads it */
    static request(
        id: string,
        from: Account,
        to: Account,
        amount: Money,
        balance: Balance,
        requestedAt: Date,
    ): Result<Transfer, TransferRejection> {
        if (from.kind !== 'user' || to.kind !== 'user') {
            throw new Error('Transfers move money between user accounts only');
        }

        if (amount.currency !== from.currency) {
            throw new CurrencyMismatchError(from.currency, amount.currency);
        }

        if (!amount.isPositive()) {
            throw new RangeError('A transfer amount must be positive');
        }

        if (from.equals(to)) {
            return err({ type: 'same-account' });
        }

        if (from.currency !== to.currency) {
            return err({ type: 'cross-currency', from: from.currency, to: to.currency });
        }

        const funds = balance.checkFunds(amount);

        if (!funds.ok) {
            return funds;
        }

        return ok(
            new Transfer({
                id,
                from,
                to,
                amount,
                status: 'pending',
                entryId: null,
                failureReason: null,
                requestedAt,
                closedAt: null,
            }),
        );
    }

    get requestedAt(): Date {
        return new Date(this.#requestedAt.getTime());
    }

    get closedAt(): Date | null {
        return this.#closedAt === null ? null : new Date(this.#closedAt.getTime());
    }

    /** A pending transfer holds its amount on the sender; a closed one holds nothing. */
    hold(): Hold | null {
        return this.status === 'pending' ? Hold.of(this.id, this.from, this.amount) : null;
    }

    /** Posts the entry that moves the money. The hold goes away with the pending status. */
    settle(entryId: string, settledAt: Date): Result<Settlement, TransferNotPending> {
        if (this.status !== 'pending') {
            return err({ type: 'transfer-not-pending', status: this.status });
        }

        this.assertNotBeforeRequest(settledAt);

        const entry = JournalEntry.create(entryId, settledAt, [
            Posting.of(this.from, this.amount.negate()),
            Posting.of(this.to, this.amount),
        ]);

        const transfer = this.close({
            status: 'completed',
            entryId,
            failureReason: null,
            closedAt: settledAt,
        });

        return ok({ transfer, entry });
    }

    /** releases the hold. No money moves. */
    fail(reason: TransferFailureReason, failedAt: Date): Result<Transfer, TransferNotPending> {
        if (this.status !== 'pending') {
            return err({ type: 'transfer-not-pending', status: this.status });
        }

        this.assertNotBeforeRequest(failedAt);

        return ok(
            this.close({
                status: 'failed',
                entryId: null,
                failureReason: reason,
                closedAt: failedAt,
            }),
        );
    }

    private close(
        changes: Pick<TransferProps, 'status' | 'entryId' | 'failureReason' | 'closedAt'>,
    ): Transfer {
        return new Transfer({
            id: this.id,
            from: this.from,
            to: this.to,
            amount: this.amount,
            requestedAt: this.#requestedAt,
            ...changes,
        });
    }

    private assertNotBeforeRequest(at: Date): void {
        if (at.getTime() < this.#requestedAt.getTime()) {
            throw new RangeError(`Transfer ${this.id} cannot close before it was requested`);
        }
    }
}
