const stableError = (code, message, statusCode = 400, details) => Object.assign(new Error(message), {
  code,
  statusCode,
  ...(details === undefined ? {} : { details }),
});

module.exports = { stableError };
