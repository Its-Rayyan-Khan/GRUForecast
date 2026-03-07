"""
Local CSV data provider for stock prices - uses cached data files.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Optional, List, Dict
import os
import pandas as pd


class LocalDataError(Exception):
    """Raised when local data is not available."""


@dataclass
class LocalDataConfig:
    cache_dir: str
    days: int = 365


class LocalDataProvider:
    def __init__(self, config: LocalDataConfig):
        self.config = config

    @classmethod
    def from_cache_dir(cls, cache_dir: str = None, days: int = 365) -> "LocalDataProvider":
        if cache_dir is None:
            base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
            cache_dir = os.path.join(base_dir, "data_cache")
        return cls(LocalDataConfig(cache_dir=cache_dir, days=days))

    def fetch_time_series(self, ticker: str, days: Optional[int] = None) -> pd.DataFrame:
        """
        Fetch time series data from local CSV cache.
        """
        csv_file = os.path.join(self.config.cache_dir, f"{ticker}.csv")
        
        if not os.path.exists(csv_file):
            available = os.listdir(self.config.cache_dir)[:10]
            raise LocalDataError(f"Ticker {ticker} not found in cache. Available: {available}")
        
        df = pd.read_csv(csv_file)
        
        if 'close' in df.columns and 'index' in df.columns:
            df = df.rename(columns={'index': 'day', 'close': 'Close'})
            df['Date'] = pd.date_range(start='2024-01-01', periods=len(df), freq='D')
        elif 'Date' not in df.columns or 'Close' not in df.columns:
            raise LocalDataError(f"Invalid CSV format for {ticker}")
        
        if 'Date' not in df.columns:
            df['Date'] = pd.date_range(start='2024-01-01', periods=len(df), freq='D')
        
        df.sort_values("Date", inplace=True)
        df.reset_index(drop=True, inplace=True)
        
        output_days = days if days is not None else self.config.days
        if len(df) > output_days:
            df = df.tail(output_days)
        
        return df
