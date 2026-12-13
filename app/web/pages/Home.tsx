import { Link } from 'react-router-dom';
import type { Project } from '../../shared/types.ts';
import { number, useLoad } from '../api.ts';

const STEPS = [
  ['Pick a site', 'Choose a point inside a mangrove zone in the Sundarbans or the Andamans.'],
  ['Measure it', 'Vegetation health is read from recent Sentinel-2 satellite imagery and a model estimates the carbon stored.'],
  ['Regulator review', 'A regulator checks each estimate. Only satellite-measured ones can be approved.'],
  ['On the record', 'Approved credits are issued on a blockchain, where anyone can verify them.'],
];

export default function Home() {
  const { data } = useLoad<Project[]>('/projects');
  const verified = data?.filter((p) => p.verified) ?? [];
  return (
    <main>
      <section className="hero">
        <div>
          <p className="eyebrow">Blue carbon registry</p>
          <h1>Mangroves store carbon.<br />Put it on the record.</h1>
          <p className="lead">Estimate a mangrove site from satellite imagery, have it reviewed, and issue carbon credits anyone can check.</p>
          <div className="actions">
            <Link to="/estimate" className="button">Estimate a site</Link>
            <Link to="/registry" className="button ghost">Browse the registry</Link>
          </div>
        </div>
        <dl className="totals">
          <div><dt>Verified sites</dt><dd>{number(verified.length)}</dd></div>
          <div><dt>Hectares</dt><dd>{number(verified.reduce((a, p) => a + p.areaHectares, 0))}</dd></div>
          <div><dt>tCO₂e credited</dt><dd>{number(verified.reduce((a, p) => a + p.carbonTons, 0))}</dd></div>
        </dl>
      </section>
      <ol className="steps">
        {STEPS.map(([title, text]) => <li key={title}><h3>{title}</h3><p>{text}</p></li>)}
      </ol>
    </main>
  );
}
