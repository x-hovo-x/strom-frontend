const TOKEN_KEY = 'strom_jwt_token';
const USER_KEY = 'strom_user_profile';
const PROGRESS_CACHE_KEY = 'strom_progress_cache';

export function getStoredUser() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function logout() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

function saveSession(authResponse) {
  localStorage.setItem(TOKEN_KEY, authResponse.token);
  localStorage.setItem(
    USER_KEY,
    JSON.stringify({
      userId: authResponse.userId,
      username: authResponse.username,
      displayName: authResponse.displayName,
    })
  );
}

const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

async function request(path, options = {}) {
  const token = getToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  // ... keep the rest of request() unchanged
  if (res.status === 204) return null;

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Ошибка сервера (${res.status})`);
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

export async function register(username, password, displayName) {
  const data = await request('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ username, password, displayName }),
  });
  saveSession(data);
  return data;
}

export function getCachedProgress() {
  try {
    const raw = localStorage.getItem(PROGRESS_CACHE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function setCachedProgress(list) {
  localStorage.setItem(PROGRESS_CACHE_KEY, JSON.stringify(list));
}

export async function syncAndLoadProgress() {
  const local = getCachedProgress();
  if (!getToken()) return { list: local, online: false };

  try {
    let serverList;
    if (local.length > 0) {
      serverList = await request('/api/progress/sync', {
        method: 'POST',
        body: JSON.stringify(
          local.map((p) => ({
            levelId: p.levelId,
            completed: p.completed,
            stars: p.stars,
            bestTimeSec: p.bestTimeSec || null,
          }))
        ),
      });
    } else {
      serverList = await request('/api/progress');
    }
    setCachedProgress(serverList);
    return { list: serverList, online: true };
  } catch {
    return { list: local, online: false };
  }
}

export async function saveLevelResult(levelId, stars, timeSec) {
  const cached = getCachedProgress();
  const idx = cached.findIndex((p) => p.levelId === levelId);
  const merged = {
    levelId,
    completed: true,
    stars: Math.max(stars, idx >= 0 ? cached[idx].stars : 0),
    bestTimeSec:
      idx >= 0 && cached[idx].bestTimeSec
        ? Math.min(cached[idx].bestTimeSec, timeSec)
        : timeSec,
  };
  if (idx >= 0) cached[idx] = merged;
  else cached.push(merged);
  setCachedProgress(cached);

  if (!getToken()) return { list: cached, online: false };

  try {
    await request(`/api/progress/${levelId}`, {
      method: 'POST',
      body: JSON.stringify({ completed: true, stars, timeSec }),
    });
    const fresh = await request('/api/progress');
    setCachedProgress(fresh);
    return { list: fresh, online: true };
  } catch {
    return { list: cached, online: false };
  }
}

export async function listSandboxBoards() {
  return request('/api/sandbox');
}

export async function saveSandboxBoard({ id, title, modules, wires }) {
  return request('/api/sandbox', {
    method: 'POST',
    body: JSON.stringify({ id: id || null, title, modules, wires }),
  });
}

export async function deleteSandboxBoard(id) {
  return request(`/api/sandbox/${id}`, { method: 'DELETE' });
}

