const assertTransition = (entity, from, to, actor, table) => {
  const allowed = table?.[entity]?.[from];
  if (!allowed || !allowed.includes(to)) {
    const error = new Error(`Invalid ${entity} transition: ${from} -> ${to}`);
    error.statusCode = 409;
    error.code = 'CONFLICT';
    throw error;
  }
  if (!actor) {
    const error = new Error('Actor is required for state transitions');
    error.statusCode = 403;
    error.code = 'FORBIDDEN';
    throw error;
  }
  return { entity, from, to, actor };
};

module.exports = { assertTransition };
