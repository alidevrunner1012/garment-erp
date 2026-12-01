import axios from 'axios';

const factoryApi = axios.create({
  baseURL: '/api',
  timeout: 15000,
  headers: { 'Content-Type': 'application/json' },
});

const token = localStorage.getItem('factory_erp_token');
if (token) factoryApi.defaults.headers.common.Authorization = `Bearer ${token}`;

factoryApi.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('factory_erp_token');
      delete factoryApi.defaults.headers.common.Authorization;
      window.location.hash = '/factory/login';
    }
    return Promise.reject(error);
  },
);

export const factoryMasterApi = {
  buyers: {
    list: (params) => factoryApi.get('/v1/factory/masters/buyers', { params }).then(({ data }) => data),
    create: (payload) => factoryApi.post('/v1/factory/masters/buyers', payload).then(({ data }) => data.buyer),
    import: (rows, dryRun = true) => factoryApi.post('/v1/factory/masters/buyers/import', { rows, dry_run: dryRun }).then(({ data }) => data),
    update: (id, payload) => factoryApi.patch(`/v1/factory/masters/buyers/${id}`, payload).then(({ data }) => data.buyer),
    archive: (id, expectedVersion) => factoryApi.delete(`/v1/factory/masters/buyers/${id}`, { data: { expected_version: expectedVersion } }),
  },
  articles: {
    list: (params) => factoryApi.get('/v1/factory/masters/articles', { params }).then(({ data }) => data),
    create: (payload) => factoryApi.post('/v1/factory/masters/articles', payload).then(({ data }) => data.article),
    import: (rows, dryRun = true) => factoryApi.post('/v1/factory/masters/articles/import', { rows, dry_run: dryRun }).then(({ data }) => data),
    update: (id, payload) => factoryApi.patch(`/v1/factory/masters/articles/${id}`, payload).then(({ data }) => data.article),
    archive: (id, expectedVersion) => factoryApi.delete(`/v1/factory/masters/articles/${id}`, { data: { expected_version: expectedVersion } }),
  },
  masters: {
    list: (kind, params) => factoryApi.get(`/v1/factory/masters/${kind}`, { params }).then(({ data }) => data),
    get: (kind, id) => factoryApi.get(`/v1/factory/masters/${kind}/${id}`).then(({ data }) => data.master),
    create: (kind, payload) => factoryApi.post(`/v1/factory/masters/${kind}`, payload).then(({ data }) => data.master),
    update: (kind, id, payload) => factoryApi.patch(`/v1/factory/masters/${kind}/${id}`, payload).then(({ data }) => data.master),
    archive: (kind, id, expectedVersion) => factoryApi.delete(`/v1/factory/masters/${kind}/${id}`, { data: { expected_version: expectedVersion } }),
    import: (kind, rows, dryRun = true) => factoryApi.post(`/v1/factory/masters/${kind}/import`, { rows, dry_run: dryRun }).then(({ data }) => data),
  },
  history: (entity, id, params) => factoryApi.get(`/v1/factory/masters/history/${entity}/${id}`, { params }).then(({ data }) => data),
  pos: {
    list: (params) => factoryApi.get('/v1/factory/pos', { params }).then(({ data }) => data),
    get: (id) => factoryApi.get(`/v1/factory/pos/${id}`).then(({ data }) => data.po),
    create: (payload, key) => factoryApi.post('/v1/factory/pos', payload, { headers: { 'Idempotency-Key': key } }).then(({ data }) => data.po),
    confirm: (id) => factoryApi.post(`/v1/factory/pos/${id}/confirm`).then(({ data }) => data.po),
    hold: (id, payload) => factoryApi.post(`/v1/factory/pos/${id}/hold`, payload).then(({ data }) => data.po),
    resume: (id, payload) => factoryApi.post(`/v1/factory/pos/${id}/resume`, payload).then(({ data }) => data.po),
    cancel: (id, payload) => factoryApi.post(`/v1/factory/pos/${id}/cancel`, payload).then(({ data }) => data.po),
    amend: (id, payload, key) => factoryApi.post(`/v1/factory/pos/${id}/amend`, payload, { headers: { 'Idempotency-Key': key } }).then(({ data }) => data.po),
    tracking: (id) => factoryApi.get(`/v1/factory/pos/${id}/tracking`).then(({ data }) => data),
  },
  planning: {
    listBoms: (params) => factoryApi.get('/v1/factory/planning/boms', { params }).then(({ data }) => data),
    boms: (articleId) => factoryApi.get(`/v1/factory/planning/boms/${articleId}`).then(({ data }) => data.boms),
    bomHistory: (bomId, params) => factoryApi.get(`/v1/factory/planning/boms/${bomId}/history`, { params }).then(({ data }) => data),
    createBom: (payload, key) => factoryApi.post('/v1/factory/planning/boms', payload, { headers: { 'Idempotency-Key': key } }).then(({ data }) => data.bom),
    requirements: (poId) => factoryApi.get(`/v1/factory/planning/requirements/${poId}`).then(({ data }) => data),
    buildPlan: (payload) => factoryApi.post('/v1/factory/planning/plan', payload).then(({ data }) => data),
    deadlineWidgets: () => factoryApi.get('/v1/factory/planning/deadline-widgets').then(({ data }) => data),
    funnel: (poId) => factoryApi.get(`/v1/factory/planning/funnel/${poId}`).then(({ data }) => data.funnel),
  },
  materials: {
    references: () => factoryApi.get('/v1/factory/materials/references').then(({ data }) => data),
    lots: (params) => factoryApi.get('/v1/factory/materials/lots', { params }).then(({ data }) => data),
    rolls: (params) => factoryApi.get('/v1/factory/materials/rolls', { params }).then(({ data }) => data),
    accessories: (params) => factoryApi.get('/v1/factory/materials/accessories', { params }).then(({ data }) => data),
    movements: (params) => factoryApi.get('/v1/factory/materials/movements', { params }).then(({ data }) => data),
    accessoryMovements: (params) => factoryApi.get('/v1/factory/materials/accessories/movements', { params }).then(({ data }) => data),
    supplierLedger: (supplierId, params) => factoryApi.get(`/v1/factory/materials/suppliers/${supplierId}/fabric-ledger`, { params }).then(({ data }) => data),
    createInward: (payload, key) => factoryApi.post('/v1/factory/materials/inward', payload, { headers: { 'Idempotency-Key': key } }).then(({ data }) => data),
    inspectRoll: (id, payload) => factoryApi.patch(`/v1/factory/materials/rolls/${id}/inspection`, payload).then(({ data }) => data.roll),
    issueFabric: (payload, key) => factoryApi.post('/v1/factory/materials/cutting/issues', payload, { headers: { 'Idempotency-Key': key } }).then(({ data }) => data),
    createAccessory: (payload) => factoryApi.post('/v1/factory/materials/accessories', payload).then(({ data }) => data.accessory),
    receiveAccessory: (id, payload, key) => factoryApi.post(`/v1/factory/materials/accessories/${id}/inward`, payload, { headers: { 'Idempotency-Key': key } }).then(({ data }) => data),
    issueAccessory: (payload, key) => factoryApi.post('/v1/factory/materials/accessories/issues', payload, { headers: { 'Idempotency-Key': key } }).then(({ data }) => data),
    returnAccessory: (id, payload, key) => factoryApi.post(`/v1/factory/materials/accessories/${id}/returns`, payload, { headers: { 'Idempotency-Key': key } }).then(({ data }) => data),
  },
  laboratory: {
    list: (params) => factoryApi.get('/v1/factory/materials/labs', { params }).then(({ data }) => data),
    get: (id) => factoryApi.get(`/v1/factory/materials/labs/${id}`).then(({ data }) => data.lab),
    requestSample: (lotId, payload, key) => factoryApi.post(`/v1/factory/materials/labs/${lotId}/sample`, payload, { headers: { 'Idempotency-Key': key } }).then(({ data }) => data),
    transition: (id, payload) => factoryApi.post(`/v1/factory/materials/labs/${id}/decision`, payload).then(({ data }) => data.lab),
    release: (lotId, payload) => factoryApi.post(`/v1/factory/materials/lots/${lotId}/release`, payload).then(({ data }) => data.lot),
    uploadReport: (id, file) => {
      const form = new FormData();
      form.append('file', file);
      return factoryApi.post(`/v1/factory/materials/labs/${id}/report-file`, form, { headers: { 'Content-Type': 'multipart/form-data' } }).then(({ data }) => data);
    },
    signedReportUrl: (id) => factoryApi.get(`/v1/factory/materials/files/${id}/signed-url`).then(({ data }) => data),
  },
};

export const factoryCuttingApi = {
  orders: (params) => factoryApi.get('/v1/factory/cutting/orders', { params }).then(({ data }) => data),
  lays: (params) => factoryApi.get('/v1/factory/cutting/lays', { params }).then(({ data }) => data),
  getLay: (id) => factoryApi.get(`/v1/factory/cutting/lays/${id}`).then(({ data }) => data),
  bundles: (params) => factoryApi.get('/v1/factory/cutting/bundles', { params }).then(({ data }) => data),
  getBundle: (id) => factoryApi.get(`/v1/factory/cutting/bundles/${id}`).then(({ data }) => data),
  traceRoll: (id) => factoryApi.get(`/v1/factory/cutting/rolls/${id}/trace`).then(({ data }) => data),
  cut: (payload, key) => factoryApi.post('/v1/factory/cutting/cut', payload, { headers: { 'Idempotency-Key': key } }).then(({ data }) => data),
  rejectBundle: (id, payload, key) => factoryApi.post(`/v1/factory/cutting/bundles/${id}/reject`, payload, { headers: { 'Idempotency-Key': key } }).then(({ data }) => data),
  challanPdf: (id) => factoryApi.get(`/v1/factory/cutting/lays/${id}/challan.pdf`, { responseType: 'blob' }),
  bundleTicket: (id) => factoryApi.get(`/v1/factory/cutting/bundles/${id}/ticket.pdf`, { responseType: 'blob' }),
};

export default factoryApi;
