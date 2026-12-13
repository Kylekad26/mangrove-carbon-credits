import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import type { Estimate } from '../../shared/types.ts';
import { api, number, useLoad } from '../api.ts';

export default function Review() {
  const { data, error, reload } = useLoad<Estimate[]>('/estimates');
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');

  async function run(key: string, job: () => Promise<string>) {
    setBusy(key);
    setMessage('');
    try {
      setMessage(await job());
      reload();
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy('');
    }
  }

  const approve = (siteId: string) =>
    run(siteId, async () => {
      await api(`/estimates/${siteId}/approve`, {});
      return `${siteId} approved and credits issued.`;
    });

  const retire = (event: FormEvent) => {
    event.preventDefault();
    run('retire', async () => {
      await api('/retire', { amount: Number(amount), reason });
      setAmount('');
      setReason('');
      return 'Credits retired.';
    });
  };

  return (
    <main>
      <h1>Regulator review</h1>
      {(message || error) && <p className="note" role="status">{message || error}</p>}
      <section className="card flush scroll">
        <table>
          <thead><tr><th>Site</th><th>Zone</th><th>Area</th><th>NDVI</th><th>tCO₂e</th><th>Grade</th><th /></tr></thead>
          <tbody>
            {data?.map((e) => (
              <tr key={e.siteId}>
                <td><strong>{e.siteId}</strong><br /><small>{e.lat}, {e.lon}</small></td>
                <td>{e.zone}</td>
                <td>{number(e.areaHectares, 1)} ha</td>
                <td>{e.ndvi.toFixed(2)}<br /><small>{e.ndviSource === 'REAL' ? 'satellite' : 'typed'}</small></td>
                <td>{number(e.credits)}</td>
                <td>{e.score.grade}</td>
                <td className="right">
                  {e.status === 'approved' ? <Link to={`/verify/${e.siteId}`}>Approved ✓</Link>
                    : e.ndviSource !== 'REAL' ? <small>Preview, cannot approve</small>
                    : <button disabled={busy !== ''} onClick={() => approve(e.siteId)}>
                        {busy === e.siteId ? 'Issuing…' : 'Approve'}
                      </button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {data?.length === 0 && <p className="hint pad">Nothing waiting. Estimates appear here once a company submits them.</p>}
      </section>

      <form className="card inline" onSubmit={retire}>
        <h3>Retire credits</h3>
        <label>Amount (BCO2)
          <input type="number" min="0" step="any" value={amount} onChange={(e) => setAmount(e.target.value)} required />
        </label>
        <label className="grow">Reason
          <input value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} required />
        </label>
        <button disabled={busy !== ''}>{busy === 'retire' ? 'Retiring…' : 'Retire'}</button>
      </form>
    </main>
  );
}
