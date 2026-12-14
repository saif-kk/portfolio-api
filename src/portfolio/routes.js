// src/portfolio/routes.js  (HTTP only: parse, call service, shape response)
const express = require('express');
const repo = require('./repo');
const service = require('./service');
const { idempotent } = require('../idempotency');
const { parseClientId, parseCreateClient, parseTransaction } = require('./validation');

const router = express.Router();

// POST /clients  { "name": "Asha", "baseCurrency": "GBP" }
router.post('/clients', (req, res) => {
  const { name, baseCurrency } = parseCreateClient(req.body);
  res.status(201).json(repo.createClient(name, baseCurrency));
});

// POST /clients/:id/transactions  { "symbol": "AAPL", "side": "BUY", "quantity": 10 }
// Header: Idempotency-Key (required). Money in the response is integer minor units.
router.post('/clients/:id/transactions', idempotent, (req, res) => {
  const clientId = parseClientId(req.params.id);
  const input = parseTransaction(req.body);
  res.status(201).json(service.addTransaction(clientId, input));
});

router.get('/clients/:id/portfolio', (req, res) => {
  const clientId = parseClientId(req.params.id);
  res.json(service.valuation(clientId, String(req.query.ccy || 'USD').toUpperCase()));
});

module.exports = router;
