// src/portfolio/service.js
const { AppError } = require('../errors');
const repo = require('./repo');
function requireClient(id) {
  const client = repo.getClient(id);
  if (!client) throw new AppError(404, 'CLIENT_NOT_FOUND', 'Client not found');
  return client;
}
// Holdings are derived from the transaction log, so history is never lost.
function holdings(clientId) {
  const qty = new Map();
  for (const t of repo.transactionsFor(clientId)) {
    const sign = t.side === 'BUY' ? 1 : -1;
    qty.set(t.symbol, (qty.get(t.symbol) || 0) + sign * t.quantity);
  }
  return [...qty]
    .filter(([, q]) => q !== 0)
    .map(([symbol, quantity]) => ({ symbol, quantity }));
}
// Input is already validated by validation.js; this enforces business rules.
function addTransaction(clientId, { symbol, side, quantity }) {
  requireClient(clientId);
  const price = repo.getPrice(symbol);
  if (!price) {
    throw new AppError(422, 'UNKNOWN_SYMBOL', `No price for ${symbol}`);
  }
  if (side === 'SELL') {
    // Check and insert run in one synchronous block, so no other request can
    // interleave. Production: one DB transaction with SELECT ... FOR UPDATE on
    // the position row (or a CHECK quantity >= 0), so two SELLs can't both pass.
    const held = holdings(clientId).find((h) => h.symbol === symbol)?.quantity || 0;
    if (quantity > held) {
      throw new AppError(422, 'INSUFFICIENT_HOLDING', `Current holding is ${held}`);
    }
  }
  // Money as integers (minor units: cents/pence/fils). Never floats.
  const amountMinor = price.minor * quantity;
  if (!Number.isSafeInteger(amountMinor)) {
    throw new AppError(422, 'AMOUNT_TOO_LARGE', 'Transaction amount is too large');
  }
  return repo.insertTransaction({
    clientId,
    symbol,
    side,
    quantity,
    unitPriceMinor: price.minor,
    amountMinor,
    currency: price.currency,
    createdAt: new Date().toISOString(),
  });
}
function valuation(clientId, ccy) {
  requireClient(clientId);
  const rows = holdings(clientId).map(({ symbol, quantity }) => {
    const price = repo.getPrice(symbol);
    const rate = repo.fxRate(price.currency, ccy);
    if (rate == null) {
      throw new AppError(422, 'NO_FX_RATE', `No rate ${price.currency} to ${ccy}`);
    }
    return { symbol, quantity, valueMinor: Math.round(price.minor * quantity * rate) };
  });
  const totalMinor = rows.reduce((sum, r) => sum + r.valueMinor, 0);
  return { currency: ccy, totalMinor, holdings: rows, asOf: repo.pricesAsOf() };
}
module.exports = { addTransaction, valuation };