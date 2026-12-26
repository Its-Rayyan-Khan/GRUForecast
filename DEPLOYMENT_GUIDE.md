# Deployment

The backend serves the built frontend, so one web service is enough.

## One service (Render, Railway or similar)

- **Root directory:** the repository root
- **Build command:** `pip install -r backend/requirements.txt`
- **Start command:** `python backend/main.py`
- **Environment variables:** `PYTHON_VERSION` = `3.12.8`, `TWELVE_API_SECRET_KEY` = your key

The host sets `PORT` itself. TensorFlow needs roughly 1 GB of memory, which is more than most free plans offer.

After changing the interface, run `npm run build` in `frontend/` and commit `frontend/dist`.

## Separate frontend (Vercel or similar)

1. Deploy the backend as above.
2. Create a Vite project with root directory `frontend` and set `VITE_API_BASE` to `https://<backend-host>/api`.
3. Set `CORS_ORIGINS` on the backend to the frontend's address.

## Your own server

```ini
# /etc/systemd/system/gruforecast.service
[Unit]
Description=GRUForecast
After=network-online.target

[Service]
User=gruforecast
WorkingDirectory=/srv/GRUForecast/backend
ExecStart=/srv/GRUForecast/backend/.venv/bin/python main.py
Environment=HOST=127.0.0.1
Restart=always

[Install]
WantedBy=multi-user.target
```

Put Nginx or Caddy in front of port 8000 for HTTPS. The API has no login or request limit of its own, so add one there before sharing it publicly: every new ticker uses your Twelve Data quota.
