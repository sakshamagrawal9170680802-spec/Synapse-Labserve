# Synapse LabServe Frontend

Precision Foundry Operations Console built with React, TypeScript, Vite, and Tailwind CSS for the Synapse LabServe FastAPI + LangGraph + MCP backend.

## Prerequisites

1. Start PostgreSQL and the FastAPI backend from the repository root:
   ```bash
   uvicorn main:app --reload --port 8000
   ```
   Ensure `.env` is configured and `python seed.py` has been run if you want demo operators/parts/bays.

## Run Frontend (Development)

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` in your browser. Vite automatically proxies `/api/*` requests to `http://127.0.0.1:8000` (override with `VITE_BACKEND_URL` if needed).

## Build Production Bundle

```bash
cd frontend
npm run build
npm run preview
```
