import { describe, expect, it } from 'vitest';
import { CurrencyMismatchError, Money } from '../money/money.ts';
import { Account } from './account.ts';
import { InvalidJournalEntryError, JournalEntry } from './journal-entry.ts';
import { Posting } from './posting.ts';

const alice = Account.user('acc-alice', 'user-alice', 'ARS');
const bob = Account.user('acc-bob', 'user-bob', 'ARS');
const fees = Account.system('sys-fees-ARS', 'ARS');
const aliceUsd = Account.user('acc-alice-usd', 'user-alice', 'USD');

const ars = (minor: number) => Money.of(minor, 'ARS');
const usd = (minor: number) => Money.of(minor, 'USD');
const at = new Date('2026-01-01T10:00:00Z');

function invalid(postings: Posting[]) {
    try {
        JournalEntry.create('entry-1', at, postings);
    } catch (error) {
        if (error instanceof InvalidJournalEntryError) return error.reason;
        throw error;
    }
    return 'valid';
}

describe('Account', () => {
    it('a user account has an owner; a system account has none', () => {
        expect(alice.ownerId).toBe('user-alice');
        expect(fees.ownerId).toBeNull();
    });

    it('is equal by identity', () => {
        expect(alice.equals(Account.user('acc-alice', 'someone-else', 'USD'))).toBe(true);
        expect(alice.equals(bob)).toBe(false);
    });
});

describe('Posting', () => {
    it('keeps the account and the signed amount', () => {
        const posting = Posting.of(alice, ars(-500));

        expect(posting.accountId).toBe('acc-alice');
        expect(posting.amount.minor).toBe(-500);
    });

    it('must be in the account currency', () => {
        expect(() => Posting.of(aliceUsd, ars(100))).toThrow(CurrencyMismatchError);
    });

    it('cannot be zero', () => {
        expect(() => Posting.of(alice, ars(0))).toThrow(RangeError);
    });
});

describe('JournalEntry', () => {
    it('accepts postings that sum to zero', () => {
        const entry = JournalEntry.create('entry-1', at, [
            Posting.of(alice, ars(-500)),
            Posting.of(bob, ars(500)),
        ]);

        expect(entry.id).toBe('entry-1');
        expect(entry.postings).toHaveLength(2);
    });

    it('accepts more than two postings, such a transfer with a fee', () => {
        expect(
            invalid([
                Posting.of(alice, ars(-500)),
                Posting.of(bob, ars(490)),
                Posting.of(fees, ars(10)),
            ]),
        ).toBe('valid');
    });

    it('rejects fewer than two postings', () => {
        expect(invalid([])).toBe('too-few-postings');
        expect(invalid([Posting.of(alice, ars(-500))])).toBe('too-few-postings');
    });

    it('rejects the same account twice', () => {
        expect(invalid([Posting.of(alice, ars(-500)), Posting.of(alice, ars(500))])).toBe(
            'repeated-account',
        );
    });

    it('rejects mixed currencies', () => {
        expect(invalid([Posting.of(alice, ars(-500)), Posting.of(aliceUsd, usd(500))])).toBe(
            'mixed-currencies',
        );
    });

    it('rejects postings that do not sum to zero', () => {
        expect(invalid([Posting.of(alice, ars(-500)), Posting.of(bob, ars(400))])).toBe(
            'unbalanced',
        );
    });

    it('keeps its own copy of the postings', () => {
        const postings = [Posting.of(alice, ars(-500)), Posting.of(bob, ars(500))];
        const entry = JournalEntry.create('entry-1', at, postings);

        postings.pop();

        expect(entry.postings).toHaveLength(2);
        expect(Object.isFrozen(entry.postings)).toBe(true);
    });

    it('cannot have its date changed from outside', () => {
        const entry = JournalEntry.create('entry-1', at, [
            Posting.of(alice, ars(-500)),
            Posting.of(bob, ars(500)),
        ]);

        entry.OccurredAt.setFullYear(1990);

        expect(entry.OccurredAt.toISOString()).toBe('2026-01-01T10:00:00.000Z');
    });
});
