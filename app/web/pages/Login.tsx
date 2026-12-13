import { useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api, setSession, type Session } from '../api.ts';

export default function Login() {
  const navigate = useNavigate();
  const from = useLocation().state?.from;
  const [username, setUsername] = useState('company');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();
    try {
      const session = await api<Session>('/login', { username, password });
      setSession(session);
      navigate(from ?? (session.role === 'admin' ? '/review' : '/estimate'));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <main className="narrow">
      <form className="card" onSubmit={submit}>
        <h1>Sign in</h1>
        <label>Account
          <select value={username} onChange={(e) => setUsername(e.target.value)}>
            <option value="company">Company (submits estimates)</option>
            <option value="admin">Regulator (approves them)</option>
          </select>
        </label>
        <label>Password
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoFocus />
        </label>
        {error && <p className="alert" role="alert">{error}</p>}
        <button>Sign in</button>
        <p className="hint">Passwords are created on first start, in <code>blockchain/.env</code>.</p>
      </form>
    </main>
  );
}
