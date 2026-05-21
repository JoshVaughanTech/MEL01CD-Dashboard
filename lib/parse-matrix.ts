import * as XLSX from "xlsx";
import type { CameraStage, DoorStage, Snapshot } from "./types";

/**
 * Parser for the "MEL01CD - Programming Matrix" workbook.
 *
 * Columns are resolved BY HEADER NAME (not by fixed letter), so inserting,
 * moving or renaming-around columns in the workbook does not break the
 * dashboard. The header row is auto-detected as the first row containing both
 * a "STATUS…" cell and an "…SP STAGE" cell.
 *
 * Recognised camera columns: STATUS, PROJECT SP STAGE, INSTALLED, ONLINE,
 * ENROLLED, FOV (the last four are checkbox/boolean columns when present).
 * Recognised door columns:   STATUS, PROJECT SP STAGE, and — if present —
 * INSTALLED, ONLINE, COMMISSIONED.
 *
 * A row counts as a device only when its STATUS cell is non-empty (this is the
 * rule that reproduces the 451 camera / 296 door record totals).
 *
 * COMPLETION is driven by the tick-boxes, not the STATUS field:
 *   - a camera is complete when INSTALLED, ONLINE, ENROLLED and FOV are all ticked;
 *   - a door is complete when INSTALLED, ONLINE and COMMISSIONED are all ticked.
 * If those tick-box columns are not all present, completion falls back to the
 * STATUS lifecycle (from the sheet's own legend):
 *   Pending -> Installed -> Online -> In Genetec -> Completed
 */

const CAMERA_SHEET = "C2. CCTV - Cameras";
const DOOR_SHEET = "B2. EACS - Doors";

type Row = unknown[];

function norm(v: unknown): string {
  if (v === null || v === undefined) return "";
  return String(v).replace(/\s+/g, " ").trim().toUpperCase();
}

function asString(v: unknown): string {
  if (v === null || v === undefined) return "";
  return String(v).replace(/\s+/g, " ").trim();
}

function isTrue(v: unknown): boolean {
  if (v === true) return true;
  if (v === 1) return true;
  const s = asString(v).toLowerCase();
  return s === "true" || s === "yes" || s === "y" || s === "1" || s === "x";
}

/** Position on the STATUS ladder. Unknown / blank statuses rank as Pending (0). */
function statusRank(raw: unknown): number {
  const s = asString(raw).toLowerCase();
  if (s === "completed" || s === "complete") return 4;
  if (s === "in genetec") return 3;
  if (s === "online") return 2;
  if (s === "installed") return 1;
  return 0; // pending / blank / anything else
}

function normalizeStage(raw: unknown): string {
  const s = norm(raw);
  if (s === "" || s === "NA" || s === "N/A" || s === "TBC" || s === "UNASSIGNED") {
    return "Unassigned";
  }
  return s;
}

/** A resolved view of one sheet: header column map + data rows. */
interface SheetView {
  header: string[]; // normalized header labels by column index
  rows: Row[]; // data rows (STATUS non-empty)
  col: (logical: ColSpec) => number; // -1 when not found
}

interface ColSpec {
  exact?: string[]; // match a header that equals one of these (normalized)
  prefix?: string[]; // match a header that starts with one of these
  includes?: string[]; // match a header that contains one of these
}

function findHeaderRowIndex(rows: Row[]): number {
  const limit = Math.min(rows.length, 10);
  for (let i = 0; i < limit; i++) {
    const h = rows[i].map(norm);
    const hasStatus = h.some((x) => x.startsWith("STATUS"));
    const hasStage = h.some((x) => x.includes("SP STAGE"));
    if (hasStatus && hasStage) return i;
  }
  return 2; // fallback: row 3
}

function makeView(wb: XLSX.WorkBook, sheetName: string): SheetView {
  const ws = wb.Sheets[sheetName];
  if (!ws) {
    throw new Error(
      `Sheet "${sheetName}" not found. Found sheets: ${wb.SheetNames.join(", ")}`,
    );
  }
  const all = XLSX.utils.sheet_to_json<Row>(ws, { header: 1, blankrows: false, defval: "" });
  const headerIdx = findHeaderRowIndex(all);
  const header = (all[headerIdx] ?? []).map(norm);

  const statusCol = header.findIndex((x) => x.startsWith("STATUS"));
  const rows = all
    .slice(headerIdx + 1)
    .filter((r) => statusCol >= 0 && asString(r[statusCol]) !== "");

  const col = (spec: ColSpec): number => {
    if (spec.exact) {
      const i = header.findIndex((h) => spec.exact!.includes(h));
      if (i >= 0) return i;
    }
    if (spec.prefix) {
      const i = header.findIndex((h) => spec.prefix!.some((p) => h.startsWith(p)));
      if (i >= 0) return i;
    }
    if (spec.includes) {
      const i = header.findIndex((h) => spec.includes!.some((p) => h.includes(p)));
      if (i >= 0) return i;
    }
    return -1;
  };

  return { header, rows, col };
}

const STATUS: ColSpec = { prefix: ["STATUS"] };
const STAGE: ColSpec = { includes: ["SP STAGE"] };

function emptyCameraStage(): CameraStage {
  return { total: 0, installed: 0, online: 0, enrolled: 0, fov: 0, completed: 0 };
}
function emptyDoorStage(): DoorStage {
  return { total: 0, installed: 0, online: 0, commissioned: 0, completed: 0 };
}

function parseCameras(wb: XLSX.WorkBook): {
  cameras: Record<string, CameraStage>;
  warnings: string[];
} {
  const v = makeView(wb, CAMERA_SHEET);
  const cStatus = v.col(STATUS);
  const cStage = v.col(STAGE);
  const cInstalled = v.col({ exact: ["INSTALLED"] });
  const cOnline = v.col({ exact: ["ONLINE"] });
  const cEnrolled = v.col({ exact: ["ENROLLED"] });
  const cFov = v.col({ exact: ["FOV"] });

  // A camera is "complete" only when all four tick-boxes are ticked. This needs
  // all four columns to exist; otherwise we fall back to the STATUS lifecycle.
  const tickBased = cInstalled >= 0 && cOnline >= 0 && cEnrolled >= 0 && cFov >= 0;

  const cameras: Record<string, CameraStage> = {};
  const warnings: string[] = [];

  for (const r of v.rows) {
    const stage = normalizeStage(r[cStage]);
    const s = (cameras[stage] ??= emptyCameraStage());
    const rank = statusRank(r[cStatus]);

    const inst = cInstalled >= 0 ? isTrue(r[cInstalled]) : rank >= 1;
    const onl = cOnline >= 0 ? isTrue(r[cOnline]) : rank >= 2;
    const enr = cEnrolled >= 0 ? isTrue(r[cEnrolled]) : rank >= 3;
    const fov = cFov >= 0 ? isTrue(r[cFov]) : false;

    s.total += 1;
    if (inst) s.installed += 1;
    if (onl) s.online += 1;
    if (enr) s.enrolled += 1;
    if (fov) s.fov += 1;

    const complete = tickBased ? inst && onl && enr && fov : rank >= 4;
    if (complete) s.completed += 1;
  }

  if (cInstalled < 0) {
    warnings.push(
      "Cameras: no INSTALLED column found in the sheet — Installed is derived from STATUS (anything past Pending).",
    );
  }
  for (const [stage, s] of Object.entries(cameras)) {
    if (s.online > s.installed) {
      warnings.push(
        `Cameras ${stage}: ${s.online} online but only ${s.installed} installed — check the INSTALLED ticks for this stage.`,
      );
    }
  }
  return { cameras, warnings };
}

function parseDoors(wb: XLSX.WorkBook): {
  doors: Record<string, DoorStage>;
  warnings: string[];
} {
  const v = makeView(wb, DOOR_SHEET);
  const cStatus = v.col(STATUS);
  const cStage = v.col(STAGE);
  const cInstalled = v.col({ exact: ["INSTALLED"] });
  const cOnline = v.col({ exact: ["ONLINE"] });
  const cCommissioned = v.col({ exact: ["COMMISSIONED"] });

  // A door is "complete" only when Installed, Online and Commissioned are all
  // ticked. Needs all three columns; otherwise fall back to the STATUS ladder.
  const tickBased = cInstalled >= 0 && cOnline >= 0 && cCommissioned >= 0;

  const doors: Record<string, DoorStage> = {};
  const warnings: string[] = [];

  for (const r of v.rows) {
    const stage = normalizeStage(r[cStage]);
    const s = (doors[stage] ??= emptyDoorStage());
    const rank = statusRank(r[cStatus]);

    const inst = cInstalled >= 0 ? isTrue(r[cInstalled]) : rank >= 1;
    const onl = cOnline >= 0 ? isTrue(r[cOnline]) : rank >= 2;
    const comm = cCommissioned >= 0 ? isTrue(r[cCommissioned]) : rank >= 4;

    s.total += 1;
    if (inst) s.installed += 1;
    if (onl) s.online += 1;
    if (comm) s.commissioned += 1;

    const complete = tickBased ? inst && onl && comm : rank >= 4;
    if (complete) s.completed += 1;
  }

  const usingStatusOnly = cInstalled < 0 && cOnline < 0 && cCommissioned < 0;
  const totalInstalled = Object.values(doors).reduce((a, s) => a + s.installed, 0);
  if (usingStatusOnly && Object.keys(doors).length > 0 && totalInstalled === 0) {
    warnings.push(
      "Doors: no progress columns in the sheet and every door still Pending in STATUS — all door metrics read 0% until the rollout begins.",
    );
  }
  return { doors, warnings };
}

/**
 * Parse a workbook buffer into a Snapshot (without asOf, which the caller sets).
 */
export function parseMatrix(
  buffer: ArrayBuffer | Buffer,
  sourceFile: string,
): Omit<Snapshot, "asOf"> {
  const wb = XLSX.read(buffer, { type: "buffer" });
  const cam = parseCameras(wb);
  const door = parseDoors(wb);

  return {
    generatedAt: new Date().toISOString(),
    sourceFile,
    cameras: cam.cameras,
    doors: door.doors,
    warnings: [...cam.warnings, ...door.warnings],
  };
}
