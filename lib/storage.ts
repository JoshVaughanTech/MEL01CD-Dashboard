import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";
import type { Snapshot, SnapshotMeta } from "./types";

/**
 * Dated-snapshot storage.
 *
 * In production (Vercel) snapshots live in Vercel Blob. For local development
 * with no BLOB_READ_WRITE_TOKEN, they fall back to ./.data/snapshots/*.json so
 * the whole app can be run and tested offline.
 *
 * Keys:
 *   snapshots/<YYYY-MM-DD>.json   one per upload (overwritten if same day)
 *   snapshots/index.json          lightweight list of {asOf, generatedAt, sourceFile}
 */

const PREFIX = "snapshots";
const INDEX_KEY = `${PREFIX}/index.json`;
const useBlob = !!process.env.BLOB_READ_WRITE_TOKEN;

const LOCAL_DIR = path.join(process.cwd(), ".data");

interface IndexFile {
  snapshots: SnapshotMeta[];
}

// ---------- Blob backend ----------

async function blobWrite(key: string, obj: unknown): Promise<void> {
  const { put } = await import("@vercel/blob");
  await put(key, JSON.stringify(obj), {
    access: "public",
    // Deterministic pathname so the same date overwrites in place.
    addRandomSuffix: false,
    contentType: "application/json",
  });
}

async function blobRead<T>(key: string): Promise<T | null> {
  const { list } = await import("@vercel/blob");
  const { blobs } = await list({ prefix: key, limit: 1 });
  const hit = blobs.find((b) => b.pathname === key);
  if (!hit) return null;
  const res = await fetch(hit.url, { cache: "no-store" });
  if (!res.ok) return null;
  return (await res.json()) as T;
}

// ---------- Local FS backend ----------

async function localWrite(key: string, obj: unknown): Promise<void> {
  const file = path.join(LOCAL_DIR, key);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(obj, null, 2), "utf8");
}

async function localRead<T>(key: string): Promise<T | null> {
  try {
    const file = path.join(LOCAL_DIR, key);
    const txt = await fs.readFile(file, "utf8");
    return JSON.parse(txt) as T;
  } catch {
    return null;
  }
}

// ---------- Backend-agnostic helpers ----------

function writeJson(key: string, obj: unknown): Promise<void> {
  return useBlob ? blobWrite(key, obj) : localWrite(key, obj);
}

function readJson<T>(key: string): Promise<T | null> {
  return useBlob ? blobRead<T>(key) : localRead<T>(key);
}

async function readIndex(): Promise<IndexFile> {
  return (await readJson<IndexFile>(INDEX_KEY)) ?? { snapshots: [] };
}

// ---------- Public API ----------

export async function saveSnapshot(snap: Snapshot): Promise<void> {
  const key = `${PREFIX}/${snap.asOf}.json`;
  await writeJson(key, snap);

  const index = await readIndex();
  const meta: SnapshotMeta = {
    asOf: snap.asOf,
    generatedAt: snap.generatedAt,
    sourceFile: snap.sourceFile,
  };
  const next = index.snapshots.filter((s) => s.asOf !== snap.asOf);
  next.push(meta);
  next.sort((a, b) => (a.asOf < b.asOf ? 1 : -1)); // newest first
  await writeJson(INDEX_KEY, { snapshots: next });
}

/** All snapshot dates, newest first. */
export async function listSnapshots(): Promise<SnapshotMeta[]> {
  const index = await readIndex();
  return index.snapshots;
}

export async function getSnapshot(asOf: string): Promise<Snapshot | null> {
  return readJson<Snapshot>(`${PREFIX}/${asOf}.json`);
}

export async function getLatestSnapshot(): Promise<Snapshot | null> {
  const list = await listSnapshots();
  if (list.length === 0) return null;
  return getSnapshot(list[0].asOf);
}

export const storageMode = useBlob ? "blob" : "local";
