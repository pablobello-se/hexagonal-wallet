import { describe, expect, it } from 'vitest';
import { Account } from '../ledger/account.ts';
import { Balance } from '../ledger/balance.ts';
import { Hold } from '../ledger/hold.ts';
import { JournalEntry } from '../ledger/journal-entry.ts';
import { Posting } from '../ledger/posting.ts';
import { Money } from '../money/money.ts';
import { Transfer } from './transfer.ts';

const ars = (minor: number) => Money.of(minor, 'ARS');

const alice = Account.user('acc-alice', 'user-alice', 'ARS');
const bob = Account.user('acc-bob', 'user-bob', 'ARS');
const bobUsd = Account.user('acc-bob-usd', 'user-bob', 'USD');
const external = Account.system('sys-external-ARS', 'ARS');

const requestedAt = new Date('2026-01-01T10:00:00Z');
const settledAt = new Date('2026-01-01T10:05:00Z');

const funded = Balance.of(ars(1000), ars(0));

function pending(minor = 400): Transfer {
    const result = Transfer.request('tr-1', alice, bob, ars(minor), funded, requestedAt);
    if (!result.ok) throw new Error(`Unexpected rejection: ${result.error.type}`);

    return result.value;
}

function holdsOf(transfer: Transfer): Hold[] {
    const hold = transfer.hold();
    return hold === null ? [] : [hold];
}

describe('Transfer.request', () => {
    it('creates a pending transfer that holds the amount on the sender', () => {
        const transfer = pending(400);

        expect(transfer.status).toBe('pending');
        expect(transfer.hold()).toEqual(Hold.of('tr-1', alice, ars(400)));
    });

    it('allows sending exactly the available amount', () => {
        expect(Transfer.request('tr-1', alice, bob, ars(1000), funded, requestedAt).ok).toBe(true);
    });

    it('rejects sending to the same account', () => {
        expect(Transfer.request('tr-1', alice, alice, ars(100), funded, requestedAt)).toEqual({
            ok: false,
            error: { type: 'same-account' },
        });
    });

    it('rejects a cross-currency transfer before creating it', () => {
        expect(Transfer.request('tr-1', alice, bobUsd, ars(100), funded, requestedAt)).toEqual({
            ok: false,
            error: { type: 'cross-currency', from: 'ARS', to: 'USD' },
        });
    });

    it('counts existing holds: only the available amount can be sent', () => {
        const balance = Balance.of(ars(1000), ars(600));

        expect(Transfer.request('tr-1', alice, bob, ars(500), balance, requestedAt)).toEqual({
            ok: false,
            error: { type: 'insufficient-funds', available: ars(400), requested: ars(500) },
        });
    });

    it('throws on a non-positive amount', () => {
        expect(() => Transfer.request('tr-1', alice, bob, ars(0), funded, requestedAt)).toThrow(
            RangeError,
        );
    });

    it('throws when a system account is involved', () => {
        expect(() =>
            Transfer.request('tr-1', external, bob, ars(100), funded, requestedAt),
        ).toThrow();
    });
});

describe('Transfer.settle', () => {
    it('completes the transfer and posts an entry that moves the money', () => {
        const result = pending(400).settle('je-1', settledAt);

        if (!result.ok) expect.unreachable();

        const { transfer, entry } = result.value;

        expect(transfer.status).toBe('completed');
        expect(transfer.entryId).toBe('je-1');
        expect(transfer.closedAt).toEqual(settledAt);
        expect(transfer.hold()).toBeNull();
        expect(entry.postings).toEqual([Posting.of(alice, ars(-400)), Posting.of(bob, ars(400))]);
    });

    it('leaves the original transfer untouched', () => {
        const transfer = pending();
        transfer.settle('je-1', settledAt);

        expect(transfer.status).toBe('pending');
    });

    it('keeps the available balance unchanged: the hold turns into a posting', () => {
        const funding = JournalEntry.create('je-0', requestedAt, [
            Posting.of(alice, ars(1000)),
            Posting.of(external, ars(-1000)),
        ]);
        const transfer = pending(400);
        const before = Balance.compute(alice, [funding], holdsOf(transfer));

        const result = transfer.settle('je-1', settledAt);
        if (!result.ok) expect.unreachable();

        const after = Balance.compute(
            alice,
            [funding, result.value.entry],
            holdsOf(result.value.transfer),
        );

        expect(before.available).toEqual(ars(600));
        expect(after.available).toEqual(ars(600));
        expect(after.ledger).toEqual(ars(600));
        expect(after.held).toEqual(ars(0));
    });

    it('cannot settle twice', () => {
        const first = pending().settle('je-1', settledAt);
        if (!first.ok) expect.unreachable();

        expect(first.value.transfer.settle('je-2', settledAt)).toEqual({
            ok: false,
            error: { type: 'transfer-not-pending', status: 'completed' },
        });
    });

    it('throws when settled before it was requested', () => {
        expect(() => pending().settle('je-1', new Date('2025-12-31T00:00:00Z'))).toThrow(
            RangeError,
        );
    });
});

describe('Transfer.fail', () => {
    it('fails the transfer and releases the hold without moving money', () => {
        const failed = pending().fail('destination-unavailable', settledAt);

        if (!failed.ok) expect.unreachable();

        expect(failed.value.status).toBe('failed');
        expect(failed.value.failureReason).toBe('destination-unavailable');
        expect(failed.value.entryId).toBeNull();
        expect(failed.value.hold()).toBeNull();
    });

    it('cannot settle a failed transfer', () => {
        const failed = pending().fail('destination-unavailable', settledAt);

        if (!failed.ok) expect.unreachable();

        expect(failed.value.settle('je-1', settledAt)).toEqual({
            ok: false,
            error: { type: 'transfer-not-pending', status: 'failed' },
        });
    });
});
