"""Shared route dependencies."""
from fastapi import Request

from data_providers.market_data import MarketData
from models.gru_forecaster import GRUForecaster


def get_forecaster(request: Request) -> GRUForecaster:
    return request.app.state.forecaster


def get_market_data(request: Request) -> MarketData:
    return request.app.state.market_data
