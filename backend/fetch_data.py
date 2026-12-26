"""Download the price histories in data_cache/ (about 11 minutes on the free plan)."""
from __future__ import annotations

import argparse
import time
from pathlib import Path

import pandas as pd
from dotenv import load_dotenv

from data_providers.base import DataError, RateLimitError
from data_providers.local_csv import LocalDataProvider
from data_providers.ticker_universe import TRAINING_TICKERS, WEBSITE_TICKERS
from data_providers.twelvedata import TwelveDataProvider

BASE_DIR = Path(__file__).resolve().parent


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("tickers", nargs="*", help="default: all training and cached tickers")
    parser.add_argument("--website", action="store_true", help="only the website's 20 stocks")
    parser.add_argument("--days", type=int, default=1500)
    parser.add_argument("--delay", type=float, default=8, help="seconds between requests")
    args = parser.parse_args()

    load_dotenv(BASE_DIR / ".env")
    provider = TwelveDataProvider.from_env(days=args.days)
    if provider is None:
        raise SystemExit("Set TWELVE_API_SECRET_KEY first: in backend/.env, or on GitHub as an Actions secret.")
    folder = BASE_DIR / "data_cache"
    folder.mkdir(exist_ok=True)
    website = WEBSITE_TICKERS if args.website else []
    tickers = args.tickers or website or dict.fromkeys([*TRAINING_TICKERS, *LocalDataProvider(folder).tickers])
    failed = []
    for ticker in tickers:
        try:
            try:
                series = provider.fetch(ticker)
            except RateLimitError:
                time.sleep(60)
                series = provider.fetch(ticker)
        except DataError as exc:
            failed.append(ticker)
            print(f"{ticker}: {exc}")
        else:
            frame = pd.DataFrame({"date": series.dates.strftime("%Y-%m-%d"), "close": series.closes})
            frame.to_csv(folder / f"{series.ticker}.csv", index=False, float_format="%.6g")
            print(f"{series.ticker}: {len(frame)} days")
        time.sleep(args.delay)
    if failed:
        raise SystemExit(f"No new prices for {', '.join(failed)}.")


if __name__ == "__main__":
    main()
