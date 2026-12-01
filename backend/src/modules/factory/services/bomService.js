const mongoose = require('mongoose');
const crypto = require('crypto');
const BOM = require('../models/BOM');
const BuyerPO = require('../models/BuyerPO');
const Article = require('../models/Article');
const FactoryMaster = require('../models/FactoryMaster');
const FabricLot = require('../models/FabricLot');
const FabricRoll = require('../models/FabricRoll');
const Accessory = require('../models/Accessory');
const { recordAudit } = require('../../shared/audit/auditService');

const serviceError = (message, statusCode, code) => Object.assign(new Error(message), { statusCode, code });
const requestHash = (payload) => crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');

const createBOM = async ({ payload, actorId, idempotencyKey }) => {
  const hash = requestHash(payload);
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const existing = idempotencyKey
      ? await BOM.findOne({ idempotency_key: idempotencyKey }).select('+request_hash').session(session)
      : null;
    if (existing) {
      if (existing.request_hash !== hash) {
        throw serviceError('Idempotency key was already used with a different BOM', 409, 'IDEMPOTENCY_CONFLICT');
      }
      await session.abortTransaction();
      existing.$locals.replayed = true;
      return existing;
    }

    const article = await Article.findOne({ _id: payload.article_id, is_deleted: false }).session(session);
    if (!article) throw serviceError('Article not found', 404, 'NOT_FOUND');
    const fabricIds = [...new Set((payload.fabric_consumption || []).map((entry) => String(entry.fabric_quality_id)))];
    const accessoryIds = [...new Set((payload.accessories || []).map((entry) => String(entry.accessory_item_id)))];
    const [fabricMasters, accessoryMasters] = await Promise.all([
      FactoryMaster.find({ _id: { $in: fabricIds }, kind: 'fabric_quality', is_deleted: false }).session(session).select('_id').lean(),
      FactoryMaster.find({ _id: { $in: accessoryIds }, kind: 'accessory', is_deleted: false }).session(session).select('_id').lean(),
    ]);
    const validFabricMasters = new Set(fabricMasters.map((master) => String(master._id)));
    const validAccessoryMasters = new Set(accessoryMasters.map((master) => String(master._id)));
    if (fabricIds.some((id) => !validFabricMasters.has(id)) || accessoryIds.some((id) => !validAccessoryMasters.has(id))) {
      throw serviceError('BOM references a missing fabric quality or accessory master', 400, 'BOM_REFERENCE_MISSING');
    }
    const duplicate = await BOM.findOne({ article_id: payload.article_id, version: payload.version }).session(session);
    if (duplicate) throw serviceError(`BOM version ${payload.version} already exists for this article`, 409, 'BOM_VERSION_EXISTS');
    const [bom] = await BOM.create([{
      ...payload,
      idempotency_key: idempotencyKey,
      request_hash: hash,
      created_by: actorId,
    }], { session });
    await recordAudit({
      actor: actorId,
      module: 'factory',
      action: 'BOM_CREATED',
      entity: 'FacBOM',
      entityId: bom._id,
      before: null,
      after: bom.toObject(),
      session,
    });
    await session.commitTransaction();
    return bom;
  } catch (error) {
    await session.abortTransaction();
    if (error.code === 11000 && idempotencyKey) {
      const existing = await BOM.findOne({ idempotency_key: idempotencyKey }).select('+request_hash');
      if (existing) {
        if (existing.request_hash !== hash) throw serviceError('Idempotency key was already used with a different BOM', 409, 'IDEMPOTENCY_CONFLICT');
        existing.$locals.replayed = true;
        return existing;
      }
    }
    throw error;
  } finally {
    await session.endSession();
  }
};

const listBOMs = async ({ page = 1, limit = 20, search = '', article_id = '' } = {}) => {
  const safePage = Math.max(1, Number(page) || 1);
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 20));
  const filter = { is_deleted: false };
  if (article_id && mongoose.isValidObjectId(article_id)) filter.article_id = article_id;
  if (String(search).trim()) {
    const pattern = new RegExp(String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const articles = await Article.find({ is_deleted: false, $or: [{ article_no: pattern }, { description: pattern }] }).select('_id').lean();
    filter.article_id = { $in: articles.map((article) => article._id) };
  }
  const [items, total] = await Promise.all([
    BOM.find(filter).populate('article_id', 'article_no description').sort({ createdAt: -1 }).skip((safePage - 1) * safeLimit).limit(safeLimit).lean(),
    BOM.countDocuments(filter),
  ]);
  return { items, total, page: safePage, limit: safeLimit, pages: Math.ceil(total / safeLimit) };
};

const calculateRequirements = async ({ poId }) => {
  const po = await BuyerPO.findById(poId).lean();
  if (!po) throw serviceError('PO not found', 404, 'NOT_FOUND');
  const fabric = new Map();
  const accessories = new Map();
  for (const line of po.lines) {
    const bom = await BOM.findOne({ article_id: line.article_id, is_deleted: false }).sort({ version: -1 }).lean();
    if (!bom) continue;
    for (const fabricEntry of bom.fabric_consumption || []) {
      const key = String(fabricEntry.fabric_quality_id);
      let quantityBase = 0;
      for (const sizeEntry of fabricEntry.consumption_by_size || []) {
        const ordered = line.matrix
          .filter((matrix) => matrix.size === sizeEntry.size)
          .reduce((sum, matrix) => sum + matrix.quantity, 0);
        quantityBase += ordered * sizeEntry.quantity_base;
      }
      const gross = quantityBase * (1 + (fabricEntry.wastage_percent || 0) / 100);
      fabric.set(key, (fabric.get(key) || 0) + Math.ceil(gross));
    }
    for (const accessory of bom.accessories || []) {
      const key = String(accessory.accessory_item_id);
      accessories.set(key, (accessories.get(key) || 0) + line.ordered_quantity * accessory.quantity_per_piece_base);
    }
  }
  const fabricIds = [...fabric.keys()];
  const accessoryMasterIds = [...accessories.keys()];
  const [lots, accessoryMasters] = await Promise.all([
    FabricLot.find({
      fabric_quality_id: { $in: fabricIds },
      lab_status: 'APPROVED',
      bulk_released: true,
      is_deleted: false,
    }).select('_id fabric_quality_id balance_base').lean(),
    FactoryMaster.find({ _id: { $in: accessoryMasterIds }, kind: 'accessory', is_deleted: false }).select('code').lean(),
  ]);
  const stock = new Map();
  const rolls = await FabricRoll.find({
    lot_id: { $in: lots.map((lot) => lot._id) },
    inspection_status: 'APPROVED',
    is_deleted: false,
  }).select('lot_id balance_base').lean();
  const rollBalanceByLot = new Map();
  for (const roll of rolls) {
    const key = String(roll.lot_id);
    rollBalanceByLot.set(key, (rollBalanceByLot.get(key) || 0) + roll.balance_base);
  }
  for (const lot of lots) {
    const key = String(lot.fabric_quality_id);
    const availableInLot = Math.min(lot.balance_base, rollBalanceByLot.get(String(lot._id)) || 0);
    stock.set(key, (stock.get(key) || 0) + availableInLot);
  }
  const accessoryByMasterId = new Map(accessoryMasters.map((master) => [String(master._id), master.code]));
  const accessoryCodes = [...accessoryByMasterId.values()];
  const accessoryRows = await Accessory.find({ item_code: { $in: accessoryCodes }, is_deleted: false }).select('item_code balance_base').lean();
  const accessoryStockByCode = new Map(accessoryRows.map((row) => [row.item_code, row.balance_base]));
  for (const [masterId, code] of accessoryByMasterId) {
    stock.set(masterId, accessoryStockByCode.get(code) || 0);
  }

  const shortfalls = [];
  for (const [itemId, required] of fabric) {
    const available = stock.get(itemId) || 0;
    if (available < required) shortfalls.push({ item_id: itemId, type: 'fabric', required, available, shortfall: required - available });
  }
  for (const [itemId, required] of accessories) {
    const available = stock.get(itemId) || 0;
    if (available < required) shortfalls.push({ item_id: itemId, type: 'accessory', required, available, shortfall: required - available });
  }
  return {
    fabric: Object.fromEntries(fabric),
    accessories: Object.fromEntries(accessories),
    available: Object.fromEntries(stock),
    shortfalls,
  };
};

module.exports = { createBOM, listBOMs, calculateRequirements };
