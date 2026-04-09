import React, { useEffect, useMemo, useState } from "react";
import { apiGet, apiPost } from "./api";
import type { JobRun, NotificationLog, Settlement, SettlementStatus } from "./types";
import "./styles.css";

function Badge({ status }: { status: SettlementStatus }) {
  const cls =
    status === "MATCHED"
      ? "badge badgeMatched"
      : status === "DISCREPANCY"
        ? "badge badgeDiscrepancy"
        : "badge badgePending";
  return (
    <span className={cls}>
      <span className="dot" />
      {status}
    </span>
  );
}

function formatDate(v: string | null | undefined) {
  if (!v) return "—";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return String(v);
  return d.toLocaleString();
}

export function App() {
  const [tab, setTab] = useState<SettlementStatus | "ALL">("ALL");
  const [settlements, setSettlements] = useState<Settlement[]>([]);
  const [selected, setSelected] = useState<Settlement | null>(null);
  const [jobs, setJobs] = useState<JobRun[]>([]);
  const [notifications, setNotifications] = useState<NotificationLog[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>("");

  const [batchId, setBatchId] = useState("batch_ui_" + Date.now());
  const [sourceType, setSourceType] = useState<"CSV" | "JSON">("CSV");
  const [file, setFile] = useState<File | null>(null);

  async function refresh() {
    setError("");
    const statusParam = tab === "ALL" ? "" : `?status=${encodeURIComponent(tab)}&limit=200`;
    const [s, j, n] = await Promise.all([
      apiGet<{ ok: true; settlements: Settlement[] }>(`/api/settlements${statusParam || "?limit=200"}`),
      apiGet<{ ok: true; jobs: JobRun[] }>("/api/jobs"),
      apiGet<{ ok: true; notifications: NotificationLog[] }>("/api/notifications"),
    ]);
    setSettlements(s.settlements);
    setJobs(j.jobs);
    setNotifications(n.notifications);
  }

  useEffect(() => {
    refresh().catch((e) => setError(String(e?.message ?? e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  const lastJob = jobs[0];
  const summary = useMemo(() => {
    const open = settlements.filter((s) => s.status === "DISCREPANCY");
    const totalDisputed = open.reduce((acc, s) => {
      const orderCod = s.order?.codAmount ?? 0;
      const delta = Math.max(0, orderCod - s.settledCodAmount);
      return acc + delta;
    }, 0);
    const courierCounts = new Map<string, number>();
    for (const s of open) {
      const c = s.order?.courierPartner ?? "unknown";
      courierCounts.set(c, (courierCounts.get(c) ?? 0) + 1);
    }
    const topCourier = [...courierCounts.entries()].sort((a, b) => b[1] - a[1])[0];
    return { openCount: open.length, totalDisputed, topCourier };
  }, [settlements]);

  async function onUpload() {
    if (!file) {
      setError("Choose a CSV or JSON file first.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const text = await file.text();
      const body =
        sourceType === "CSV"
          ? { batchId, sourceType, csvText: text }
          : { batchId, sourceType, rows: JSON.parse(text) };
      await apiPost("/api/settlements/upload", body);
      await refresh();
    } catch (e: any) {
      setError(String(e?.message ?? e));
    } finally {
      setBusy(false);
    }
  }

  async function onManualReconcile() {
    setBusy(true);
    setError("");
    try {
      await apiPost("/api/reconcile/run", {});
      await refresh();
    } catch (e: any) {
      setError(String(e?.message ?? e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="container">
      <div className="topbar">
        <div>
          <div className="title">CleverBooks — Courier Settlement Reconciliation</div>
          <div className="subtitle">
            Upload settlements → reconcile (IST scheduler or manual) → queue events → worker notifies webhook
          </div>
        </div>
        <div className="row">
          <button className="btn btnPrimary" onClick={onManualReconcile} disabled={busy}>
            Manual Reconcile
          </button>
          <button className="btn" onClick={() => refresh().catch((e) => setError(String(e)))} disabled={busy}>
            Refresh
          </button>
        </div>
      </div>

      {error ? (
        <div className="card" style={{ borderColor: "rgba(239,68,68,0.6)" }}>
          <div className="cardTitle">Error</div>
          <div className="pre">{error}</div>
        </div>
      ) : null}

      <div className="grid" style={{ marginTop: 14 }}>
        <div className="card">
          <div className="cardHeader">
            <div>
              <div className="cardTitle">Settlements</div>
              <div className="muted">
                Last job: {lastJob ? `${lastJob.status} @ ${formatDate(lastJob.startedAt)}` : "—"}
              </div>
            </div>
            <div className="tabs">
              {(["ALL", "MATCHED", "DISCREPANCY", "PENDING_REVIEW"] as const).map((t) => (
                <div
                  key={t}
                  className={"tab " + (tab === t ? "tabActive" : "")}
                  onClick={() => setTab(t)}
                >
                  {t}
                </div>
              ))}
            </div>
          </div>

          <div className="row" style={{ marginBottom: 10 }}>
            <div className="pill">Open discrepancies: {summary.openCount}</div>
            <div className="pill">Total COD short value (approx): ₹{summary.totalDisputed.toFixed(2)}</div>
            <div className="pill">
              Top courier (open): {summary.topCourier ? `${summary.topCourier[0]} (${summary.topCourier[1]})` : "—"}
            </div>
          </div>

          <table>
            <thead>
              <tr>
                <th>AWB</th>
                <th>Status</th>
                <th>Merchant</th>
                <th>Courier</th>
                <th>Batch</th>
                <th>Discrepancies</th>
              </tr>
            </thead>
            <tbody>
              {settlements.map((s) => (
                <tr key={s._id} className="clickRow" onClick={() => setSelected(s)}>
                  <td>{s.awbNumber}</td>
                  <td>
                    <Badge status={s.status} />
                  </td>
                  <td>{s.order?.merchantId ?? "—"}</td>
                  <td>{s.order?.courierPartner ?? "—"}</td>
                  <td>{s.batchId}</td>
                  <td>
                    <div className="pillList">
                      {s.discrepancies?.length ? (
                        s.discrepancies.slice(0, 3).map((d, idx) => (
                          <span key={idx} className="pill">
                            {d.type}
                          </span>
                        ))
                      ) : (
                        <span className="muted">—</span>
                      )}
                      {s.discrepancies?.length > 3 ? (
                        <span className="pill">+{s.discrepancies.length - 3}</span>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
              {settlements.length === 0 ? (
                <tr>
                  <td colSpan={6} className="muted">
                    No settlements yet. Seed data or upload a batch.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div className="card">
            <div className="cardHeader">
              <div>
                <div className="cardTitle">Upload settlement batch</div>
                <div className="muted">CSV uses header row; JSON expects an array of records</div>
              </div>
            </div>
            <div className="row">
              <input
                className="input"
                value={batchId}
                onChange={(e) => setBatchId(e.target.value)}
                placeholder="batchId"
                style={{ flex: 1, minWidth: 220 }}
              />
              <select className="select" value={sourceType} onChange={(e) => setSourceType(e.target.value as any)}>
                <option value="CSV">CSV</option>
                <option value="JSON">JSON</option>
              </select>
            </div>
            <div className="row" style={{ marginTop: 10 }}>
              <input
                className="input"
                type="file"
                accept={sourceType === "CSV" ? ".csv,text/csv" : "application/json,.json"}
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                style={{ flex: 1 }}
              />
              <button className="btn btnPrimary" onClick={onUpload} disabled={busy || !batchId}>
                Upload
              </button>
            </div>
          </div>

          <div className="card">
            <div className="cardHeader">
              <div>
                <div className="cardTitle">Selected settlement</div>
                <div className="muted">Click a row to see details</div>
              </div>
            </div>
            {selected ? (
              <div className="pre">
                {JSON.stringify(
                  {
                    awbNumber: selected.awbNumber,
                    status: selected.status,
                    batchId: selected.batchId,
                    order: selected.order,
                    settlement: {
                      settledCodAmount: selected.settledCodAmount,
                      chargedWeight: selected.chargedWeight,
                      rtoCharge: selected.rtoCharge,
                      settlementDate: selected.settlementDate,
                    },
                    discrepancies: selected.discrepancies,
                  },
                  null,
                  2
                )}
              </div>
            ) : (
              <div className="muted">—</div>
            )}
          </div>

          <div className="card">
            <div className="cardHeader">
              <div>
                <div className="cardTitle">Job runs (last 10)</div>
                <div className="muted">Processed / discrepancies / events published</div>
              </div>
            </div>
            <div className="pre">{JSON.stringify(jobs, null, 2)}</div>
          </div>

          <div className="card">
            <div className="cardHeader">
              <div>
                <div className="cardTitle">Notification delivery log</div>
                <div className="muted">Worker writes these entries (sent/failed/retried/dead)</div>
              </div>
            </div>
            <div className="pre">{JSON.stringify(notifications.slice(0, 25), null, 2)}</div>
          </div>
        </div>
      </div>
    </div>
  );
}

