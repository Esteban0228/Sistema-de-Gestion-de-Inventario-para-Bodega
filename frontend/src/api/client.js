// Cliente HTTP centralizado: consume EXCLUSIVAMENTE la variable pública VITE_API_URL del .env raíz
const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000/api';

let authToken = sessionStorage.getItem('sgib_token') || null;

export function setAuthToken(token) {
  authToken = token;
  if (token) sessionStorage.setItem('sgib_token', token);
  else sessionStorage.removeItem('sgib_token');
}

export function getAuthToken() {
  return authToken;
}

export async function apiRequest(path, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {})
  };
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    headers
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Error HTTP ${res.status}`);
    err.status = res.status;
    err.code = data.code;
    throw err;
  }
  return data;
}

export const api = {
  get: (path) => apiRequest(path, { method: 'GET' }),
  post: (path, body) => apiRequest(path, { method: 'POST', body: JSON.stringify(body) }),
  put: (path, body) => apiRequest(path, { method: 'PUT', body: JSON.stringify(body) }),
  patch: (path, body) => apiRequest(path, { method: 'PATCH', body: JSON.stringify(body) }),
  del: (path) => apiRequest(path, { method: 'DELETE' })
};
