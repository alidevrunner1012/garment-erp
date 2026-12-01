const mongoose = require('mongoose');
const Buyer = require('../models/Buyer');
const Article = require('../models/Article');
const FactoryMaster = require('../models/FactoryMaster');
const AuditLog = require('../../shared/audit/auditLog');
const { recordAudit } = require('../../shared/audit/auditService');

const MASTER_KINDS = Object.freeze([
  'supplier', 'unit', 'colour', 'size_set', 'fabric_quality', 'accessory',
  'stitching_line', 'worker', 'defect', 'packing_template', 'holiday', 'contractor',
]);
const PAGE_LIMIT_MAX = 100;

const serviceError = (message, statusCode, code) => Object.assign(new Error(message), { statusCode, code });
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const withTransaction = async (work) => {
  const session = await mongoose.startSession();
  let result;
  try {
    await session.withTransaction(async () => { result = await work(session); });
    return result;
  } finally {
    await session.endSession();
  }
};

const pagination = ({ page = 1, limit = 20 } = {}) => ({
  page: Math.max(1, Number(page) || 1),
  limit: Math.min(PAGE_LIMIT_MAX, Math.max(1, Number(limit) || 20)),
});

const listPage = async ({ Model, filter, page, limit, sort = { updatedAt: -1 } }) => {
  const offset = (page - 1) * limit;
  const [items, total] = await Promise.all([
    Model.find(filter).sort(sort).skip(offset).limit(limit).lean(),
    Model.countDocuments(filter),
  ]);
  return { items, total, page, limit, pages: Math.ceil(total / limit) };
};

const listBuyers = async ({ page: rawPage, limit: rawLimit, search = '' } = {}) => {
  const { page, limit } = pagination({ page: rawPage, limit: rawLimit });
  const filter = { is_deleted: false };
  if (search.trim()) {
    const pattern = new RegExp(escapeRegex(search.trim()), 'i');
    filter.$or = [{ code: pattern }, { name: pattern }, { gstin: pattern }];
  }
  return listPage({ Model: Buyer, filter, page, limit, sort: { code: 1 } });
};

const listArticles = async ({ page: rawPage, limit: rawLimit, search = '' } = {}) => {
  const { page, limit } = pagination({ page: rawPage, limit: rawLimit });
  const filter = { is_deleted: false };
  if (search.trim()) {
    const pattern = new RegExp(escapeRegex(search.trim()), 'i');
    filter.$or = [{ article_no: pattern }, { description: pattern }, { category: pattern }];
  }
  return listPage({ Model: Article, filter, page, limit, sort: { article_no: 1 } });
};

const listMasters = async ({ kind, page: rawPage, limit: rawLimit, search = '' } = {}) => {
  if (!MASTER_KINDS.includes(kind)) throw serviceError('Unknown Factory master type', 404, 'NOT_FOUND');
  const { page, limit } = pagination({ page: rawPage, limit: rawLimit });
  const filter = { kind, is_deleted: false };
  if (search.trim()) {
    const pattern = new RegExp(escapeRegex(search.trim()), 'i');
    filter.$or = [{ code: pattern }, { name: pattern }];
  }
  return listPage({ Model: FactoryMaster, filter, page, limit, sort: { code: 1 } });
};

const gstinCheckCharacter = (gstin) => {
  const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  let factor = 2;
  let sum = 0;
  for (let index = 13; index >= 0; index -= 1) {
    const value = alphabet.indexOf(gstin[index]);
    const product = value * factor;
    sum += Math.floor(product / 36) + (product % 36);
    factor = factor === 2 ? 1 : 2;
  }
  return alphabet[(36 - (sum % 36)) % 36];
};

const isValidGstin = (value) => {
  const gstin = String(value || '').trim().toUpperCase();
  return /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/.test(gstin)
    && gstin[14] === gstinCheckCharacter(gstin);
};

const assertExpectedVersion = (record, expectedVersion) => {
  if (expectedVersion !== undefined && Number(expectedVersion) !== record.__v) {
    throw serviceError('This record changed in another session. Reload the latest version before saving.', 409, 'VERSION_CONFLICT');
  }
};

const saveAudited = async ({ Model, id, entity, action, actorId, expectedVersion, changes, createData, session }) => {
  if (createData) {
    const [created] = await Model.create([createData], { session });
    await recordAudit({ actor: actorId, module: 'factory', action, entity, entityId: created._id, after: created.toObject(), session });
    return created;
  }
  const record = await Model.findOne({ _id: id, is_deleted: false }).session(session);
  if (!record) throw serviceError(`${entity} not found`, 404, 'NOT_FOUND');
  assertExpectedVersion(record, expectedVersion);
  const before = record.toObject();
  Object.assign(record, changes);
  record.updated_by = actorId;
  await record.save({ session });
  await recordAudit({ actor: actorId, module: 'factory', action, entity, entityId: record._id, before, after: record.toObject(), session });
  return record;
};

const createBuyer = ({ payload, actorId }) => withTransaction((session) => saveAudited({
  Model: Buyer,
  entity: 'FacBuyer',
  action: 'FACTORY_BUYER_CREATED',
  actorId,
  createData: { ...payload, created_by: actorId, updated_by: actorId },
  session,
}));

const updateBuyer = ({ id, payload, actorId, expectedVersion }) => withTransaction((session) => saveAudited({
  Model: Buyer,
  id,
  entity: 'FacBuyer',
  action: 'FACTORY_BUYER_UPDATED',
  actorId,
  expectedVersion,
  changes: payload,
  session,
}));

const archiveBuyer = ({ id, actorId, expectedVersion }) => withTransaction((session) => saveAudited({
  Model: Buyer,
  id,
  entity: 'FacBuyer',
  action: 'FACTORY_BUYER_ARCHIVED',
  actorId,
  expectedVersion,
  changes: { is_deleted: true },
  session,
}));

const createArticle = ({ payload, actorId }) => withTransaction((session) => saveAudited({
  Model: Article,
  entity: 'FacArticle',
  action: 'FACTORY_ARTICLE_CREATED',
  actorId,
  createData: { ...payload, created_by: actorId, updated_by: actorId },
  session,
}));

const updateArticle = ({ id, payload, actorId, expectedVersion }) => withTransaction((session) => saveAudited({
  Model: Article,
  id,
  entity: 'FacArticle',
  action: 'FACTORY_ARTICLE_UPDATED',
  actorId,
  expectedVersion,
  changes: payload,
  session,
}));

const archiveArticle = ({ id, actorId, expectedVersion }) => withTransaction((session) => saveAudited({
  Model: Article,
  id,
  entity: 'FacArticle',
  action: 'FACTORY_ARTICLE_ARCHIVED',
  actorId,
  expectedVersion,
  changes: { is_deleted: true },
  session,
}));

const createFactoryMaster = ({ kind, payload, actorId }) => withTransaction((session) => saveAudited({
  Model: FactoryMaster,
  entity: 'FacFactoryMaster',
  action: 'FACTORY_MASTER_CREATED',
  actorId,
  createData: { kind, ...payload, created_by: actorId, updated_by: actorId },
  session,
}));

const importFactoryMasters = ({ kind, rows, actorId, dryRun = true }) => withTransaction(async (session) => {
  if (!MASTER_KINDS.includes(kind)) throw serviceError('Unknown Factory master type', 404, 'NOT_FOUND');
  const seen = new Set();
  const preview = rows.map((row, index) => {
    const code = String(row.code || '').trim().toUpperCase();
    const duplicateInFile = seen.has(code);
    seen.add(code);
    return {
      line: index + 2,
      code,
      duplicate_in_file: duplicateInFile,
      duplicate_in_database: false,
      ready: Boolean(code) && !duplicateInFile,
      message: !code ? 'Code is required' : duplicateInFile ? 'Duplicate code in CSV' : '',
    };
  });
  const codes = [...new Set(preview.filter((row) => row.code).map((row) => row.code))];
  const existing = await FactoryMaster.find({ kind, code: { $in: codes }, is_deleted: false })
    .select('code')
    .session(session)
    .lean();
  const existingCodes = new Set(existing.map((row) => row.code));
  for (const row of preview) {
    if (existingCodes.has(row.code)) {
      row.duplicate_in_database = true;
      row.ready = false;
      row.message = 'Code already exists';
    }
  }
  const readyRows = preview.filter((row) => row.ready);
  const conflicts = preview.filter((row) => !row.ready);
  if (!dryRun && conflicts.length) {
    throw Object.assign(serviceError('CSV import contains duplicate or invalid rows', 409, 'MASTER_IMPORT_CONFLICT'), { details: preview });
  }
  if (!dryRun) {
    const documents = readyRows.map((row) => {
      const source = rows[row.line - 2];
      return {
        kind,
        code: row.code,
        name: String(source.name || '').trim(),
        config: source.config || {},
        created_by: actorId,
        updated_by: actorId,
      };
    });
    const created = documents.length ? await FactoryMaster.insertMany(documents, { session, ordered: true }) : [];
    for (const master of created) {
      await recordAudit({
        actor: actorId,
        module: 'factory',
        action: 'FACTORY_MASTER_CREATED',
        entity: 'FacFactoryMaster',
        entityId: master._id,
        after: master.toObject(),
        session,
      });
    }
  }
  return {
    dry_run: dryRun,
    total_rows: rows.length,
    ready_count: readyRows.length,
    conflict_count: conflicts.length,
    rows: preview,
  };
});

const importFactoryRecords = ({ kind, rows, actorId, dryRun = true }) => withTransaction(async (session) => {
  if (!['buyer', 'article'].includes(kind)) throw serviceError('Unknown Factory record import type', 404, 'NOT_FOUND');
  const isBuyer = kind === 'buyer';
  const Model = isBuyer ? Buyer : Article;
  const codeField = isBuyer ? 'code' : 'article_no';
  const entity = isBuyer ? 'FacBuyer' : 'FacArticle';
  const action = isBuyer ? 'FACTORY_BUYER_CREATED' : 'FACTORY_ARTICLE_CREATED';
  const normalized = rows.map((row) => ({
    [codeField]: String(row[codeField] || '').trim().toUpperCase(),
    name: String(isBuyer ? row.name || '' : row.description || '').trim(),
    payload: isBuyer ? {
      code: String(row.code || '').trim().toUpperCase(),
      name: String(row.name || '').trim(),
      gstin: String(row.gstin || '').trim().toUpperCase(),
      credit_days: row.credit_days === undefined || row.credit_days === '' ? 0 : Number(row.credit_days),
      is_internal: row.is_internal === undefined ? false : row.is_internal === true || row.is_internal === 'true',
    } : {
      article_no: String(row.article_no || '').trim().toUpperCase(),
      description: String(row.description || '').trim(),
      hsn: String(row.hsn || '').trim(),
      category: String(row.category || '').trim(),
      unit: String(row.unit || '').trim(),
    },
  }));
  const seen = new Set();
  const preview = normalized.map((row, index) => {
    const code = row[codeField];
    const duplicateInFile = seen.has(code);
    seen.add(code);
    const payload = row.payload;
    let message = '';
    if (!code) message = `${isBuyer ? 'Buyer code' : 'Article number'} is required`;
    else if (duplicateInFile) message = `Duplicate ${isBuyer ? 'buyer code' : 'article number'} in import`;
    else if (!row.name) message = isBuyer ? 'Buyer name is required' : 'Article description is required';
    else if (isBuyer && payload.gstin && !isValidGstin(payload.gstin)) message = 'GSTIN is invalid';
    else if (isBuyer && (!Number.isSafeInteger(payload.credit_days) || payload.credit_days < 0 || payload.credit_days > 3650)) message = 'Credit days must be between 0 and 3650';
    else if (!isBuyer && (!payload.category || !payload.unit)) message = 'Article category and unit are required';
    return { line: index + 2, code, duplicate_in_file: duplicateInFile, duplicate_in_database: false, ready: !message, message };
  });
  const codes = [...new Set(preview.filter((row) => row.code).map((row) => row.code))];
  const existing = await Model.find({ [codeField]: { $in: codes }, is_deleted: false }).select(codeField).session(session).lean();
  const existingCodes = new Set(existing.map((record) => record[codeField]));
  for (const row of preview) {
    if (existingCodes.has(row.code)) {
      row.duplicate_in_database = true;
      row.ready = false;
      row.message = `Duplicate ${isBuyer ? 'buyer code' : 'article number'} already exists`;
    }
  }
  const readyRows = preview.filter((row) => row.ready);
  const conflicts = preview.filter((row) => !row.ready);
  if (!dryRun && conflicts.length) {
    throw Object.assign(serviceError('Factory record import contains invalid or duplicate rows', 409, 'MASTER_IMPORT_CONFLICT'), { details: preview });
  }
  if (!dryRun) {
    for (const row of readyRows) {
      const payload = normalized[row.line - 2].payload;
      await saveAudited({
        Model,
        entity,
        action,
        actorId,
        createData: { ...payload, created_by: actorId, updated_by: actorId },
        session,
      });
    }
  }
  return { dry_run: dryRun, total_rows: rows.length, ready_count: readyRows.length, conflict_count: conflicts.length, rows: preview };
});

const updateFactoryMaster = ({ kind, id, payload, actorId, expectedVersion }) => withTransaction(async (session) => {
  const record = await FactoryMaster.findOne({ _id: id, kind, is_deleted: false }).session(session);
  if (!record) throw serviceError('Factory master not found', 404, 'NOT_FOUND');
  assertExpectedVersion(record, expectedVersion);
  const before = record.toObject();
  if (payload.code !== undefined) record.code = payload.code;
  if (payload.name !== undefined) record.name = payload.name;
  if (payload.config !== undefined) record.config = payload.config;
  record.updated_by = actorId;
  await record.save({ session });
  await recordAudit({ actor: actorId, module: 'factory', action: 'FACTORY_MASTER_UPDATED', entity: 'FacFactoryMaster', entityId: record._id, before, after: record.toObject(), session });
  return record;
});

const archiveFactoryMaster = ({ kind, id, actorId, expectedVersion }) => withTransaction(async (session) => {
  const record = await FactoryMaster.findOne({ _id: id, kind, is_deleted: false }).session(session);
  if (!record) throw serviceError('Factory master not found', 404, 'NOT_FOUND');
  assertExpectedVersion(record, expectedVersion);
  const before = record.toObject();
  record.is_deleted = true;
  record.updated_by = actorId;
  await record.save({ session });
  await recordAudit({ actor: actorId, module: 'factory', action: 'FACTORY_MASTER_ARCHIVED', entity: 'FacFactoryMaster', entityId: record._id, before, after: record.toObject(), session });
  return record;
});

const getHistory = async ({ entity, id, page: rawPage, limit: rawLimit }) => {
  const { page, limit } = pagination({ page: rawPage, limit: rawLimit });
  const filter = { module: 'factory', entity, entityId: id };
  const [items, total] = await Promise.all([
    AuditLog.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    AuditLog.countDocuments(filter),
  ]);
  return { items, total, page, limit, pages: Math.ceil(total / limit) };
};

module.exports = {
  MASTER_KINDS,
  archiveArticle,
  archiveBuyer,
  archiveFactoryMaster,
  createArticle,
  createBuyer,
  createFactoryMaster,
  getHistory,
  importFactoryRecords,
  importFactoryMasters,
  isValidGstin,
  listArticles,
  listBuyers,
  listMasters,
  updateArticle,
  updateBuyer,
  updateFactoryMaster,
};
