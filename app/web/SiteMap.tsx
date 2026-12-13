import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'react';
import { REGIONS, type Region } from '../shared/types.ts';
import { useLoad } from './api.ts';

interface Props {
  region: Region;
  lat: number;
  lon: number;
  onPick?: (lat: number, lon: number) => void;
}

export default function SiteMap({ region, lat, lon, onPick }: Props) {
  const element = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map>(null);
  const pin = useRef<L.CircleMarker>(null);
  const pick = useRef(onPick);
  pick.current = onPick;
  const zones = useLoad<any>('/zones');

  useEffect(() => {
    const instance = L.map(element.current!).setView([lat, lon], 9);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors', maxZoom: 18,
    }).addTo(instance);
    instance.on('click', (e) => pick.current?.(+e.latlng.lat.toFixed(4), +e.latlng.lng.toFixed(4)));
    pin.current = L.circleMarker([lat, lon], {
      radius: 9, color: '#fff', weight: 3, fillColor: '#e2703a', fillOpacity: 1,
    }).addTo(instance);
    map.current = instance;
    return () => { instance.remove(); };
  }, []);

  useEffect(() => {
    if (!zones.data || !map.current) return;
    const layer = L.geoJSON(zones.data, {
      style: { color: '#0f7a5f', weight: 1.5, fillOpacity: 0.12, dashArray: '4 4' },
      interactive: false,
    }).addTo(map.current);
    pin.current?.bringToFront();
    return () => { layer.remove(); };
  }, [zones.data]);

  useEffect(() => { map.current?.setView(REGIONS[region].center, 9); }, [region]);
  useEffect(() => {
    pin.current?.setLatLng([lat, lon]);
    if (map.current && !map.current.getBounds().contains([lat, lon])) map.current.panTo([lat, lon]);
  }, [lat, lon]);

  return <div ref={element} className="map" role="application" aria-label="Map for choosing a site" />;
}
