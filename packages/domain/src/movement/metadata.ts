import { err, ok, type Result } from '../shared/result.ts';

export const CATEGORIES = {
    income: ['salary', 'freelance', 'gift', 'refund', 'other'],
    expense: ['food', 'transport', 'housing', 'utilities', 'health', 'leisure', 'other'],
} as const;

export type MovementKind = keyof typeof CATEGORIES;
export type Category = (typeof CATEGORIES)[MovementKind][number]; //indexed access type (old lookup type)

export const MAX_DESCRIPTION_LENGTH = 140;

export type InvalidMetadata =
    | { readonly type: 'invalid-category'; readonly kind: MovementKind; readonly category: string }
    | { readonly type: 'description-too-long'; readonly max: number };

export function isCategoryOf(kind: MovementKind, value: string): value is Category {
    // type predicate and type guard
    return (CATEGORIES[kind] as readonly string[]).includes(value);
}

/** The only part of a movement the user can edit. The amount is never part of it */
export class Metadata {
    readonly category: Category;
    readonly description: string | null;

    private constructor(category: Category, description: string | null) {
        this.category = category;
        this.description = description;
        Object.freeze(this);
    }

    static of(
        kind: MovementKind,
        category: Category,
        description: string | null,
    ): Result<Metadata, InvalidMetadata> {
        if (!isCategoryOf(kind, category)) {
            return err({ type: 'invalid-category', kind, category });
        }

        const trimmed = description?.trim() ?? '';

        // counts characters, not UTF-16 units: an emoji is one character, not two
        if ([...trimmed].length > MAX_DESCRIPTION_LENGTH) {
            return err({ type: 'description-too-long', max: MAX_DESCRIPTION_LENGTH });
        }

        return ok(new Metadata(category, trimmed === '' ? null : trimmed));
    }
}
