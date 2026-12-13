# Mangrove Carbon Credit Platform

A prototype Monitoring, Reporting and Verification (MRV) system for mangrove "blue carbon".
It estimates a site's carbon stock from Sentinel-2 imagery and location, lets a regulator
approve the estimate, and issues the result as ERC-20 carbon credits (`BCO2`,
1 token = 1 tCO2e). Built for Smart India Hackathon PS-25038.

The web interface calls itself **BlueChain MRV**.

> **Prototype only.** The training targets are formula-derived, not field measurements, the
> mangrove boundaries are rough rectangles, and the security is demo-grade. See
> [Limitations](#limitations-and-known-issues) before relying on any number or deploying it.

## Node version (`app/`)

The app has been rebuilt in TypeScript: an Express API and a React website. It needs Node.js 22 and no Python.

```bash
cd app
node scripts/start.mjs
```

Open http://127.0.0.1:8000 and sign in as `company` or `admin`. Passwords are generated in `blockchain/.env`.

- `npm test` checks the API rules, and that predictions, mangrove zones and scores match the Python version.
- `npm run typecheck` checks the types.

Differences from the Python version:

- If satellite imagery cannot be read, there is no estimate. No simulated NDVI.
- No private keys are accepted over HTTP; only the admin can retire the server wallet's credits.
- The unused `/api/verify-and-mint` route is gone.
- Sign-ins expire after 8 hours. Estimates and sessions are still lost on restart.

Everything below describes the original Python app, which is still in this branch.

## How it works

1. A company user picks a site on a map and submits its ID, coordinates and area.
2. The backend rejects coordinates outside the region bounds or mangrove zones.
3. It finds recent Sentinel-2 L2A scenes through the Earth Search STAC API and computes NDVI.
   Points with NDVI below 0.2 (water or bare ground) are rejected.
4. A Random Forest model predicts carbon density (tC/ha) from `[NDVI, latitude, longitude]`.
5. The estimate is scaled by area, converted to CO2e and given a quality score.
6. A regulator (admin) approves it. Only estimates with satellite-measured NDVI can be approved. The backend registers the project on-chain, stores a
   SHA-256 hash of the record and mints the credits.
7. Credits can be retired (burned), and projects can be looked up at `/verify/{site_id}`.

## Tech stack

| Layer | Tools |
|---|---|
| Backend | Python, FastAPI, web3.py |
| Machine learning | scikit-learn, NumPy, pandas, joblib |
| Geospatial | pystac-client, rasterio, pyproj, Shapely |
| Contracts | Solidity 0.8.20, OpenZeppelin 5, Hardhat |
| Frontend | Static HTML, Tailwind (CDN), Leaflet |

## Project structure

```
start.py                  One-command install and run
setup_env.py              Creates blockchain/.env with random secrets
backend/app.py            API, page serving and chain transactions
src/live_satellite.py     Sentinel-2 search and NDVI extraction
src/gmw_validator.py      Mangrove zone check
src/credit_scorer.py      Credit quality score
src/train_model.py        Trains the regional models
frontend/                 index (company), admin (regulator), login, verify
blockchain/contracts/     BlueCarbonRegistry.sol, CarbonCreditToken.sol
blockchain/scripts/       deploy.js, migrate_json.py (one-off, has hardcoded paths)
blockchain/test/          Hardhat tests (`npm test`)
data/                     Training CSVs and mangrove polygons
model*.pkl                Trained models (model.pkl = model_sundarbans.pkl)
contracts_config.json     Deployed addresses, written by deploy.js
test_api*.py              API checks
```

## Quick start

You need Python 3 (tested on 3.14) and an internet connection. For approval, retiring and
verification you also need [Node.js](https://nodejs.org) (with npm).

```bash
git clone https://github.com/Kylekad26/mangrove-carbon-credits.git
```
```bash
cd mangrove-carbon-credits
```
```bash
python3 start.py
```

`start.py` creates a virtual environment, installs dependencies, creates `blockchain/.env`,
starts a local chain, deploys the contracts and runs the app. Press Ctrl+C to stop.
Without Node.js it runs the app with the blockchain features disabled.

Open <http://127.0.0.1:8000/login>.

| Role | Username | Password (in `blockchain/.env`) | Page |
|---|---|---|---|
| Company | `company` | `COMPANY_PASSWORD` | `/` |
| Regulator | `admin` | `ADMIN_PASSWORD` | `/admin` |

`blockchain/.env` is never committed. **Back it up yourself**, for example in a password manager.
To copy your setup to another computer, copy that file across.

## Blockchain setup

### Local chain (manual)

`start.py` does this for you. To run it by hand, use one terminal for the chain:

```bash
cd blockchain && npm install && npx hardhat node
```

and another, from the repository root, to deploy:

```bash
(cd blockchain && npx hardhat run scripts/deploy.js --network localhost)
```

Then start the backend. Deploying also rewrites `contracts_config.json`.
`npm run deploy:local` uses a temporary chain and does not work with the backend.

### Testnets (Sepolia or Polygon Amoy)

Run `python3 setup_env.py`, then in `blockchain/.env` set `PRIVATE_KEY` (a funded test wallet,
without `0x`) and the RPC URL, then:

```bash
cd blockchain && npx hardhat run scripts/deploy.js --network sepolia
```

Start the backend with `NETWORK=sepolia` (or `amoy`).

`contracts_config.json` lists earlier addresses for reference. The backend does not read it:
it needs `blockchain/deployed_contracts.json` (addresses and ABIs), which is not committed.

### Environment variables

Read from `blockchain/.env`.

| Variable | Used by | Purpose |
|---|---|---|
| `NETWORK` | backend | `local` (default), `sepolia` or `amoy` |
| `RPC_URL` | backend | Local chain RPC, default `http://127.0.0.1:8545` |
| `SEPOLIA_RPC_URL`, `AMOY_RPC_URL` | both | Testnet RPC endpoints |
| `PRIVATE_KEY` | both | Contract owner wallet. On `local` only, defaults to Hardhat's public test key |
| `ORACLE_PRIVATE_KEY` | backend | Used if `PRIVATE_KEY` is unset |
| `MINT_API_KEY` | backend | Key for the legacy mint endpoint. Disabled if unset |
| `COMPANY_PASSWORD`, `ADMIN_PASSWORD` | backend | Login passwords. A user without one cannot log in |
| `ETHERSCAN_API_KEY`, `POLYGONSCAN_API_KEY` | Hardhat | Contract verification |
| `REPORT_GAS` | Hardhat | `true` enables the gas report |

## API

Interactive docs are at `/docs`. Send the login token as `Authorization: Bearer <token>`.

| Method and path | Auth | Purpose |
|---|---|---|
| `GET /api/health` | none | Service status, network, contract addresses |
| `POST /api/login` | none | Returns a session token and role |
| `POST /api/estimate` | optional | Run an estimate and queue it for approval |
| `GET /api/estimate/status/{site_id}` | none | Approval status |
| `GET /api/pending-validations` | admin | List submitted estimates |
| `POST /api/approve/{site_id}` | admin | Register on-chain and mint credits |
| `POST /api/retire` | login (admin to use the server wallet) | Burn credits (`amount`, `reason`, optional `user_private_key`) |
| `GET /api/registry/projects` | none | All registered projects |
| `GET /verify/{project_id}` | none | Verification page |
| `POST /api/verify-and-mint` | `X-Api-Key` | Deprecated |

Example estimate body:

```json
{"site_id": "SUND-LIVE-001", "latitude": 21.9497, "longitude": 89.1833,
 "area_hectares": 100, "region": "sundarbans"}
```

- `site_id`: 5 to 30 characters, `A-Z`, `0-9` and `-`
- `area_hectares`: above 0, at most 50,000
- `region`: `sundarbans` (default) or `andaman`
- `manual_ndvi` (optional, -1 to 1): replaces the satellite NDVI, for previews only

| Region | Latitude | Longitude |
|---|---|---|
| Sundarbans Delta | 21.0 to 23.5 | 87.5 to 90.5 |
| Andaman & Nicobar | 10.5 to 14.0 | 91.5 to 94.0 |

Pending estimates and login sessions are held in memory and are lost on restart.

## Calculations

**Satellite data.** Up to 5 scenes from the last 180 days with under 15% cloud are tried.
NDVI = (NIR − Red) / (NIR + Red), from a 3×3 pixel window. If no scene can be read, random
plausible values are used and the response says `"ndvi_source": "MODELLED"` instead of `"REAL"`.
A typed-in `manual_ndvi` is labelled `"MANUAL"`. Neither can be approved for credits.

**Carbon.**

- Total carbon (tC) = predicted density × area
- Credits (tCO2e) = total carbon × 3.67 (truncated to a whole number when minted)
- Above-ground biomass is reported as 28% and soil organic carbon as 72% of the total

**Mangrove check.** A point passes if it is within 0.008° (about 800 m) of a polygon in
`data/gmw_2020.geojson`. A point that fails is rejected.

**Quality score (0 to 100).**

| Component | Points |
|---|---|
| Data provenance (15 only for field measurements; both regions currently get 3) | 3 |
| Inside a mangrove zone | 20 |
| NDVI health (full at 0.9) | 20 |
| Carbon density against the regional mean | 15 |
| Restoration potential (currently fixed at half) | 15 |
| Cloud cover | 10 |
| Model confidence (fixed per region) | 5 |

Grades: AAA ≥ 88, AA ≥ 78, A ≥ 68, BBB ≥ 58, otherwise BB. The price bands shown with each
grade are illustrative.

## Smart contracts

- **`CarbonCreditToken`**: ERC-20 `BCO2`. Only the registry can mint. Holders can burn.
- **`BlueCarbonRegistry`**: anyone can register a site; only the contract owner can verify it
  and mint. Each site can be verified once. Limits: 50,000 ha per project and
  5,500 tCO2e per hectare. Retiring requires the holder to approve the registry first.

The backend registers projects with its own wallet, so **credits are minted to that wallet,
not to the submitting company**.

## Models

Random Forest regressors with 300 trees, features `[NDVI, latitude, longitude]`, 80/20 split
with seed 42.

| Model | Data | Rows | Target formula | Test R² | MAE (tC/ha) | RMSE (tC/ha) |
|---|---|---|---|---|---|---|
| Sundarbans | `sundarbans_training_data_2023.csv` | 76 | `60 + 20×NDVI + 1.2×FCC` | 0.62 | 6.68 | 7.81 |
| Andaman | `bluechain_andaman_mangrove_lite2.csv` (filtered) | 16 | `125 + 80×NDVI + 15×EVI` | 0.69 | 2.31 | 3.59 |

The scores show how well each model reproduces its formula on a very small test set, not how
accurately it measures real carbon. `bluechain_india_mangrove_multiregion_lite.csv` is not used.

Retrain (this overwrites the `.pkl` files):

```bash
python src/train_model.py
```

The saved models need `scikit-learn==1.9.0`. Only load `.pkl` files you trust.

## Limitations and known issues

**Accuracy**

- Neither model is trained on field-measured carbon. The Sundarbans target matches the formula
  above exactly.
- The mangrove "boundaries" are six rectangles, not the real Global Mangrove Watch dataset.
- Only the site's centre point is checked for mangrove zone and NDVI, not its whole area.
- Preview estimates can use random NDVI (imagery unreadable) or a typed `manual_ndvi`.

**Security** (fix before any public deployment)

- `/api/retire` accepts a private key in the request body.
- Older commits still contain the previous demo passwords and API key; do not reuse them.
- CORS allows every origin, and sessions never expire.

**Bugs**

- `/api/verify-and-mint` passes a string where the contract expects `bytes32`, so it falls
  back to mock data.

**Tests**

- `python test_guards.py` checks the rejection and approval rules offline.
- `python test_api_mock.py` checks estimates offline; `python test_api.py` uses live satellite data.
- `npm test` in `blockchain/` runs the contract tests.
