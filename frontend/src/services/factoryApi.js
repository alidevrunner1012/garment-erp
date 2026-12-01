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
};

export default factoryApi;
