# Reunite — Real-Time Lost & Found System

[![Node.js](https://img.shields.io/badge/Runtime-Node.js_+_Express-339933?logo=nodedotjs&logoColor=white)](package.json)
[![WebSockets](https://img.shields.io/badge/Real--Time-ws_WebSockets-010101?logo=socketdotio&logoColor=white)](server.js)
[![SQLite](https://img.shields.io/badge/Database-SQLite3-003B57?logo=sqlite&logoColor=white)](database.js)
[![PDFKit](https://img.shields.io/badge/Docs-PDFKit-EF4444)](generate_pdf.js)

**Reunite** is a real-time lost-and-found asset recovery platform powered by **Express, WebSockets (`ws`), and SQLite3**. It synchronizes item listings, ownership claims, notifications, and simulated email alerts live across every connected browser session.

---

## System Highlights

- **Real-Time State Sync (`ws`)**: Connected clients receive `init_state` on handshake and live `state_updated` broadcasts whenever items, claims, notifications, or emails change—alongside a live network status badge in the navbar.
- **Automated Smart Matchmaking (`runSmartMatchmaking`)**: Whenever a Lost or Found item is posted via `POST /api/items`, the server scores it against opposite-status items using weighted heuristics:
  - **Category match**: `35` pts (required baseline)
  - **Title keyword overlap**: up to `30` pts
  - **Tag overlap**: up to `20` pts
  - **Location keyword match** (e.g., library, gym, cafeteria, park, subway): up to `15` pts
  - Matches scoring **`>= 45%`** automatically create a notification and dispatch mock email alerts to both reporters.
- **Interactive Campus/Zone Map (`app.js`)**: Plots clickable location nodes (*University Library 2nd Floor*, *Library Cafe Area*, *Metro Park Dog Play Zone*, *Science Building Cafeteria*, *Main Gym Entrance*, *Student Lounge Complex*) for visual browsing and reporting.
- **Ownership Claim & Verification Workflow**:
  - Claimants submit proof via `POST /api/items/:id/claim`, transitioning the item to `Claimed - Verification Pending`.
  - Admins approve (`POST /api/claims/:id/approve` → `Claimed`) or decline (`POST /api/claims/:id/decline` → restores original `Lost`/`Found` status).
- **Live Email Simulator & Notification Center**: Built-in dropdown drawers display generated match emails (`mock_emails` table) and unread system alerts (`notifications` table).
- **Lightweight User Accounts (`POST /api/login`)**: Logs in seeded users or auto-registers new usernames in SQLite.

---

## Project Structure

```text
lost-and-found-system/
├── server.js               # Express REST API, WebSocket broker & matchmaking engine (Port 3004)
├── database.js             # SQLite3 setup & initial seed data (reunite.db)
├── reunite.db              # Persistent SQLite database (users, items, notifications, claims, mock_emails)
├── index.html              # Single-page UI (Dashboard, Listings, Admin Console, Modals)
├── app.js                  # WebSocket client, interactive map, tag vocabulary & UI state
├── style.css               # Glassmorphic dark UI styling
├── generate_pdf.js         # Standalone PDFKit script to generate reunite_project_abstract.pdf
├── package.json            # express, sqlite3, ws, pdfkit
├── run.bat / run-reunite.bat / RUN_ON_ANY_PC.bat
```

---

## Getting Started

### Standard Node.js

```bash
npm install
npm start
```

Open **`http://localhost:3004`** in multiple browser tabs to observe live WebSocket synchronization.

### Windows Quick Launch

Double-click **`run.bat`** or **`run-reunite.bat`** to start `server.js` on port `3004` and launch `http://127.0.0.1:3004`.

### Generate PDF Summary (Optional)

```bash
node generate_pdf.js
```

Creates `reunite_project_abstract.pdf` in the project root using PDFKit.

---

## Environment Variables & Endpoints

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `3004` | HTTP & WebSocket server port in `server.js` |

| Endpoint | Method | Description |
| :--- | :--- | :--- |
| `/api/items` | `GET` / `POST` | List all items or report a new Lost/Found item (triggers matchmaking) |
| `/api/items/:id/claim` | `POST` | Submit an ownership claim with verification details |
| `/api/claims` | `GET` | Fetch all claim records |
| `/api/claims/:id/approve` | `POST` | Approve a claim and mark item `Claimed` |
| `/api/claims/:id/decline` | `POST` | Reject a claim and restore the item's original status |
| `/api/notifications` | `GET` | List notifications |
| `/api/notifications/read-all` | `POST` | Mark all notifications as read |
| `/api/emails` | `GET` | Retrieve simulated match emails |
| `/api/login` | `POST` | Sign in or auto-register a reporter profile |
