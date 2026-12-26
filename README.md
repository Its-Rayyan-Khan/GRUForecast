# Hybrid GRU-Attention

[![Open In Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/github/fyzanshaik/GRUForecast/blob/main/Stock_Predictor_Colab.ipynb)

A full-stack web application for predicting stock prices using **GRU + Multi-Head Attention** neural networks with quantile regression for uncertainty estimation.

## Model Architecture

```mermaid
flowchart LR
    A[100 Days<br/>History] --> B[GRU<br/>64 units]
    B --> C[Multi-Head<br/>Attention]
    C --> D[GRU<br/>64 units]
    D --> E[30-Day<br/>Forecast]
    E --> F[Uncertainty<br/>Bands]
```

**Key Features:**
- **GRU + Attention**: Captures temporal patterns and focuses on relevant time steps
- **Quantile Outputs**: Predicts 10th, 50th, and 90th percentiles for uncertainty estimation
- **Per-Ticker Normalization**: Handles stocks with vastly different price ranges
- **30-Day Horizon**: Forecasts up to 30 days ahead with confidence bands

> See [ARCHITECTURE.md](ARCHITECTURE.md) for detailed model documentation with diagrams and examples.

## Try it Now

Run the complete training and prediction pipeline in Google Colab (no setup required):

[![Open In Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/github/fyzanshaik/GRUForecast/blob/main/Stock_Predictor_Colab.ipynb)

The notebook includes:
- Data collection from 50 S&P 500 stocks
- Interactive visualizations
- Model training with GPU acceleration
- Multi-stock predictions with confidence bands

## Features

- **Forecast:** a clear call for each stock (likely to rise, likely to fall, or no clear direction), the chance of each, and dotted green and red paths with the possible gain and loss in percent
- **Stocks:** NVIDIA, Meta, Google, Amazon, Intel, AMD and Tesla side by side, or any seven tickers
- **Models:** the hybrid model against Vanilla GRU, Stacked LSTM, KNN and ARIMA, on one chart and in a shared test
- **How it works:** the full calculation with the network's real numbers, from price to percentage
- **Why hybrid:** where the hybrid model beats the others, stock by stock, and where it does not
- Live prices from Twelve Data, or bundled price histories when no key is set
- Dark and light themes, CSV export

## Tech stack

- **Frontend:** React 18, TypeScript, Tailwind CSS, Recharts, Axios
- **Backend:** FastAPI, TensorFlow/Keras, statsmodels, Pandas, NumPy
- **Data:** Twelve Data API

## Quick start

You need Python 3.10 or newer.

- **Windows:** double-click `run.bat`
- **macOS or Linux:** run `./run.sh`

Then open http://localhost:8000. The first start installs the dependencies, which takes a few minutes. The built interface is included, so Node.js is only needed to change it.

### Live prices

Get a free key from [twelvedata.com](https://twelvedata.com), copy `backend/.env.example` to `backend/.env`, and set `TWELVE_API_SECRET_KEY`. Without a key, the app runs in offline mode on saved price histories and says so on screen.

With live data, these formats work if your Twelve Data plan covers the exchange:

- US stocks: `AAPL`, `BRK.B`
- Indian stocks: `TCS.NS`, `RELIANCE.BO`
- Crypto: `BTC-USD`

## Development

```bash
cd backend
python -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
python main.py              # http://localhost:8000
python -m pytest
```

```bash
cd frontend
npm install
npm run dev                 # http://localhost:3000, uses the backend on port 8000
npm run build               # updates frontend/dist, which the backend serves
```

## API

| Endpoint | Purpose |
|---|---|
| `POST /api/predict` | Forecast for one ticker: `{"ticker": "AAPL", "days_ahead": 14}` |
| `GET /api/predict?ticker=AAPL&days_ahead=14` | The same, for a browser |
| `POST /api/compare` | Up to seven tickers: `{"tickers": ["NVDA", "TSLA"], "days_ahead": 30}` |
| `GET /api/model-info` | Layers and parameter counts |
| `GET /api/explain?ticker=AAPL` | Every intermediate number of the forecast |
| `GET /api/models?ticker=AAPL` | 30-day forecasts of all five models |
| `GET /api/model-stats` | Published results and the shared model test |
| `GET /api/reasons?ticker=NVDA` | What one forecast rests on: place in the range, months that shaped it, recent moves |
| `GET /api/tickers` | Featured and offline tickers, and whether live data is on |
| `GET /health` | Health check |

Interactive documentation is at http://localhost:8000/docs. The main fields of a forecast:

```json
{
  "ticker": "NVDA",
  "data_source": "snapshot",
  "current_price": 141.83,
  "days_ahead": 30,
  "quantiles": { "q10": [140.89, "…"], "q50": [147.39, "…"], "q90": [154.92, "…"] },
  "outlook": { "direction": "up", "chance_up_percent": 67.6 },
  "risk": { "end_change_percent": 7.8, "value_at_risk_percent": 14.1, "upside_percent": 40.6 }
}
```

`outlook` and `risk` refer to the last forecast day.

## Results

All models were tested the same way on 3,645 forecasts for 81 stocks, from May to December 2026. No model had seen these dates in training.

| Model | Average error (MAPE) | MAPE, 7 main stocks | Direction right after 30 days |
|---|---|---|---|
| **Hybrid GRU-Attention** | 6.18% | **9.08%** | 55.7% |
| Vanilla GRU | 6.18% | 10.05% | 54.8% |
| Stacked LSTM | 6.25% | 9.64% | 56.7% |
| KNN | 6.20% | 10.00% | 54.8% |
| ARIMA | 6.03% | 9.56% | 51.1% |
| No change (repeats the last price) | 5.99% | 9.51% | – |

- The hybrid model is the most accurate across the seven main stocks, and the closest on five of them. Over all 81 stocks, no model beats repeating the last price.
- 54.6% of the stocks rose, so always saying "rise" would be right 54.6% of the time. The direction calls are only slightly better than that.
- The hybrid model is the only one that gives a range. Its 80% range held the real price 84.3% of the time (60.7% before calibration).

The project report gives a MAPE of 4.57% for the hybrid model. Its validation uses randomly chosen, overlapping windows, scaled with later prices as well, so it is an easier test. Details are in [backend/ML_MODEL.md](backend/ML_MODEL.md).

## Project structure

```
backend/
  main.py               API, and host of the built frontend
  routes/               Forecast and model endpoints
  models/               Networks, baselines, trained weights, inference
  data_providers/       Twelve Data, offline snapshots, caching
  fetch_data.py         Downloads the price histories
  train_model.py        Trains the hybrid model, LSTM and GRU
  evaluate_model.py     Tests all models and calibrates the interval
  tests/
frontend/src/           React and TypeScript interface
Stock_Predictor_Colab.ipynb
```

More: [architecture](ARCHITECTURE.md), [training and evaluation](backend/ML_MODEL.md), [deployment](DEPLOYMENT_GUIDE.md).

## Limitations

- For education only, not financial advice.
- Forecast dates skip weekends but not market holidays.
- The model sees daily closing prices only: no news, fundamentals or volume.

## License

MIT

## Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

Company logos come from the [Simple Icons](https://simpleicons.org) and [SVG Logos](https://github.com/gilbarbara/logos) collections and are trademarks of their owners.
