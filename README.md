# portfolio-api

A small wealth-management API in Node.js and Express: create clients, record BUY/SELL
transactions, and value a client's portfolio in a chosen currency.

It is a practice project. Storage is in memory (`src/portfolio/repo.js`) so it runs with
no database; the repo layer is the only file to swap for Postgres or MySQL.

## Run

```bash
npm install
npm start        # http://localhost:3000
npm test         # node:test + supertest
```

`request.http` has ready-made calls for the VS Code REST Client extension.

## Endpoints

All routes are under `/api/v1`. Errors look like `{ "error": { "code": "...", "message": "..." } }`.

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/clients` | Create a client. Body: `{ "name": "Asha", "baseCurrency": "GBP" }` (USD, GBP or AED; default USD) |
| POST | `/clients/:id/transactions` | Record a trade. Body: `{ "symbol": "AAPL", "side": "BUY", "quantity": 10 }`. Needs an `Idempotency-Key` header |
| GET | `/clients/:id/portfolio?ccy=GBP` | Holdings and total value in the chosen currency |

### Transaction response

```json
{
  "id": "2", "clientId": "1", "symbol": "AAPL", "side": "BUY", "quantity": 10,
  "unitPriceMinor": 19050, "amountMinor": 190500, "currency": "USD",
  "createdAt": "2026-12-14T13:40:00.000Z"
}
```

### Status codes

| Code | When |
| --- | --- |
| 201 | Created (also returned on an idempotent replay, with `Idempotent-Replayed: true`) |
| 400 | Malformed JSON, bad client id, missing `Idempotency-Key` |
| 404 | Client not found |
| 409 | Same `Idempotency-Key` still being processed |
| 422 | Validation or business rule failed (`INVALID_SIDE`, `INVALID_QUANTITY`, `UNKNOWN_SYMBOL`, `INSUFFICIENT_HOLDING`, `IDEMPOTENCY_KEY_REUSED`, ...) |

## Design decisions

- **Money is integers in minor units** (cents, pence, fils): `unitPriceMinor`, `amountMinor`,
  `totalMinor`. Floats can't represent 0.1 exactly, so sums drift. Amounts are checked with
  `Number.isSafeInteger`; in a database they would be `BIGINT`.
- **Validation is a separate layer** (`validation.js`). Routes parse and normalise input
  (upper-case side, symbol and currency; trim name); the service only enforces business rules
  such as "cannot sell more than you hold". Shape errors are 422 with a stable error code.
- **Quantity is a whole number** from 1 to 1,000,000, sent as a JSON number, not a string.
- **Transactions are an append-only ledger.** Holdings are derived from it, so history is
  never overwritten and any position can be rebuilt.
- **Idempotency.** `POST /transactions` needs an `Idempotency-Key`. A retry with the same key and
  body replays the first response without a second trade; the same key with a different body is
  rejected. Keys are scoped per route and client. In-memory here; in production this would be
  Redis `SET key NX EX 86400` or a unique column on the transaction row.
- **Consistency between a SELL and the holding.** Here the check and the insert run in one
  synchronous block, so nothing can interleave. With a database they must run in one transaction
  with `SELECT ... FOR UPDATE` on the position row (or a `CHECK (quantity >= 0)`), otherwise two
  concurrent SELLs can both pass the check.

## Project layout

```
src/
  app.js                 Express app, JSON limit, error handler
  server.js              starts the server
  errors.js              AppError and the single error handler
  idempotency.js         Idempotency-Key middleware
  portfolio/
    routes.js            HTTP layer
    validation.js        request validation and normalisation
    service.js           business rules (holdings, SELL check, valuation)
    repo.js              in-memory storage, prices and FX rates
test/
  portfolio.test.js
```

## Not done yet

Authentication, a real database, deposits/cash balance, listing transactions with pagination,
and live prices.
