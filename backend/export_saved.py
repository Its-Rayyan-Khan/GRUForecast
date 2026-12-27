"""
Save the forecasts that the website shows when it runs without a backend, as on Vercel.

Usage: python export_saved.py   (writes frontend/public/saved; then run `npm run build`)
.github/workflows/update-forecasts.yml runs it on GitHub.
"""
import json
import os
from pathlib import Path

os.environ["TWELVE_API_SECRET_KEY"] = ""  # always from the saved prices

from fastapi.testclient import TestClient

import main
from data_providers.ticker_universe import WEBSITE_TICKERS
from models.quantiles import probability_above

OUTPUT = Path(__file__).resolve().parent.parent / "frontend" / "public" / "saved"
NOTE = (
    "this website runs without a server, so it shows a saved copy of real closing prices. "
    "The full app loads live prices."
)


def export() -> None:
    OUTPUT.mkdir(parents=True, exist_ok=True)

    def save(name: str, data: dict) -> None:
        (OUTPUT / f"{name}.json").write_text(json.dumps(data, separators=(",", ":")) + "\n")

    with TestClient(main.app) as client:

        def get(path: str, **params) -> dict:
            response = client.get(f"/api/{path}", params=params)
            response.raise_for_status()
            return response.json()

        forecasts = {t: get("predict", ticker=t, days_ahead=30) for t in WEBSITE_TICKERS}
        for forecast in forecasts.values():
            bands = (forecast["quantiles"][q] for q in ("q10", "q50", "q90"))
            chances = probability_above(forecast["current_price"], *bands)
            forecast["chances"] = [round(float(chance) * 100, 1) for chance in chances]
            forecast["data_note"] = NOTE
        save("forecasts", forecasts)
        for name in ("explain", "reasons", "models"):
            save(name, {t: get(name, ticker=t) for t in WEBSITE_TICKERS})
        save("analysis", get("analysis"))
        save("model", {"info": get("model-info"), "stats": get("model-stats")})
        save("tickers", get("tickers") | {"live": False, "snapshots": WEBSITE_TICKERS})


if __name__ == "__main__":
    export()
