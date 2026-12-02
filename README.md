# ClaimAI Control Center — Interactive Public Demo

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
- **My Day — Action Center:** Daily priority queue highlighting SLA alerts, scheduled demos, and high-priority follow-ups.
- **AI Table Studio:** Drag-and-drop Excel / CSV / JSON ingestion (`xlsx`) with schema detection, column normalization, custom table creation, and CRM lead sync.
- **Executive Overview Dashboard:** Real-time funnel KPIs, critical defect counts, and agency workload distribution.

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
