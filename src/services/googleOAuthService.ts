const CLIENT_ID_KEY = 'claimai_google_client_id';

export const getGoogleClientId = (): string => {
  try {
    const fromEnv = (import.meta as any).env?.VITE_GOOGLE_CLIENT_ID;
    if (fromEnv) return String(fromEnv).trim();
  } catch { /* ignore */ }
  try { return (localStorage.getItem(CLIENT_ID_KEY) || '').trim(); } catch { return ''; }
};

export const setGoogleClientId = (id: string) => {
  try { localStorage.setItem(CLIENT_ID_KEY, id.trim()); } catch { /* ignore */ }
  tokenCache.clear();
};

export const isGoogleConfigured = (): boolean => !!getGoogleClientId();

const loadGisScript = (): Promise<void> => {
  return new Promise((resolve, reject) => {
    if ((window as any).google?.accounts?.oauth2) { resolve(); return; }
    const existing = document.querySelector('script[data-gis="1"]') as HTMLScriptElement | null;
    if (existing) {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () => reject(new Error('טעינת Google Identity נכשלה')));
      return;
    }
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true; s.defer = true;
    s.dataset.gis = '1';
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('טעינת Google Identity נכשלה'));
    document.head.appendChild(s);
  });
};

interface CachedToken { token: string; expiresAt: number }
const tokenCache = new Map<string, CachedToken>();

const requestToken = (
  clientId: string,
  scope: string,
  prompt: string
): Promise<{ token: string; expiresIn: number }> => {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (fn: () => void) => { if (!settled) { settled = true; fn(); } };
    const tokenClient = (window as any).google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope,
      callback: (resp: any) => {
        if (resp?.access_token) {
          finish(() => resolve({ token: resp.access_token, expiresIn: Number(resp.expires_in) || 3300 }));
        } else {
          finish(() => reject(new Error(resp?.error || 'no access token')));
        }
      },
      error_callback: (err: any) => {
        finish(() => reject(new Error(err?.type || err?.message || 'popup_closed')));
      }
    });
    try { tokenClient.requestAccessToken({ prompt }); }
    catch (e: any) { finish(() => reject(e)); }
  });
};

/**
 * Returns an access token for the given Google scope, reusing a cached one
 * while it is still valid. The first time Google may ask the user to approve
 * the scope — afterwards the call is silent.
 */
export const GOOGLE_NOT_CONNECTED = 'GOOGLE_NOT_CONNECTED';

export const isGoogleNotConnectedError = (err: unknown): boolean =>
  String((err as any)?.message || err).includes(GOOGLE_NOT_CONNECTED);

/**
 * Returns an access token for the given Google scope, reusing a cached one
 * while it is still valid. With `silent` the request never opens a consent
 * popup (used for background loading); it throws GOOGLE_NOT_CONNECTED when
 * the user has not approved the scope yet.
 */
export const getGoogleAccessToken = async (
  scope: string,
  options: { silent?: boolean } = {}
): Promise<string> => {
  const cached = tokenCache.get(scope);
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached.token;

  const clientId = getGoogleClientId();
  if (!clientId) throw new Error('לא הוגדר Google OAuth Client ID');

  await loadGisScript();

  if (options.silent) {
    try {
      const silent = await requestToken(clientId, scope, 'none');
      tokenCache.set(scope, { token: silent.token, expiresAt: Date.now() + silent.expiresIn * 1000 });
      return silent.token;
    } catch {
      throw new Error(GOOGLE_NOT_CONNECTED);
    }
  }

  let result: { token: string; expiresIn: number };
  try {
    result = await requestToken(clientId, scope, '');
  } catch (err: any) {
    const msg = String(err?.message || err);
    if (/interaction_required|consent_required|immediate_failed/i.test(msg)) {
      result = await requestToken(clientId, scope, 'consent');
    } else {
      throw err;
    }
  }

  tokenCache.set(scope, { token: result.token, expiresAt: Date.now() + result.expiresIn * 1000 });
  return result.token;
};
