# Security Policy · מדיניות אבטחת מידע — ClaimAI Control Center Demo

## Demo Nature Notice
This public repository and hosted demo run strictly on **synthetic sample data** stored locally in your browser's IndexedDB. Do not enter real customer PII.

## Reporting a Vulnerability
Please report security issues privately to:
- **Email:** `avivashke95@gmail.com`
- **Target Response SLA:** Initial acknowledgment within 72 hours.

## Implemented Security Controls
- Strict HTTP Security Headers (`Content-Security-Policy`, `HSTS`, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`) in `public/_headers` and `cloudflare-worker/worker.js`.
- Origin-checked CORS, constant-time bearer auth, payload size caps, and per-IP rate limiting on Worker and local Express APIs.
- Server-side `crypto.randomInt` OTP generation without response leakage.
- CSV/Excel formula injection neutralization (`=`, `+`, `-`, `@`, `\t`, `\r`), prototype-pollution guards, HTML escaping in outbound emails, and strict URL scheme validation (`https:`/`http:`/`mailto:`) in AI Copilot rendering.
- External Web AI calls disabled by default (`opt-in` only) to prevent unintended data transmission.
