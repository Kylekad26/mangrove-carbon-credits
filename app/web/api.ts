import { useEffect, useState } from 'react';

export type Role = 'company' | 'admin';
export interface Session { token: string; role: Role }

const KEY = 'session';
export const getSession = (): Session | null => JSON.parse(sessionStorage.getItem(KEY) ?? 'null');
export function setSession(session: Session | null) {
  if (session) sessionStorage.setItem(KEY, JSON.stringify(session));
  else sessionStorage.removeItem(KEY);
  window.dispatchEvent(new Event('session'));
}
export function useSession() {
  const [session, set] = useState(getSession);
  useEffect(() => {
    const update = () => set(getSession());
    window.addEventListener('session', update);
    return () => window.removeEventListener('session', update);
  }, []);
  return session;
}

export async function api<T>(path: string, body?: object): Promise<T> {
  const session = getSession();
  const res = await fetch(`/api${path}`, {
    method: body ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(session && { Authorization: `Bearer ${session.token}` }),
    },
    body: body && JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && session) setSession(null);
    throw new Error(data.error ?? 'The server did not respond.');
  }
  return data as T;
}

export function useLoad<T>(path: string) {
  const [state, setState] = useState<{ data?: T; error?: string }>({});
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let live = true;
    api<T>(path).then(
      (data) => live && setState({ data }),
      (error: Error) => live && setState({ error: error.message }),
    );
    return () => { live = false; };
  }, [path, version]);
  return { ...state, reload: () => setVersion((v) => v + 1) };
}

export const number = (value: number, digits = 0) =>
  value.toLocaleString('en-IN', { maximumFractionDigits: digits });
