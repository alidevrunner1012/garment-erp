const errorHandler = (err, req, res, next) => {
  let message = err.message || 'Internal Server Error';
  const statusCode = err.statusCode || (res.statusCode !== 200 ? res.statusCode : 500);
  const response = {
    success: false,
    message,
    ...(typeof err.code === 'string' ? { code: err.code } : {}),
    ...(Array.isArray(err.lines) ? { lines: err.lines } : {}),
    ...(err.details !== undefined ? { details: err.details } : {}),
    ...(Number.isFinite(err.eligible) ? { eligible: err.eligible } : {}),
    ...(Number.isFinite(err.requested) ? { requested: err.requested } : {}),
  };
  if (process.env.NODE_ENV === 'development') console.error(err.stack);
  if (err.name === 'CastError') { response.message = `Resource not found: ${err.value}`; return res.status(404).json(response); }
  if (err.code === 11000) { const field = Object.keys(err.keyValue)[0]; response.message = `Duplicate value for: ${field}`; return res.status(400).json(response); }
  if (err.name === 'ValidationError') { response.message = Object.values(err.errors).map(e => e.message).join(', '); return res.status(400).json(response); }
  res.status(statusCode).json(response);
};

const notFound = (req, res, next) => {
  const error = new Error(`Route not found: ${req.originalUrl}`);
  res.status(404);
  next(error);
};

module.exports = { errorHandler, notFound };
