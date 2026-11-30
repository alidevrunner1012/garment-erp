const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const MAGIC_TYPES = [
  { mime: 'application/pdf', bytes: [0x25, 0x50, 0x44, 0x46, 0x2d] },
  { mime: 'image/jpeg', bytes: [0xff, 0xd8, 0xff] },
  { mime: 'image/png', bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
];

const detectFileType = (buffer) => {
  for (const type of MAGIC_TYPES) {
    if (type.bytes.every((byte, index) => buffer[index] === byte)) return type.mime;
  }
  return null;
};

const validateFile = (buffer) => {
  if (!Buffer.isBuffer(buffer) || buffer.length < 8) throw Object.assign(new Error('Invalid file'), { statusCode: 400, code: 'VALIDATION_ERROR' });
  if (buffer.length > MAX_FILE_SIZE) throw Object.assign(new Error('File exceeds 10 MB'), { statusCode: 413, code: 'VALIDATION_ERROR' });
  const mime = detectFileType(buffer);
  if (!mime) throw Object.assign(new Error('Unsupported file type'), { statusCode: 415, code: 'VALIDATION_ERROR' });
  return { mime, sha256: crypto.createHash('sha256').update(buffer).digest('hex') };
};

const privateUploadDir = () => path.resolve(process.cwd(), 'uploads', 'private');

const ensurePrivateUploadDir = () => {
  const dir = privateUploadDir();
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  return dir;
};

module.exports = { MAX_FILE_SIZE, detectFileType, validateFile, privateUploadDir, ensurePrivateUploadDir };
