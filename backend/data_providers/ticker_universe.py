"""Tickers for training (50 large-cap S&P 500 equities, plus AMD) and for the online website."""

MAIN_TICKERS = ["NVDA", "META", "GOOGL", "AMZN", "INTC", "AMD", "TSLA"]

LARGE_CAP_50 = (
    "AAPL MSFT GOOGL AMZN NVDA META TSLA BRK.B UNH JNJ V XOM JPM PG MA HD CVX MRK ABBV LLY "
    "PEP KO COST AVGO WMT MCD CSCO TMO ACN ABT DHR NEE LIN ADBE NKE CRM TXN PM WFC BMY "
    "UPS RTX ORCL MS QCOM T UNP INTC HON LOW"
).split()

# Forecasts that export_saved.py saves for a website without a backend.
WEBSITE_TICKERS = MAIN_TICKERS + "AAPL MSFT AVGO ORCL ADBE CRM QCOM JPM V WMT KO DIS NKE".split()

TRAINING_TICKERS = list(dict.fromkeys(MAIN_TICKERS + LARGE_CAP_50))
