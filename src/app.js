// src/app.js
const express = require('express');
const routes = require('./portfolio/routes');
const { errorHandler } = require('./errors');
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '10kb' }));
app.use('/api/v1', routes);
app.use(errorHandler);
module.exports = app;