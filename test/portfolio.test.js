// test/portfolio.test.js   run: npm test
const test = require('node:test');
const assert = require('node:assert');
const request = require('supertest');
const app = require('../src/app');

let keySeq = 0;
const key = () => `k-${process.pid}-${++keySeq}`;

async function newClient(body = { name: 'Asha' }) {
  const res = await request(app).post('/api/v1/clients').send(body);
  return res;
}
const trade = (id, body, k = key()) =>
  request(app).post(`/api/v1/clients/${id}/transactions`).set('Idempotency-Key', k).send(body);

// ---------- POST /clients ----------
test('creates a client with default currency USD', async () => {
  const res = await newClient();
  assert.strictEqual(res.status, 201);
  assert.strictEqual(res.body.name, 'Asha');
  assert.strictEqual(res.body.baseCurrency, 'USD');
  assert.ok(res.body.id);
});

test('normalises currency to upper case and trims name', async () => {
  const res = await newClient({ name: '  Omar ', baseCurrency: 'aed' });
  assert.strictEqual(res.status, 201);
  assert.strictEqual(res.body.name, 'Omar');
  assert.strictEqual(res.body.baseCurrency, 'AED');
});

test('rejects bad client input', async () => {
  for (const [body, code] of [
    [{}, 'NAME_REQUIRED'],
    [{ name: '   ' }, 'NAME_REQUIRED'],
    [{ name: 42 }, 'NAME_REQUIRED'],
    [{ name: 'x'.repeat(101) }, 'NAME_TOO_LONG'],
    [{ name: 'Asha', baseCurrency: 'EUR' }, 'INVALID_CURRENCY'],
  ]) {
    const res = await newClient(body);
    assert.strictEqual(res.status, 422, JSON.stringify(body));
    assert.strictEqual(res.body.error.code, code);
  }
});

test('malformed JSON gives 400', async () => {
  const res = await request(app).post('/api/v1/clients')
    .set('Content-Type', 'application/json').send('{"name":');
  assert.strictEqual(res.status, 400);
  assert.strictEqual(res.body.error.code, 'MALFORMED_JSON');
});

// ---------- POST /clients/:id/transactions ----------
test('BUY stores money as integer minor units', async () => {
  const { body: c } = await newClient();
  const res = await trade(c.id, { symbol: 'aapl', side: 'buy', quantity: 10 });
  assert.strictEqual(res.status, 201);
  assert.strictEqual(res.body.symbol, 'AAPL');
  assert.strictEqual(res.body.side, 'BUY');
  assert.strictEqual(res.body.unitPriceMinor, 19050);
  assert.strictEqual(res.body.amountMinor, 190500);
  assert.ok(Number.isInteger(res.body.amountMinor));
  assert.strictEqual(res.body.currency, 'USD');
});

test('BUY then SELL updates holdings', async () => {
  const { body: c } = await newClient();
  await trade(c.id, { symbol: 'AAPL', side: 'BUY', quantity: 10 });
  const sell = await trade(c.id, { symbol: 'AAPL', side: 'SELL', quantity: 4 });
  assert.strictEqual(sell.status, 201);
  const { body } = await request(app).get(`/api/v1/clients/${c.id}/portfolio?ccy=USD`);
  assert.strictEqual(body.holdings[0].quantity, 6);
  assert.strictEqual(body.totalMinor, 6 * 19050);
});

test('cannot sell more than the client holds', async () => {
  const { body: c } = await newClient();
  const res = await trade(c.id, { symbol: 'AAPL', side: 'SELL', quantity: 1 });
  assert.strictEqual(res.status, 422);
  assert.strictEqual(res.body.error.code, 'INSUFFICIENT_HOLDING');
});

test('rejects bad transaction input', async () => {
  const { body: c } = await newClient();
  for (const [body, code] of [
    [{ symbol: 'AAPL', side: 'HOLD', quantity: 1 }, 'INVALID_SIDE'],
    [{ symbol: 'AAPL', side: 'BUY', quantity: 1.5 }, 'INVALID_QUANTITY'],
    [{ symbol: 'AAPL', side: 'BUY', quantity: '10' }, 'INVALID_QUANTITY'],
    [{ symbol: 'AAPL', side: 'BUY', quantity: 0 }, 'INVALID_QUANTITY'],
    [{ symbol: 'AAPL', side: 'BUY', quantity: -5 }, 'INVALID_QUANTITY'],
    [{ symbol: 'AAPL', side: 'BUY', quantity: 1e9 }, 'INVALID_QUANTITY'],
    [{ symbol: '', side: 'BUY', quantity: 1 }, 'INVALID_SYMBOL'],
    [{ symbol: 'TSLA', side: 'BUY', quantity: 1 }, 'UNKNOWN_SYMBOL'],
  ]) {
    const res = await trade(c.id, body);
    assert.strictEqual(res.status, 422, JSON.stringify(body));
    assert.strictEqual(res.body.error.code, code);
  }
});

test('unknown client gives 404, bad id gives 400', async () => {
  const body = { symbol: 'AAPL', side: 'BUY', quantity: 1 };
  assert.strictEqual((await trade('99999', body)).status, 404);
  assert.strictEqual((await trade('abc', body)).status, 400);
});

test('missing Idempotency-Key gives 400', async () => {
  const { body: c } = await newClient();
  const res = await request(app).post(`/api/v1/clients/${c.id}/transactions`)
    .send({ symbol: 'AAPL', side: 'BUY', quantity: 1 });
  assert.strictEqual(res.status, 400);
  assert.strictEqual(res.body.error.code, 'IDEMPOTENCY_KEY_REQUIRED');
});

// ---------- Idempotency ----------
test('retrying with the same Idempotency-Key does not buy twice', async () => {
  const { body: c } = await newClient();
  const k = key();
  const first = await trade(c.id, { symbol: 'AAPL', side: 'BUY', quantity: 10 }, k);
  const second = await trade(c.id, { symbol: 'AAPL', side: 'BUY', quantity: 10 }, k);
  assert.strictEqual(second.status, 201);
  assert.strictEqual(second.headers['idempotent-replayed'], 'true');
  assert.deepStrictEqual(second.body, first.body);
  const { body } = await request(app).get(`/api/v1/clients/${c.id}/portfolio?ccy=USD`);
  assert.strictEqual(body.holdings[0].quantity, 10);
  assert.strictEqual(body.totalMinor, 190500);
});

test('same key with a different body is rejected', async () => {
  const { body: c } = await newClient();
  const k = key();
  await trade(c.id, { symbol: 'AAPL', side: 'BUY', quantity: 10 }, k);
  const res = await trade(c.id, { symbol: 'AAPL', side: 'BUY', quantity: 99 }, k);
  assert.strictEqual(res.status, 422);
  assert.strictEqual(res.body.error.code, 'IDEMPOTENCY_KEY_REUSED');
});

test('same key on two different clients does not collide', async () => {
  const { body: a } = await newClient();
  const { body: b } = await newClient();
  const body = { symbol: 'AAPL', side: 'BUY', quantity: 1 };
  const ra = await trade(a.id, body, 'shared-key');
  const rb = await trade(b.id, body, 'shared-key');
  assert.notStrictEqual(ra.body.id, rb.body.id);
  assert.strictEqual(rb.body.clientId, b.id);
});
