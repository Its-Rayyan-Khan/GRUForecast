# Frontend

React 18, TypeScript, Tailwind CSS, Recharts and Axios.

```bash
npm install
npm run dev      # http://localhost:3000, sends /api to http://localhost:8000
npm run lint
npm run build    # updates dist/, which the backend serves
```

To host the frontend separately, set `VITE_API_BASE` when building, for example `https://your-backend.example.com/api`.
