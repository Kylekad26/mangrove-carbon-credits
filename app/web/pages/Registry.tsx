import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { Project } from '../../shared/types.ts';
import { number, useLoad } from '../api.ts';

export default function Registry() {
  const { data, error } = useLoad<Project[]>('/projects');
  const [search, setSearch] = useState('');
  const shown = data?.filter((p) => p.siteId.includes(search.toUpperCase()));
  return (
    <main>
      <h1>Public registry</h1>
      <input className="search" placeholder="Search by Site ID" aria-label="Search by Site ID"
        value={search} onChange={(e) => setSearch(e.target.value)} />
      {error && <p className="alert" role="alert">{error}</p>}
      <div className="grid">
        {shown?.map((p) => (
          <Link to={`/verify/${p.siteId}`} className="card project" key={p.siteId}>
            <span className={p.verified ? 'badge ok' : 'badge'}>{p.verified ? 'Verified' : 'Pending'}</span>
            <h3>{p.siteId}</h3>
            <p>{p.lat}, {p.lon}</p>
            <p>{number(p.areaHectares)} ha · <strong>{number(p.carbonTons)} tCO₂e</strong></p>
          </Link>
        ))}
      </div>
      {shown?.length === 0 && <p className="hint">No sites on the registry yet.</p>}
    </main>
  );
}
