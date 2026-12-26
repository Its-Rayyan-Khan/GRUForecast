# Training and evaluation

The architecture is described in [ARCHITECTURE.md](../ARCHITECTURE.md).

## Inference

1. Fetch 365 daily closes and scale them to 0-1 with the ticker's own minimum and maximum.
2. Pass the last 100 to the model once. It returns Q10, Q50 and Q90 for all 30 days, so no forecast is fed back as input.
3. Widen Q10 and Q90 with the calibration in `models/calibration.json`.
4. Convert back to prices.

## Training

```bash
cd backend
python train_model.py
python evaluate_model.py
```

Always run both: the calibration belongs to one model file and is ignored for any other.

| Variable | Default | Purpose |
|---|---|---|
| `TRAIN_UNIVERSE` | `large_cap_50` | `large_cap_50`, `sp500`, or `cached` (no API key needed) |
| `TRAIN_SPLIT` | `random` | `random` as in the report, or `chronological` for a stricter validation |
| `TRAIN_DAYS` | `730` | Closes per ticker |
| `TRAIN_EPOCHS`, `TRAIN_BATCH_SIZE` | `20`, `64` | |
| `TRAIN_MAX_TICKERS` | `500` | Upper limit on tickers |
| `TRAIN_MIN_PRICE` | `5` | Skips tickers that traded below this |
| `TRAIN_USE_CACHE` | `true` | Reuses `data_cache/` instead of fetching |
| `TRAIN_REQUEST_DELAY` | `8` | Seconds between requests; fits the free plan |
| `TRAIN_OUTPUT_DIR` | `models/` | Set another folder to keep the current model |

## Evaluation

`evaluate_model.py` replays the app on the 37 cached tickers: 4,144 forecasts, each using only prices known on that day. Results are in `models/backtest.json`.

- **Accuracy:** MAPE 5.45%, against 5.10% for assuming that the price does not change. On the 12 tickers not used in training it is 5.83%, against 5.44%.
- **Intervals:** the raw Q10-Q90 band contains the actual price 64.9% of the time instead of 80%. The script measures how far prices fall outside it and widens it by that amount (split conformal calibration). Fitted on early forecasts and tested on later ones, coverage is 84.0%.

The model was trained on the same two years for 25 of these tickers, so the backtest is not fully out of sample.

## Known differences from the report

- `models/training_metrics.json` belongs to the bundled model. Its $7.91 MAE and 4.57% MAPE match the report. Its validation loss (0.0692) and MAE (0.0713) differ from the report's 0.0886 and 0.0922.
- That run trained on 25 tickers, because most requests hit the API limit. The report says 50. `TRAIN_UNIVERSE=large_cap_50` trains on all 50.
- The report's baselines (ARIMA, KNN, LSTM, vanilla GRU) have no code in this repository, so their figures cannot be reproduced from it.
