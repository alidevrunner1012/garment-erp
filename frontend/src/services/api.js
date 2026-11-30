import axios from 'axios';

const api = axios.create({
  baseURL: '/api',
  timeout: 15000,
  headers: { 'Content-Type': 'application/json' },
});

// Attach stored token on init
const token = localStorage.getItem('erp_token');
if (token) api.defaults.headers.common['Authorization'] = `Bearer ${token}`;

// Response interceptor: unwrap errors
api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401) {
      localStorage.removeItem('erp_token');
      delete api.defaults.headers.common['Authorization'];
      window.location.href = '/login';
    }
    const msg = err.response?.data?.message || err.message || 'Request failed';
    const apiError = new Error(msg);
    apiError.status = err.response?.status;
    apiError.code = err.response?.data?.code;
    apiError.lines = err.response?.data?.lines;
    return Promise.reject(apiError);
  }
);

export const publicAPI = {
  getPortals: () => api.get('/public/portals'),
};

// ── Auth ──────────────────────────────────────────────
export const authAPI = {
  login: (d) => api.post('/auth/login', d),
  me: () => api.get('/auth/me'),
  getUsers: () => api.get('/auth/users'),
  createUser: (d) => api.post('/auth/users', d),
  updateUser: (id, d) => api.patch(`/auth/users/${id}`, d),
};

// ── Products ──────────────────────────────────────────
export const productsAPI = {
  getAll: (p) => api.get('/products', { params: p }),
  getOne: (id) => api.get(`/products/${id}`),
  search: (q) => api.get('/products/search', { params: { q } }),
  getMeta: () => api.get('/products/meta'),
  create: (d) => api.post('/products', d),
  update: (id, d) => api.patch(`/products/${id}`, d),
  bulkCreate: (products) => api.post('/products/bulk', { products }),
  getImages: (id) => api.get(`/products/${id}/images`),
  uploadImages: (id, files) => {
    const formData = new FormData();
    files.forEach((file) => formData.append('images', file));
    return api.post(`/products/${id}/images`, formData, { headers: { 'Content-Type': 'multipart/form-data' } });
  },
  bulkUploadImages: (files) => {
    const formData = new FormData();
    files.forEach((file) => formData.append('images', file));
    return api.post('/products/images/bulk', formData, { headers: { 'Content-Type': 'multipart/form-data' } });
  },
  setPrimaryImage: (id, imageId) => api.patch(`/products/${id}/images/${imageId}/primary`),
  deleteImage: (id, imageId) => api.delete(`/products/${id}/images/${imageId}`),
};

export const catalogueAPI = {
  getAll: (params) => api.get('/catalogue', { params }),
};

// ── Variants ──────────────────────────────────────────
export const variantsAPI = {
  getAll: (p) => api.get('/variants', { params: p }),
  getByBarcode: (bc) => api.get(`/variants/barcode/${bc}`),
  create: (d) => api.post('/variants', d),
  update: (id, d) => api.patch(`/variants/${id}`, d),
  adjustStock: (id, stock, reason) => api.patch(`/variants/${id}/stock`, { stock, reason }),
  delete: (id) => api.delete(`/variants/${id}`),
};

// ── Customers ─────────────────────────────────────────
export const customersAPI = {
  getAll: (p) => api.get('/customers', { params: p }),
  getOne: (id) => api.get(`/customers/${id}`),
  getOrders: (id) => api.get(`/customers/${id}/orders`),
  create: (d) => api.post('/customers', d),
  update: (id, d) => api.patch(`/customers/${id}`, d),
};

// ── Orders ────────────────────────────────────────────
export const ordersAPI = {
  getAll: (p) => api.get('/orders', { params: p }),
  getOne: (id) => api.get(`/orders/${id}`),
  getPickerQueue: () => api.get('/orders/picker-queue'),
  place: (d) => api.post('/orders', d),
  cancel: (id) => api.patch(`/orders/${id}/cancel`),
  assignPicker: (id, picker_id) => api.patch(`/orders/${id}/assign-picker`, { picker_id }),
  getVerificationQueue: () => api.get('/orders/verification-queue'),
};

// ── Pick ──────────────────────────────────────────────
export const verificationAPI = {
  scan: (orderId, barcode, scans) => api.post(`/verification/${orderId}`, { barcode, scans }),
  verify: (orderId, scans) => api.post(`/verification/${orderId}`, { scans }),
};

export const stockInAPI = {
  scan: (barcode) => api.post('/stock-in/scan', { barcode }),
  confirm: (items, batchId, reference) => api.post('/stock-in/confirm', { items, batchId, reference }),
  history: (params) => api.get('/stock-in/history', { params }),
};

export const pickAPI = {
  submit: (orderId, picks, shortageReason) => api.post(`/pick/${orderId}`, { picks, shortageReason }),
  history: (p) => api.get('/pick/history', { params: p }),
  orderLogs: (orderId) => api.get(`/pick/order/${orderId}/logs`),
  performance: (p) => api.get('/pick/performance', { params: p }),
};

// ── Shortages ─────────────────────────────────────────
export const shortagesAPI = {
  getAll: (p) => api.get('/shortages', { params: p }),
  getSummary: (p) => api.get('/shortages/summary', { params: p }),
  getStats: () => api.get('/shortages/stats'),
  resolve: (id) => api.patch(`/shortages/${id}/resolve`),
};

// ── Reports ───────────────────────────────────────────
export const reportsAPI = {
  dashboard: () => api.get('/reports/dashboard'),
  dayEnd: (date) => api.get('/reports/day-end', { params: { date } }),
  salesmanPerf: (p) => api.get('/reports/salesman-performance', { params: p }),
  inventorySnapshot: () => api.get('/reports/inventory-snapshot'),
  stockIntegrity: () => api.get('/reports/stock-integrity'),
};

// ── Racks ─────────────────────────────────────────────
export const racksAPI = {
  getAll: (p) => api.get('/racks', { params: p }),
  create: (d) => api.post('/racks', d),
  update: (id, d) => api.patch(`/racks/${id}`, d),
  delete: (id) => api.delete(`/racks/${id}`),
  getVariants: (id) => api.get(`/racks/${id}/variants`),
};

export const reconciliationsAPI = {
  list: (params) => api.get('/reconciliations', { params }),
  create: (data) => api.post('/reconciliations', data),
  get: (id) => api.get(`/reconciliations/${id}`),
  items: (id, params) => api.get(`/reconciliations/${id}/items`, { params }),
  scan: (id, scans) => api.post(`/reconciliations/${id}/scan`, { scans }),
  undo: (id) => api.post(`/reconciliations/${id}/scan/undo`),
  setCount: (id, itemId, qty) => api.patch(`/reconciliations/${id}/items/${itemId}/count`, { qty }),
  pause: (id) => api.post(`/reconciliations/${id}/pause`),
  resume: (id) => api.post(`/reconciliations/${id}/resume`),
  recount: (id, item_ids) => api.post(`/reconciliations/${id}/recount`, { item_ids }),
  submit: (id) => api.post(`/reconciliations/${id}/submit`),
  apply: (id, lines) => api.post(`/reconciliations/${id}/apply`, { lines }),
  cancel: (id) => api.post(`/reconciliations/${id}/cancel`),
  evidence: (id, itemId) => api.get(`/reconciliations/${id}/evidence/${itemId}`),
  comment: (id, text, item_id) => api.post(`/reconciliations/${id}/comments`, { text, item_id }),
  analytics: () => api.get('/reconciliations/analytics'),
  pickerFreeze: () => api.get('/reconciliations/picker-freeze'),
  export: (id) => api.get(`/reconciliations/${id}/export`, { responseType: 'blob' }),
};

export const stockLedgerAPI = {
  list: (params) => api.get('/stock-ledger', { params }),
};

export default api;
