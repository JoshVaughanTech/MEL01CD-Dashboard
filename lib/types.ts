// Shared types for the MEL01CD dashboard snapshots.

export interface CameraStage {
  total: number;
  installed: number; // STATUS >= Installed
  online: number; // ONLINE boolean column (Z)
  enrolled: number; // ENROLLED boolean column (AA)
  fov: number; // FOV boolean column (AB)
  completed: number; // STATUS == Completed
}

export interface DoorStage {
  total: number;
  installed: number; // STATUS >= Installed
  online: number; // STATUS >= Online
  commissioned: number; // STATUS == Completed
  completed: number; // STATUS == Completed (alias of commissioned)
}

export interface Snapshot {
  /** Date the data represents, YYYY-MM-DD. Used as the storage key and "as of" label. */
  asOf: string;
  /** ISO timestamp the snapshot was generated. */
  generatedAt: string;
  /** Original uploaded filename, for traceability. */
  sourceFile: string;
  cameras: Record<string, CameraStage>;
  doors: Record<string, DoorStage>;
  /** Data-quality notes auto-detected during parsing. */
  warnings: string[];
}

export interface SnapshotMeta {
  asOf: string;
  generatedAt: string;
  sourceFile: string;
}

/** Canonical SP stage order used across the UI. */
export const CAMERA_STAGE_ORDER = ["SP1", "SP2", "SP3", "SP4", "SP5", "SP6", "Unassigned"];
export const DOOR_STAGE_ORDER = ["SP1", "SP2", "SP3", "SP4", "SP5", "SP6", "Unassigned"];
