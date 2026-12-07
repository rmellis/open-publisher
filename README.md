# OpenPublisher Document Conversion Server

Backend Node.js conversion server for **OpenPublisher** (`openpublisher.app`). It receives `.pub`, `.pubx`, `.doc`, and `.docx` uploads forwarded through a **Cloudflare Quick Tunnel**, converts them using local headless **LibreOffice**, and returns Base64-encoded PDF data (plus optional structured layout data for Publisher files) back to the OpenPublisher web app.

It also includes a **local web monitoring dashboard** (so the server can run headless without a physical monitor attached) and an automated **content-safety moderation system** that screens incoming filenames, immediately rejects and deletes flagged uploads by default (writing only a metadata audit record in `blocked/`), or optionally quarantines non-severe categories for manual review, and returns a compatible notice PDF to the uploader.

---

## How the System Works

1. **Tunnel Exposure (`start-cloudflare.bat`):**
   `cloudflared.exe` opens a temporary Cloudflare Quick Tunnel (`cloudflared.exe tunnel --url http://localhost:3000`) and generates a `trycloudflare.com` HTTPS URL that OpenPublisher points to.
   *Note: This project intentionally uses Quick Tunnels rather than a static/named tunnel URL. Port `3000` only exposes the conversion endpoints and a minimal `{ ok: true }` root response; the monitoring dashboard runs privately on port `3001`.*
2. **Upload Reception & Backpressure (`server.js`):**
   Express runs with `trust proxy = 1` and resolves the real client IP via `CF-Connecting-IP` -> first `X-Forwarded-For` -> `req.socket.remoteAddress`. Incoming `multipart/form-data` uploads on `POST /api/convert-pub` (`pubFile`) and `POST /api/convert-doc` (`docFile`) are guarded by:
   - Per-IP inflight cap (`MAX_PER_IP_INFLIGHT`, default `3` -> HTTP `429`),
   - Global queue depth cap (`MAX_QUEUE_SIZE`, default `15` -> HTTP `503`) and queue wait timeout (`MAX_QUEUE_WAIT_MS`, default `45000` ms -> HTTP `503`),
   - Upload size limit (`MAX_UPLOAD_MB`, default `50` MB -> HTTP `413`),
   - Premature disconnect cancellation via `res.on('close')` (checking `!res.writableEnded`): queued jobs whose client disconnects are cancelled immediately and their temp files deleted without consuming a worker slot.
   Multer `diskStorage` writes pure ASCII unique temp filenames into `uploads/` (preserving the original lowercase `.pub`/`.pubx`/`.doc`/`.docx` extension so LibreOffice picks the exact import filter immediately), while keeping the decoded UTF-8 `originalname` in memory for moderation, dashboard logs, and JSON titles.
3. **Pre-Conversion Safety Screening (`moderation.js`):**
   Before LibreOffice touches any file, `screenFilename()` checks the decoded filename against `moderation-rules.json` (or `MODERATION_RULES_PATH`; if no rules file is present, screening allows all files cleanly out of the box):
   - **If flagged (`"action": "delete"`, the safe default):** The temp upload is immediately unlinked from disk without saving any binary, a metadata-only `.rejected.meta.json` audit record is written in `blocked/`, a `REJECTED` alert is pushed to the dashboard sidebar, and a pure-JS PDF notice is returned advising the uploader of the rejection and deletion.
   - **If flagged (`"action": "quarantine"`, optional opt-in):** The file is moved into `blocked/` with a `.meta.json` audit record for manual review, a `QUARANTINED` alert is pushed to the dashboard sidebar, and a quarantine notice PDF is returned.
   - **If clean:** The job enters the parallel LibreOffice worker pool.
4. **Parallel LibreOffice Worker Pool (`server.js`):**
   Up to `WORKER_COUNT` (default `3`) conversions run in parallel, each bound to a persistent isolated user profile (`lo-profiles/worker-0`, `worker-1`, `worker-2`) passed via `-env:UserInstallation=file:///...` with fast headless flags (`--headless --nologo --nofirststartwizard --norestore --nodefault`).
   - Direct `child_process.spawn(..., { windowsHide: true })` avoids `cmd.exe` wrappers so Node holds the exact `soffice.exe` PID.
   - Split timeouts: `LIBREOFFICE_PDF_TIMEOUT_MS` (default `60000` ms) for primary PDF export and `LIBREOFFICE_ODG_TIMEOUT_MS` (default `25000` ms) for optional `.odg` extraction, with captured `stdout`/`stderr` bounded to the last 16 KB.
   - Cloudflare 100-second time-budget guard: in `/api/convert-pub`, if elapsed time after the primary PDF finishes already exceeds `ODG_SKIP_AFTER_ELAPSED_MS` (default `65000` ms), the optional `--convert-to odg` step is skipped so Cloudflare Quick Tunnel never hits a 100s `524` timeout.
   - Output lookup resolves `path.parse(inputPath).name + '.pdf'` / `'.odg'` (basename without extension) with a safe directory-scan fallback.
   - On timeout (or `SIGINT`/`SIGTERM` graceful shutdown), Windows kills the full process tree (`taskkill /PID <pid> /T /F`) and deletes any leftover `.lock` / `.~lock.*` file in that worker's profile before releasing the slot back to the pool.
   - `.pub` / `.pubx`: Converted to PDF, plus optional `.odg` conversion and XML/ZIP parsing (`extractOdgStructure`) to extract clean embedded images and deduplicated text frames (`deduplicateShadowFrames`, `sanitizePublisherText`).
   - `.doc` / `.docx`: Converted to PDF via LibreOffice's `writer_pdf_Export` filter.
5. **Response & Cleanup:**
   The server returns JSON (`{ title, pdfData, ... }`) and removes temporary files from `uploads/` in a `finally` block (unless moved to `blocked/`). On startup, `server.js` sweeps any leftover temp files or `out_*` folders in `uploads/`, and an unref'd 30-minute background sweeper cleans orphaned items older than 30 minutes (never touching `blocked/` or `lo-profiles/`).

---

## Project Structure

| File / Folder | Purpose |
| :--- | :--- |
| `server.js` | Split Express 5 servers: public conversion API on `PORT` (`3000`) and private LAN monitor on `MONITOR_PORT` (`3001`), parallel LibreOffice worker pool (`spawn` + `taskkill`), UTF-8 Multer storage, ODG structure extractor, and temp cleanup. |
| `monitor.js` | Console stream interceptor (`log`/`warn`/`error`), multi-worker job tracker, Server-Sent Events (`/api/events`), 2-hour inactivity watchdog, and local LibreOffice / `cloudflared.exe` health checks. |
| `moderation.js` | Filename screening engine, immediate reject-and-delete (`*.rejected.meta.json`) or optional quarantine (`blocked/`), and pure-JS PDF 1.4 notice generator. |
| `moderation-rules.example.json` | Self-explanatory moderation template (`contactEmail`, `allowlist`, and categories with `"action": "delete"` or `"quarantine"`). Copy to `moderation-rules.json` (gitignored) or set `MODERATION_RULES_PATH`. |
| `pub-shape-sidecar.js` / `pub-table-sidecar.js` | Original OpenPublisher GNU GPL v2 sidecars for modern Microsoft Publisher 2000+ (`0x2C`) / MS-ODRAW `EscherStm` shapes and tables. |
| `pub-legacy-sidecar.js` | Clean-room legacy Publisher 95/97/98 (`0x22`) recovery sidecar written from the MPL-2.0 `alosslessdev/mspub-file-format` specification. |
| `public/index.html` | Single-file monitoring dashboard served privately on `MONITOR_PORT` (`3001`) at `GET /` and `GET /monitor`, styled to match `stats.openpublisher.app`. Only external request is Google Fonts (falls back to system fonts if offline). |
| `public/assets/inappv5.svg` | Official white OpenPublisher printer icon (from `openpublisher.app/ui/icons/inappv5.svg`). Used in the gauge, hero watermark and empty states. |
| `public/assets/favicon.svg` | Official OpenPublisher logo (from `openpublisher.app/favicon.svg`). Used as the topbar logo, footer logo and browser tab icon. |
| `start-cloudflare.bat` | Launches `cloudflared.exe tunnel --url http://localhost:3000` with restart prompt on exit. |
| `OpenPublisherPubSupport.bat` / `OpenPublisher-pub-doc-docx-Support.bat` | Windows batch launchers that run `node server.js` in a restart loop. |
| `cloudflared.exe` | Cloudflare Tunnel Windows binary. |
| `lo-profiles/` | Persistent isolated LibreOffice worker profiles (`worker-0`, `worker-1`, `worker-2`); stale `.lock` files are auto-cleaned on startup and timeout. |
| `uploads/` | Temporary scratch directory for incoming uploads (preserving real extensions) and LibreOffice output (auto-cleaned per job). |
| `blocked/` | Local moderation audit directory storing metadata-only `.rejected.meta.json` records (and optional quarantined files when `"action": "quarantine"` is explicitly configured). |
| `conversion-stats.json` | Runtime persistent lifetime `.pub` conversion counter file (auto-created on conversion/shutdown, gitignored). |

---

## Prerequisites & Running Locally

### Requirements
- **Node.js & npm**
- **LibreOffice** (`soffice.exe` at `C:\Program Files\LibreOffice\program\soffice.exe`, `C:\Program Files (x86)\LibreOffice\program\soffice.exe`, macOS/Linux standard paths, or custom `LIBREOFFICE_PATH`)
- **`cloudflared.exe`** (already included in the project root for Windows)

### Starting the Server
1. Install Node dependencies (first time only):
   ```powershell
   npm install
   ```
   Installed packages in `package.json`: `express`, `multer`, `cors`, `adm-zip`, `@xmldom/xmldom`.
2. Start the Node conversion server:
   - Double-click `OpenPublisherPubSupport.bat` (or `OpenPublisher-pub-doc-docx-Support.bat`), or run:
     ```powershell
     node server.js
     ```
3. Start the Cloudflare Quick Tunnel:
   - Double-click `start-cloudflare.bat` (or run `cloudflared.exe tunnel --url http://localhost:3000`) and update OpenPublisher's frontend with the generated `trycloudflare.com` URL.

### Accessing the Local Monitor
Once `server.js` is running, open any browser on the same machine or local network on the private monitor port (`3001`):
- **On the host machine:** `http://localhost:3001/` (or `http://localhost:3001/monitor`)
- **From another device on your LAN:** `http://<server-lan-ip>:3001/`
- **Not exposed on the Quick Tunnel:** Port `3000` only serves `POST /api/convert-pub`, `POST /api/convert-doc`, and a minimal `GET /` (`{ "ok": true }`).

---

## Monitoring Dashboard Guide

The dashboard in `public/index.html` mirrors console output and tracks system health in real time over Server-Sent Events (`/api/events`).

### Design and Hero Status
The page follows the same visual language as the public status page (`stats.openpublisher.app`): deep teal canvas with a 48px grid, frosted sticky topbar, a DTP-style hero card (ruler, margin guides, rotated selection box around the headline) and a circular health gauge. The hero changes tone automatically so you can read the state at a glance from across a room:

| Hero state | Tone | Trigger | Gauge shows |
| :--- | :--- | :--- | :--- |
| Conversion server operational | Teal | Normal running | Success rate (succeeded / (succeeded + failed)) |
| Quick tunnel not running | Amber | `cloudflared.exe` not detected on this machine | `TUNNEL` |
| No documents in 2+ hours | Amber | Inactivity watchdog fired | `IDLE` |
| LibreOffice not found | Red | `soffice` missing | `ENGINE` |
| Server connection offline | Red | Browser lost contact with `server.js` | `OFFLINE` |

Other design elements: a "Last 30 documents" bar chart (one bar per document, colored by outcome, mirrors the 30-day uptime bars on the status page), a "Documents" card tracking lifetime `.pub` conversions (persisted in `conversion-stats.json`, gitignored) alongside the current session count, a "Next check" countdown to the next 30-second health check, and a Local/UTC toggle on the "Last checked" tile.

The logo and icon are the real brand SVGs stored in `public/assets/`. If the brand assets change, re-download them from the URLs listed in the project structure table.

### 1. Live Conversions & Console Output
- **Live Conversions tab:** Shows active (`Converting`), waiting (`Queued`), and completed jobs (`Success`, `Warning`, `Failed`, `Quarantined`) with file format badges, byte sizes (input -> PDF), duration, and filter pills (`All`, `.pub / .pubx`, `.doc / .docx`, `Quarantined`, `Errors & Warnings`).
- **Console Output tab:** Mirrors raw `console.log`, `console.warn`, and `console.error` lines just like the terminal window, with search filtering, auto-scroll toggle, and clear button.

### 2. Offline & Inactivity Detection
- **Instant Browser Offline Alert:** The browser listens to 10-second SSE heartbeats plus a 15-second `GET /api/status` fallback check. If `server.js` stops or becomes unreachable, the UI immediately flips to a pulsing red `OFFLINE` banner, updates the tab title to `[OFFLINE] OpenPublisher Monitor`, logs the disconnect timestamp in the sidebar, and auto-reconnects when the server returns.
- **2-Hour Inactivity Watchdog:** Because OpenPublisher normally sends a near-constant stream of documents, `monitor.js` tracks time elapsed since the last incoming conversion (or since server boot if none arrived yet). If **2 hours** (`7,200,000` ms) pass with zero incoming documents:
  - A red `2-HOUR INACTIVITY ALERT` banner appears at the top of the dashboard.
  - A `2-Hour Inactivity Alert` entry is added to the sidebar.
  - The timer clears automatically as soon as a new document arrives, or manually via the **Acknowledge / Reset Timer** button (`POST /api/watchdog/acknowledge`).
- **Sound & Desktop Notifications:** Click **Enable Sound & Desktop Alerts** in the header to enable Web Audio API chimes and browser desktop notifications for offline events, 2-hour inactivity alerts, errors, and quarantined files.

### 3. Local Service Health Cards
- **LibreOffice:** Verifies `soffice.exe` (or `soffice` in `PATH`) exists on startup and every 30 seconds. Displays `Ready` or `Missing` (and raises a critical warning banner + sidebar error if missing).
- **Quick Tunnel (`cloudflared`):** On Windows, runs `tasklist /FI "IMAGENAME eq cloudflared.exe"` every 30 seconds (`Running` vs `Not Detected`). If `cloudflared.exe` was running and stops, a `Cloudflare Tunnel Stopped` warning appears in the sidebar immediately.

### 4. Errors, Warnings & Quarantined Sidebar
Every warning, conversion failure, LibreOffice error, offline event, and quarantined upload appears on the right sidebar with:
- Severity badge (`ERROR`, `WARNING`, `OFFLINE / ALERT`, `QUARANTINED`)
- Timestamp and relative age
- Associated filename
- Expandable **details** panel containing LibreOffice `stderr`/`stdout`, Node stack traces, or matched moderation rules and client IP.

### 5. Display Mode (Always-On / Wall Screen)
Click **Display mode** in the topbar (or press **`D`**, or open `http://localhost:3001/?display=1`) to switch into a single-screen, zero-scroll 3-column layout scaled cleanly to fit 1080p, 1440p, 4K, or smaller displays:
- **Left column:** Compact hero + gauge, all 4 metric cards, the Last 30 documents bar chart, and both service cards (`LibreOffice Engine` and `Cloudflare Quick Tunnel`).
- **Center column:** Both **Recent Documents** and **Live Terminal Stream** visible simultaneously without switching tabs.
- **Right column:** **Incidents & Quarantine** sidebar.
- **Kiosk extras:** Live wall clock in the topbar, optional fullscreen toggle button, automatic cursor hiding after 3 seconds of mouse inactivity, and `localStorage` persistence (`Esc` or **Exit display** returns to the normal scrollable page).

### 6. Single-Element Pop-Out Mode (Phones, Tablets & Side Windows)
Every card and panel on the standard view has a pop-out button (`↗`) in its header/corner that opens that single widget in a standalone window (or full-screen mobile tab) at `?focus=<widget>`:
- **Supported `?focus=` views:** `incidents`, `conversions`, `console`, `hero`, `watchdog`, `documents`, `speed`, `quarantine`, `bars`, `libreoffice`, `tunnel`.
- **Example for phone monitoring:** Bookmark `http://<server-lan-ip>:3001/?focus=incidents` on a phone or tablet to monitor **Incidents & Quarantine** full-screen while still keeping the live `ONLINE`/`OFFLINE` indicator and critical alert banners visible.
- **Built-in switcher & full-screen hide bar:** Use the dropdown pill in the focused topbar to jump directly between widgets, click **Full view** to return to the complete dashboard, or click the **`^`** button (press **`H`**, or add `&nonav=1`) to hide the top bar for a true chromeless full-screen view (tap the bottom-right **Show bar** pill or press **`H` / `Esc`** to bring it back).

---

## Architecture & Clean-Room Attribution

- **Modern Publisher 2000+ (`0x2C`) Support:** `server.js`, `pub-shape-sidecar.js`, and `pub-table-sidecar.js` are original OpenPublisher GNU GPL v2 modules that extract shapes, tables, and layout metadata from modern `.pub` / MS-ODRAW `EscherStm` streams and LibreOffice `.odg` output.
- **Legacy Publisher 95/97/98 (`0x22`) Support:** `pub-legacy-sidecar.js` is a clean-room Node.js implementation written from the MPL-2.0 [alosslessdev/mspub-file-format](https://github.com/alosslessdev/mspub-file-format) specification (`spec/` and `kaitai/` only) by [alosslessdev](https://github.com/alosslessdev).

---

## Content Safety Moderation (`blocked/`)

### How Screening Works (`moderation.js`)
1. `screenFilename(originalName)` extracts the filename stem, safely URI-decodes it, converts to lowercase, replaces separators (`_`, `-`, `.`, `+`, `/`, `\`) with spaces, and checks `allowlist` first.
2. It tests Unicode word-boundary regexes (`(?<![\p{L}\p{N}])...(?![\p{L}\p{N}])`) against the normalized stem across all categories configured in `moderation-rules.json` (or `MODERATION_RULES_PATH`). If no rules file exists, `DEFAULT_RULES.categories` is empty (`[]`), so the server runs cleanly out of the box without blocking any files.
3. For Latin keywords of 5 or more characters, it also checks a leetspeak-normalized copy (`0->o`, `1->i`, `3->e`, `4->a`, `5->s`, `7->t`, `@->a`, `$->s`).
4. Each category can specify `"action": "delete"` (the safe default whenever omitted or unrecognized) or `"action": "quarantine"`. If multiple categories match and any matched category uses `"delete"`, the strictest action (`"delete"`) wins.

### What Happens When a File Is Flagged
- **Default (`"action": "delete"`):**
  1. `rejectAndDeleteFile()` immediately unlinks the temporary upload from `uploads/` so the uploaded binary is never copied to `blocked/` or retained on disk.
  2. A small metadata-only audit record (`blocked/BLK-YYYYMMDD-HHMMSS-<HEX>.rejected.meta.json`) is written with `fileDeleted: true`.
  3. LibreOffice is **not** invoked, and a single-page PDF notice (`buildQuarantineNoticePdf`) is returned advising the uploader that the document was rejected and immediately deleted, with dispute instructions for `contactEmail`.
- **Optional (`"action": "quarantine"`):**
  1. `quarantineFile()` moves the upload into `blocked/BLK-YYYYMMDD-HHMMSS-<HEX>_<sanitized_filename>` with a companion `.meta.json` audit record.
  2. LibreOffice is **not** invoked, and a quarantine notice PDF is returned advising the uploader that the file is held for manual review.
- On server restart, `loadRecentBlocked()` reloads up to 50 recent records from `blocked/` (both `.rejected.meta.json` audit entries and quarantined `.meta.json` entries whose files still exist on disk).

### Customizing Rules & Exemptions
Copy `moderation-rules.example.json` to `moderation-rules.json` (gitignored) or set `MODERATION_RULES_PATH` to an external JSON file (changes hot-reload without restarting):
- **Exempt a false positive:** Add the exact filename or stem to `"allowlist"` (case-insensitive), e.g.:
  ```json
  "allowlist": ["annual_report_2026.pub", "history_lesson_notes"]
  ```
- **Add/remove keywords & actions:** Edit `"categories"` and set `"action"` to `"delete"` (recommended default) or `"quarantine"`.
- **Change dispute email:** Update `"contactEmail"` in your rules file or set `MODERATION_CONTACT_EMAIL`.

---

## What to Look Out For (Operations Checklist)

1. **Quick Tunnel URL Changes on Tunnel Restart:**
   Whenever `start-cloudflare.bat` restarts `cloudflared.exe`, Cloudflare assigns a **new** `trycloudflare.com` URL. If the tunnel dropped and restarted, make sure OpenPublisher is pointing to the new URL, or traffic will stop arriving and trigger the 2-hour inactivity watchdog.
2. **Split Public vs. Private Ports:**
   `cloudflared` forwards port `3000` (which only accepts conversion POSTs and returns `{ "ok": true }` on `GET /`). The monitoring dashboard and all live telemetry routes run strictly on `MONITOR_PORT` (`3001`) for LAN/local access only. Quarantined files in `blocked/` have no HTTP download route.
3. **Worker Pool & Timeout Recovery on Windows:**
   Primary PDF conversions time out after `60` seconds (`LIBREOFFICE_PDF_TIMEOUT_MS`) and optional `.odg` extractions after `25` seconds (`LIBREOFFICE_ODG_TIMEOUT_MS`). On timeout, the server runs `taskkill /PID <pid> /T /F` to terminate both `soffice.exe` and child `soffice.bin` processes, then removes any `.lock` file in that worker's `lo-profiles/worker-N` directory before releasing the slot.
4. **Disk Cleanup in `uploads/` and `blocked/`:**
   - Normal and failed conversions automatically delete their temporary files in `uploads/`. If the server ever crashes mid-conversion, check `uploads/` for leftover temp folders.
   - `blocked/` retains quarantined files indefinitely until an administrator manually reviews and deletes them. Deleting a file from `blocked/` (and its `.meta.json`) also prevents it from reappearing in the sidebar on future restarts.
5. **Optional ODG Extraction Warnings:**
   If `@xmldom/xmldom` or `adm-zip` are missing or a `.pub` file's `.odg` export fails or times out (`25s`), `/api/convert-pub` still returns the primary PDF and logs a `Warning` in the sidebar (`Optional ODG extraction skipped`).
6. **Reviewing Flagged Files Safely:**
   Never open untrusted quarantined `.pub`/`.doc`/`.docx` files blindly on a primary workstation with macros enabled. Inspect the `.meta.json` file first and open suspicious documents in an isolated viewer or sandboxed VM if needed.

---

## API & Environment Reference

### Public Endpoints (`PORT`, default `3000` - exposed via Quick Tunnel)
| Method & Path | Description |
| :--- | :--- |
| `GET /` | Minimal `{ "ok": true }` health JSON (never leaks filenames, stack traces, or local paths). |
| `POST /api/convert-pub` | Accepts `pubFile` (`multipart/form-data`). Returns `{ title, pdfData, odgVersion: 2, odgStatus, odgPageCount, pdfPageCount, twoPageSpread, coverPageAlone, extractedTextBoxCount, extractedImageCount, uniqueImageCount, pageCountMismatch, duplicateStoryPages, odgError, images, structuredPages, extractedImages }` (or notice PDF if flagged). |
| `POST /api/convert-doc` | Accepts `docFile` (`multipart/form-data`). Returns `{ title, pdfData }` (or quarantine notice PDF if flagged). |

### Private Monitoring Endpoints (`MONITOR_PORT`, default `3001` - LAN / Local Only)
| Method & Path | Description |
| :--- | :--- |
| `GET /` , `GET /monitor` | Serves the private web monitoring dashboard (`public/index.html`). |
| `GET /api/status` | Returns JSON snapshot `{ ok, state, jobsCount, issuesCount }`. |
| `GET /api/events` | Server-Sent Events stream (`init`, `ping`, `state`, `job`, `log`, `issue`, `issues_sync`, `logs_cleared`). |
| `POST /api/issues/dismiss` | Dismisses a sidebar issue (`{ id }`) or clears all (`{ all: true }`). |
| `POST /api/logs/clear` | Clears the in-memory console log buffer. |
| `POST /api/watchdog/acknowledge` | Resets/acknowledges the 2-hour inactivity watchdog timer. |

### Environment Variables
| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `PORT` | `3000` | Public conversion API port (must match `start-cloudflare.bat`). |
| `MONITOR_PORT` | `3001` | Private LAN monitoring dashboard port (not exposed via Quick Tunnel). |
| `WORKER_COUNT` | `3` | Number of parallel LibreOffice workers (`lo-profiles/worker-0..N`). |
| `LIBREOFFICE_PDF_TIMEOUT_MS` | `60000` (60s) | Hard timeout for primary PDF conversion before `taskkill /T /F`. |
| `LIBREOFFICE_ODG_TIMEOUT_MS` | `25000` (25s) | Hard timeout for optional `.odg` extraction before `taskkill /T /F`. |
| `ODG_SKIP_AFTER_ELAPSED_MS` | `65000` (65s) | Skip optional `.odg` pass if elapsed request time after PDF exceeds this budget (avoids Cloudflare 100s `524`). |
| `MAX_QUEUE_SIZE` | `15` | Maximum waiting jobs in the worker pool queue before returning HTTP `503`. |
| `MAX_PER_IP_INFLIGHT` | `3` | Maximum active + queued jobs per client IP before returning HTTP `429`. |
| `MAX_QUEUE_WAIT_MS` | `45000` (45s) | Maximum time a request waits in the queue before cancelling with HTTP `503`. |
| `MAX_UPLOAD_MB` | `50` | Maximum upload file size in MB before returning HTTP `413`. |
| `LIBREOFFICE_PATH` | Auto-detected | Override path to `soffice.exe` / `soffice`. |
| `INACTIVITY_ALERT_MS` | `7200000` (2 hours) | Milliseconds without incoming documents before triggering the inactivity alert. |
| `MODERATION_RULES_PATH` | `./moderation-rules.json` | Optional path to an external moderation rules JSON file. |
| `MODERATION_CONTACT_EMAIL` | `security@openpublisher.app` | Default dispute contact email shown on rejection/quarantine notice PDFs. |
| `STATS_FILE` | `./conversion-stats.json` | Persistent lifetime `.pub` conversion counter JSON file path. |
