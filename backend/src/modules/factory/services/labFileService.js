const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');
const mongoose = require('mongoose');
const FactoryFile = require('../models/FactoryFile');
const LabRequest = require('../models/LabRequest');
const { privateUploadDir, ensurePrivateUploadDir, validateFile } = require('../../shared/files');
const { recordAudit } = require('../../shared/audit/auditService');

const signingSecret = () => {
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is required to sign Factory file links.');
  return process.env.JWT_SECRET;
};

const signatureFor = (fileId, expiresAt) => crypto
  .createHmac('sha256', signingSecret())
  .update(`${fileId}:${expiresAt}`)
  .digest('hex');

const attachLabReport = async ({ labId, buffer, originalName, actorId }) => {
  const { mime, sha256 } = validateFile(buffer);
  if (mime !== 'application/pdf') throw Object.assign(new Error('Lab reports must be PDF files.'), { statusCode: 415, code: 'VALIDATION_ERROR' });
  const lab = await LabRequest.findById(labId);
  if (!lab) throw Object.assign(new Error('Lab request not found'), { statusCode: 404, code: 'NOT_FOUND' });

  const storageKey = crypto.randomUUID();
  const targetPath = path.join(ensurePrivateUploadDir(), storageKey);
  await fs.writeFile(targetPath, buffer, { flag: 'wx', mode: 0o600 });
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const currentLab = await LabRequest.findById(labId).session(session);
    if (!currentLab) throw Object.assign(new Error('Lab request not found'), { statusCode: 404, code: 'NOT_FOUND' });
    const [file] = await FactoryFile.create([{
      original_name: path.basename(originalName || 'lab-report.pdf').slice(0, 180),
      mime_type: mime,
      size_bytes: buffer.length,
      sha256,
      storage_key: storageKey,
      purpose: 'lab_report',
      entity_id: currentLab._id,
      uploaded_by: actorId,
    }], { session });
    const before = currentLab.toObject();
    currentLab.file_id = file._id;
    await currentLab.save({ session });
    await recordAudit({ actor: actorId, module: 'factory', action: 'LAB_REPORT_UPLOADED', entity: 'FacLabRequest', entityId: currentLab._id, before, after: currentLab.toObject(), session });
    await session.commitTransaction();
    return { file, lab: currentLab };
  } catch (error) {
    await session.abortTransaction();
    await fs.unlink(targetPath).catch((cleanupError) => {
      if (cleanupError.code !== 'ENOENT') throw cleanupError;
    });
    throw error;
  } finally {
    session.endSession();
  }
};

const createSignedViewUrl = async (fileId) => {
  const file = await FactoryFile.findOne({ _id: fileId, purpose: 'lab_report' }).lean();
  if (!file) throw Object.assign(new Error('Lab report file not found'), { statusCode: 404, code: 'NOT_FOUND' });
  const expiresAt = Date.now() + (5 * 60 * 1000);
  const signature = signatureFor(String(file._id), expiresAt);
  return {
    url: `/api/v1/factory/materials/files/${file._id}/view?expires=${expiresAt}&signature=${signature}`,
    expires_at: new Date(expiresAt).toISOString(),
  };
};

const getSignedFile = async ({ fileId, expiresAt, signature }) => {
  const numericExpiry = Number(expiresAt);
  if (!Number.isSafeInteger(numericExpiry) || numericExpiry < Date.now()) {
    throw Object.assign(new Error('Signed file link has expired.'), { statusCode: 403, code: 'FORBIDDEN' });
  }
  const expected = Buffer.from(signatureFor(fileId, numericExpiry));
  const supplied = Buffer.from(String(signature || ''));
  if (expected.length !== supplied.length || !crypto.timingSafeEqual(expected, supplied)) {
    throw Object.assign(new Error('Signed file link is invalid.'), { statusCode: 403, code: 'FORBIDDEN' });
  }
  const file = await FactoryFile.findOne({ _id: fileId, purpose: 'lab_report' }).lean();
  if (!file) throw Object.assign(new Error('Lab report file not found'), { statusCode: 404, code: 'NOT_FOUND' });
  return { file, path: path.join(privateUploadDir(), file.storage_key) };
};

module.exports = { attachLabReport, createSignedViewUrl, getSignedFile };
