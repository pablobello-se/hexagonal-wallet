import { Money } from '../money/money.ts';
import type { Posting } from './posting.ts';

export type InvalidEntryReason =
    'too-few-postings' | 'repeated-account' | 'mixed-currencies' | 'unbalanced';

export class InvalidJournalEntryError extends Error {
    readonly reason: InvalidEntryReason;

    constructor(reason: InvalidEntryReason) {
        super(`Invalid journal entry: ${reason}`);
        this.name = 'InvalidJournalEntryError';
        this.reason = reason;
    }
}

/** A set of postings that sum to zero: money never appears or disappears. */
export class JournalEntry {
    readonly id: string;
    readonly postings: readonly Posting[];
    readonly #occurredAt: Date;

    private constructor(id: string, occurredAt: Date, postings: readonly Posting[]) {
        this.id = id;
        this.postings = Object.freeze([...postings]);
        this.#occurredAt = new Date(occurredAt.getTime());
        Object.freeze(this);
    }

    static create(id: string, occurredAt: Date, postings: readonly Posting[]): JournalEntry {
        assertBalanced(postings);
        return new JournalEntry(id, occurredAt, postings);
    }

    /** A copy: Date is mutable, and the entry must not be. */
    get OccurredAt(): Date {
        return new Date(this.#occurredAt.getTime());
    }
}

function assertBalanced(postings: readonly Posting[]): void {
    const [first] = postings;

    if (first === undefined || postings.length < 2) {
        throw new InvalidJournalEntryError('too-few-postings');
    }

    const accounts = new Set(postings.map((posting) => posting.accountId));
    if (accounts.size !== postings.length) {
        throw new InvalidJournalEntryError('repeated-account');
    }

    const currency = first.amount.currency;
    if (postings.some((posting) => posting.amount.currency !== currency)) {
        throw new InvalidJournalEntryError('mixed-currencies');
    }

    const total = postings.reduce((sum, posting) => sum.add(posting.amount), Money.zero(currency));
    if (!total.isZero()) {
        throw new InvalidJournalEntryError('unbalanced');
    }
}
