import { describe, expect, it } from 'vitest';
import { CurrencyMismatchError, Money } from '../money/money.ts';
import { Account } from './account.ts';
import { Balance } from './balance.ts';
import { Hold } from './hold.ts';
import { JournalEntry } from './journal-entry.ts';
import { Posting } from './posting.ts';

const ars = (minor: number) => Money.of(minor, 'ARS');
const usd = (minor: number) => Money.of(minor, 'USD');

const alice = Account.user('acc-alice', 'user-alice', 'ARS');
const bob = Account.user('acc-bob', 'user-bob', 'ARS');
const external = Account.system('sys-external-ARS', 'ARS');

const at = new Date('2026-01-01T10:00:00Z');

const income = (id: string, account: Account, minor: number) =>
    JournalEntry.create(id, at, [
        Posting.of(account, ars(minor)),
        Posting.of(external, ars(-minor)),
    ]);

describe('Hold', () => {
    it('must be positive', () => {
        expect(() => Hold.of('h1', alice, ars(0))).toThrow(RangeError);
        expect(() => Hold.of('h1', alice, ars(-100))).toThrow(RangeError);
    });

    it('must match the account currency', () => {
        expect(() => Hold.of('h1', alice, usd(100))).toThrow(CurrencyMismatchError);
    });
});

describe('Balance.compute', () => {
    it('is zero for an account with no activity', () => {
        const balance = Balance.compute(alice, [], []);

        expect(balance.ledger.equals(ars(0))).toBe(true);
        expect(balance.available.equals(ars(0))).toBe(true);
    });

    it('sums the postings of the account', () => {
        const balance = Balance.compute(
            alice,
            [income('e1', alice, 1000), income('e2', alice, 500)],
            [],
        );

        expect(balance.ledger.equals(ars(1500))).toBe(true);
    });

    it('ignores postings and holds for other accounts', () => {
        const balance = Balance.compute(
            alice,
            [income('e1', alice, 1000), income('e2', bob, 700)],
            [Hold.of('h1', bob, ars(300))],
        );

        expect(balance.ledger.equals(ars(1000))).toBe(true);
        expect(balance.held.equals(ars(0))).toBe(true);
    });

    it('subtracts holds for the available amount, not from the ledger', () => {
        const balance = Balance.compute(
            alice,
            [income('e1', alice, 1000)],
            [Hold.of('h1', alice, ars(400))],
        );

        expect(balance.ledger.equals(ars(1000))).toBe(true);
        expect(balance.held.equals(ars(400))).toBe(true);
        expect(balance.available.equals(ars(600))).toBe(true);
    });

    it('lets a system account go negative: it mirrors money that came from outside', () => {
        const balance = Balance.compute(external, [income('e1', alice, 1000)], []);

        expect(balance.ledger.equals(ars(-1000))).toBe(true);
    });
});

describe('Balance.of', () => {
    it('rejects a negative held amount', () => {
        expect(() => Balance.of(ars(1000), ars(-1))).toThrow(RangeError);
    });

    it('rejects mixed currencies', () => {
        expect(() => Balance.of(ars(1000), usd(0))).toThrow(CurrencyMismatchError);
    });
});

describe('Balance.checkfunds', () => {
    const balance = Balance.of(ars(1000), ars(400)); // available: 600
    it('allows spending exactly the available amount', () => {
        expect(balance.checkFunds(ars(600)).ok).toBe(true);
    });

    it('reposts insufficient funds with the amounts involved', () => {
        const result = balance.checkFunds(ars(601));

        if (result.ok) expect.unreachable();

        expect(result.error.type).toBe('insufficient-funds');
        expect(result.error.available.equals(ars(600))).toBe(true);
        expect(result.error.requested.equals(ars(601))).toEqual(true);
    });

    it('throws on a non-positive request: that is a bug, not a business outcome', () => {
        expect(() => balance.checkFunds(ars(0))).toThrow(RangeError);
    });
});
