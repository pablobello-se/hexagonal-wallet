import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import boundaries from 'eslint-plugin-boundaries';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

export default defineConfig(
    globalIgnores(['**/dist', '**/coverage', '**/.angular']),

    js.configs.recommended,
    tseslint.configs.recommendedTypeChecked,
    {
        languageOptions: {
            parserOptions: { projectService: true },
        },
    },
    {
        files: ['**/*.js'],
        extends: [tseslint.configs.disableTypeChecked],
    },

    // Layer rules
    {
        files: ['packages/**/*.ts'],
        plugins: { boundaries },
        settings: {
            'import/resolver': {
                typescript: { project: ['packages/*/tsconfig.json'] },
            },
            'boundaries/elements': [
                { type: 'domain', pattern: 'packages/domain' },
                { type: 'application', pattern: 'packages/application' },
            ],
            'boundaries/files': [{ pattern: '**/*.test.ts', category: 'test' }],
        },
        rules: {
            'boundaries/dependencies': [
                'error',
                {
                    default: 'disallow',
                    checkAllOrigins: true,
                    policies: [
                        {
                            from: { file: { categories: 'test' } },
                            allow: { to: { module: { origin: 'external', source: 'vitest' } } },
                        },
                        {
                            from: { element: { type: 'domain' } },
                            allow: { to: { element: { type: 'domain' } } },
                        },
                        {
                            from: { element: { type: 'application' } },
                            allow: { to: { element: { types: ['domain', 'application'] } } },
                        },
                    ],
                },
            ],
        },
    },

    // At the end, so it overrides ESLint rules
    prettier,
);
