const env = require('../config/env');

function errorHandler(err, req, res, _next) {
  let statusCode = err.statusCode || 500;
  let message = err.message || 'Internal Server Error';

  if (err.name === 'CastError') {
    statusCode = 400;
    message = `Invalid identifier for ${err.path}`;
  } else if (err.name === 'ValidationError') {
    statusCode = 400;
    const firstErr = Object.values(err.errors || {})[0];
    message = firstErr ? firstErr.message : 'Database validation failed';
  } else if (err.code === 11000) {
    statusCode = 409;
    const fields = Object.keys(err.keyPattern || err.keyValue || {});
    if (fields.includes('phone')) {
      message = 'An account with this mobile number already exists.';
    } else if (fields.includes('match') && fields.includes('player')) {
      message = 'Player already has an active invitation or squad entry for this match.';
    } else if (fields.includes('auction') && fields.includes('player')) {
      message = 'This player already has a settled sale record in this auction.';
    } else {
      message = `Duplicate record for ${fields.join(', ') || 'field'}`;
    }
  } else if (err.name === 'MulterError') {
    statusCode = 400;
    if (err.code === 'LIMIT_FILE_SIZE') {
      message = 'Uploaded file exceeds maximum allowed size (5 MB).';
    }
  }

  if (statusCode >= 500 && env.nodeEnv !== 'test') {
    console.error(`[ERROR] ${req.method} ${req.originalUrl}:`, err.message);
  }

  return res.status(statusCode).json({
    success: false,
    message,
    ...(err.code && typeof err.code === 'string' ? { code: err.code } : {})
  });
}

module.exports = errorHandler;
