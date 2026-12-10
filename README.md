# ClaimAI Control Center - Interactive Public Demo

[![Live Demo](https://img.shields.io/badge/Live%20Demo-Cloudflare%20Workers-F38020?style=flat-square&logo=cloudflare&logoColor=white)](https://claimai-demo.avivashke95.workers.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-3.4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green?style=flat-square)](./LICENSE)

> **Privacy & Data Notice:** This repository is the **sanitized public portfolio edition** of ClaimAI Control Center. All clients, contacts, tickets, and tables are **100% synthetic sample data** stored locally in your browser's IndexedDB. No real customer data, production endpoints, or credentials are included.

A unified **B2B CRM, Product Operations, and Customer Delivery Control Center** consolidating sales pipelines, 360° customer lifecycle tracking, product roadmap & incident Kanban boards, role-based user portals, and an AI-powered spreadsheet ingestion studio.

**Live Interactive Demo:** [claimai-demo.avivashke95.workers.dev](https://claimai-demo.avivashke95.workers.dev)

---

## Key Features

- **Role-Based Portals & Live Role Simulator:** Granular RBAC (`Admin`, `Editor`, `Viewer`) with per-module permission matrix and instant role-switching preview.
- **Full-Lifecycle B2B CRM:** Fast search, multi-facet filtering, 360° Client Drawer with timestamped notes, CSV/Excel export, and direct links to associated product tickets.
- **Product & Delivery Control:** Dual **Table** and **Kanban Board** views (`Backlog → Open → In Progress → Done`) for bug triage, PRDs, and release milestones.
- **My Day - Action Center:** Daily priority queue highlighting SLA alerts, scheduled demos, and high-priority follow-ups.
- **AI Table Studio:** Drag-and-drop Excel / CSV / JSON ingestion (`xlsx`) with schema detection, column normalization, custom table creation, and CRM lead sync.
- **Executive Overview Dashboard:** Real-time funnel KPIs, critical defect counts, and agency workload distribution.

### Google integrations (you connect your own account)

The demo is local-first. The Google features need a Google account you control. The full Apps Script bridge ships in the app, so you copy it and run it in your own account. No shared credentials are in this repo.

- **Google Calendar:** reads the events of a day, shows them in the day view with owner colors, finds free slots, and creates a reminder or a demo meeting on the calendar with the client as a guest.
- **Gmail:** sends client mail from your own Gmail account, through the script bridge or the Gmail API.
- **Daily manager report:** an Apps Script trigger sends a summary of the day at 17:00 (Asia/Jerusalem).
- **One-click WhatsApp:** opens a ready message to the client from My Day, the client table and the client drawer. This part needs no setup.

**In the production build only:** the automatic "email the client the free slots and book the chosen one" flow, the linking of Gmail replies back to the client and the meeting, and the weekly product and customer reports.

#### Connect a Google account (about 10 minutes)

1. Open the demo and go to **Settings > Database** (הגדרות > מסד נתונים).
2. Press **הצג סקריפט Apps Script מוכן להעתקה**, then **העתק את הקוד**.
3. Open [script.new](https://script.new) in your Google account. Delete the sample code, paste the copy, and save.
4. At the top of the script set `DAILY_REPORT_RECIPIENT` and `DAILY_REPORT_SENDER` to your own address, and set `DAILY_REPORT_NOTES_SS` and `DAILY_REPORT_CRM_SS` to a Google Sheet you own.
5. **Deploy > New deployment > Web app**. Set *Execute as: Me* and *Who has access: Anyone*. Authorise the script, then copy the Web app URL.
6. Paste the URL in **Settings > Database > Webhook** and press **שמור כתובת Webhook**.
7. In the script editor run `installDailyReportTrigger()` one time. The daily report then goes out at 17:00.

To use the Gmail API without the script: paste a Google OAuth Client ID with the `calendar.events` and `gmail.send` scopes in the calendar day view settings, and add `https://claimai-demo.avivashke95.workers.dev` to the authorised JavaScript origins.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, TypeScript 5.8, Vite 6, Tailwind CSS, Lucide Icons |
| Local-First Storage | Dexie.js (IndexedDB) + SheetJS (`xlsx`) for Excel/CSV I/O |
| Edge Hosting | Cloudflare Workers Static Assets (`wrangler.jsonc`) |

---

## Local Development

```bash
npm install
npm run dev
```

### Build & Deploy (Cloudflare Workers Static Assets)

```bash
npm run build
npm run deploy:cf
```

---

## License

This project is licensed under the [MIT License](./LICENSE).
