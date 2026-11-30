const reportRegistry = [
  { id: 'po-pipeline', title: 'PO pipeline', permission: 'factory.dashboard.view', filters: ['status', 'buyer', 'date'], columns: ['po', 'stage', 'quantity'] },
  { id: 'delayed-pos', title: 'Delayed purchase orders', permission: 'factory.dashboard.view', filters: ['delivery_date'], columns: ['po', 'buyer', 'delivery_date'] },
];

module.exports = reportRegistry;
