# Training and evaluation

The architecture is described in [ARCHITECTURE.md](../ARCHITECTURE.md).

## Inference

1. Fetch 365 daily closes and scale them to 0-1 with the ticker's own minimum and maximum.
2. Pass the last 100 to the model once. It returns Q10, Q50 and Q90 for all 30 days, so no forecast is fed back as input.
3. Widen Q10 and Q90 with the calibration in `models/calibration.json`.
4. Convert back to prices.

The direction comes from the same three numbers: two half-normal curves joined at Q50 give the model's odds of ending above the last close. Within 5 points of 50% the app says "no clear direction".

## Models

| Model | How it forecasts 30 days | Trained on |
|---|---|---|
| Hybrid GRU-Attention | Q10, Q50 and Q90 for all days at once | The project's original run: 25 tickers, prices up to 21 January 2026 |
| Vanilla GRU | All days at once | 51 tickers, targets before July 2025 |
| Stacked LSTM | One day at a time, fed back 30 times | The same |
| KNN | Average of the 20 most similar 100-day shapes | The same |
| ARIMA(1,1,1) | Fitted to each 100-day input | – |

The report describes the baselines but does not include their code, so `models/networks.py` and `models/baselines.py` rebuild them. The LSTM matches the report's 178,761 parameters exactly; the GRU has 96,384 (the report says 95,000+).

## Training

```bash
cd backend
python train_model.py lstm gru
python evaluate_model.py
```

`python train_model.py hybrid` retrains the hybrid model and **replaces the bundled one**. A test run on the 51 tickers gave a similar error but predicted a rise for 99% of the forecasts, so the original model was kept. Use `--output` to train into another folder. Run `evaluate_model.py` after any change: the calibration belongs to one model file and is ignored for any other.

`python fetch_data.py` refreshes the price histories in `data_cache/` with your Twelve Data key.

## Evaluation

`evaluate_model.py` replays every model on the cached tickers. Each forecast uses only prices known on that day.

1. The Q10-Q90 band is widened with split conformal calibration, fitted on 22 January to April 2026.
2. Everything is then measured on forecasts from May 2026 on. Results are in `models/backtest.json` and in the [main README](../README.md#results).
3. The shipped calibration uses both periods.

The hybrid model had more recent training data than the baselines, and they had more tickers. The windows overlap, so small differences between models are not significant.

## Known differences from the report

- `models/training_metrics.json` belongs to the bundled model. Its $7.91 MAE and 4.57% MAPE match the report. Its validation loss (0.0692) and MAE (0.0713) differ from the report's 0.0886 and 0.0922.
- That run trained on 25 tickers, because most requests hit the API limit. The report says 50.
