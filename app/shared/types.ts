export type Region = 'sundarbans' | 'andaman';

export const REGIONS: Record<Region, {
  name: string; center: [number, number]; lat: [number, number]; lon: [number, number];
  presets: { name: string; lat: number; lon: number }[];
}> = {
  sundarbans: {
    name: 'Sundarbans Delta', center: [21.95, 89.0], lat: [21.0, 23.5], lon: [87.5, 90.5],
    presets: [{ name: 'Core zone', lat: 21.9497, lon: 89.1833 }],
  },
  andaman: {
    name: 'Andaman & Nicobar', center: [12.3, 92.8], lat: [10.5, 14.0], lon: [91.5, 94.0],
    presets: [
      { name: 'Baratang', lat: 12.15, lon: 92.8 },
      { name: 'Middle Andaman', lat: 12.8, lon: 92.85 },
    ],
  },
};

export interface CreditScore {
  total: number;
  grade: 'AAA' | 'AA' | 'A' | 'BBB' | 'BB';
  breakdown: Record<string, number>;
}

export interface Estimate {
  siteId: string;
  region: Region;
  lat: number;
  lon: number;
  areaHectares: number;
  zone: string;
  ndvi: number;
  ndviSource: 'REAL' | 'MANUAL';
  sceneId: string;
  cloudCover: number;
  carbonDensity: number;
  totalCarbon: number;
  credits: number;
  score: CreditScore;
  company: string;
  status: 'pending' | 'approved';
  txHash: string | null;
}

export interface Project {
  siteId: string;
  owner: string;
  lat: string;
  lon: string;
  areaHectares: number;
  verified: boolean;
  carbonTons: number;
  creditsMinted: string;
  dataHash: string;
  timestamp: number;
}
