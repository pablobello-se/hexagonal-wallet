# Architecture

How the code is organized, and why. For what gets built and in which order, see the [plan](PLAN.md).

---

## Layers and the dependency rule

```
apps/api-*  ──►  packages/application  ──►  packages/domain
(driving adapters)   (use cases, ports)        (business rules)
        │                    ▲
        ▼                    │ implements the ports
packages/persistence-postgres (driven adapter)
```

- **`domain`** imports nothing: no framework, no Node API, no other package. Plain TypeScript.
- **`application`** imports only `domain`. It declares ports (interfaces) for what it needs from the outside world: repositories, clock, id generator.
- **Adapters** depend on the core, never the other way around. The three APIs and the PostgreSQL adapter plug into the same use cases.

The rule is enforced, not just documented:

- **ESLint** (`eslint-plugin-boundaries`) rejects any import that crosses a layer the wrong way, including npm packages and Node built-ins in the domain. Test files may additionally import `vitest`.
- **TypeScript** is compiled with `types: []` and an ES2024 `lib`: the core sees neither DOM nor Node globals.

### Source packages

Each package exports its TypeScript source directly (`"exports": "./src/index.ts"`). Node 26 runs it with native type stripping, so there is no build step between packages. This requires erasable syntax only: no `enum`, no parameter properties, no `namespace` (`erasableSyntaxOnly`), and type-only imports marked as such (`verbatimModuleSyntax`).

---

## Domain model

```
money/      Money, CurrencyCode
ledger/     Account, Posting, JournalEntry, Hold, Balance
transfer/   Transfer
movement/   Movement, Metadata
shared/     Result, assertNever
```

### Money

An amount in **integer minor units** (cents) plus a currency: `Money.of(1050, 'ARS')` is 10.50 ARS. Integers avoid floating point errors (`0.1 + 0.2 !== 0.3`). Each currency's number of decimals is declared per ISO 4217. Operations between different currencies throw.

### Double-entry ledger

Every change of money is a **journal entry**: a set of **postings**, one per account, that **sum to zero**. Money never appears or disappears; it only moves between accounts.

| Operation           | User account | `external` (system) |
| ------------------- | -----------: | ------------------: |
| Income of 1000      |        +1000 |               −1000 |
| Expense of 300      |         −300 |                +300 |
| Reversal of the 300 |         +300 |                −300 |

- **User accounts** belong to a user and hold one currency. A user with pesos and dollars has two accounts.
- **System accounts** such as `external` stand for the outside world. Their balance is negative by design: `external` mirrors all the money that came into the system.
- A journal entry needs at least two postings, all in one currency, with no account repeated.

As a consequence, **the sum of every account's balance is always zero**. A test checks this after hundreds of random operations.

### Balance and holds

The ledger balance is **never stored**: it is the sum of the account's postings.

```
available = ledger − held
```

A **hold** sets money aside for an operation that has not settled yet. Holds are not stored either: every pending transfer is a hold on the sender's account. Every debit (expense, transfer, reversal of an income) checks the available balance, so the same money can never be spent twice. An amount equal to the available balance is allowed.

### Transfer

```mermaid
stateDiagram-v2
    [*] --> pending: request (funds checked, amount held)
    pending --> completed: settle (journal entry posted)
    pending --> failed: fail (hold released, no money moves)
```

- Requesting a transfer rejects same-account and cross-currency transfers, and insufficient funds.
- Settling posts the entry and drops the hold in the same step: the sender's available balance does not change.
- Settling or failing a transfer that is no longer pending is reported, not thrown: a retried worker can hit it.

### Movement

Money that comes in from outside (income) or goes out to it (expense).

- Expenses check the available balance. Income does not.
- **Nothing is edited except metadata** (category and description). Amounts are corrected by **reversal**: a new, compensating journal entry. A movement can be reversed once; reversing an income needs available funds.
- The category catalog depends on the kind of movement, and lives in the domain.

---

## Design conventions

### Always-valid objects

Domain objects cannot exist in an invalid state:

- **Private constructor + static factory** (`Money.of`, `Account.user`, `Transfer.request`). The factory validates; the constructor only assigns.
- **Immutable.** Every object is frozen with `Object.freeze`. State transitions (`settle`, `reverse`, `editMetadata`) return a new object and leave the original untouched.
- **Defensive copies** of mutable inputs. Arrays are copied and frozen; dates are copied on the way in and on the way out, and kept in private `#fields`.
- **Value objects** (`Money`, `Posting`, `Metadata`) are equal by value. **Entities** (`Account`, `Transfer`, `Movement`) are equal by id.

### Errors: exceptions for bugs, values for outcomes

| Situation                                                      | How it is reported                                 |
| -------------------------------------------------------------- | -------------------------------------------------- |
| A broken invariant: a bug in the caller, or corrupted data     | **Thrown** (`RangeError`, `CurrencyMismatchError`) |
| An expected business outcome: not enough funds, wrong category | **Returned** as `Result<T, E>`                     |

```ts
const result = Transfer.request(id, from, to, amount, balance, now);

if (!result.ok) {
    // result.error.type: 'same-account' | 'cross-currency' | 'insufficient-funds'
}
```

Domain errors are plain readonly objects with a `type` discriminant, so callers handle them with an exhaustive `switch` (checked by `assertNever`). Each API maps them to HTTP responses; for example `insufficient-funds` becomes a 422 with `available` and `requested`.

---

## What the domain guarantees, and what it does not

The domain guarantees that **any sequence** of operations keeps every user's available balance at zero or above, and the whole ledger summing to zero.

It does **not** handle concurrency. Two requests that read the same balance at the same time would both pass the funds check. Making the check and the write atomic is the job of persistence (stage 4): a row lock (`SELECT … FOR UPDATE`) inside a database transaction, proven by an integration test with parallel requests.
