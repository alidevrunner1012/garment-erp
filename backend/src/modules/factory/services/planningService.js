const BuyerPO = require('../models/BuyerPO');
const StageBalance = require('../models/StageBalance');
const mongoose = require('mongoose');
const { recordAudit } = require('../../shared/audit/auditService');

const MS_PER_DAY = 86400000;
const DEFAULT_LEAD_DAYS = {
  fabric_in: 35,
  lab_approval: 28,
  cutting: 14,
  stitching: 10,
  finishing: 7,
  packing: 4,
  dispatch: 0,
};

/**
 * Back-schedules the PO milestones from delivery date using a lead-time template.
 */
const buildPlan = ({ deliveryDate, leadDays = {} }) => {
  const delivery = new Date(`${deliveryDate}T00:00:00.000Z`);
  if (Number.isNaN(delivery.getTime())) throw new TypeError('Invalid delivery date');
  const template = { ...DEFAULT_LEAD_DAYS, ...leadDays };
  for (const [milestone, leadTime] of Object.entries(template)) {
    if (!Object.hasOwn(DEFAULT_LEAD_DAYS, milestone) || !Number.isInteger(Number(leadTime)) || Number(leadTime) < 0 || Number(leadTime) > 365) {
      throw Object.assign(new Error(`Invalid lead time for ${milestone}`), { statusCode: 400, code: 'VALIDATION_ERROR' });
    }
  }
  return Object.fromEntries(Object.entries(template).map(([milestone, leadTime]) => [
    milestone,
    new Date(delivery.getTime() - Number(leadTime) * MS_PER_DAY).toISOString().slice(0, 10),
  ]));
};

const savePOPlan = async ({ poId, leadDays, actorId }) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const po = await BuyerPO.findById(poId).session(session);
    if (!po) throw Object.assign(new Error('PO not found'), { statusCode: 404, code: 'NOT_FOUND' });
    const before = po.toObject();
    po.planned_milestones = buildPlan({ deliveryDate: po.delivery_date, leadDays });
    po.updated_by = actorId;
    await po.save({ session });
    await recordAudit({
      actor: actorId,
      module: 'factory',
      action: 'PO_PLAN_SAVED',
      entity: 'FacBuyerPO',
      entityId: po._id,
      before,
      after: po.toObject(),
      session,
    });
    await session.commitTransaction();
    return po;
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally {
    await session.endSession();
  }
};

const getUpcomingAndDelayed = async () => {
  const today = new Date().toISOString().slice(0, 10);
  const pos = await BuyerPO.find({
    status: { $nin: ['CANCELLED', 'CLOSED', 'COMPLETED'] },
  }).lean();
  const delayed = pos.filter((po) => po.delivery_date < today);
  const upcoming = pos.filter((po) => po.delivery_date >= today).sort((a, b) => a.delivery_date.localeCompare(b.delivery_date)).slice(0, 20);
  return { delayed, upcoming };
};

const getStageFunnel = async (poId) => {
  const stages = await StageBalance.find({ po_id: poId }).lean();
  const totals = stages.reduce((sum, stage) => {
    for (const key of ['ordered', 'cut_ok', 'stitch_ok', 'finish_pass', 'qc_pass', 'packed', 'dispatched']) {
      sum[key] = (sum[key] || 0) + (stage[key] || 0);
    }
    return sum;
  }, {});
  return totals;
};

module.exports = { buildPlan, getUpcomingAndDelayed, getStageFunnel, savePOPlan };
