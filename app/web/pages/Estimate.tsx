import { useState, type FormEvent } from 'react';
import { REGIONS, type Estimate as Result, type Region } from '../../shared/types.ts';
import { api, number } from '../api.ts';
import SiteMap from '../SiteMap.tsx';

const LABELS: Record<string, string> = {
  provenance: 'Data provenance', location: 'Mangrove location', vegetation: 'Vegetation health',
  carbon: 'Carbon density', restoration: 'Restoration potential', scene: 'Image clarity', model: 'Model confidence',
};
const MAXIMA: Record<string, number> = {
  provenance: 15, location: 20, vegetation: 20, carbon: 15, restoration: 15, scene: 10, model: 5,
};

export default function Estimate() {
  const [region, setRegion] = useState<Region>('sundarbans');
  const [siteId, setSiteId] = useState(() => `SITE-${Date.now().toString(36).toUpperCase().slice(-5)}`);
  const [point, setPoint] = useState(REGIONS.sundarbans.presets[0]);
  const [area, setArea] = useState('100');
  const [manual, setManual] = useState('');
  const [result, setResult] = useState<Result>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const move = (lat: number, lon: number) => setPoint({ name: '', lat, lon });
  const switchRegion = (next: Region) => {
    setRegion(next);
    setPoint(REGIONS[next].presets[0]);
    setResult(undefined);
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setResult(undefined);
    try {
      setResult(await api<Result>('/estimates', {
        siteId, region, lat: point.lat, lon: point.lon, areaHectares: Number(area),
        ...(manual !== '' && { manualNdvi: Number(manual) }),
      }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main>
      <h1>Estimate a site</h1>
      <div className="split">
        <section className="card flush">
          <div className="tabs">
            {(Object.keys(REGIONS) as Region[]).map((key) => (
              <button type="button" key={key} aria-pressed={key === region} onClick={() => switchRegion(key)}>
                {REGIONS[key].name}
              </button>
            ))}
          </div>
          <SiteMap region={region} lat={point.lat} lon={point.lon} onPick={move} />
          <p className="hint pad">Click the map to place the site. Dashed boxes are the recorded mangrove zones.
            {REGIONS[region].presets.map((p) => (
              <button type="button" className="chip" key={p.name} onClick={() => setPoint(p)}>{p.name}</button>
            ))}
          </p>
        </section>

        <form className="card" onSubmit={submit}>
          <label>Site ID
            <input value={siteId} onChange={(e) => setSiteId(e.target.value.toUpperCase())}
              pattern="[A-Z0-9\-]{5,30}" title="5-30 characters: A-Z, 0-9 and hyphens" required />
          </label>
          <div className="pair">
            <label>Latitude
              <input type="number" step="any" value={point.lat} onChange={(e) => move(Number(e.target.value), point.lon)} required />
            </label>
            <label>Longitude
              <input type="number" step="any" value={point.lon} onChange={(e) => move(point.lat, Number(e.target.value))} required />
            </label>
          </div>
          <label>Area (hectares)
            <input type="number" min="1" max="50000" step="any" value={area} onChange={(e) => setArea(e.target.value)} required />
          </label>
          <details>
            <summary>Preview with your own NDVI</summary>
            <label>NDVI (-1 to 1)
              <input type="number" min="-1" max="1" step="0.01" value={manual} onChange={(e) => setManual(e.target.value)} />
            </label>
            <p className="hint">Typed values are for trying things out. They can never be approved for credits.</p>
          </details>
          {error && <p className="alert" role="alert">{error}</p>}
          <button disabled={busy}>{busy ? 'Reading satellite imagery…' : 'Estimate carbon'}</button>
        </form>
      </div>

      {result && (
        <section className="card result" aria-live="polite">
          <div className="headline">
            <div>
              <p className="eyebrow">{result.zone}</p>
              <p className="big">{number(result.credits)} <span>tCO₂e</span></p>
              <p className={result.ndviSource === 'REAL' ? 'note' : 'alert'}>
                {result.ndviSource === 'REAL'
                  ? `Sent to the regulator for review as ${result.siteId}.`
                  : 'Preview only: you typed the NDVI, so this cannot be approved.'}
              </p>
            </div>
            <div className="grade"><strong>{result.score.grade}</strong><span>{result.score.total}/100</span></div>
          </div>
          <dl className="facts">
            <div><dt>NDVI ({result.ndviSource === 'REAL' ? 'satellite' : 'typed'})</dt><dd>{result.ndvi.toFixed(2)}</dd></div>
            <div><dt>Carbon density</dt><dd>{number(result.carbonDensity, 1)} tC/ha</dd></div>
            <div><dt>Carbon stock</dt><dd>{number(result.totalCarbon)} tC</dd></div>
            <div><dt>In soil (assumed 72%)</dt><dd>{number(result.totalCarbon * 0.72)} tC</dd></div>
            <div><dt>Cloud cover</dt><dd>{number(result.cloudCover, 1)}%</dd></div>
            <div><dt>Scene</dt><dd className="mono">{result.sceneId}</dd></div>
          </dl>
          <h3>How the score adds up</h3>
          <ul className="bars">
            {Object.entries(result.score.breakdown).map(([key, value]) => (
              <li key={key}>
                <span>{LABELS[key]}</span>
                <meter min={0} max={MAXIMA[key]} value={value} />
                <span>{value}/{MAXIMA[key]}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
