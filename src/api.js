const TOKEN_KEY = 'strom_jwt_token';
const USER_KEY = 'strom_user_profile';

export function getStoredUser() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function getToken() {
  try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
}

export function logout() {
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  } catch { /* Storage may be unavailable. */ }
}

function saveSession(authResponse) {
  localStorage.setItem(TOKEN_KEY, authResponse.token);
  localStorage.setItem(
    USER_KEY,
    JSON.stringify({
      userId: authResponse.userId,
      username: authResponse.username,
      displayName: authResponse.displayName,
      email: authResponse.email,
      emailVerified: authResponse.emailVerified === true,
      roles: Array.isArray(authResponse.roles) ? authResponse.roles : ['USER'],
    })
  );
}

const API_BASE = (import.meta.env?.VITE_API_URL || '').replace(/\/$/, '');

export async function request(path, options = {}) {
  const token = getToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };

  const res = await fetch(`${API_BASE}${path}`, { signal: AbortSignal.timeout(65000), ...options, headers });
  if (res.status === 204) return null;

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = new Error(data.error || data.detail || data.message || `HTTP ${res.status}`);
    error.status = res.status;
    error.code = data.code || data.error || data.detail || null;
    throw error;
  }
  return data;
}

export async function login(username, password) {
  const data = await request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
  saveSession(data);
  return data;
}

export async function register(username, password, displayName, email, language) {
  const data = await request('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ username, password, displayName, email, language }),
  });
  return data;
}

export async function verifyEmail(token) {
  return request('/api/auth/verify', {method: 'POST', body: JSON.stringify({token})});
}

export async function resendVerification(username, password) {
  return request('/api/auth/verification/resend', {method: 'POST', body: JSON.stringify({username, password})});
}

export async function attachVerificationEmail(username, password, email, language) {
  return request('/api/auth/email/attach', {method: 'POST', body: JSON.stringify({username, password, email, language})});
}

