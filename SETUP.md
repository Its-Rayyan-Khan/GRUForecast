# Setup guide

## 1. Install and start

You need [Python](https://www.python.org/downloads/) 3.10 or newer. On Windows, tick **Add python.exe to PATH** in the installer.

| System | Start the app |
|---|---|
| Windows | Double-click `run.bat` |
| macOS, Linux | `./run.sh` |

Open **http://localhost:8000**. The first start runs `setup_project.py`, which

1. creates a private Python environment in `backend/.venv`,
2. installs the packages (a few minutes),
3. asks for your data key, which you can skip,
4. makes a test forecast.

To stop the app, press `Ctrl+C` in its window.

## 2. Live prices

Without a key, the app uses saved prices up to 24 December 2026 and says "Saved copy" above the chart. For live prices:

1. Create a free account at [twelvedata.com](https://twelvedata.com) and copy your API key.
2. Copy `backend/.env.example` to `backend/.env`, if `.env` does not exist yet.
3. Write your key after `TWELVE_API_SECRET_KEY=` and save.
4. Restart the app. The chart now says "Live from the market".

Prices change only on trading days, so on weekends and holidays you see the last close.

`backend/.env` is ignored by Git. **Never upload or share your key.**

Your plan decides which markets work. Examples: `AAPL`, `BRK.B`, `TCS.NS`, `RELIANCE.BO`, `BTC-USD`.

## 3. Common problems

| Problem | Solution |
|---|---|
| `python` is not recognised | Reinstall Python with **Add python.exe to PATH** ticked |
| The packages do not install, and the message names `tensorflow` | Your Python may be too new for TensorFlow. Install Python 3.12, delete `backend/.venv`, start again |
| Port 8000 is in use | Set `PORT=8001` in `backend/.env` and open http://localhost:8001 |
| "Saved copy" although you set a key | The reason is written at the bottom of the Forecast page |
| "Request limit is reached" | The free plan allows 8 requests a minute. Wait a minute |
| "Permission denied" for `run.sh` | Run `chmod +x run.sh` |

## 4. Settings

All settings are optional and go in `backend/.env`.

| Setting | Default | Purpose |
|---|---|---|
| `TWELVE_API_SECRET_KEY` | none | Turns on live prices |
| `PORT`, `HOST` | `8000`, `0.0.0.0` | Address of the server |
| `CORS_ORIGINS` | `*` | Websites that may call the API, separated by commas |
| `DATA_CACHE_SECONDS` | `900` | How long live prices are reused |
| `DATA_DAYS` | `365` | Days used for scaling. The range is only calibrated for 365 |
| `MODEL_PATH` | `models/gru_attention_model.keras` | Model file |

## 5. Development

Backend, from the project folder:

```bash
cd backend
python -m venv .venv
source .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
python main.py
```

Tests:

```bash
python -m pytest
```

Website (needs [Node.js](https://nodejs.org) 20.19 or newer). It runs on http://localhost:3000 and uses the backend on port 8000:

```bash
cd frontend
npm install
npm run dev
```

GitHub runs the tests, the linter and the website build on every push to `main` (`.github/workflows/checks.yml`).

After a change, rebuild the version that the backend serves and commit `frontend/dist`:

```bash
npm run build
```

## 6. Train and test the models

Run these in `backend/`. Refresh the saved prices (needs a key, about 11 minutes):

```bash
python fetch_data.py
```

Train the networks. This **replaces the model files**; add `--output some_folder` to keep the old ones. The hybrid takes about 10 minutes:

```bash
python train_model.py hybrid lstm gru
```

Test all models and recalibrate the range:

```bash
python evaluate_model.py
```

Measure what each part of the hybrid model adds. It trains 12 versions, about two hours on one core, and changes only `models/designs.json`:

```bash
python compare_designs.py
```

Always run `evaluate_model.py` after changing the hybrid model, because the calibration belongs to one model file and is ignored for any other.

## 7. Put it online

**One service** (Render, Railway or similar) is enough, because the backend serves the website.

| Field | Value |
|---|---|
| Root directory | the project folder |
| Build command | `pip install -r backend/requirements.txt` |
| Start command | `python backend/main.py` |
| Environment | `PYTHON_VERSION=3.12.8`, `TWELVE_API_SECRET_KEY=` your key |

TensorFlow needs about 1 GB of memory, more than most free plans offer.

**Separate website** (Vercel or similar): deploy the backend as above. Then create a Vite project with root directory `frontend`, set `VITE_API_BASE` to `https://<backend>/api`, and set `CORS_ORIGINS` on the backend to the website's address. Website and backend must be the same version.

**Website without a backend:** without `VITE_API_BASE`, a site such as Vercel shows saved forecasts of 20 stocks from `frontend/public/saved`. `frontend/vercel.json` holds the build command and the security headers.

**Update on GitHub:** `.github/workflows/update-forecasts.yml` refreshes these forecasts when you start it. It needs your data key once:

1. On GitHub, open **Settings → Secrets and variables → Actions → New repository secret**.
2. Name it `TWELVE_API_SECRET_KEY`, paste your key and save.
3. To update, open **Actions → Update forecasts → Run workflow**.

If a price cannot be fetched, the run fails and the website keeps the last forecasts. The update commits to `main`, so run `git pull` before you push your own changes. To run it automatically after every US trading day, add this under `on:` in the workflow file:

```yaml
  schedule:
    - cron: "17 22 * * 1-5" # UTC
```

To refresh on your own computer instead, run `python fetch_data.py --website` and `python export_saved.py` in `backend/`, then `npm run build` in `frontend/`.

The API has no login and no request limit. Add both before you share it widely, because every new stock uses your data quota.
