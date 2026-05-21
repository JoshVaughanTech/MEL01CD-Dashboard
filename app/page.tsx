import Link from "next/link";
import { getLatestSnapshot, getSnapshot, listSnapshots } from "@/lib/storage";
import Dashboard from "./dashboard";

// Data changes on upload; never serve a stale cached render.
export const dynamic = "force-dynamic";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const { date } = await searchParams;
  const snapshots = await listSnapshots();
  const snapshot = date ? await getSnapshot(date) : await getLatestSnapshot();

  if (!snapshot) {
    return (
      <div className="wrap">
        <header className="header">
          <div>
            <div className="h-title">Security Programming Matrix</div>
            <div className="h-project">MEL01CD — Stakeholder Dashboard</div>
            <div className="h-sub">Programming progress by SP stage · CCTV cameras &amp; EACS doors</div>
          </div>
        </header>
        <div className="empty">
          <h2>No data yet</h2>
          <p>Upload the latest Programming Matrix workbook to populate the dashboard.</p>
          <Link className="btn" href="/admin">Go to upload &rarr;</Link>
        </div>
      </div>
    );
  }

  return <Dashboard snapshot={snapshot} snapshots={snapshots} />;
}
