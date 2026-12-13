# Mangrove Carbon Credit Platform

A prototype Monitoring, Reporting and Verification (MRV) system for mangrove "blue carbon".
It estimates a site's carbon stock from Sentinel-2 imagery and location, lets a regulator
approve the estimate, and issues the result as ERC-20 carbon credits (`BCO2`,
1 token = 1 tCO2e). Built for Smart India Hackathon PS-25038.

The web interface calls itself **BlueChain MRV**.

> **Prototype only.** The training targets are formula-derived, not field measurements, the
> mangrove boundaries are rough rectangles, and the security is demo-grade. See
> [Limitations](#limitations-and-known-issues) before relying on any number or deploying it.

## Screenshots

### Home

![Home page with registry totals](docs/images/home.jpg)

### Sign in

![Sign-in form](docs/images/sign_in.jpg)

### Estimate a site

![Map with mangrove zones and the estimate form](docs/images/estimate.jpg)

### Estimate result

![Carbon credits, grade and score breakdown](docs/images/estimate_result.jpg)

### Public registry

![Verified sites in the registry](docs/images/registry.jpg)

### Verify a site

![On-chain record of one site](docs/images/verify.jpg)

### Regulator review

![Estimates waiting for approval and the retire form](docs/images/review.jpg)

## How it works

1. A company user picks a site on the map and submits its ID, coordinates and area.
2. The server rejects points outside the region or the mangrove zones.
3. It finds recent Sentinel-2 L2A scenes through the Earth Search STAC API and computes NDVI.
   Points with NDVI below 0.2 (water or bare ground) are rejected.
4. A random forest predicts carbon density (tC/ha) from `[NDVI, latitude, longitude]`.
5. The estimate is scaled by area, converted to CO2e and given a quality score.
6. A regulator (admin) approves it. The server registers the site on-chain, stores a SHA-256
   hash of the record and mints the credits.
7. Anyone can look sites up in the public registry. The admin can retire (burn) credits.

## Quick start

You need [Node.js](https://nodejs.org) 22 and an internet connection.

```bash
git clone https://github.com/harshkadlak/mangrove-carbon-credits.git
```
```bash
cd mangrove-carbon-credits/app
```
```bash
node scripts/start.mjs
```

This installs dependencies, creates `blockchain/.env` with random passwords, starts a local
chain, deploys the contracts, builds the website and runs it. Press Ctrl+C to stop.

Open <http://127.0.0.1:8000> and sign in:

| Account | Password in `blockchain/.env` | Can do |
|---|---|---|
| `company` | `COMPANY_PASSWORD` | Submit estimates |
| `admin` | `ADMIN_PASSWORD` | Submit, approve and retire |

`blockchain/.env` is never committed. Back it up yourself if you need it elsewhere.

## Project structure

```
app/server/          Express API: satellite reading, model, zones, score, chain
app/web/             React website (Vite, Leaflet)
app/shared/          Types used by both
app/models/          Trained forests as JSON
app/tests/           API and calculation tests
app/scripts/         start.mjs
blockchain/          Solidity contracts, deploy script, Hardhat tests
data/                Training CSVs and mangrove polygons
training/            Python script that trains the models (not needed to run the app)
```

## API

Send the sign-in token as `Authorization: Bearer <token>`.

| Method and path | Who | Purpose |
|---|---|---|
| `GET /api/health` | anyone | Status, and whether the chain is connected |
| `GET /api/zones` | anyone | Mangrove zones (GeoJSON) |
| `POST /api/login` | anyone | Returns a token and role |
| `POST /api/estimates` | company, admin | Run an estimate and queue it |
| `GET /api/estimates` | admin | List submitted estimates |
| `POST /api/estimates/:siteId/approve` | admin | Register on-chain and mint |
| `GET /api/projects` | anyone | All registered sites |
| `POST /api/retire` | admin | Burn credits (`amount`, `reason`) |

Example estimate:

```json
{"siteId": "SUND-001", "region": "sundarbans", "lat": 21.9497, "lon": 89.1833, "areaHectares": 100}
```

- `siteId`: 5 to 30 characters, `A-Z`, `0-9` and `-`
- `areaHectares`: 1 to 50,000
- `region`: `sundarbans` (21.0 to 23.5 N, 87.5 to 90.5 E) or `andaman` (10.5 to 14.0 N, 91.5 to 94.0 E)
- `manualNdvi` (optional, -1 to 1): a preview with a typed value. It can never be approved.

## Calculations

**Satellite data.** Up to 5 scenes from the last 180 days with under 15% cloud are tried.
NDVI = (NIR - Red) / (NIR + Red), from a 3x3 pixel window. If none can be read, there is no estimate.

**Carbon.** Total carbon = density x area. Credits (tCO2e) = total carbon x 3.67, rounded down.
Soil carbon is shown as an assumed 72% of the total.

**Mangrove check.** A point passes if it is within 0.008 degrees (about 800 m) of a polygon
in `data/gmw_2020.geojson`.

**Quality score (0 to 100).**

| Component | Points |
|---|---|
| Data provenance (15 only for field measurements; both regions currently get 3) | 3 |
| Inside a mangrove zone | 20 |
| Vegetation health (full at NDVI 0.9) | 20 |
| Carbon density against the regional mean | 15 |
| Restoration potential (currently fixed at half) | 15 |
| Cloud cover | 10 |
| Model confidence (fixed per region) | 5 |

Grades: AAA >= 88, AA >= 78, A >= 68, BBB >= 58, otherwise BB.

## Smart contracts

- **`CarbonCreditToken`**: ERC-20 `BCO2`. Only the registry can mint. Holders can burn.
- **`BlueCarbonRegistry`**: anyone can register a site; only the contract owner can verify it
  and mint. Each site can be verified once. Limits: 50,000 ha per project and
  5,500 tCO2e per hectare. Retiring requires the holder to approve the registry first.

The server registers projects with its own wallet, so **credits are minted to that wallet,
not to the submitting company**.

## Testnets (Sepolia or Polygon Amoy)

Run the quick start once, then in `blockchain/.env` set `NETWORK` (`sepolia` or `amoy`),
`PRIVATE_KEY` (a funded test wallet, without `0x`) and `SEPOLIA_RPC_URL` or `AMOY_RPC_URL`.

```bash
(cd blockchain && npx hardhat run scripts/deploy.js --network sepolia)
```
```bash
(cd app && npm run build && npm run server)
```

## Models

Random forests with 300 trees, 80/20 split, seed 42.

| Model | Rows | Target formula | Test R² | MAE (tC/ha) | RMSE (tC/ha) |
|---|---|---|---|---|---|
| Sundarbans | 76 | `60 + 20×NDVI + 1.2×FCC` | 0.62 | 6.68 | 7.81 |
| Andaman | 16 | `125 + 80×NDVI + 15×EVI` | 0.69 | 2.31 | 3.59 |

The scores show how well each model reproduces its formula on a very small test set, not how
accurately it measures real carbon.

To retrain (Python 3; this overwrites `app/models/`):

```bash
pip install -r training/requirements.txt
```
```bash
python3 training/train_models.py
```

A retrained Sundarbans model differs slightly from the committed one (up to about 0.5 tC/ha).

## Tests

Run `npm test` and `npm run typecheck` in `app/`, and `npm test` in `blockchain/`.

## Limitations

- Neither model is trained on field-measured carbon.
- The mangrove "boundaries" are six rectangles, not the real Global Mangrove Watch dataset.
- Only the site's centre point is checked, not its whole area.
- Estimates and sign-ins are held in memory and lost on restart.
- Two shared accounts and no rate limiting. Do not deploy it publicly.
- Credits are minted to the server's wallet, not to the submitting company.
- Older commits contain previous demo passwords and an API key; do not reuse them.
