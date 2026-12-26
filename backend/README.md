# Backend

FastAPI service for Hybrid GRU-Attention. Setup and endpoints are in the [main README](../README.md); training and evaluation are in [ML_MODEL.md](ML_MODEL.md).

## Settings

All settings are optional and go in `backend/.env` (see `.env.example`).

| Variable | Default | Purpose |
|---|---|---|
| `TWELVE_API_SECRET_KEY` | none | Turns on live prices |
| `PORT`, `HOST` | `8000`, `0.0.0.0` | Server address |
| `CORS_ORIGINS` | `*` | Comma-separated origins that may call the API |
| `DATA_CACHE_SECONDS` | `900` | How long live prices are reused |
| `DATA_DAYS` | `365` | Days used for scaling. The interval calibration only applies at 365 |
| `MODEL_PATH` | `models/gru_attention_model.keras` | Model file |

## Errors

| Status | Meaning |
|---|---|
| 404 | Unknown ticker, or no offline data for it |
| 422 | Malformed request, or fewer than 100 days of history |
| 429 | Twelve Data request limit reached (the free plan allows 8 a minute) |
| 502 | Twelve Data is unreachable or refused the request |

When live data fails and a snapshot of the ticker exists, the snapshot is used and `data_source` says `snapshot`.
