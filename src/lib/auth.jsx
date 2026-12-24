import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, getToken, listen, post, queryClient, refresh, setToken, whenSignedOut } from './api.js';
import { showSplash } from './splash.js';
import { useUi } from '../components/ui.jsx';

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);
export const useCan = () => {
  const { user } = useAuth();
  return (p) => user.role === 'admin' || (user.role === 'employee' && !!user.permissions[p]);
};

function applyTheme(prefs = {}) {
  const dark = prefs.theme === 'espresso' || (prefs.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'espresso' : 'beige';
  document.documentElement.dataset.density = prefs.density || 'comfortable';
}

export function AuthProvider({ children }) {
  const { toast } = useUi();
  const [user, setUser] = useState(undefined);
  const [live, setLive] = useState(false);
  const [ended, setEnded] = useState(false);

  const signedOut = useCallback(() => {
    setToken(null);
    queryClient.clear();
    setUser(null);
  }, []);
  useEffect(() => {
    whenSignedOut(() => { signedOut(); setEnded(true); });
    if (!getToken()) return setUser(null);
    api('/auth/me').then(setUser).catch((e) => (e.status === 401 ? signedOut() : setUser(null)));
  }, [signedOut]);

  useEffect(() => applyTheme(user?.prefs), [user?.prefs]);
  useEffect(() => {
    if (user?.prefs?.theme !== 'system') return;
    const m = matchMedia('(prefers-color-scheme: dark)');
    const on = () => applyTheme(user.prefs);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, [user?.prefs]);

  const id = user?.id;
  useEffect(() => {
    if (!id) return;
    let timer;
    const stop = listen((event, data) => {
      if (event === 'notification') toast(data.title, 'ok', data.link ? { to: data.link, label: 'Open' } : undefined);
      if (event === 'notification' || event === 'change') { clearTimeout(timer); timer = setTimeout(refresh, 150); }
    }, setLive);
    return () => { clearTimeout(timer); stop(); setLive(false); };
  }, [id, toast]);

  /** Checks that the new session is accepted before leaving the form, so a failure is shown instead of bouncing back. */
  const begin = async (r, remember, splash) => {
    queryClient.clear();
    setToken(r.token, remember);
    try {
      const me = await api('/auth/me');
      try { localStorage.setItem('soms.portal', me.role === 'customer' ? 'customer' : 'staff'); } catch { /* private mode */ }
      if (splash) showSplash();
      setUser(me);
      setEnded(false);
    } catch (e) {
      signedOut();
      setEnded(false);
      throw e.status === 401 ? new Error('The server did not receive your session, so you are not signed in. Open ChipKart in its own browser tab and try again.') : e;
    }
  };
  const value = {
    user, live, ended, setUser,
    login: async (v) => begin(await post('/auth/login', v), v.remember, true),
    register: async (v) => begin(await post('/auth/register', v), false),
    logout: () => showSplash((async () => {
      // This device forgets the session after 4 seconds even if the server does not answer.
      await Promise.race([post('/auth/logout').catch(() => {}), new Promise((done) => setTimeout(done, 4000))]);
      signedOut();
      setEnded(false);
    })()),
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
