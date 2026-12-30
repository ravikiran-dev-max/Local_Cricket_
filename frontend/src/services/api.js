import axios from 'axios';

const rawApiBase = String(import.meta.env.VITE_API_URL || '/api').trim().replace(/\/+$/, '');
export const API_BASE = rawApiBase || '/api';

export const ASSET_ORIGIN = /^https?:\/\//i.test(API_BASE)
  ? API_BASE.replace(/\/api$/i, '')
  : '';

export const SOCKET_ORIGIN =
  String(import.meta.env.VITE_SOCKET_URL || '').trim().replace(/\/+$/, '') ||
  ASSET_ORIGIN ||
  (typeof window !== 'undefined' ? window.location.origin : '');

export function resolveAssetUrl(pathOrUrl) {
  if (!pathOrUrl) return '';
  const raw = String(pathOrUrl).trim();
  if (/^(https?:|data:|blob:)/i.test(raw)) return raw;
  const normalizedPath = raw.startsWith('/') ? raw : `/${raw}`;
  return ASSET_ORIGIN ? `${ASSET_ORIGIN}${normalizedPath}` : normalizedPath;
}

const api = axios.create({
  baseURL: API_BASE,
  withCredentials: true
});

function getCookie(name) {
  const match = document.cookie.match(new RegExp(`(^| )${name}=([^;]+)`));
  return match ? decodeURIComponent(match[2]) : '';
}

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('lc_auth_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  const csrf = getCookie('lc_csrf') || localStorage.getItem('lc_csrf_token') || '';
  if (csrf && ['post', 'put', 'patch', 'delete'].includes((config.method || '').toLowerCase())) {
    config.headers['X-CSRF-Token'] = csrf;
  }
  return config;
});

api.interceptors.response.use(
  (response) => {
    if (response?.data?.csrfToken) {
      try {
        localStorage.setItem('lc_csrf_token', response.data.csrfToken);
      } catch {
        // ignore storage errors
      }
    }
    return response;
  },
  (error) => {
    const message = error.response?.data?.message || error.message || 'Request failed';
    return Promise.reject(Object.assign(new Error(message), { response: error.response }));
  }
);

export default api;
