// src/idempotency.js
const crypto = require('node:crypto');
const { AppError } = require('./errors');

// Drill: in-memory, single process.
// Production: Redis SET key NX EX 86400 (scoped per user), or a unique DB column
// on the transaction row, so the guarantee survives restarts and multiple pods.
const store = new Map();

const fingerprint = (body) =>
  crypto.createHash('sha256').update(JSON.stringify(body ?? {})).digest('hex');

function idempotent(req, res, next) {
  const key = req.get('Idempotency-Key');
  if (!key || key.length > 200) {
    const msg = 'Idempotency-Key header is required (max 200 chars)';
    return next(new AppError(400, 'IDEMPOTENCY_KEY_REQUIRED', msg));
  }
  // Scope by route + client, so two clients can't collide on the same key.
  const scoped = `${req.method} ${req.baseUrl}${req.path}|${key}`;
  const hash = fingerprint(req.body);
  const saved = store.get(scoped);

  if (saved) {
    if (saved.hash !== hash) {
      return next(new AppError(422, 'IDEMPOTENCY_KEY_REUSED', 'Key was used with a different body'));
    }
    if (saved.state === 'IN_PROGRESS') {
      return next(new AppError(409, 'IN_PROGRESS', 'Same request still processing'));
    }
    res.set('Idempotent-Replayed', 'true');
    return res.status(saved.status).json(saved.body); // replay, no side effects
  }

  store.set(scoped, { state: 'IN_PROGRESS', hash });
  const send = res.json.bind(res);
  res.json = (body) => {
    if (res.statusCode < 500) store.set(scoped, { state: 'DONE', hash, status: res.statusCode, body });
    else store.delete(scoped); // server error: allow a retry
    return send(body);
  };
  next();
}

module.exports = { idempotent };
