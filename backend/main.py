"""Hybrid GRU-Attention API: probabilistic stock price forecasts served with FastAPI."""
import logging
import os
from contextlib import asynccontextmanager
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from data_providers.base import (
    DataError,
    InsufficientDataError,
    InvalidTickerError,
    RateLimitError,
    TickerNotFoundError,
)
from data_providers.local_csv import LocalDataProvider
from data_providers.market_data import MarketData
from data_providers.twelvedata import TwelveDataProvider
from models.baselines import load_baselines
from models.gru_forecaster import GRUForecaster
from routes.model_info import router as model_info_router
from routes.prediction import router as prediction_router

BASE_DIR = Path(__file__).resolve().parent
FRONTEND_DIST = BASE_DIR.parent / "frontend" / "dist"
DEFAULT_MODEL = BASE_DIR / "models" / "gru_attention_model.keras"

load_dotenv(BASE_DIR / ".env")
logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")
logging.getLogger("httpx").setLevel(logging.WARNING)
logger = logging.getLogger("gruforecast")


def resolve_model_path() -> Path:
    path = BASE_DIR / os.getenv("MODEL_PATH", str(DEFAULT_MODEL))
    if path.exists():
        return path
    logger.warning("MODEL_PATH %s does not exist; using %s.", path, DEFAULT_MODEL.name)
    return DEFAULT_MODEL


@asynccontextmanager
async def lifespan(app: FastAPI):
    lookback = int(os.getenv("DATA_DAYS", "365"))
    market = MarketData(
        live=TwelveDataProvider.from_env(days=lookback),
        snapshots=LocalDataProvider(BASE_DIR / "data_cache"),
        ttl_seconds=float(os.getenv("DATA_CACHE_SECONDS", "900")),
    )
    app.state.market_data = market
    app.state.forecaster = GRUForecaster(
        resolve_model_path(), market, BASE_DIR / "models" / "calibration.json", lookback
    )
    app.state.baselines = load_baselines(BASE_DIR / "models")
    logger.info("Model ready. Market data: %s", "live" if market.live else "offline snapshots")
    yield


app = FastAPI(
    title="Hybrid GRU-Attention API",
    description="Hybrid GRU-Attention model with quantile regression for stock price forecasting",
    version="2.0.0",
    lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in os.getenv("CORS_ORIGINS", "*").split(",") if o.strip()],
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)

STATUS_CODES = {
    InvalidTickerError: 422,
    TickerNotFoundError: 404,
    InsufficientDataError: 422,
    RateLimitError: 429,
}


@app.exception_handler(DataError)
async def handle_data_error(_: Request, exc: DataError) -> JSONResponse:
    return JSONResponse(status_code=STATUS_CODES.get(type(exc), 502), content={"detail": str(exc)})


app.include_router(prediction_router, prefix="/api", tags=["Forecasts"])
app.include_router(model_info_router, prefix="/api", tags=["Model"])


@app.get("/health")
@app.get("/api/health", include_in_schema=False)
def health(request: Request):
    return {
        "status": "healthy",
        "model_loaded": True,
        "live_data": request.app.state.market_data.live is not None,
    }


# With a built frontend, this one server hosts the whole application.
if (FRONTEND_DIST / "index.html").exists():
    app.mount("/", StaticFiles(directory=FRONTEND_DIST, html=True), name="frontend")
else:

    @app.get("/")
    def root():
        return {"message": "Hybrid GRU-Attention API", "docs": "/docs"}


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host=os.getenv("HOST", "0.0.0.0"), port=int(os.getenv("PORT", "8000")))
