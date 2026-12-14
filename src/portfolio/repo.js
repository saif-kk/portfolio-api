// src/portfolio/repo.js  (swap this file for Sequelize/MySQL later)
const clients = new Map();
const transactions = [];
const prices = {
  AAPL: { minor: 19050, currency: 'USD' },
  VOD: { minor: 7200, currency: 'GBP' },
};
const usdPerUnit = { USD: 1, GBP: 1.27, AED: 0.2723 };
let nextId = 1;
module.exports = {
  createClient: (name, baseCurrency) => {
    const c = { id: String(nextId++), name, baseCurrency };
    clients.set(c.id, c);
    return c;
  },
  getClient: (id) => clients.get(id),
  insertTransaction: (t) => {
    const row = { id: String(nextId++), ...t };
    transactions.push(row); // append-only: never update or delete
    return row;
  },
  transactionsFor: (clientId) => transactions.filter((t) => t.clientId === clientId),
  getPrice: (symbol) => prices[symbol],
  fxRate: (from, to) =>
    usdPerUnit[from] && usdPerUnit[to] ? usdPerUnit[from] / usdPerUnit[to] : null,
  pricesAsOf: () => '2026-11-15T09:00:00Z',
};