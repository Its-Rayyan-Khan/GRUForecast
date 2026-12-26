# GRUForecast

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

- 30-day forecasts with Q10, Q50 and Q90 for every day, drawn as a fan chart
- Value at Risk, upside and interval width for the chosen horizon
- Side-by-side comparison of up to six tickers
- Model page with a look inside the network, the architecture, the published results and a backtest of the app itself
- Live prices from Twelve Data, or 37 bundled price histories when no key is set
- Dark and light themes, CSV export

## Tech stack

- **Frontend:** React 18, TypeScript, Tailwind CSS, Recharts, Axios
- **Backend:** FastAPI, TensorFlow/Keras, Pandas, NumPy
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
| `POST /api/compare` | Up to six tickers: `{"tickers": ["AAPL", "DIS"], "days_ahead": 30}` |
| `GET /api/model-info` | Layers and parameter counts |
| `GET /api/explain?ticker=AAPL` | GRU states and attention weights for the current input |
| `GET /api/model-stats` | Published results and the backtest |
| `GET /api/tickers` | Offline tickers, and whether live data is on |
| `GET /health` | Health check |

Interactive documentation is at http://localhost:8000/docs. The main fields of a forecast:

```json
{
  "ticker": "AAPL",
  "data_source": "snapshot",
  "current_price": 247.66,
  "predicted_price": 248.0,
  "days_ahead": 2,
  "quantiles": { "q10": [240.37, 238.63], "q50": [248.0, 248.06], "q90": [256.75, 258.28] },
  "risk": { "value_at_risk": 9.03, "value_at_risk_percent": 3.65 }
}
```

`predicted_price` is the next-day median. `risk` refers to the last forecast day.

## Results

| | Published validation | Backtest of the app |
|---|---|---|
| MAE | $7.91 | $9.72 |
| MAPE | 4.57% | 5.45% |
| MAPE when assuming no price change | not reported | 5.10% |
| 80% interval coverage | 78.5% / 81.2% (Table 5.4) | 84.0% (64.9% before calibration) |

The two differ because the published validation uses randomly chosen, overlapping windows, scaled with each ticker's full price range, including later prices. The backtest uses only prices known on each forecast day. There the model does not beat the assumption that the price stays where it is, so treat the interval as the useful output rather than the median. Details are in [backend/ML_MODEL.md](backend/ML_MODEL.md).

## Project structure

```
backend/
  main.py               API, and host of the built frontend
  routes/               Forecast and model endpoints
  models/               Trained model, inference, metrics, calibration
  data_providers/       Twelve Data, offline snapshots, caching
  train_model.py        Training
  evaluate_model.py     Backtest and interval calibration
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
