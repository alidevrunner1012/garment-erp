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

export default factoryApi;
