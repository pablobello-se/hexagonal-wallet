# Plan

A digital wallet (e-wallet) built to implement **Clean / Hexagonal Architecture** end to end:

- **A single domain**, with its application layer,
- **Three APIs** on top of that domain: plain Node, Express and NestJS,
- **An Angular web app** that consumes the contract.

> Living document: it is reviewed before each stage. How the code is organized, and why, is described in [ARCHITECTURE.md](ARCHITECTURE.md).

**Progress:** stages 0 and 1 are done, with basic CI. Next: stage 2.

---

## Principles

1. **Dependencies point inward.** `domain` depends on nothing. `application` depends only on `domain`. Frameworks live at the edges.
2. **Each API is a superset of the previous one.** Express does everything Node does and adds its own features; NestJS does everything Express does and adds its own. They are not complementary versions.
3. **The contract is the boundary.** An OpenAPI spec written before the code. A contract test suite, grouped by levels, runs against any of the APIs.
4. **Tested core.** Domain and application are covered by unit tests, written alongside the code. They run without HTTP or a database.
5. **Controlled environment.** Formatting, linting, layer rules and commit messages are enforced by tools, not by discipline.

---

## Monorepo structure

```
hexagonal-wallet/
├── packages/
│   ├── domain/                ← money rules. Plain TS
│   ├── application/           ← use cases + ports
│   ├── contract/              ← OpenAPI + generated types
│   ├── persistence-postgres/  ← driven adapter, shared by the 3 APIs
│   └── testing/               ← in-memory adapters and test fixtures
├── apps/
│   ├── api-node/              ← driving adapter: node:http
│   ├── api-express/           ← driving adapter: Express
│   ├── api-nest/              ← driving adapter: NestJS
│   └── web/                   ← Angular
├── tests/
│   └── contract/              ← HTTP suite by level, against any base URL
├── docs/
│   ├── PLAN.md
│   └── ARCHITECTURE.md
└── compose.yaml               ← PostgreSQL (and later, everything else)
```

**What is shared and what each API rewrites:**

| Shared (`packages/`)         | Specific to each app (`apps/api-*`) |
| ---------------------------- | ----------------------------------- |
| Domain, use cases, ports     | HTTP server and routing             |
| PostgreSQL persistence       | Request validation                  |
| Clock, ids, password hashing | Authentication (middleware / guard) |
|                              | Error handling → `problem+json`     |
|                              | Composition root                    |

---

## Stack

| Topic                    | Choice                                                                          | Status                            |
| ------------------------ | ------------------------------------------------------------------------------- | --------------------------------- |
| Runtime                  | Node 26 LTS (pinned in `.nvmrc` and `engines`)                                  | Decided                           |
| Language                 | TypeScript `strict`, ES modules                                                 | Decided                           |
| Monorepo                 | npm workspaces                                                                  | Decided                           |
| Running TypeScript       | Node's native type stripping. Packages export `src/index.ts`: no build step     | Decided                           |
| Database                 | **PostgreSQL**, with Docker                                                     | Decided                           |
| Data access              | `pg` with hand-written SQL + SQL migrations                                     | Proposed                          |
| Tests                    | Vitest (NestJS can use it too)                                                  | Decided                           |
| Authentication           | JWT: hand-signed with `node:crypto` in `api-node`, with a library in the others | Proposed                          |
| Amounts                  | Safe integer `number` in minor units. `BIGINT` in the database (stage 4)        | Decided in the domain             |
| Cross-currency transfers | Rejected by the domain. Currency conversion as an extra in NestJS               | Rejection decided; extra proposed |
| Web                      | Angular, with a client typed from the OpenAPI spec                              | Decided                           |

---

## Controlled environment

Set up in stage 0, before the first line of domain code.

| Tool                                           | What it enforces                                                                            | When it runs                           |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------- | -------------------------------------- |
| **EditorConfig**                               | Indentation, line endings, encoding                                                         | In the editor                          |
| **`.gitattributes`**                           | LF line endings in the repo, on Windows too                                                 | On every commit                        |
| **Prettier**                                   | Formatting                                                                                  | In the editor and on `pre-commit`      |
| **ESLint** + `typescript-eslint`               | Code quality                                                                                | In the editor and on `pre-commit`      |
| **Layer rules** (`eslint-plugin-boundaries`)   | `domain` imports nothing, `application` imports only `domain`, apps don't import each other | With the linter                        |
| **Husky**                                      | Git hooks                                                                                   | `pre-commit`, `commit-msg`, `pre-push` |
| **lint-staged**                                | Prettier + ESLint on staged files only                                                      | `pre-commit`                           |
| **commitlint** (Conventional Commits)          | Message format; the _scope_ is the package (`feat(domain): …`)                              | `commit-msg`                           |
| **`tsc --noEmit`, lint, format check + tests** | Everything compiles and passes before pushing                                               | `pre-push`                             |
| **`engines` + `engine-strict`**                | Nobody installs with another Node version                                                   | On `npm install`                       |
| **CI** (GitHub Actions)                        | The same checks and commit messages, on a clean install, on Linux, on the merge result      | Every pull request and push to `main`  |

---

## API levels

The OpenAPI spec tags each endpoint with the level where it first appears (`x-level`). Contract tests are grouped the same way. Each API must pass **every level up to its own**.

| Level | Added by      | Content                                                                                                                                                                                                                                                                |
| ----- | ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1** | `api-node`    | Login. Accounts with ledger and available balance. Income and expenses. Transfers between own accounts and to another user, with funds reservation and `Idempotency-Key`. Persistent settlement. Transactions with filters and pagination. Metadata editing. Reversals |
| **2** | `api-express` | **All of level 1 +** transfer status over SSE, rate limiting, structured logs with request id, health checks                                                                                                                                                           |
| **3** | `api-nest`    | **All of level 2 +** settlement queue, domain events with an outbox, recipient lookup by alias, refresh tokens, audit log                                                                                                                                              |

| API           | Levels it passes |
| ------------- | ---------------- |
| `api-node`    | 1                |
| `api-express` | 1, 2             |
| `api-nest`    | 1, 2, 3          |

---

## Stages

### Stage 0: skeleton and controlled environment

- **Status:** done.
- **Goal:** a structure that enforces the architecture from the first commit.
- **What gets built:**
    - workspaces, `tsconfig.base.json`, an empty package per folder;
    - the whole [controlled environment](#controlled-environment);
    - `compose.yaml` with PostgreSQL;
    - README, MIT license.
- **Concept:** dependency rules, enforced by a tool.
- **Done when:**
    - an import from `domain` into `application` fails the lint;
    - a commit with an invalid message is rejected;
    - `docker compose up` starts the database.

### Stage 1: domain (`packages/domain`)

- **Status:** done. The resulting model is described in [ARCHITECTURE.md](ARCHITECTURE.md#domain-model).
- **Goal:** the money rules, in plain TypeScript, with unit tests.
- **What gets built:**
    - **`Money`** in minor units, with each currency's decimals per ISO 4217.
    - **Double-entry ledger:** every operation is a journal entry whose lines sum to zero. Income and expenses post against system accounts.
    - **Ledger and available balance**, with funds holds.
    - **Transfer as a state machine:** `pending → completed | failed`. Creating it places a hold; settling posts the entries; failing releases the hold.
    - **Reversals** instead of edits. Only metadata is editable.
    - **Domain errors as values.**
- **Concept:** value objects, entities, invariants.
- **Done when:** double spending is impossible by design, and a test proves it.

### Stage 2: application (`packages/application` + `packages/testing`)

- **Goal:** use cases and their ports, with no HTTP and no database.
- **Use cases:** log in, list accounts, record income or expense, create a transfer (idempotent), settle pending transfers, list transactions, edit metadata, reverse.
- **Ports:** repositories (accounts, ledger, transfers, users), `IdempotencyStore`, `UnitOfWork`, `Clock`, `IdGenerator`, `PasswordHasher`, `TokenService`.
- **In-memory adapters** in `packages/testing`.
- **Concept:** ports and adapters; the transaction as a port.
- **Done when:** the whole system works and is tested in memory.

### Stage 3: contract (`packages/contract` + `tests/contract`)

- **Goal:** design the API before implementing it.
- **What gets built:**
    - hand-written OpenAPI 3.1, with `x-level` per endpoint;
    - `application/problem+json` errors (RFC 9457), with a structured 422 `{ available, requested }`;
    - `Idempotency-Key`, pagination;
    - generated TS types (`openapi-typescript`);
    - the contract suite by level, against a configurable base URL.
- **Concept:** the contract as a boundary.
- **Done when:** the level 1 spec is complete and its tests exist, red.

### Stage 4: persistence (`packages/persistence-postgres`)

- **Goal:** the driven adapter used by all three APIs.
- **What gets built:**
    - SQL migrations;
    - repositories implementing the ports, with `pg`;
    - `UnitOfWork` with `BEGIN`/`COMMIT`;
    - funds reservation with `SELECT … FOR UPDATE`: the real defense against concurrent double spending;
    - idempotency through a `UNIQUE` constraint;
    - amounts as `BIGINT` (careful: `pg` returns them as strings);
    - integration tests against a test database in Docker.
- **Concept:** the driven adapter; concurrency and transactions.
- **Done when:** the same use case tests pass with PostgreSQL instead of the in-memory adapters.

### Stage 5: `api-node` (level 1)

- **Goal:** understand what frameworks hide.
- **What gets built:** `node:http`, a hand-written router, body parsing and validation, hand-written authentication, `problem+json` errors, a settlement worker (`FOR UPDATE SKIP LOCKED`), graceful shutdown.
- **Concept:** the driving adapter; a hand-written composition root.
- **Done when:** contract level 1 is green.

### Stage 6: `web` (Angular)

- **Goal:** a UI that consumes the contract.
- **What gets built:**
    - a client typed from the OpenAPI spec;
    - the available balance comes from the server;
    - one `Idempotency-Key` per user intent: an unknown outcome can be retried safely;
    - SSE when the API offers it; polling otherwise.
- **Done when:** the full flow works against `api-node`.

### Stage 7: `api-express` (levels 1 and 2)

- **Goal:** the same use cases, with middlewares, plus what level 2 adds.
- **What gets built:** Express, validation with zod, a central error handler, pino with request id, SSE, rate limiting, health checks.
- **Done when:** levels 1 and 2 are green, and `api-node` still passes level 1.

### Stage 8: `api-nest` (levels 1, 2 and 3)

- **Goal:** Clean Architecture inside an opinionated framework.
- **What gets built:**
    - ports as providers with `useFactory`/`useClass`: decorators only in infrastructure;
    - guards, pipes, exception filters;
    - domain events with an outbox, a settlement queue;
    - recipient alias, refresh tokens, audit log.
- **Concept:** keeping the framework out of the domain.
- **Done when:** levels 1, 2 and 3 are green, and the other two APIs are still green.

### Stage 9: wrap-up

- `compose.yaml` that starts everything.
- README with diagrams.
- Complete ADRs.
- Deploy, optional.

---

## Pipeline (automation)

Added in parts, as there is something to automate:

| When           | What                                                                                                                                              |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| After stage 1  | **Basic CI** (GitHub Actions): install, commit messages, format, lint, typecheck, tests. **Done.** `main` protection: PRs only, with green checks |
| Stage 4        | PostgreSQL as a CI service for integration tests                                                                                                  |
| Stage 5 onward | **Contract matrix:** each API is started and runs its levels                                                                                      |
| When needed    | Dependabot or Renovate for dependencies                                                                                                           |
| Stage 9        | Changelog and versioning from Conventional Commits (release-please or changesets); deploy                                                         |

---

## Domain rules

Decided before stage 1:

- **Available balance is computed by the server**, from real funds holds. Double spending is impossible by design.
- **Cross-currency transfers are rejected before they are created.** The server knows every account's currency, so the sender never has to state it.
- **Expenses check the available balance**, like transfers. Income does not.
- **Every transfer goes through `pending`**, between own accounts too: one flow, settled by the worker.
- **Reversing an income requires enough available balance**, with the same funds rule as an expense. The available balance never goes negative.
- **Only metadata is editable** (category and description). Amounts are corrected with reversals.
- **Categories depend on the type** (income or expense).
- **An amount equal to the available balance is allowed.**

Decided during stage 1:

- **Holds are derived, not stored.** A pending transfer is the hold on the sender's account; settling or failing it releases the hold with the status change.
- **Settling leaves the available balance unchanged:** the hold turns into a posting.
- **State transitions are immutable.** `settle`, `fail`, `reverse` and `editMetadata` return a new object.
- **Income and expenses are `Movement`s**, not "transactions", to keep the word free for database transactions.
- **A movement can be reversed once.** The reversal is a new, compensating journal entry.
- **The category catalog lives in the domain**, because only the domain knows whether a movement is an income or an expense.

---

## Open decisions

- When a transfer becomes `failed` (e.g. the destination account is no longer active at settlement), or whether `failed` stays unreachable until level 3. The domain supports it with a single reason, `destination-unavailable`.
- Reversing a completed transfer: out of scope for now. It would be a transfer in the opposite direction, with its own funds check on the recipient.
- Opening an account in a chosen currency (optional use case for stage 2).
- Data access: hand-written SQL with `pg` (proposed) or a query builder such as Kysely.
- Migrations: custom runner or `node-pg-migrate`.
- Integration tests: a test database via docker compose, or Testcontainers.
- The proposals in the [Stack](#stack) table.

---

## Working mode

- One stage = one or more branches = one PR per branch, merged with a merge commit.
- This plan is reviewed before each stage.
- Everything in the repo is in English: code, docs and commit messages.
