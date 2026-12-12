# hexagonal-wallet

[![CI](https://github.com/pablobello-se/hexagonal-wallet/actions/workflows/ci.yaml/badge.svg)](https://github.com/pablobello-se/hexagonal-wallet/actions/workflows/ci.yaml)

A digital wallet built following a Clean / Hexagonal Architecture approach

One domain | Three APIs (Node.js, Express.js, NestJS) | One Angular app

> 🚧 Work in progress. Refer to the [plan](docs/PLAN.md) and the [architecture](docs/ARCHITECTURE.md).

## Requirements

- Node.js 26 (see `.nvmrc`)
- Docker with Docker Compose

## Getting started

```bash
npm install # also installs the git hooks
cp .env.example .env # local database settings
npm run db:up # starts PostgreSQL and waits until it is ready
```

## Scripts

| Script                                  | What it does                                  |
| --------------------------------------- | --------------------------------------------- |
| `npm run typecheck`                     | Type-checks every package                     |
| `npm run lint` / `lint:fix`             | ESLint, including the layer rules             |
| `npm run format:check` / `format:write` | Prettier                                      |
| `npm test` / `npm run test:watch`       | Unit tests (Vitest)                           |
| `npm run db:up` / `db:down`             | Starts / stops PostgreSQL                     |
| `npm run db:reset`                      | Deletes the data and starts an empty database |
| `npm run db:psql`                       | Opens a `psql` console in the container       |

## Structure

```
packages/
├── domain/        ← business rules, plain TypeScript
└── application/   ← use cases and ports
```

Dependencies point inward: `domain` imports nothing, `application` imports only `domain`.
ESLint enforces it.

## Conventions

- [Conventional Commits](https://www.conventionalcommits.org/), with the package as scope:
  `feat(domain): …`. Checked by commitlint.
- Git hooks (Husky): lint and format staged files on commit; typecheck, lint, format check and tests on push.
- CI (GitHub Actions) runs the same checks, plus commit messages, on every pull request and push to `main`.

## License

[MIT](LICENSE)
