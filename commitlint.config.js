export default {
    extends: ['@commitlint/config-conventional'],
    rules: {
        'scope-enum': [
            2,
            'always',
            [
                'domain',
                'application',
                'contract',
                'persistence',
                'testing',
                'api-node',
                'api-express',
                'api-nest',
                'web',
                'deps',
                'ci',
            ],
        ],
    },
};
