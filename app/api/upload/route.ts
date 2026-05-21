import { NextResponse } from "next/server";
import { parseMatrix } from "@/lib/parse-matrix";
import { saveSnapshot } from "@/lib/storage";
import type { Snapshot } from "@/lib/types";

// xlsx + Blob + fs all need the Node runtime, not Edge.
export const runtime = "nodejs";
export const maxDuration = 30;

function todayISO(): string {
  // Australia/Melbourne local date (the project is MEL).
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Australia/Melbourne",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  return parts; // en-CA yields YYYY-MM-DD
}

export async function POST(req: Request) {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected) {
    return NextResponse.json(
      { ok: false, error: "Server is missing ADMIN_PASSWORD. Set it in the environment." },
      { status: 500 },
    );
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ ok: false, error: "Expected multipart form data." }, { status: 400 });
  }

  const password = String(form.get("password") ?? "");
  if (password !== expected) {
    return NextResponse.json({ ok: false, error: "Incorrect password." }, { status: 401 });
  }

  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ ok: false, error: "No file uploaded." }, { status: 400 });
  }
  if (!/\.xlsx?$/i.test(file.name)) {
    return NextResponse.json(
      { ok: false, error: "Please upload an Excel workbook (.xlsx)." },
      { status: 400 },
    );
  }

  const asOfRaw = String(form.get("asOf") ?? "").trim();
  const asOf = /^\d{4}-\d{2}-\d{2}$/.test(asOfRaw) ? asOfRaw : todayISO();

  let snapshot: Snapshot;
  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const parsed = parseMatrix(buffer, file.name);
    snapshot = { asOf, ...parsed };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to parse workbook.";
    return NextResponse.json({ ok: false, error: msg }, { status: 422 });
  }

  try {
    await saveSnapshot(snapshot);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to save snapshot.";
    return NextResponse.json({ ok: false, error: "Storage error: " + msg }, { status: 500 });
  }

  const camTotal = Object.values(snapshot.cameras).reduce((a, s) => a + s.total, 0);
  const doorTotal = Object.values(snapshot.doors).reduce((a, s) => a + s.total, 0);
  const camOnline = Object.values(snapshot.cameras).reduce((a, s) => a + s.online, 0);

  return NextResponse.json({
    ok: true,
    asOf: snapshot.asOf,
    summary: {
      cameras: camTotal,
      camerasOnline: camOnline,
      doors: doorTotal,
      stages: {
        cameras: Object.keys(snapshot.cameras).length,
        doors: Object.keys(snapshot.doors).length,
      },
    },
    warnings: snapshot.warnings,
  });
}
