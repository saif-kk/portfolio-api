// src/portfolio/validation.js
// All request-shape checks live here, so the service only sees clean input.
const { AppError } = require('../errors');

const CURRENCIES = ['USD', 'GBP', 'AED'];
const SIDES = ['BUY', 'SELL'];
const SYMBOL_RE = /^[A-Z][A-Z0-9.]{0,9}$/;
const ID_RE = /^[1-9]\d{0,9}$/;
const MAX_QUANTITY = 1_000_000;

const invalid = (code, message) => new AppError(422, code, message);

function parseClientId(raw) {
  if (typeof raw !== 'string' || !ID_RE.test(raw)) {
    throw new AppError(400, 'INVALID_CLIENT_ID', 'client id must be a positive integer');
  }
  return raw;
}

function parseCreateClient(body) {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(400, 'INVALID_BODY', 'body must be a JSON object');
  }
  const { name, baseCurrency = 'USD' } = body;
  if (typeof name !== 'string' || name.trim() === '') {
    throw invalid('NAME_REQUIRED', 'name is required');
  }
  if (name.trim().length > 100) {
    throw invalid('NAME_TOO_LONG', 'name must be at most 100 characters');
  }
  const ccy = typeof baseCurrency === 'string' ? baseCurrency.toUpperCase() : baseCurrency;
  if (!CURRENCIES.includes(ccy)) {
    throw invalid('INVALID_CURRENCY', `baseCurrency must be one of ${CURRENCIES.join(', ')}`);
  }
  return { name: name.trim(), baseCurrency: ccy };
}

function parseTransaction(body) {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(400, 'INVALID_BODY', 'body must be a JSON object');
  }
  const side = typeof body.side === 'string' ? body.side.toUpperCase() : body.side;
  if (!SIDES.includes(side)) throw invalid('INVALID_SIDE', 'side must be BUY or SELL');

  const symbol = typeof body.symbol === 'string' ? body.symbol.toUpperCase() : body.symbol;
  if (typeof symbol !== 'string' || !SYMBOL_RE.test(symbol)) {
    throw invalid('INVALID_SYMBOL', 'symbol must be 1-10 letters, digits or dots');
  }

  // Integer only: a number, not a string, no fractions, no 1e3 tricks beyond the cap.
  const { quantity } = body;
  if (!Number.isSafeInteger(quantity) || quantity <= 0 || quantity > MAX_QUANTITY) {
    throw invalid('INVALID_QUANTITY', `quantity must be an integer from 1 to ${MAX_QUANTITY}`);
  }
  return { side, symbol, quantity };
}

module.exports = { parseClientId, parseCreateClient, parseTransaction, CURRENCIES };
