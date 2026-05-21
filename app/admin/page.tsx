"use client";

import { useRef, useState } from "react";
import Link from "next/link";

interface UploadResult {
  ok: boolean;
  error?: string;
  asOf?: string;
  summary?: {
    cameras: number;
    camerasOnline: number;
    doors: number;
    stages: { cameras: number; doors: number };
  };
  warnings?: string[];
}

function todayLocal(): string {
  const d = new Date();
  const tz = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - tz).toISOString().slice(0, 10);
}

export default function AdminPage() {
  const [password, setPassword] = useState("");
  const [asOf, setAsOf] = useState(todayLocal());
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [result, setResult] = useState<UploadResult | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  function pick(f: File | null | undefined) {
    if (f) setFile(f);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!file || !password) return;
    setBusy(true);
    setResult(null);
    try {
      const fd = new FormData();
      fd.set("password", password);
      fd.set("asOf", asOf);
      fd.set("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const json = (await res.json()) as UploadResult;
      setResult(json);
    } catch {
      setResult({ ok: false, error: "Network error — could not reach the server." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="admin-wrap">
      <div style={{ marginBottom: 20 }}>
        <Link className="back-link" href="/">&larr; Back to dashboard</Link>
      </div>
      <div className="admin-card">
        <h1>Upload Programming Matrix</h1>
        <p className="sub">
          Drop in the latest workbook to refresh the stakeholder dashboard. Each upload is saved as a
          dated snapshot — earlier days stay available from the dashboard&apos;s date selector.
        </p>

        {result?.ok && (
          <div className="alert success">
            ✓ Saved snapshot for <strong>{result.asOf}</strong>. The dashboard is now live with the
            new figures.
          </div>
        )}
        {result && !result.ok && (
          <div className="alert error">✕ {result.error}</div>
        )}

        <form onSubmit={submit}>
          <div className="field">
            <label htmlFor="pw">Admin password</label>
            <input
              id="pw"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              autoComplete="current-password"
            />
          </div>

          <div className="field">
            <label htmlFor="asof">Data as of</label>
            <input id="asof" type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} />
          </div>

          <div className="field">
            <label>Workbook (.xlsx)</label>
            <div
              className={"dropzone" + (dragging ? " drag" : "")}
              onClick={() => inputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                pick(e.dataTransfer.files?.[0]);
              }}
            >
              {file ? (
                <>
                  <div className="file-name">{file.name}</div>
                  <div className="hint">{(file.size / 1024 / 1024).toFixed(2)} MB · click to replace</div>
                </>
              ) : (
                <>
                  <div className="file-name" style={{ color: "var(--t1)" }}>
                    Click or drop your .xlsx here
                  </div>
                  <div className="hint">e.g. MEL01CD - Programming Matrix - WIP.xlsx</div>
                </>
              )}
              <input
                ref={inputRef}
                type="file"
                accept=".xlsx,.xls"
                style={{ display: "none" }}
                onChange={(e) => pick(e.target.files?.[0])}
              />
            </div>
          </div>

          <button className="btn" type="submit" disabled={busy || !file || !password}>
            {busy ? "Processing…" : "Upload & publish"}
          </button>
        </form>

        {result?.ok && result.summary && (
          <div className="preview">
            Parsed <strong>{result.summary.cameras.toLocaleString()}</strong> cameras (
            {result.summary.camerasOnline.toLocaleString()} online) across{" "}
            {result.summary.stages.cameras} stages and{" "}
            <strong>{result.summary.doors.toLocaleString()}</strong> doors across{" "}
            {result.summary.stages.doors} stages.
            {result.warnings && result.warnings.length > 0 && (
              <ul style={{ marginTop: 10, paddingLeft: 16 }}>
                {result.warnings.map((w, i) => (
                  <li key={i} style={{ marginBottom: 4 }}>
                    {w}
                  </li>
                ))}
              </ul>
            )}
            <div style={{ marginTop: 12 }}>
              <Link className="btn" href="/">
                View dashboard &rarr;
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
