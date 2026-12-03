# NetRadar

**Smart Network Intelligence, Offline Coverage Mapping & Performance Analysis Platform**  
*Find the Strongest Network. Discover the Fastest Connection.*

> **Project Status:** Phases 1–6 (backend API, spatial aggregation, interactive web app, authorized speed test, operator comparison, nearby search, and CI) are implemented. Native Android, downloadable PMTiles packages, and full ML evaluation remain planned.

---

## Run the complete application (Windows / VS Code)

NetRadar can run as **one application on one local address**. The React frontend is built once, then FastAPI serves the built website and its API together. You do not need to start separate frontend and backend terminals.

### Requirements
- Python 3.11 or newer
- Node.js LTS (includes npm)
- VS Code (optional, recommended)

### Start
1. Download or clone this repository and open the `Net-Radar` folder in VS Code.
2. Open the project root folder (the folder containing `run.bat`).
3. Double-click `run.bat`, or open the VS Code terminal and run:

```powershell
.\run.bat
```

The script installs frontend and backend dependencies, builds the React app, applies database migrations, and starts the combined FastAPI server. The first run can take several minutes because dependencies are downloaded.

Open:
- **NetRadar:** http://127.0.0.1:8000
- **API documentation:** http://127.0.0.1:8000/docs

Keep the terminal window open while using the app. Press `Ctrl+C` in that window to stop the server. Run `run.bat` again after changing frontend code so the production frontend is rebuilt.

The default local database is SQLite at `backend/netradar_local.db`; no separate PostgreSQL installation is required for basic local development.

---

## Project structure

- `backend/` — FastAPI API, services, database models, and migrations.
- `web/` — React, TypeScript, Vite frontend.
- `infrastructure/` — Docker Compose configuration for PostgreSQL/PostGIS.
- `run.bat` — Windows one-command build and startup script.

## Development and testing

For frontend development with Vite hot reload, use the separate development commands below. This is optional; normal usage should use `run.bat`.

Backend tests:
```powershell
cd backend
.\.venv\Scripts\Activate.ps1
pytest -v
```

Frontend checks:
```powershell
cd web
npm run typecheck
npm test
npm run build
```

## Main capabilities

- Network map with operator, generation, and date filters.
- Authorized HTTP speed test for latency, jitter, download, and upload.
- Operator comparison and nearby stronger-network discovery.
- Analytics, measurement explorer, and offline IndexedDB queue.
- User issue reports and privacy/methodology information.

## Honest limitations

- Operator comparisons depend on measurements collected from devices using each operator.
- Real speed tests require internet connectivity.
- Empty map areas mean unknown/insufficient data, not confirmed lack of coverage.
- Native Android capture, downloadable offline map packages, and ML forecasting are planned rather than implemented.
