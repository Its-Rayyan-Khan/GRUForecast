# Deployment Guide for GRUForecast

## Overview
Your project has two parts:
- **Frontend**: React + Vite (port 5173)
- **Backend**: FastAPI/Python (port 8000)

---

## Option 1: Deploy to Render (Recommended - Free Tier Available)

### Backend Deployment (FastAPI)

1. **Prepare your code for GitHub**
   - Push your project to a GitHub repository
   - Make sure `backend/` folder is included

2. **Create Render Account**
   - Go to [render.com](https://render.com) and sign up with GitHub

3. **Create Backend Service**
   - Click "New +" → "Web Service"
   - Connect your GitHub repository
   - Configure:
     - **Name**: gruforecast-backend
     - **Root Directory**: backend
     - **Build Command**: (leave empty)
     - **Start Command**: `python main.py`
   - Set environment variables:
     - `PYTHON_VERSION`: `3.12`
     - `PORT`: `8000`
   - Click "Create Web Service"

4. **Get Backend URL**
   - Note your backend URL (e.g., `https://gruforecast-backend.onrender.com`)

### Frontend Deployment (React)

1. **Update API URL**
   - In frontend code, change API base URL to your Render backend URL

2. **Deploy to Vercel (Recommended)**
   - Go to [vercel.com](https://vercel.com) and sign up
   - Click "Add New..." → "Project"
   - Import your GitHub repository
   - Configure:
     - **Framework Preset**: Vite
     - **Root Directory**: frontend
   - Click "Deploy"

---

## Option 2: Deploy to Railway (All-in-One)

1. **Go to [railway.app](https://railway.app)** and sign up with GitHub

2. **Create New Project**
   - Click "New Project" → "Deploy from GitHub repo"
   - Select your repository

3. **Configure Backend**
   - Go to the backend service
   - Set `PYTHON_VERSION`: `3.12`
   - Set environment variables from your `.env` file

4. **Deploy Frontend**
   - In same project, add new service
   - Select "Frontend" template or deploy from repo (frontend folder)

---

## Option 3: VPS (DigitalOcean/Render/Vultr)

### For Complete Control:

1. **Get a VPS** (e.g., DigitalOcean Droplet - $4/mo)

2. **SSH into your server**:
   ```bash
   ssh root@your-server-ip
   ```

3. **Install dependencies**:
   ```bash
   apt update && apt install -y python3 python3-pip nginx nodejs npm
   ```

4. **Deploy Backend**:
   ```bash
   cd /var/www
   git clone your-repo-url
   cd your-repo/backend
   pip install -r requirements.txt
   ```

5. **Setup systemd service for backend**:
   ```bash
   sudo nano /etc/systemd/system/gruforecast.service
   ```
   
   Add:
   ```ini
   [Unit]
   Description=GRUForecast Backend
   
   [Service]
   User=root
   WorkingDirectory=/var/www/your-repo/backend
   ExecStart=/usr/bin/python3 main.py
   Restart=always
   
   [Install]
   WantedBy=multi-user.target
   ```

6. **Start backend**:
   ```bash
   sudo systemctl start gruforecast
   sudo systemctl enable gruforecast
   ```

7. **Deploy Frontend**:
   ```bash
   cd /var/www/your-repo/frontend
   npm install
   npm run build
   ```

8. **Configure Nginx**:
   ```bash
   sudo nano /etc/nginx/sites-available/gruforecast
   ```
   
   Add configuration for both frontend and reverse proxy to backend

9. **Restart Nginx**:
   ```bash
   sudo nginx -t
   sudo systemctl restart nginx
   ```

---

## Quick Summary

| Platform | Backend | Frontend | Free Tier |
|----------|---------|----------|-----------|
| Render | ✅ | ❌ | ✅ (with limitations) |
| Vercel | ❌ | ✅ | ✅ |
| Railway | ✅ | ✅ | ✅ (limited) |
| Fly.io | ✅ | ✅ | ✅ |
| DigitalOcean | ✅ | ✅ | ❌ ($4/mo) |

---

## Important Notes

1. **Environment Variables**: Make sure to set all required env vars on your hosting platform (API keys, model paths, etc.)

2. **CORS**: Update CORS settings in `main.py` to allow your frontend domain

3. **API Keys**: If using Twelve Data API, add your API key in hosting platform env vars

4. **Build Frontend**: Before deploying, run `npm run build` in frontend folder to create production build

5. **Model Files**: Make sure `lstm_model.keras` and `scaler.pkl` are included in your deployment
