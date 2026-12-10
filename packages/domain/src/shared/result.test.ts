import { describe, expect, expectTypeOf, it } from 'vitest';
import { assertNever } from './assert-never.ts';
import { err, ok, type Result } from './result.ts';

type Shape = { type: 'circle' } | { type: 'square' };

describe('Result', () => {
    it('narrows to the value on ok', () => {
        const result: Result<number, string> = ok(1);

        if (!result.ok) return expect.unreachable();

        expectTypeOf(result.value).toEqualTypeOf<number>();
        expect(result.value).toBe(1);
    });

    it('narrows to the error on err', () => {
        const result: Result<number, string> = err('boom');

        if (result.ok) return expect.unreachable();

        expectTypeOf(result.error).toEqualTypeOf<string>();
        expect(result.error).toBe('boom');
    });
});

describe('assertNever', () => {
    it('compiles only when every case is handled', () => {
        const name = (shape: Shape): string => {
            switch (shape.type) {
                case 'circle':
                    return 'circle';
                case 'square':
                    return 'square';
                default:
                    return assertNever(shape);
            }
        };

        expect(name({ type: 'square' })).toBe('square');
    });

    it('throws if an impossible reaches it at runtime', () => {
        expect(() => assertNever('corrupt' as never)).toThrow('Unexpected value: "corrupt"');
    });
});
