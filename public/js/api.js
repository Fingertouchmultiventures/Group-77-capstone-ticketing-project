// Talking to the server. Every call goes through api(), which adds the
// sign-in token and turns error replies into ApiError objects.
const KEY = 'g77.session';

export class ApiError extends Error {
  constructor(status, body) {
    super((body && body.error && body.error.message) || 'Something went wrong.');
    this.status = status;
    this.code = (body && body.error && body.error.code) || 'ERROR';
    this.details = body && body.error && body.error.details;
  }
}

export function getSession() {
  try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; }
}
export function setSession(session) {
  try { localStorage.setItem(KEY, JSON.stringify(session)); } catch { /* private mode: stay signed in for this page only */ }
}
export function clearSession() {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
}

export async function api(method, path, body) {
  const session = getSession();
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (session && session.token) headers.Authorization = `Bearer ${session.token}`;
  let res;
  try {
    res = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError(0, { error: { code: 'OFFLINE', message: 'Cannot reach the server. Check your connection.' } });
  }
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
  if (!res.ok) {
    if (res.status === 401 && session) clearSession(); // token expired
    throw new ApiError(res.status, data);
  }
  return data;
}

// Send people without the right account to the sign-in page, then back here.
export function requireRole(roles) {
  const session = getSession();
  if (!session || !roles.includes(session.user.role)) {
    const next = encodeURIComponent(location.pathname + location.search);
    location.replace(`/login.html?next=${next}`);
    return null;
  }
  return session.user;
}
