const BuyerPO = require('../models/BuyerPO');
const StageBalance = require('../models/StageBalance');

const MS_PER_DAY = 86400000;

/**
 * Back-schedules the PO milestones from delivery date using a lead-time template.
 */
const buildPlan = ({ deliveryDate, leadDays = {} }) => {
  const delivery = new Date(`${deliveryDate}T00:00:00.000Z`);
  if (Number.isNaN(delivery.getTime())) throw new TypeError('Invalid delivery date');
  const defaults = {
    fabric_in: 35,
    lab_approval: 28,
    cutting: 14,
    stitching: 10,
    finishing: 7,
    packing: 4,
    dispatch: 0,
  };
  const template = { ...defaults, ...leadDays };
  return Object.fromEntries(Object.entries(template).map(([milestone, leadTime]) => [
    milestone,
    new Date(delivery.getTime() - Number(leadTime) * MS_PER_DAY).toISOString().slice(0, 10),
  ]));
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

module.exports = { buildPlan, getUpcomingAndDelayed, getStageFunnel };
