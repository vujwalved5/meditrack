# MediTrack Connected Prototype Walkthrough

Open the running prototype at `http://localhost:4174/` (served from `redesign-previews/ward-plan/`). All state lives in `sessionStorage` for the current browser session.

To start the server yourself:

```powershell
# Serves redesign-previews/ward-plan/index.html at http://localhost:4174/
node -e "const http=require('http'),fs=require('fs'),p=require('path'),r=p.resolve('redesign-previews/ward-plan');http.createServer((q,s)=>{let u=decodeURIComponent(q.url.split('?')[0]);let f=p.join(r,u==='/'?'index.html':u);if(!f.startsWith(r)||!fs.existsSync(f)){s.statusCode=404;return s.end();}const m={'.html':'text/html','.css':'text/css','.js':'application/javascript'};s.setHeader('Content-Type',m[p.extname(f)]||'application/octet-stream');fs.createReadStream(f).pipe(s);}).listen(4174,'127.0.0.1',()=>console.log('http://localhost:4174/'));"
```

## Repeatable Walkthrough

1. Open `http://localhost:4174/` — you land on **Sign in** (`#/login`).
2. Enter username `dr.rao` (Manager) and any password except `wrong`, then click **Sign in**. You land on **Floor Map** (`#/map`). Note the counts in the header and chips: `Equipment 61`, `Requests 4`, `Ready 34`, `In use 21`, `Due 5`, `Fault 1`.
3. Click **Scan QR** (header button on desktop, centre dock button on phones).
4. Click **Type the asset ID instead**, enter `MT-ICU-002`, and click **Find device**.
5. On the scan result card for `Infusion Pump A` (`MT-ICU-002`), click **Check out**.
6. On the **Room Picker**, tap **Bed 5**, then click **Check out to Bed 5**.
7. Verify on **Floor Map**: `MT-ICU-002` now appears at **Bed 5** with the blue **In use** shape, selection ring, and dashed walking path from Nurses' Station. Counts update everywhere to `Ready 33`, `In use 22`.
8. Click **Open full details** (desktop inspector) or tap the peek card then **Open full details** (phone) to open **Equipment Detail** (`#/equipment/MT-ICU-002`). Check that its room links back to the Floor Map and its **History** shows the `Checked Out` entry at `Bed 5` by `dr.rao`.
9. Open the **user menu** (initials button in the top-right header) -> **Demo tools** -> click **Staff**. Notice `Audit Log`, `Users`, and `AI Insights` disappear from the nav (and are blocked if visited directly).
10. Open **Equipment** (`#/equipment`), click **MT-ICU-003** (`Ventilator C`, held by `dr.mehta`), and click **Request equipment**. Enter a short note, optionally choose **Urgent**, and click **Submit request**. `Requests` count updates to `5` in the header nav, bell, and mobile dock.
11. Open the **user menu** -> **Demo tools** -> click **Manager**.
12. Open **Requests** (`#/requests`), find `nurse.priya`'s pending request for `MT-ICU-003`, and click **Approve**. The card collapses and `Requests` returns to `4` everywhere (`Approved` tab increments from `1` to `2`).
13. Open **Audit Log** (`#/audit-log`). Confirm both new actions appear at the top: `Request Approved` (`MT-ICU-003`, `dr.rao`), `Request Submitted` (`MT-ICU-003`, `nurse.priya`), and `Checked Out` (`MT-ICU-002`, `Bed 5`, `dr.rao`).
14. Open **AI Insights** (`#/insights`). Click **Locate** on any finding (for example `MT-RD-008`). You jump straight back to **Floor Map**, zoomed to that room with the selection ring and walking path.
15. Optional: open the **user menu** -> **Demo tools** -> **States page** to toggle `Live` / `Offline` / `Reconnecting`, click **Reset sample data** to restore the seed data, or click **Sign out** to return to **Sign in**.

## Demo Accounts

- `dr.rao` — Manager (all pages, condition editing, request approvals, cannot submit requests)
- `dr.mehta` — Senior Doctor (all except Users, daily Insights only, can submit and approve others' requests)
- `nurse.priya` — Staff (Floor Map, Equipment, Requests; can submit requests, cannot approve)
- Any password works except `wrong`, which previews the incorrect-credentials error.
