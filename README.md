# CleverBooks — Courier Settlement Reconciliation & Alert Engine

MERN take-home assignment: ingest courier settlement batches, reconcile nightly (IST), publish discrepancy events to a queue, and notify merchants via an external webhook through a **separate worker**.

## Quick start (Docker)

1. Create a `.env` file:

```bash
cp .env.example .env
```

2. Start everything:

```bash
docker-compose up --build
```

3. Seed mock orders + a settlement batch:

```bash
docker-compose exec server npm run seed
```

4. Open the dashboard:

- `http://localhost:5173`

5. Trigger reconciliation (optional; nightly runs at 2:00 AM IST by default):

- Click **Manual Reconcile** in the UI, or run:

```bash
curl -X POST http://localhost:8080/api/reconcile/run -H 'content-type: application/json' -d '{}'
```

## Quick start (No Docker)

Prereqs:
- **Node.js 20+**
- **MongoDB** running on `mongodb://localhost:27017`
- **Redis** running on `redis://localhost:6379`

1. Create a `.env` file (same as Docker):

```bash
cp .env.example .env
```

2. Update `.env` for local services:

- Set `MONGO_URL=mongodb://localhost:27017/cleverbooks`
- Set `REDIS_URL=redis://localhost:6379`

3. Install all dependencies:

```bash
npm run install:all
```

4. Seed mock data (creates 50+ orders and 2 settlement batches):

```bash
cd server && npm run seed
```

5. Start services (run each in a separate terminal):

```bash
npm run dev:server
```

```bash
npm run dev:worker
```

```bash
npm run dev:client
```

6. Open the dashboard:

- `http://localhost:5173`

## Services

- **client**: React dashboard (Vite) on `5173`
- **server**: Node/Express API + scheduler + reconciliation publisher on `8080`
- **worker**: Node worker consuming queue + calling webhook on `8081` (health only)
- **mongo**: MongoDB on `27017`
- **redis**: Redis (queue) on `6379`

## Key endpoints

- `POST /api/settlements/upload` (CSV or JSON; max 1,000 rows; idempotent by `batchId`)
- `GET /api/settlements?status=` (filter)
- `GET /api/settlements/:id` (detail)
- `POST /api/reconcile/run` (manual trigger for demo)
- `GET /api/jobs` (last 10 runs)
- `GET /api/notifications` (delivery log)

## Reconciliation rules implemented

- **COD short-remittance**: \(settledCodAmount < codAmount - \min(0.02 \cdot codAmount,\ 10)\)
- **Weight dispute**: \(chargedWeight > declaredWeight \cdot 1.10\)
- **Phantom RTO charge**: `rtoCharge > 0` but `orderStatus = DELIVERED`
- **Overdue remittance**: delivered \(>14\) days ago but `settlementDate` missing
- **Duplicate settlement**: same `awbNumber` appears in multiple `batchId`s

## Assumptions

- **Orders are the source of truth** for `codAmount`, `declaredWeight`, and `orderStatus`.
- **Timezone**: scheduling is IST (Asia/Kolkata), not UTC.
- **Idempotency**: re-uploading the same `batchId` returns 200 and does not insert duplicates.
- **Notifications**: delivered via webhook (default uses a mock endpoint you provide).

## External webhook

Set `NOTIFY_WEBHOOK_URL` in `.env` to something like `https://webhook.site/<your-id>` (or any reachable URL).

Notification payload includes: `merchantId`, `awbNumber`, `discrepancyTypes`, expected vs actual values, and a suggested action.

## Sample upload files

- `samples/settlements.sample.csv`
- `samples/settlements.sample.json`


## What I’d improve with more time

- More complete validation + partial row failure reporting on upload
- Better UI polish (charts, exports) and server-side pagination
- Stronger observability (structured logs, metrics, traces)
- Exactly-once semantics across publisher/consumer (outbox pattern + dedupe keys everywhere)

