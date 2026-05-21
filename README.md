# MEL01CD — Security Programming Dashboard

A live stakeholder dashboard for the MEL01CD security programming rollout (CCTV
cameras + EACS doors), updated by uploading the **Programming Matrix** Excel
workbook. Built with Next.js and deployed on Vercel.

## How it works

- **Public dashboard** (`/`) — anyone with the link sees the latest figures by SP
  stage. No login required to view.
- **Admin upload** (`/admin`) — password-protected. Drop in the latest `.xlsx`
  and the dashboard refreshes instantly. Each upload is saved as a dated snapshot,
  so past days remain available from the "as of" date selector.
- **Storage** — snapshots live in Vercel Blob in production. Locally (no Blob
  token) they fall back to `./.data/snapshots/*.json` so you can run everything
  offline.

## The Excel parser

`lib/parse-matrix.ts` reads two sheets from the workbook:

| Sheet | Used columns |
|-------|--------------|
| `C2. CCTV - Cameras` | `A` STATUS, `B` SP STAGE, `Z` ONLINE, `AA` ENROLLED, `AB` FOV |
| `B2. EACS - Doors`   | `A` STATUS, `B` SP STAGE |

Rules:

- Header is on **row 3**; data starts row 4.
- A row counts as a device only when **STATUS (col A) is non-empty** (this
  reproduces the known 451 / 296 record totals).
- STATUS is an ordered ladder: `Pending → Installed → Online → In Genetec →
  Completed`. "Installed" = anything past Pending; "Completed" = final status.
- Cameras use the dedicated Online/Enrolled/FOV boolean columns; doors have none,
  so all door metrics derive from STATUS.
- If a camera's ONLINE flag is set while its STATUS still reads Pending, a
  data-quality flag is raised on the dashboard.

If the workbook's column layout ever changes, update the column indexes and sheet
names at the top of `lib/parse-matrix.ts`.

## Local development

```bash
npm install
# .env.local already sets a dev password (mel01cd-dev) and blank Blob token
npm run dev          # http://localhost:3000
```

Upload the workbook at `/admin` (password `mel01cd-dev` locally).

## Environment variables

| Variable | Purpose |
|----------|---------|
| `ADMIN_PASSWORD` | Password required to upload on `/admin`. **Required in prod.** |
| `BLOB_READ_WRITE_TOKEN` | Vercel Blob token. Added automatically when you create + link a Blob store. Blank locally → uses `./.data`. |

## Deploy to Vercel

See the project setup notes — in short: import the repo on Vercel, create a Blob
store (Storage tab), set `ADMIN_PASSWORD`, and deploy. Daily updates are done by
uploading at `/admin` — no redeploy needed.
