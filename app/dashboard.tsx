"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CAMERA_STAGE_ORDER,
  DOOR_STAGE_ORDER,
  type CameraStage,
  type DoorStage,
  type Snapshot,
  type SnapshotMeta,
} from "@/lib/types";

const pct = (n: number, d: number) => (d === 0 ? 0 : Math.round((n / d) * 100));
const fmt = (n: number) => n.toLocaleString();

function fmtDate(iso: string) {
  const d = new Date(iso + "T00:00:00");
  return d
    .toLocaleDateString("en-AU", { day: "2-digit", month: "short", year: "numeric" })
    .toUpperCase();
}

export default function Dashboard({
  snapshot,
  snapshots,
}: {
  snapshot: Snapshot;
  snapshots: SnapshotMeta[];
}) {
  const router = useRouter();
  const [scope, setScope] = useState<"cameras" | "doors">("cameras");

  // Unassigned (NA) devices are hidden from the dashboard — only SP1–SP6 are
  // shown and counted. The snapshot still stores them, so this is reversible.
  const dropUnassigned = <T,>(set: Record<string, T>): Record<string, T> =>
    Object.fromEntries(Object.entries(set).filter(([k]) => k !== "Unassigned"));
  const cameras = dropUnassigned(snapshot.cameras);
  const doors = dropUnassigned(snapshot.doors);

  // ---- Totals for KPIs ----
  const camTotals = Object.values(cameras).reduce(
    (a, s) => ({
      total: a.total + s.total,
      installed: a.installed + s.installed,
      online: a.online + s.online,
    }),
    { total: 0, installed: 0, online: 0 },
  );
  const doorTotals = Object.values(doors).reduce(
    (a, s) => ({
      total: a.total + s.total,
      installed: a.installed + s.installed,
      commissioned: a.commissioned + s.commissioned,
    }),
    { total: 0, installed: 0, commissioned: 0 },
  );

  // ---- Stage overview rows ----
  const overviewSet: Record<string, CameraStage | DoorStage> =
    scope === "cameras" ? cameras : doors;
  const overviewOrder = (scope === "cameras" ? CAMERA_STAGE_ORDER : DOOR_STAGE_ORDER).filter(
    (k) => k !== "Unassigned" && overviewSet[k],
  );

  return (
    <div className="wrap">
      {/* HEADER */}
      <header className="header">
        <div>
          <div className="h-title">Security Programming Matrix</div>
          <div className="h-project">MEL01CD — Stakeholder Dashboard</div>
          <div className="h-sub">
            Programming progress by SP stage · CCTV cameras &amp; EACS doors
          </div>
        </div>
        <div className="h-right">
          <div className="h-stamp">
            As of <strong>{fmtDate(snapshot.asOf)}</strong>
          </div>
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            {snapshots.length > 1 && (
              <select
                className="date-select"
                value={snapshot.asOf}
                onChange={(e) => router.push(`/?date=${e.target.value}`)}
                aria-label="Select snapshot date"
              >
                {snapshots.map((s) => (
                  <option key={s.asOf} value={s.asOf}>
                    {fmtDate(s.asOf)}
                  </option>
                ))}
              </select>
            )}
            <Link className="btn ghost" href="/admin">
              Upload update
            </Link>
          </div>
        </div>
      </header>

      {/* TOP KPIs */}
      <div className="kpi-grid">
        <Kpi label="Cameras — Installed" val={camTotals.installed} total={camTotals.total} />
        <Kpi label="Cameras — Online" val={camTotals.online} total={camTotals.total} />
        <Kpi label="Doors — Installed" val={doorTotals.installed} total={doorTotals.total} />
        <Kpi label="Doors — Commissioned" val={doorTotals.commissioned} total={doorTotals.total} />
      </div>

      {/* OVERALL SP STAGE COMPLETION */}
      <div className="section">
        <div className="section-head">
          <div>
            <div className="section-title">
              <span className="pip"></span>Project SP Stage — Completion
            </div>
            <div className="section-sub">
              Overall progress per stage — <em>each step ticked counts toward the total</em>, so a
              stage moves off 0% as soon as installation starts
            </div>
          </div>
          <div className="tabs">
            <button
              className={"tab" + (scope === "cameras" ? " active" : "")}
              onClick={() => setScope("cameras")}
            >
              Cameras
            </button>
            <button
              className={"tab" + (scope === "doors" ? " active" : "")}
              onClick={() => setScope("doors")}
            >
              Doors
            </button>
          </div>
        </div>
        <div className="stage-overview">
          {overviewOrder.map((stage) => {
            const s = overviewSet[stage];
            // Graduated completion: every tick-box is worth an equal share, so a
            // stage gets partial credit as soon as installation starts. Cameras
            // have 4 steps (Installed/Online/Enrolled/FOV), doors 3 (Installed/
            // Online/Commissioned).
            const steps = scope === "cameras" ? 4 : 3;
            const ticks =
              scope === "cameras"
                ? s.installed +
                  (s as CameraStage).online +
                  (s as CameraStage).enrolled +
                  (s as CameraStage).fov
                : s.installed + (s as DoorStage).online + (s as DoorStage).commissioned;
            const ratio = s.total > 0 ? ticks / (steps * s.total) : 0;
            const completionPct = Math.round(ratio * 100);
            // Green = devices fully complete; amber = partial progress stacked on
            // top so green + amber together equal the graduated completion %.
            const greenWidth = s.total > 0 ? (s.completed / s.total) * 100 : 0;
            const amberWidth = Math.max(0, ratio * 100 - greenWidth);
            const pctClass = completionPct >= 80 ? "high" : completionPct >= 30 ? "mid" : "low";
            return (
              <div className="stage-row" key={stage}>
                <div className="stage-name">{stage}</div>
                <div className="stage-bar-wrap">
                  <div className="stage-bar">
                    <div className="seg complete" style={{ width: greenWidth + "%" }}></div>
                    <div className="seg partial" style={{ width: amberWidth + "%" }}></div>
                  </div>
                </div>
                <div className="stage-counts">
                  <strong>{fmt(s.completed)}</strong> / {fmt(s.total)} done
                </div>
                <div className={"stage-pct " + pctClass}>{completionPct}%</div>
              </div>
            );
          })}
          <div className="stage-legend">
            <div className="legend-item">
              <span className="legend-dot" style={{ background: "var(--accent)" }}></span>
              Complete <span className="legend-note">(all ticks)</span>
            </div>
            <div className="legend-item">
              <span className="legend-dot" style={{ background: "var(--amber)" }}></span>
In progress <span className="legend-note">(partial credit per step)</span>
            </div>
            <div className="legend-item">
              <span className="legend-dot" style={{ background: "var(--t4)" }}></span>
              Not started
            </div>
          </div>
        </div>
      </div>

      {/* CAMERAS BREAKDOWN */}
      <div className="section">
        <div className="section-head">
          <div>
            <div className="section-title">
              <span className="pip"></span>Cameras — by SP Stage
            </div>
            <div className="section-sub">Installed, Online, Enrolled and Field-of-View per stage</div>
          </div>
          <div className="legend">
            <LegendDot color="var(--accent)" label="Installed" />
            <LegendDot color="var(--accent-soft)" label="Online" />
            <LegendDot color="var(--blue)" label="Enrolled" />
            <LegendDot color="var(--purple)" label="FOV" />
          </div>
        </div>
        <div className="sp-grid">
          {CAMERA_STAGE_ORDER.filter((st) => cameras[st]).map((st) => (
            <CameraCard key={st} stage={st} s={cameras[st]} />
          ))}
        </div>
      </div>

      {/* DOORS BREAKDOWN */}
      <div className="section">
        <div className="section-head">
          <div>
            <div className="section-title doors">
              <span className="pip"></span>Doors — by SP Stage
            </div>
            <div className="section-sub">Installed, Online and Commissioned per stage</div>
          </div>
          <div className="legend">
            <LegendDot color="var(--accent)" label="Installed" />
            <LegendDot color="var(--accent-soft)" label="Online" />
            <LegendDot color="var(--blue)" label="Commissioned" />
          </div>
        </div>
        <div className="sp-grid">
          {DOOR_STAGE_ORDER.filter((st) => doors[st]).map((st) => (
            <DoorCard key={st} stage={st} s={doors[st]} />
          ))}
        </div>
      </div>

      {/* WARNINGS */}
      {snapshot.warnings.length > 0 && (
        <div className="warnings">
          <h4>Data-quality flags</h4>
          <ul>
            {snapshot.warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      {/* NOTES */}
      <div className="notes">
        <h4>Notes &amp; Methodology</h4>
        <ul>
          <li>
            <strong>Source:</strong> {snapshot.sourceFile} · sheets <em>C2. CCTV - Cameras</em> (
            {fmt(camTotals.total)} records) and <em>B2. EACS - Doors</em> ({fmt(doorTotals.total)}{" "}
            records). A row counts as a device when its STATUS cell is filled in.
          </li>
          <li>
            <strong>Completed = every tick-box ticked.</strong> A camera counts as complete only
            when Installed, Online, Enrolled and FOV are all ticked; a door when Installed, Online
            and Commissioned are all ticked. Missing any one means not complete.
          </li>
          <li>
            <strong>Columns are matched by header name</strong> (STATUS, Installed, Online,
            Enrolled, FOV…), so inserting or moving columns in the workbook won&apos;t break the
            dashboard. Cameras read Installed / Online / Enrolled / FOV from their tick-box columns
            when present; any missing metric falls back to STATUS. Completed always comes from STATUS.
          </li>
          <li>
            <strong>Doors:</strong> Installed / Online / Commissioned are read from their columns if
            the sheet has them, otherwise derived from STATUS — so door metrics start moving the
            moment door statuses (or tick-boxes) are filled in.
          </li>
          <li>
            <strong>Updated:</strong> {new Date(snapshot.generatedAt).toLocaleString("en-AU")} ·
            data refreshes automatically each time a new workbook is uploaded.
          </li>
        </ul>
      </div>
    </div>
  );
}

function Kpi({ label, val, total }: { label: string; val: number; total: number }) {
  const p = pct(val, total);
  return (
    <div className="kpi">
      <div className="kpi-label">{label}</div>
      <div className="kpi-value">
        <span className="pct">{p}</span>
        <span className="unit"> %</span>
      </div>
      <div className="kpi-meta">
        <strong>
          {fmt(val)} / {fmt(total)}
        </strong>{" "}
        of total
      </div>
      <div className="kpi-bar">
        <div className="fill" style={{ width: p + "%" }}></div>
      </div>
    </div>
  );
}

function LegendDot({ color, label }: { color: string; label: string }) {
  return (
    <div className="legend-item">
      <span className="legend-dot" style={{ background: color }}></span>
      {label}
    </div>
  );
}

function Metric({
  label,
  cls,
  val,
  total,
}: {
  label: string;
  cls: string;
  val: number;
  total: number;
}) {
  const p = pct(val, total);
  return (
    <div className="metric">
      <div className="metric-row">
        <div className="metric-label">{label}</div>
        <div className="metric-val">
          {p}%<span className="small">{fmt(val)}/{fmt(total)}</span>
        </div>
      </div>
      <div className="bar">
        <div className={"fill " + cls} style={{ width: p + "%" }}></div>
      </div>
    </div>
  );
}

function CameraCard({ stage, s }: { stage: string; s: CameraStage }) {
  // Badge reflects overall progress across all four steps (same measure as the
  // completion section), so a stage with installs underway reads "In progress"
  // even before anything is online.
  const progress = pct(s.installed + s.online + s.enrolled + s.fov, 4 * s.total);
  const tagCls = progress >= 80 ? "done" : progress > 0 ? "partial" : "zero";
  const tagText =
    progress >= 100 ? "Complete" : progress >= 80 ? "On track" : progress > 0 ? "In progress" : "Not started";
  return (
    <div className="sp-card">
      <div className="sp-head">
        <div className="sp-tag">{stage}</div>
        <div className={"sp-tag " + tagCls}>{tagText}</div>
      </div>
      <div className="sp-count" style={{ marginBottom: 14 }}>
        <strong>{fmt(s.total)}</strong> cameras
      </div>
      <Metric label="Installed" cls="installed" val={s.installed} total={s.total} />
      <Metric label="Online" cls="online" val={s.online} total={s.total} />
      <Metric label="Enrolled" cls="enrolled" val={s.enrolled} total={s.total} />
      <Metric label="FOV" cls="fov" val={s.fov} total={s.total} />
    </div>
  );
}

function DoorCard({ stage, s }: { stage: string; s: DoorStage }) {
  const progress = pct(s.installed + s.online + s.commissioned, 3 * s.total);
  const tagCls = progress >= 80 ? "done" : progress > 0 ? "partial" : "zero";
  const tagText =
    progress >= 100 ? "Complete" : progress >= 80 ? "On track" : progress > 0 ? "In progress" : "Not started";
  return (
    <div className="sp-card">
      <div className="sp-head">
        <div className="sp-tag">{stage}</div>
        <div className={"sp-tag " + tagCls}>{tagText}</div>
      </div>
      <div className="sp-count" style={{ marginBottom: 14 }}>
        <strong>{fmt(s.total)}</strong> doors
      </div>
      <Metric label="Installed" cls="installed" val={s.installed} total={s.total} />
      <Metric label="Online" cls="online" val={s.online} total={s.total} />
      <Metric label="Commissioned" cls="enrolled" val={s.commissioned} total={s.total} />
    </div>
  );
}
