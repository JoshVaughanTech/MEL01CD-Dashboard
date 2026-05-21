import * as XLSX from "xlsx";
import type { CameraStage, DoorStage, Snapshot } from "./types";

/**
 * Parser for the "MEL01CD - Programming Matrix" workbook.
 *
 * Layout discovered from the live file (WIP-2):
 *  - Sheet "C2. CCTV - Cameras": header on row 3, data from row 4.
 *      A = STATUS, B = PROJECT SP STAGE, Z = ONLINE, AA = ENROLLED, AB = FOV.
 *  - Sheet "B2. EACS - Doors":  header on row 3, data from row 4.
 *      A = STATUS, B = PROJECT SP STAGE. (No boolean columns — progress is
 *      derived entirely from STATUS.)
 *
 * A row counts as a real device only when STATUS (col A) is non-empty. This is
 * the rule that reproduces the known record totals (451 cameras / 296 doors).
 *
 * STATUS lifecycle (from the sheet's own legend), treated as an ordered ladder:
 *   Pending -> Installed -> Online -> In Genetec -> Completed
 */

const CAMERA_SHEET = "C2. CCTV - Cameras";
const DOOR_SHEET = "B2. EACS - Doors";

// 0-based column indexes.
const COL_STATUS = 0; // A
const COL_STAGE = 1; // B
const COL_CAM_ONLINE = 25; // Z
const COL_CAM_ENROLLED = 26; // AA
const COL_CAM_FOV = 27; // AB

const HEADER_ROW_INDEX = 2; // row 3 (0-based)

type Row = unknown[];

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
  const s = asString(raw).toUpperCase();
  if (s === "" || s === "NA" || s === "N/A" || s === "TBC" || s === "UNASSIGNED") {
    return "Unassigned";
  }
  return s;
}

function readSheetRows(wb: XLSX.WorkBook, sheetName: string): Row[] {
  const ws = wb.Sheets[sheetName];
  if (!ws) {
    throw new Error(
      `Sheet "${sheetName}" not found. Found sheets: ${wb.SheetNames.join(", ")}`,
    );
  }
  const rows = XLSX.utils.sheet_to_json<Row>(ws, {
    header: 1,
    blankrows: false,
    defval: "",
  });
  // Drop the title/header rows; keep only data rows that have a STATUS value.
  return rows
    .slice(HEADER_ROW_INDEX + 1)
    .filter((r) => asString(r[COL_STATUS]) !== "");
}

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
  const rows = readSheetRows(wb, CAMERA_SHEET);
  const cameras: Record<string, CameraStage> = {};
  const warnings: string[] = [];

  for (const r of rows) {
    const stage = normalizeStage(r[COL_STAGE]);
    const s = (cameras[stage] ??= emptyCameraStage());
    const rank = statusRank(r[COL_STATUS]);
    const online = isTrue(r[COL_CAM_ONLINE]);

    s.total += 1;
    if (rank >= 1) s.installed += 1;
    if (online) s.online += 1;
    if (isTrue(r[COL_CAM_ENROLLED])) s.enrolled += 1;
    if (isTrue(r[COL_CAM_FOV])) s.fov += 1;
    if (rank >= 4) s.completed += 1;
  }

  // Data-quality check: a camera reporting Online cannot physically be
  // un-installed. Flag stages where the ONLINE flag outruns the STATUS field.
  for (const [stage, s] of Object.entries(cameras)) {
    if (s.online > s.installed) {
      warnings.push(
        `Cameras ${stage}: ${s.online} online by camera flag but only ${s.installed} marked Installed+ in STATUS — STATUS likely lagging.`,
      );
    }
  }

  return { cameras, warnings };
}

function parseDoors(wb: XLSX.WorkBook): {
  doors: Record<string, DoorStage>;
  warnings: string[];
} {
  const rows = readSheetRows(wb, DOOR_SHEET);
  const doors: Record<string, DoorStage> = {};
  const warnings: string[] = [];

  for (const r of rows) {
    const stage = normalizeStage(r[COL_STAGE]);
    const s = (doors[stage] ??= emptyDoorStage());
    const rank = statusRank(r[COL_STATUS]);

    s.total += 1;
    if (rank >= 1) s.installed += 1;
    if (rank >= 2) s.online += 1;
    if (rank >= 4) {
      s.commissioned += 1;
      s.completed += 1;
    }
  }

  const totalInstalled = Object.values(doors).reduce((a, s) => a + s.installed, 0);
  if (Object.keys(doors).length > 0 && totalInstalled === 0) {
    warnings.push(
      "Doors: every door is still Pending in STATUS — door rollout has not started, so all door metrics read 0%.",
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
