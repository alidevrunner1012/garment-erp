const crypto = require('crypto');
const mongoose = require('mongoose');

const idempotencySchema = new mongoose.Schema({
  key: { type: String, required: true },
  scope: { type: String, required: true },
  payload_hash: { type: String, required: true },
  statusCode: { type: Number, required: true },
  result: { type: mongoose.Schema.Types.Mixed, required: true },
  createdAt: { type: Date, default: Date.now, immutable: true },
}, { collection: 'shared_idempotency', timestamps: false });

idempotencySchema.index({ key: 1, scope: 1 }, { unique: true });

const Idempotency = mongoose.model('Idempotency', idempotencySchema);
const hashPayload = (payload) => crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');

/**
 * Executes an idempotent operation. Same key/payload returns the stored response.
 */
const runIdempotent = async ({ key, scope, payload, operation, session }) => {
  if (!key) return operation();
  const payloadHash = hashPayload(payload);
  const existing = await Idempotency.findOne({ key, scope }).session(session);
  if (existing) {
    if (existing.payload_hash !== payloadHash) {
      const error = new Error('Idempotency key was already used with a different payload');
      error.statusCode = 409;
      error.code = 'CONFLICT';
      throw error;
    }
    return { replayed: true, statusCode: existing.statusCode, result: existing.result };
  }
  const result = await operation();
  await Idempotency.create([{
    key,
    scope,
    payload_hash: payloadHash,
    statusCode: result.statusCode || 200,
    result: result.body,
  }], { session });
  return { replayed: false, statusCode: result.statusCode || 200, result: result.body };
};

module.exports = { Idempotency, hashPayload, runIdempotent };
