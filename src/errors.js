// src/errors.js
class AppError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  // express.json() errors carry a status and a type, but no code of ours.
  if (err.type === 'entity.parse.failed') err = new AppError(400, 'MALFORMED_JSON', 'Malformed JSON body');
  if (err.type === 'entity.too.large') err = new AppError(413, 'BODY_TOO_LARGE', 'Request body too large');
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({
    error: {
      code: err.code || 'INTERNAL',
      message: status >= 500 ? 'Internal error' : err.message,
    },
  });
}
module.exports = { AppError, errorHandler };
