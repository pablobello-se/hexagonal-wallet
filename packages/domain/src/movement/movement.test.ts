import { describe, expect, it } from 'vitest';
import { Account } from '../ledger/account.ts';
import { Balance } from '../ledger/balance.ts';
import { Posting } from '../ledger/posting.ts';
import { Money } from '../money/money.ts';
import { type Result } from '../shared/result.ts';
import { MAX_DESCRIPTION_LENGTH, Metadata } from './metadata.ts';
import { Movement, type MovementInput, type Recorded } from './movement.ts';

const ars = (minor: number) => Money.of(minor, 'ARS');

const alice = Account.user('acc-alice', 'user-alice', 'ARS');
const external = Account.system('sys-external-ARS', 'ARS');

const at = new Date('2026-01-01T10:00:00Z');
const later = new Date('2026-01-02T10:00:00Z');

const funded = Balance.of(ars(1000), ars(0));
const empty = Balance.of(ars(0), ars(0));

const input = (overrides: Partial<MovementInput> = {}): MovementInput => ({
    id: 'mv-1',
    account: alice,
    external,
    amount: ars(1000),
    category: 'salary',
    description: 'December',
    entryId: 'je-1',
    occurredAt: at,
    ...overrides,
});

function recorded<E>(result: Result<Recorded, E>): Recorded {
    if (!result.ok) throw new Error('Unexpected rejection');
    return result.value;
}

describe('Metadata', () => {
    it('trims the description and turns an empty one into null', () => {
        const metadata = Metadata.of('income', 'salary', '   ');

        if (!metadata.ok) expect.unreachable();
        expect(metadata.value.description).toBeNull();
    });

    it('rejects a category of the other kind', () => {
        expect(Metadata.of('income', 'food', null)).toEqual({
            ok: false,
            error: { type: 'invalid-category', kind: 'income', category: 'food' },
        });
    });

    it('limits the description by characters, not UTF-16 units', () => {
        expect(Metadata.of('income', 'salary', '😀'.repeat(MAX_DESCRIPTION_LENGTH)).ok).toBe(true);
        expect(Metadata.of('income', 'salary', 'a'.repeat(MAX_DESCRIPTION_LENGTH + 1))).toEqual({
            ok: false,
            error: { type: 'description-too-long', max: MAX_DESCRIPTION_LENGTH },
        });
    });
});

describe('Movement.income', () => {
    it('moves money from outside into the account', () => {
        const { movement, entry } = recorded(Movement.income(input()));

        expect(movement.kind).toBe('income');
        expect(movement.metadata.category).toBe('salary');
        expect(entry.postings).toEqual([
            Posting.of(alice, ars(1000)),
            Posting.of(external, ars(-1000)),
        ]);
    });

    it('rejects an expense category', () => {
        expect(Movement.income(input({ category: 'food' })).ok).toBe(false);
    });

    it('throws on a non-positive amount', () => {
        expect(() => Movement.income(input({ amount: ars(0) }))).toThrow(RangeError);
    });

    it('throws when the account is not a user account', () => {
        expect(() => Movement.income(input({ account: external }))).toThrow();
    });
});

describe('Movement.expense', () => {
    const expense = (overrides: Partial<MovementInput> = {}) =>
        input({ amount: ars(300), category: 'food', ...overrides });

    it('moves money out of the account', () => {
        const { entry } = recorded(Movement.expense(expense(), funded));

        expect(entry.postings).toEqual([
            Posting.of(alice, ars(-300)),
            Posting.of(external, ars(300)),
        ]);
    });

    it('allows spending exactly the available amount', () => {
        expect(Movement.expense(expense({ amount: ars(1000) }), funded).ok).toBe(true);
    });

    it('rejects spending more than the available amount', () => {
        expect(Movement.expense(expense(), Balance.of(ars(1000), ars(800)))).toEqual({
            ok: false,
            error: { type: 'insufficient-funds', available: ars(200), requested: ars(300) },
        });
    });

    it('reports an invalid category before checking funds', () => {
        const result = Movement.expense(expense({ category: 'salary' }), empty);

        if (result.ok) expect.unreachable();
        expect(result.error.type).toBe('invalid-category');
    });
});

describe('Movement.reverse', () => {
    it('posts the opposite entry and marks the movement as reversed', () => {
        const { movement } = recorded(Movement.income(input()));

        const reversal = recorded(movement.reverse('je-2', later, funded));

        expect(reversal.entry.postings).toEqual([
            Posting.of(alice, ars(-1000)),
            Posting.of(external, ars(1000)),
        ]);
        expect(reversal.movement.reversed).toBe(true);
        expect(reversal.movement.reversalEntryId).toBe('je-2');
        expect(movement.reversed).toBe(false);
    });

    it('nest the account back to zero', () => {
        const income = recorded(Movement.income(input()));
        const reversal = recorded(income.movement.reverse('je-2', later, funded));

        const balance = Balance.compute(alice, [income.entry, reversal.entry], []);

        expect(balance.ledger).toEqual(ars(0));
    });

    it('needs available funds to reverse an income', () => {
        const { movement } = recorded(Movement.income(input()));

        expect(movement.reverse('je-2', later, Balance.of(ars(1000), ars(500)))).toEqual({
            ok: false,
            error: { type: 'insufficient-funds', available: ars(500), requested: ars(1000) },
        });
    });

    it('gives the money back when reversing an expense, with no funds check', () => {
        const { movement } = recorded(
            Movement.expense(input({ amount: ars(300), category: 'food' }), funded),
        );

        expect(movement.reverse('je-2', later, empty).ok).toBe(true);
    });

    it('cannot reverse twice', () => {
        const { movement } = recorded(Movement.income(input()));
        const reversed = recorded(movement.reverse('je-2', later, funded)).movement;

        expect(reversed.reverse('je-3', later, funded)).toEqual({
            ok: false,
            error: { type: 'already-reversed' },
        });
    });
});

describe('Movement.editMetadata', () => {
    it('changes category and description, and nothing else', () => {
        const { movement } = recorded(Movement.income(input()));

        const result = movement.editMetadata('freelance', 'Side project');

        if (!result.ok) expect.unreachable();
        expect(result.value.metadata.category).toBe('freelance');
        expect(result.value.metadata.description).toBe('Side project');
        expect(result.value.amount).toBe(movement.amount);
        expect(result.value.entryId).toBe(movement.entryId);
        expect(movement.metadata.category).toBe('salary');
    });

    it('rejects a category of the other kind', () => {
        const { movement } = recorded(Movement.income(input()));

        expect(movement.editMetadata('food', null).ok).toBe(false);
    });
});
