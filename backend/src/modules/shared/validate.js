const { validationResult } = require('express-validator');

const validate = (req, res, next) => {
  const result = validationResult(req);
  if (result.isEmpty()) return next();
  return res.status(400).json({
    success: false,
    code: 'VALIDATION_ERROR',
    message: 'Validation failed',
    details: result.array({ onlyFirstError: true }).map((entry) => ({
      field: entry.path,
      message: entry.msg,
    })),
  });
};

const stripUnknown = (allowedFields) => (req, res, next) => {
  if (req.body && typeof req.body === 'object') {
    for (const key of Object.keys(req.body)) {
      if (!allowedFields.includes(key)) delete req.body[key];
    }
  }
  next();
};

module.exports = { validate, stripUnknown };
