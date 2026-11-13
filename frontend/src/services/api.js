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
    return Promise.reject(new Error(msg));
  }
);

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
};

// ── Variants ──────────────────────────────────────────
export const variantsAPI = {
  getAll: (p) => api.get('/variants', { params: p }),
  getByBarcode: (bc) => api.get(`/variants/barcode/${bc}`),
  create: (d) => api.post('/variants', d),
  update: (id, d) => api.patch(`/variants/${id}`, d),
  adjustStock: (id, stock) => api.patch(`/variants/${id}/stock`, { stock }),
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
};

// ── Racks ─────────────────────────────────────────────
export const racksAPI = {
  getAll: (p) => api.get('/racks', { params: p }),
  create: (d) => api.post('/racks', d),
  update: (id, d) => api.patch(`/racks/${id}`, d),
  delete: (id) => api.delete(`/racks/${id}`),
  getVariants: (id) => api.get(`/racks/${id}/variants`),
};

export default api;
