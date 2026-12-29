# Smart Pack AI – Intelligent Packaging Assistant

Version 1.0 · Responsive web application built with **HTML5, CSS3, JavaScript (ES6 modules), Bootstrap 5, Three.js, and `localStorage`**.

## Pages
- `index.html` — Home landing page
- `auth.html` — Demo Login / Sign up (salted SHA-256 hash stored locally in `localStorage`)
- `dashboard.html` — Summary cards & 5 most recently updated projects
- `wizard.html` — 6-step guided packaging wizard (Details → Material → Box Size & Dieline → AI Design → 3D Preview → Cost, Eco & Download)
- `saved.html` — Search, filter, edit, duplicate, and delete saved designs
- `settings.html` — Profile, default units/rates/wastage, JSON backup export/import, clear local data

## Local Setup
ES6 modules require a local HTTP server:

```powershell
python -m http.server 8000
```
Open `http://localhost:8000/index.html`.

## Running Automated Tests
```powershell
node tests/run-tests.mjs
```

## Deployment (Vercel)
1. Push this folder to a Git repository.
2. Import the repository in [Vercel](https://vercel.com/).
3. Set environment variable **`AI_API_KEY`** in Project Settings → Environment Variables (never commit or put API keys in front-end files).
4. Deploy. `api/design.js` automatically runs as a serverless function at `POST /api/design`, and `vercel.json` applies security headers (CSP, `X-Frame-Options`, `X-Content-Type-Options`).

## Security Notes (Version 1)
- No API keys exist in front-end code (`SEC-01`).
- Untrusted user text is sanitised with `escapeHtml` / `textContent` (`SEC-02`).
- AI proxy responses are validated before display with automatic rule-based fallback (`SEC-03`).
- Logo uploads are checked for MIME type (`image/png`, `image/jpeg`) and `2 MB` max size (`SEC-05`).
- Demo login uses per-user random salt + SHA-256; replace with server-side authentication before public production launch.
