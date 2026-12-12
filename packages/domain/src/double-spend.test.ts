/**
 * Double spending is impossible by desing: every debit (expense, transfer, income reversal)
 * checks the available balance, and the available balance already counts pending transfers.
 *
 * This covers any sequence of operations. Concurrent requests are a persistence concern:
 * the database makes the check and the write atomic, and its own tests prove it.
 */

import { describe, expect, it } from 'vitest';
import { Account } from './ledger/account.ts';
import { Balance } from './ledger/balance.ts';
import type { Hold } from './ledger/hold.ts';
import type { JournalEntry } from './ledger/journal-entry.ts';
import { Money } from './money/money.ts';
import { Movement } from './movement/movement.ts';
import { Transfer } from './transfer/transfer.ts';

const ars = (minor: number) => Money.of(minor, 'ARS');
const alice = Account.user('acc-alice', 'user-alice', 'ARS');
const bob = Account.user('acc-bob', 'user-bob', 'ARS');
const carol = Account.user('acc-carol', 'user-carol', 'ARS');
const external = Account.system('sys-external-ARS', 'ARS');
const at = new Date('2026-01-01T10:00:00Z');

function must<T>(value: T | null | undefined): T {
    if (value === null || value === undefined) throw new Error('Missing value');
    return value;
}

/**
 * The smallest stand-in for persistence: every posted entry, and the latest state of each transfer and movement.
 */
class Book {
    readonly entries: JournalEntry[] = [];
    readonly transfers = new Map<string, Transfer>();
    readonly movements = new Map<string, Movement>();

    #sequence = 0;

    balance(account: Account): Balance {
        return Balance.compute(account, this.entries, this.holds());
    }

    income(account: Account, minor: number): string {
        const result = Movement.income(this.input(account, minor, 'salary'));
        if (!result.ok) throw new Error(result.error.type);
        return this.record(result.value.movement, result.value.entry);
    }

    expense(account: Account, minor: number): boolean {
        const result = Movement.expense(this.input(account, minor, 'food'), this.balance(account));
        if (!result.ok) return false;
        this.record(result.value.movement, result.value.entry);
        return true;
    }

    reverse(movementId: string): boolean {
        const movement = must(this.movements.get(movementId));
        const result = movement.reverse(this.next('je'), at, this.balance(movement.account));
        if (!result.ok) return false;
        this.record(result.value.movement, result.value.entry);
        return true;
    }

    transfer(from: Account, to: Account, minor: number): string | null {
        const result = Transfer.request(
            this.next('tr'),
            from,
            to,
            ars(minor),
            this.balance(from),
            at,
        );
        if (!result.ok) return null;
        this.transfers.set(result.value.id, result.value);
        return result.value.id;
    }

    settle(transferId: string): void {
        const result = must(this.transfers.get(transferId)).settle(this.next('je'), at);
        if (!result.ok) throw new Error(result.error.type);
        this.transfers.set(transferId, result.value.transfer);
        this.entries.push(result.value.entry);
    }

    fail(transferId: string): void {
        const result = must(this.transfers.get(transferId)).fail('destination-unavailable', at);
        if (!result.ok) throw new Error(result.error.type);
        this.transfers.set(transferId, result.value);
    }

    private holds(): Hold[] {
        return [...this.transfers.values()].flatMap((transfer) => {
            const hold = transfer.hold();
            return hold === null ? [] : [hold];
        });
    }

    private input(account: Account, minor: number, category: string) {
        return {
            id: this.next('mv'),
            account,
            external,
            amount: ars(minor),
            category,
            description: null,
            entryId: this.next('je'),
            occurredAt: at,
        };
    }

    private record(movement: Movement, entry: JournalEntry): string {
        this.movements.set(movement.id, movement);
        this.entries.push(entry);
        return movement.id;
    }

    private next(prefix: string): string {
        this.#sequence += 1;
        return `${prefix}-${this.#sequence}`;
    }
}

/**
 * mulberry32: a tiny seeded generator. Random-looking, yet the same sequence on every run.
 */
function seeded(seed: number): () => number {
    let state = seed;
    return () => {
        state = (state + 0x6d2b79f5) | 0;
        let t = Math.imul(state ^ (state >>> 15), 1 | state);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function pick<T>(random: () => number, items: readonly T[]): T {
    return must(items[Math.floor(random() * items.length)]);
}

describe('double spending', () => {
    it('counts a pending transfer: two transfers cannot spend the same money', () => {
        const book = new Book();
        book.income(alice, 1000);

        expect(book.transfer(alice, bob, 700)).not.toBeNull();
        expect(book.transfer(alice, bob, 700)).toBeNull();
        expect(book.balance(alice).available).toEqual(ars(300));
    });

    it('counts a pending transfer when paying an expense', () => {
        const book = new Book();
        book.income(alice, 1000);
        book.transfer(alice, bob, 700);

        expect(book.expense(alice, 400)).toBe(false);
        expect(book.expense(alice, 300)).toBe(true);
        expect(book.balance(alice).available).toEqual(ars(0));
    });

    it('frees no money when a transfer settles', () => {
        const book = new Book();
        book.income(alice, 1000);
        const transfer = must(book.transfer(alice, bob, 700));

        book.settle(transfer);

        expect(book.balance(alice).available).toEqual(ars(300));
        expect(book.transfer(alice, bob, 301)).toBeNull();
    });

    it('gives the money back when a transfer fails', () => {
        const book = new Book();
        book.income(alice, 1000);
        const transfer = must(book.transfer(alice, bob, 1000));

        book.fail(transfer);

        expect(book.expense(alice, 1000)).toBe(true);
    });

    it('cannot reverse an income that was already spent', () => {
        const book = new Book();
        const income = book.income(alice, 1000);
        book.expense(alice, 600);

        expect(book.reverse(income)).toBe(false);
        expect(book.balance(alice).available).toEqual(ars(400));
    });

    it('allows spending down to the last minor unit, and not one more', () => {
        const book = new Book();
        book.income(alice, 1000);

        expect(book.expense(alice, 999)).toBe(true);
        expect(book.expense(alice, 2)).toBe(false);
        expect(book.expense(alice, 1)).toBe(true);
        expect(book.balance(alice).available).toEqual(ars(0));
    });
});

describe('ledger invariants under a long sequence of operations', () => {
    it('never lets a user account go below zero, and the whole ledger always sums to zero', () => {
        const random = seeded(20261211);
        const book = new Book();
        const users = [alice, bob, carol];
        const pending: string[] = [];
        let accepted = 0;
        let rejected = 0;
        const count = (ok: boolean) => (ok ? (accepted += 1) : (rejected += 1));

        /**
         * 500 random steps, the same on every run (seeded).
         * Each step picks a user, an amount between 1 and 1000 minor units, and one operation:
         * 0: income (never rejected)
         * 1: expense from the user
         * 2: transfer from the user to another user (stays pending)
         * 3: settle the oldest pending transfer
         * 4: fail the oldest pending transfer
         * 5: reverse a random movement (income or expense)
         * Debits may be rejected for lack of funds: that is expected, and counted.
         * After every step, two invariants must hold:
         * - no user account has a negative available balance (no double spending);
         * - the ledger of every account, external included, sums to zero (double entry).
         */
        for (let step = 0; step < 500; step += 1) {
            const user = pick(random, users);
            const minor = 1 + Math.floor(random() * 1000);

            switch (Math.floor(random() * 6)) {
                case 0:
                    book.income(user, minor);
                    break;
                case 1:
                    count(book.expense(user, minor));
                    break;
                case 2: {
                    const to = pick(
                        random,
                        users.filter((other) => !other.equals(user)),
                    );
                    const transfer = book.transfer(user, to, minor);
                    count(transfer !== null);
                    if (transfer !== null) pending.push(transfer);
                    break;
                }
                case 3: {
                    const transfer = pending.shift();
                    if (transfer !== undefined) book.settle(transfer);
                    break;
                }
                case 4: {
                    const transfer = pending.shift();
                    if (transfer !== undefined) book.fail(transfer);
                    break;
                }
                default: {
                    const ids = [...book.movements.keys()];
                    if (ids.length > 0) count(book.reverse(pick(random, ids)));
                }
            }

            for (const account of users) {
                expect(book.balance(account).available.isNegative()).toBe(false);
            }

            const total = [...users, external].reduce(
                (sum, account) => sum.add(book.balance(account).ledger),
                ars(0),
            );

            expect(total).toEqual(ars(0));
        }

        /**
         * Guards against a vacuous run: debits must have been both accepted and rejected
         */
        expect(accepted).toBeGreaterThan(0);
        expect(rejected).toBeGreaterThan(0);
    });
});
