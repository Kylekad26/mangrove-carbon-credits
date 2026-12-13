import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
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

export function Verify() {
  const { siteId } = useParams();
  const { data, error } = useLoad<Project[]>('/projects');
  const project = data?.find((p) => p.siteId === siteId);

  if (error) return <main className="narrow"><p className="alert">{error}</p></main>;
  if (!data) return <main className="narrow"><p>Reading the blockchain…</p></main>;
  if (!project) {
    return <main className="narrow"><h1>Not found</h1><p>No site called {siteId} is on the registry.</p><Link to="/registry">Back to the registry</Link></main>;
  }
  return (
    <main className="narrow">
      <article className="card certificate">
        <span className={project.verified ? 'badge ok' : 'badge'}>{project.verified ? 'Verified on-chain' : 'Not yet verified'}</span>
        <h1>{project.siteId}</h1>
        <p className="big">{number(project.carbonTons)} <span>tCO₂e</span></p>
        <dl className="facts">
          <div><dt>Location</dt><dd>{project.lat}, {project.lon}</dd></div>
          <div><dt>Area</dt><dd>{number(project.areaHectares)} ha</dd></div>
          <div><dt>Recorded</dt><dd>{new Date(project.timestamp * 1000).toLocaleString('en-IN')}</dd></div>
          <div className="wide"><dt>Owner wallet</dt><dd className="mono">{project.owner}</dd></div>
          <div className="wide"><dt>Record hash</dt><dd className="mono">{project.dataHash}</dd></div>
        </dl>
      </article>
    </main>
  );
}
