const errorHandler = (err, req, res, next) => {
  let message = err.message || 'Internal Server Error';
  if (process.env.NODE_ENV === 'development') console.error(err.stack);
  if (err.name === 'CastError') { message = `Resource not found: ${err.value}`; return res.status(404).json({ success: false, message }); }
  if (err.code === 11000) { const field = Object.keys(err.keyValue)[0]; message = `Duplicate value for: ${field}`; return res.status(400).json({ success: false, message }); }
  if (err.name === 'ValidationError') { message = Object.values(err.errors).map(e => e.message).join(', '); return res.status(400).json({ success: false, message }); }
  res.status(err.statusCode || 500).json({ success: false, message });
};

const notFound = (req, res, next) => {
  const error = new Error(`Route not found: ${req.originalUrl}`);
  res.status(404);
  next(error);
};

module.exports = { errorHandler, notFound };
