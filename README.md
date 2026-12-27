<div align="center">

<img src="frontend/public/favicon.svg" width="72" alt="">

# Hybrid GRU-Attention

**Stock forecasts that show the risk, not just one number.**

A neural network that predicts a low, an expected and a high price for each of the next 30 trading days, with a website that explains every forecast.

[Live demo](https://gru-forecast.vercel.app) · [Quick start](#quick-start) · [How it works](#how-it-works) · [Results](#results) · [Setup guide](SETUP.md) · [Full project guide (PDF)](docs/Hybrid-GRU-Attention-Project-Guide.pdf)

</div>

![Forecast page: NVIDIA's last three months, today's price, and the three forecast paths](docs/images/forecast.png)

## What it does

| Page | What you see |
|---|---|
| **Forecast** | Three months of history, then the price if it falls, as expected, and if it rises, in dollars and percent. Below: the odds, the reasons and the track record |
| **Stocks** | NVIDIA, Meta, Google, Amazon, Intel, AMD and Tesla side by side, or any seven stocks |
| **Models** | The same forecast by five different models, the margins between them, how each one learned, and the equations behind it |
| **Analysis** | 16 scores with their formulas and the numbers put into them, the hybrid model's margin over every other model, by score, day and month, and tests of errors, direction, trading, market moods and luck |
| **How it works** | The whole calculation with the network's real numbers, and how the network learned |
| **Why hybrid** | Where the model beats the others and by how much, what each of its parts adds, and where it does not win |

It uses live prices with a free data key, and saved prices of 81 stocks without one. The [live demo](https://gru-forecast.vercel.app) shows 20 stocks with saved prices up to 24 December 2026. It works on phones and computers, in a dark and a light theme. Each page has its own link, for example [Analysis](https://gru-forecast.vercel.app/#analysis) or [Why hybrid](https://gru-forecast.vercel.app/#why).

## Quick start

You need [Python](https://www.python.org/downloads/) 3.10 or newer.

```bash
git clone https://github.com/Its-Rayyan-Khan/GRUForecast.git
```

- **Windows:** double-click `run.bat`
- **macOS or Linux:** run `./run.sh`

Then open **http://localhost:8000**. The first start installs everything, which takes a few minutes, and asks for an optional [Twelve Data](https://twelvedata.com) key for live prices.

Problems, manual installation, deployment and retraining: see **[SETUP.md](SETUP.md)**.

## How it works

```mermaid
flowchart LR
    A["Last 100<br/>closing prices"] --> B["Scale<br/>to 0–1"]
    B --> C["GRU<br/>64 cells"]
    C --> D["Attention<br/>4 heads"]
    C -- residual link --> E
    D --> E["Add and<br/>normalise"]
    E --> F["GRU<br/>64 cells"]
    F --> G["30 days ×<br/>Q10, Q50, Q90"]
    G --> H["Calibrate<br/>the range"]
```

1. **Memory.** A GRU layer reads the 100 past prices in order and decides each day what to keep and what to forget.
2. **Attention.** Four attention heads compare every day with every other day. After training they share their attention almost evenly, like an average over the whole period.
3. **A range.** The last layer predicts three quantiles for all 30 days in one step, each as a change from the last price. It is trained with the pinball loss:

$$L_\tau(y,\hat y)=\max\big(\tau\,(y-\hat y),\ (\tau-1)(y-\hat y)\big),\qquad \tau\in\{0.1,\ 0.5,\ 0.9\}$$

4. **Calibration.** The outer prices are widened with conformal calibration, so that the 80% range is right about 80% of the time.

The network has 60,442 weights, about a third of the LSTM it is compared with. The [project guide](docs/Hybrid-GRU-Attention-Project-Guide.pdf) explains every step with equations, diagrams and a worked example. The [training notebook](notebooks/Hybrid_GRU_Attention_Training.ipynb) ([PDF](notebooks/Hybrid_GRU_Attention_Training.pdf)) builds, trains and tests it step by step.

## Results

All models made the same 3,645 forecasts for 81 stocks, from May to December 2026. None had seen these dates in training. MAPE is the average miss in percent.

| Model | MAPE, 7 main stocks | MAPE, all 81 stocks | Direction right after 30 days | Weights |
|---|---:|---:|---:|---:|
| **Hybrid GRU-Attention** | **9.48%** | **5.95%** | 51.5% | **60,442** |
| Vanilla GRU | 10.05% | 6.18% | 54.8% | 96,384 |
| Stacked LSTM | 9.64% | 6.25% | **56.7%** | 178,761 |
| KNN | 10.00% | 6.20% | 54.8% | – |
| ARIMA | 9.56% | 6.03% | 51.1% | – |
| No change (repeats the last price) | 9.51% | 5.99% | – | – |

- **Where it wins:** the lowest average error, over all 81 stocks and on the seven main ones. Its error is 4.7% lower than the LSTM's, 3.7% lower than the GRU's and 0.7% lower than repeating the last price.
- **By how much, and how surely:**

| Hybrid compared with | Error lower by | On day 30 | Closer on | Lead held in 4,000 re-runs |
|---|---:|---:|---:|---:|
| Stacked LSTM | 4.7% | 6.9% | 43 of 81 stocks | 95% |
| KNN | 4.0% | 5.4% | 51 of 81 | 99% |
| Vanilla GRU | 3.7% | 4.1% | 51 of 81 | 94% |
| ARIMA | 1.3% | 1.3% | 48 of 81 | 99% |
| No change | 0.7% | 0.9% | 47 of 81 | 91% |

- **What makes the difference:** retrained with one part removed, three times each, on the months before the test. Mirrored prices lower the error by 3.3% and starting from today's price by 1.0%. Attention changes practically nothing. In those months, repeating the last price was slightly closer than the hybrid, so that lead is the least certain one.
- **What only it offers:** a range. The 80% range held the real price 83.7% of the time.
- **Where it does not win:** calling rise or fall. It is right 51.5% of the time, the LSTM 56.7%, and always saying "rise" would be right 54.6%. Following its calls earned 4.7% over all 81 stocks, buying and holding 9.5%.
- **Why:** its forecasts are cautious. The expected price stays close to today's, which keeps the error low but says little about direction.

![Analysis page: accuracy on all 81 stocks, compared with every other model](docs/images/analysis.png)

![Why hybrid page: the average error of each model, over all 81 stocks](docs/images/why-hybrid.png)

The hybrid's design was chosen on prices from July 2025 to April 2026 and then tested on the period above. The gaps are small, and one test period cannot settle the order. The project report of April 2026 gives a MAPE of 4.57%, from an easier validation. The guide explains the difference in chapter 10.

## Built with

| Part | Technology |
|---|---|
| Model | TensorFlow, Keras 3, statsmodels, NumPy, pandas |
| Server | FastAPI, Uvicorn |
| Website | React 18, TypeScript, Vite, Tailwind CSS, Recharts |
| Prices | Twelve Data |

## Project structure

```
backend/
  main.py               Starts the server and hosts the website
  routes/               API endpoints
  models/               Networks, trained weights, forecasting, test results
  data_providers/       Live prices, saved prices, caching
  data_cache/           Saved prices of 81 stocks
  train_model.py        Trains the networks
  export_saved.py       Saves the forecasts for the online demo
  evaluate_model.py     Tests all models and calibrates the range
  compare_designs.py    Measures what each part of the hybrid adds
  tests/                36 automated tests
frontend/
  src/                  Website source
  dist/                 Built website, served by the backend
docs/                   Project guide (PDF) and images
.github/workflows/      Automatic checks on every update; the live demo's data, started by hand
setup_project.py        Installs and checks everything
run.bat, run.sh         Start the app
notebooks/
  Hybrid_GRU_Attention_Training   Trains and tests the current model (Jupyter and PDF)
  Stock_Predictor_Colab.ipynb     The original training notebook
```

## API

| Request | Returns |
|---|---|
| `POST /api/predict` | Forecast for one stock: `{"ticker": "NVDA", "days_ahead": 30}` |
| `POST /api/compare` | Up to seven stocks: `{"tickers": ["NVDA", "TSLA"], "days_ahead": 30}` |
| `GET /api/models?ticker=NVDA` | The 30-day path of all five models |
| `GET /api/reasons?ticker=NVDA` | What a forecast rests on |
| `GET /api/explain?ticker=NVDA` | Every intermediate number of the calculation |
| `GET /api/model-info`, `/api/model-stats` | Layers and weights; main test results and training |
| `GET /api/analysis` | Every score on the Analysis page, with the sums behind it |
| `GET /api/tickers` | Available stocks |
| `GET /health` | Whether the server is running |

The running app documents its API at http://localhost:8000/docs.

## Limits

- **For education only. This is not financial advice.**
- The model sees closing prices only: no news, earnings or trading volume.
- It expects prices to return towards the middle of their range, and can be wrong for long in a strong trend.
- Forecast dates skip weekends but not market holidays.

## Credits

Made by **Rayyan Khan**, based on the group mini-project "Hybrid GRU-Attention Architecture with Quantile Regression for Probabilistic Stock Price Forecasting" (April 2026).

Company logos come from [Simple Icons](https://simpleicons.org) and [SVG Logos](https://github.com/gilbarbara/logos) and are trademarks of their owners.

License: MIT
