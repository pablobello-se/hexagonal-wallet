import type { Account } from '../ledger/account.ts';
import type { Balance, InsufficientFunds } from '../ledger/balance.ts';
import { JournalEntry } from '../ledger/journal-entry.ts';
import { Posting } from '../ledger/posting.ts';
import type { Money } from '../money/money.ts';
import { err, ok, type Result } from '../shared/result.ts';
import { Metadata, type Category, type InvalidMetadata, type MovementKind } from './metadata.ts';

export type AlreadyReversed = { readonly type: 'already-reversed' };
export type Recorded = { readonly movement: Movement; readonly entry: JournalEntry };

export type MovementInput = {
    readonly id: string;
    readonly account: Account;
    readonly external: Account;
    readonly amount: Money;
    readonly category: string;
    readonly description: string | null;
    readonly entryId: string;
    readonly occurredAt: Date;
};

type MovementProps = {
    id: string;
    kind: MovementKind;
    account: Account;
    external: Account;
    amount: Money;
    metadata: Metadata;
    entryId: string;
    occurredAt: Date;
    reversalEntryId: string | null;
    reversedAt: Date | null;
};

/** Money that comes in from outside (income) or goes out to it (expense). Corrected by reversal, never edited.*/
export class Movement {
    readonly id: string;
    readonly kind: MovementKind;
    readonly account: Account;
    readonly external: Account;
    readonly amount: Money;
    readonly metadata: Metadata;
    readonly entryId: string;
    readonly reversalEntryId: string | null;
    readonly #occurredAt: Date;
    readonly #reversedAt: Date | null;

    private constructor(props: MovementProps) {
        this.id = props.id;
        this.kind = props.kind;
        this.account = props.account;
        this.external = props.external;
        this.amount = props.amount;
        this.metadata = props.metadata;
        this.entryId = props.entryId;
        this.reversalEntryId = props.reversalEntryId;
        this.#occurredAt = new Date(props.occurredAt.getTime());
        this.#reversedAt = props.reversedAt === null ? null : new Date(props.reversedAt.getTime());
        Object.freeze(this);
    }

    static income(input: MovementInput): Result<Recorded, InvalidMetadata> {
        assertInput(input);

        const metadata = Metadata.of('income', input.category as Category, input.description);

        if (!metadata.ok) {
            return metadata;
        }

        return ok(Movement.create('income', input, metadata.value));
    }

    static expense(
        input: MovementInput,
        balance: Balance,
    ): Result<Recorded, InvalidMetadata | InsufficientFunds> {
        assertInput(input);

        const metadata = Metadata.of('expense', input.category as Category, input.description);

        if (!metadata.ok) {
            return metadata;
        }

        const funds = balance.checkFunds(input.amount);

        if (!funds.ok) {
            return funds;
        }

        return ok(Movement.create('expense', input, metadata.value));
    }

    get occurredAt(): Date {
        return new Date(this.#occurredAt.getTime());
    }

    get reversedAt(): Date | null {
        return this.#reversedAt === null ? null : new Date(this.#reversedAt.getTime());
    }

    get reversed(): boolean {
        return this.reversalEntryId !== null;
    }

    /**
     * Posts the opposite entry. Reversing an income takes money out, so it needs available funds.
     * `balance` must be the account's
     */
    reverse(
        entryId: string,
        reversedAt: Date,
        balance: Balance,
    ): Result<Recorded, AlreadyReversed | InsufficientFunds> {
        if (this.reversed) {
            return err({ type: 'already-reversed' });
        }

        if (reversedAt.getTime() < this.#occurredAt.getTime()) {
            throw new RangeError(`Movement ${this.id} cannot be reversed before it occurred`);
        }

        if (this.kind === 'income') {
            const funds = balance.checkFunds(this.amount);
            if (!funds.ok) {
                return funds;
            }
        }

        const entry = JournalEntry.create(
            entryId,
            reversedAt,
            postingsFor(this.kind, this.account, this.external, this.amount.negate()),
        );

        return ok({
            movement: this.with({ reversalEntryId: entryId, reversedAt }),
            entry,
        });
    }

    editMetadata(category: string, description: string | null): Result<Movement, InvalidMetadata> {
        const metadata = Metadata.of(this.kind, category as Category, description);
        if (!metadata.ok) {
            return metadata;
        }

        return ok(this.with({ metadata: metadata.value }));
    }

    private static create(kind: MovementKind, input: MovementInput, metadata: Metadata): Recorded {
        const entry = JournalEntry.create(
            input.entryId,
            input.occurredAt,
            postingsFor(kind, input.account, input.external, input.amount),
        );

        const movement = new Movement({
            id: input.id,
            kind,
            account: input.account,
            external: input.external,
            amount: input.amount,
            metadata,
            entryId: input.entryId,
            occurredAt: input.occurredAt,
            reversalEntryId: null,
            reversedAt: null,
        });

        return { movement, entry };
    }

    private with(
        changes: Partial<Pick<MovementProps, 'metadata' | 'reversalEntryId' | 'reversedAt'>>,
    ): Movement {
        return new Movement({
            id: this.id,
            kind: this.kind,
            account: this.account,
            external: this.external,
            amount: this.amount,
            metadata: this.metadata,
            entryId: this.entryId,
            occurredAt: this.#occurredAt,
            reversalEntryId: this.reversalEntryId,
            reversedAt: this.#reversedAt,
            ...changes,
        });
    }
}

function postingsFor(
    kind: MovementKind,
    account: Account,
    external: Account,
    amount: Money,
): Posting[] {
    const toAccount = kind === 'income' ? amount : amount.negate();
    return [Posting.of(account, toAccount), Posting.of(external, toAccount.negate())];
}

function assertInput(input: MovementInput): void {
    if (input.account.kind !== 'user') {
        throw new Error('A movemement should belong to a user account');
    }

    if (input.external.kind !== 'system') {
        throw new Error('The counterpart of a movement should be a system account');
    }

    if (!input.amount.isPositive()) {
        throw new RangeError('A movemement amount must be positive');
    }
}
