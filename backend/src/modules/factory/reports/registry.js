const reportRegistry = [
  { id: 'po-pipeline', title: 'PO pipeline', permission: 'factory.dashboard.view', filters: ['status', 'buyer', 'date'], columns: ['po', 'stage', 'quantity'] },
  { id: 'delayed-pos', title: 'Delayed purchase orders', permission: 'factory.dashboard.view', filters: ['delivery_date'], columns: ['po', 'buyer', 'delivery_date'] },
  { id: 'po-pending', title: 'PO pending', permission: 'factory.dashboard.view', filters: ['date', 'buyer', 'article', 'department', 'po'], columns: ['po', 'buyer', 'ordered', 'dispatched', 'balance'] },
  { id: 'fabric-inward', title: 'Fabric inward', permission: 'factory.store.manage', filters: ['date', 'supplier', 'article', 'po'], columns: ['lot', 'roll', 'supplier', 'quantity'] },
  { id: 'lab-status', title: 'Lab pending/pass/fail', permission: 'factory.quality.manage', filters: ['date', 'supplier', 'article', 'po'], columns: ['lot', 'article', 'status'] },
  { id: 'cutting-daily', title: 'Cutting daily', permission: 'factory.cutting.manage', filters: ['date', 'article', 'department', 'po'], columns: ['date', 'po', 'cut_quantity'] },
  { id: 'stitching-daily', title: 'Stitching daily', permission: 'factory.production.manage', filters: ['date', 'department', 'po'], columns: ['date', 'line', 'quantity'] },
  { id: 'contractor-job-work', title: 'Contractor-wise job work', permission: 'factory.jobwork.manage', filters: ['date', 'po', 'contractor'], columns: ['contractor', 'issued', 'ok', 'pending'] },
  { id: 'finishing', title: 'Finishing', permission: 'factory.finishing.manage', filters: ['date', 'po', 'article'], columns: ['po', 'received', 'passed', 'rejected', 'pending'] },
  { id: 'qc-status', title: 'QC pass/fail/rework', permission: 'factory.quality.manage', filters: ['date', 'po', 'article'], columns: ['po', 'pass', 'fail', 'rework'] },
  { id: 'packing', title: 'Packing', permission: 'factory.packing.manage', filters: ['date', 'po', 'article'], columns: ['po', 'cartons', 'quantity'] },
  { id: 'finished-goods-stock', title: 'Finished goods stock', permission: 'factory.packing.manage', filters: ['buyer', 'article', 'po'], columns: ['po', 'article', 'ready', 'packed', 'held'] },
  { id: 'dispatch', title: 'Dispatch', permission: 'factory.dispatch.manage', filters: ['date', 'buyer', 'po'], columns: ['dispatch', 'po', 'buyer', 'quantity'] },
  { id: 'buyer-po-balance', title: 'Buyer-wise balance PO', permission: 'factory.merchandising.manage', filters: ['buyer', 'date', 'po'], columns: ['buyer', 'po', 'ordered', 'dispatched', 'balance'] },
];

module.exports = reportRegistry;
