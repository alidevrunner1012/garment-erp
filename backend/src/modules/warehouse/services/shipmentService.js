const mongoose = require('mongoose');
const crypto = require('crypto');
const Shipment = require('../models/Shipment');
const Order = require('../../../models/Order');
const OrderItem = require('../../../models/OrderItem');
const Customer = require('../../../models/Customer');
const Variant = require('../../../models/Variant');
const Product = require('../../../models/Product');
const { recordAudit } = require('../../shared/audit/auditService');

const transitions = {
  PROCESSING: ['PARTIALLY_DISPATCHED', 'DISPATCHED'],
  PARTIALLY_DISPATCHED: ['DISPATCHED'],
  DISPATCHED: ['DELIVERED'],
  DELIVERED: [],
};

const serviceError = (message, statusCode, code) => Object.assign(new Error(message), { statusCode, code });

const localDate = (date = new Date()) => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).format(date);

const createRequestHash = (payload) => {
  const normalized = {
    shipment_no: String(payload.shipment_no).trim(),
    order_id: String(payload.order_id),
    lr_no: String(payload.lr_no).trim(),
    transporter: String(payload.transporter).trim(),
    tracking_url: String(payload.tracking_url || ''),
    cartons: payload.cartons || [],
    lines: [...payload.lines]
      .map((line) => ({ variant_id: String(line.variant_id), qty: Number(line.qty) }))
      .sort((left, right) => left.variant_id.localeCompare(right.variant_id)),
  };
  return crypto.createHash('sha256').update(JSON.stringify(normalized)).digest('hex');
};

const getEligibleOrders = async () => {
  const orderItems = await OrderItem.find({ picked_qty: { $gt: 0 } }).lean();
  if (!orderItems.length) return [];
  const orderIds = [...new Set(orderItems.map((item) => String(item.order_id)))];
  const [orders, shipments] = await Promise.all([
    Order.find({ _id: { $in: orderIds }, status: { $in: ['picked', 'partial', 'verified', 'completed'] } })
      .select('order_number customer_id status')
      .lean(),
    Shipment.find({ order_id: { $in: orderIds } }).select('order_id lines').lean(),
  ]);
  const eligibleOrderIds = new Set(orders.map((order) => String(order._id)));
  const customerIds = [...new Set(orders.map((order) => String(order.customer_id)))];
  const variantIds = [...new Set(orderItems.map((item) => String(item.variant_id)))];
  const [customers, variants] = await Promise.all([
    Customer.find({ _id: { $in: customerIds } }).select('name').lean(),
    Variant.find({ _id: { $in: variantIds } }).select('product_id color size').lean(),
  ]);
  const productIds = [...new Set(variants.map((variant) => String(variant.product_id)))];
  const products = await Product.find({ _id: { $in: productIds } }).select('style_code style_name').lean();
  if (customers.length !== customerIds.length || variants.length !== variantIds.length || products.length !== productIds.length) {
    throw serviceError('Shippable order data is incomplete; resolve missing customer or product records first', 500, 'SHIPMENT_SOURCE_DATA_INCOMPLETE');
  }
  const customersById = new Map(customers.map((customer) => [String(customer._id), customer]));
  const variantsById = new Map(variants.map((variant) => [String(variant._id), variant]));
  const productsById = new Map(products.map((product) => [String(product._id), product]));
  const ordersById = new Map(orders.map((order) => [String(order._id), order]));
  const shipped = new Map();
  for (const shipment of shipments) {
    for (const line of shipment.lines) {
      const key = `${shipment.order_id}:${line.variant_id}`;
      shipped.set(key, (shipped.get(key) || 0) + line.qty);
    }
  }
  const result = new Map();
  for (const item of orderItems) {
    const orderId = String(item.order_id);
    if (!eligibleOrderIds.has(orderId)) continue;
    const order = ordersById.get(orderId);
    const variant = variantsById.get(String(item.variant_id));
    const product = variant && productsById.get(String(variant.product_id));
    if (!order || !variant || !product) continue;
    const availableQty = Math.max(0, item.picked_qty - (shipped.get(`${orderId}:${item.variant_id}`) || 0));
    if (!availableQty) continue;
    if (!result.has(orderId)) {
      const customer = customersById.get(String(order.customer_id));
      result.set(orderId, {
        _id: order._id,
        order_number: order.order_number,
        customer_name: customer.name,
        status: order.status,
        lines: [],
      });
    }
    result.get(orderId).lines.push({
      variant_id: item.variant_id,
      style_code: product.style_code,
      style_name: product.style_name,
      color: variant.color,
      size: variant.size,
      available_qty: availableQty,
    });
  }
  return [...result.values()].sort((left, right) => left.order_number.localeCompare(right.order_number));
};

const getShipments = async () => {
  const shipments = await Shipment.find().sort({ createdAt: -1 }).limit(100).lean();
  if (!shipments.length) return shipments;
  const orderIds = [...new Set(shipments.map((shipment) => String(shipment.order_id)))];
  const orders = await Order.find({ _id: { $in: orderIds } }).select('order_number customer_id status').lean();
  const customerIds = [...new Set(orders.map((order) => String(order.customer_id)))];
  const customers = await Customer.find({ _id: { $in: customerIds } }).select('name').lean();
  const customerById = new Map(customers.map((customer) => [String(customer._id), customer]));
  const orderById = new Map(orders.map((order) => [String(order._id), order]));
  return shipments.map((shipment) => {
    const order = orderById.get(String(shipment.order_id));
    const customer = order && customerById.get(String(order.customer_id));
    return {
      ...shipment,
      order: order ? {
        order_number: order.order_number,
        status: order.status,
        customer_name: customer?.name || null,
      } : null,
    };
  });
};

const createShipment = async ({ payload, actor, idempotencyKey }) => {
  if (!mongoose.isValidObjectId(payload.order_id) || !Array.isArray(payload.lines) || !payload.lines.length) {
    throw serviceError('Shipment order and lines are required', 400, 'VALIDATION_ERROR');
  }
  const requestHash = createRequestHash(payload);
  const session = await mongoose.startSession();
  let shipment;
  let replayed = false;
  try {
    await session.withTransaction(async () => {
      shipment = await Shipment.findOne({ create_idempotency_key: idempotencyKey }).select('+create_request_hash').session(session);
      if (shipment) {
        if (shipment.create_request_hash !== requestHash) {
          throw serviceError('Idempotency key was already used with a different shipment request', 409, 'IDEMPOTENCY_CONFLICT');
        }
        replayed = true;
        return;
      }
      const order = await Order.findById(payload.order_id).session(session);
      if (!order || !['picked', 'partial', 'verified', 'completed'].includes(order.status)) {
        throw serviceError('Order is not ready for shipment', 409, 'ORDER_NOT_READY');
      }
      const orderItems = await OrderItem.find({ order_id: order._id, picked_qty: { $gt: 0 } }).session(session);
      const currentShipments = await Shipment.find({ order_id: order._id }).select('lines').session(session).lean();
      const shipped = new Map();
      for (const existing of currentShipments) {
        for (const line of existing.lines) {
          const key = String(line.variant_id);
          shipped.set(key, (shipped.get(key) || 0) + line.qty);
        }
      }
      const seen = new Set();
      const lines = payload.lines.map((line) => {
        const key = String(line.variant_id);
        if (seen.has(key)) throw serviceError('Duplicate variant in shipment', 400, 'VALIDATION_ERROR');
        seen.add(key);
        const item = orderItems.find((entry) => String(entry.variant_id) === key);
        const availableQty = item ? item.picked_qty - (shipped.get(key) || 0) : 0;
        if (!item || !Number.isSafeInteger(line.qty) || line.qty < 1 || line.qty > availableQty) {
          throw serviceError('Shipment quantity exceeds picked order quantity', 409, 'SHIPMENT_QTY_EXCEEDS_PICKED');
        }
        return { variant_id: item.variant_id, qty: line.qty };
      });
      [shipment] = await Shipment.create([{
        ...payload,
        lines,
        status: 'PROCESSING',
        status_history: [{ status: 'PROCESSING', actor_id: actor._id, idempotency_key: idempotencyKey }],
        create_idempotency_key: idempotencyKey,
        create_request_hash: requestHash,
        created_by: actor._id,
        updated_by: actor._id,
      }], { session });
      await recordAudit({
        actor: actor._id,
        module: 'warehouse',
        action: 'WH_SHIPMENT_CREATED',
        entity: 'WhShipment',
        entityId: shipment._id,
        after: { shipment_no: shipment.shipment_no, order_id: shipment.order_id, status: shipment.status, lines },
        session,
      });
    });
  } catch (error) {
    if (error.code === 11000) {
      const existing = await Shipment.findOne({ create_idempotency_key: idempotencyKey }).select('+create_request_hash');
      if (existing) {
        if (existing.create_request_hash !== requestHash) {
          throw serviceError('Idempotency key was already used with a different shipment request', 409, 'IDEMPOTENCY_CONFLICT');
        }
        return { shipment: existing, replayed: true };
      }
    }
    throw error;
  } finally {
    await session.endSession();
  }
  return { shipment, replayed };
};

const updateShipmentStatus = async ({ shipmentId, status, actor, idempotencyKey }) => {
  const session = await mongoose.startSession();
  let shipment;
  try {
    await session.withTransaction(async () => {
      const prior = await Shipment.findOne({ 'status_history.idempotency_key': idempotencyKey }).session(session);
      if (prior) {
        if (String(prior._id) !== String(shipmentId)) {
          throw serviceError('Idempotency key was already used for another shipment', 409, 'IDEMPOTENCY_CONFLICT');
        }
        const previousTransition = prior.status_history.find((entry) => entry.idempotency_key === idempotencyKey);
        if (previousTransition?.status !== status) {
          throw serviceError('Idempotency key was already used for a different shipment status', 409, 'IDEMPOTENCY_CONFLICT');
        }
        shipment = prior;
        return;
      }
      shipment = await Shipment.findById(shipmentId).session(session);
      if (!shipment) throw serviceError('Shipment not found', 404, 'NOT_FOUND');
      if (!transitions[shipment.status]?.includes(status)) {
        throw serviceError(`Shipment cannot transition from ${shipment.status} to ${status}`, 409, 'INVALID_STATUS_TRANSITION');
      }
      const before = { status: shipment.status };
      shipment.status = status;
      shipment.updated_by = actor._id;
      if (status === 'PARTIALLY_DISPATCHED' || status === 'DISPATCHED') shipment.dispatched_date = localDate();
      if (status === 'DELIVERED') shipment.delivered_date = localDate();
      shipment.status_history.push({ status, actor_id: actor._id, idempotency_key: idempotencyKey });
      await shipment.save({ session });
      await recordAudit({
        actor: actor._id,
        module: 'warehouse',
        action: 'WH_SHIPMENT_STATUS_UPDATED',
        entity: 'WhShipment',
        entityId: shipment._id,
        before,
        after: { status: shipment.status },
        session,
      });
    });
  } finally {
    await session.endSession();
  }
  return shipment;
};

module.exports = { createShipment, getEligibleOrders, getShipments, updateShipmentStatus };
