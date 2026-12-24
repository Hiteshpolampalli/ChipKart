import { QueryClient, useQuery } from '@tanstack/react-query';

// Remember me keeps the session across browser restarts; otherwise it ends with the tab.
const KEY = 'soms.token';
const safe = (fn) => { try { return fn(); } catch { return null; } };
let token = safe(() => localStorage.getItem(KEY) || sessionStorage.getItem(KEY));
export const getToken = () => token;
export function setToken(t, remember) {
  token = t;
  safe(() => { localStorage.removeItem(KEY); sessionStorage.removeItem(KEY); });
  if (t) safe(() => (remember ? localStorage : sessionStorage).setItem(KEY, t));
}

/** Not "Authorization": hosting proxies and previews often use that header themselves and remove ours. */
const sessionHeader = () => (token ? { 'X-Session-Token': token } : {});

export class ApiError extends Error {
  constructor(message, status, field, portal) { super(message); this.status = status; this.field = field; this.portal = portal; }
}
let onSignedOut = () => {};
export const whenSignedOut = (fn) => { onSignedOut = fn; };

export async function api(path, { method = 'GET', body, form, blob } = {}) {
  const headers = sessionHeader();
  if (body) headers['Content-Type'] = 'application/json';
  let res;
  try {
    res = await fetch(`/api${path}`, { method, headers, body: form || (body ? JSON.stringify(body) : undefined) });
  } catch {
    throw new ApiError('Cannot reach the server. Check your connection and try again.', 0);
  }
  if (res.ok) return blob ? res.blob() : res.json();
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && token && !path.startsWith('/auth/login')) onSignedOut();
  throw new ApiError(data.error || 'Something went wrong. Try again.', res.status, data.field, data.portal);
}
export const post = (path, body = {}) => api(path, { method: 'POST', body });
export const patch = (path, body = {}) => api(path, { method: 'PATCH', body });
export const put = (path, body = {}) => api(path, { method: 'PUT', body });
export const del = (path) => api(path, { method: 'DELETE' });

export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 15000, retry: (n, e) => n < 2 && !(e.status >= 400 && e.status < 500), refetchOnWindowFocus: true } },
});
export const refresh = () => queryClient.invalidateQueries();
/** Query keyed by its path, so live "change" events can refresh whatever is on screen. */
export const useApi = (path, opts = {}) => useQuery({ queryKey: [path], queryFn: () => api(path), enabled: !!path, ...opts });
export const useMeta = () => useApi('/meta', { staleTime: 60000 }).data;

/** Server-sent events over fetch, because EventSource cannot send a session header. */
export function listen(onEvent, onState) {
  const ctrl = new AbortController();
  let wait = 1000;
  (async () => {
    while (!ctrl.signal.aborted) {
      try {
        const res = await fetch('/api/stream', { headers: sessionHeader(), signal: ctrl.signal });
        if (res.status === 401) return;
        if (!res.ok) throw new Error('stream');
        onState?.(true);
        wait = 1000;
        const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
        let buf = '';
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += value;
          let i;
          while ((i = buf.indexOf('\n\n')) >= 0) {
            const chunk = buf.slice(0, i);
            buf = buf.slice(i + 2);
            const ev = /^event: (.+)$/m.exec(chunk)?.[1];
            const data = /^data: (.+)$/m.exec(chunk)?.[1];
            if (ev && data) onEvent(ev, JSON.parse(data));
          }
        }
      } catch { /* reconnect below */ }
      if (ctrl.signal.aborted) return;
      onState?.(false);
      await new Promise((r) => setTimeout(r, wait));
      wait = Math.min(wait * 2, 20000);
    }
  })();
  return () => ctrl.abort();
}

export async function download(path, filename) {
  const blob = await api(path, { blob: true });
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
