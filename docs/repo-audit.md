# Repo audit — portfolio fit (2026-11-29)

Read-only audit of the public repos at github.com/Najma222. Each repo was cloned
(full history) into a temp folder outside this project. Nothing was modified or pushed.
`gh` was not logged in, so the repo list came from GitHub's public API.

Criteria (1 point each): **Run** runs or has a demo · **README** explains what + how to
run · **2-min** explainable in 2 minutes · **Skill** full-stack / React / CV / DL ·
**Code** readable for a stranger · **Secrets** no keys/tokens/.env in files or history.

Not audited (not projects): `Najma222.github.io` (this site), `Najma222` (profile
README), `PortofolioNL` (empty).

| Repo | Score /6 | Tier suggestion | One-line reason | Fixes needed |
|---|---|---|---|---|
| [local-connect](https://github.com/Najma222/local-connect) | **6** | **Flagship** | Live PWA demo (Next.js 14 + Supabase realtime, maps, push, AI helper) with a clear README; this is your "Hyperlocal Marketplace". | Add 2–3 screenshots / a GIF to the README. No tests (fine for a portfolio, but be ready to say how you tested). |
| [TravelMate](https://github.com/Najma222/TravelMate) | **6** | **Flagship** | Strong full-stack build: Flask + PostgreSQL + nginx + n8n in Docker, excellent README, 18 test files. | No hosted demo: add screenshots or a 30-second screen recording to the README so recruiters see it without Docker. |
| [REVrecover](https://github.com/Najma222/REVrecover) | **5** | Supporting | Thoughtful ML/data project (risk model, net-value threshold, honest limitations) in Streamlit; great README. | Skill fit is ML rather than CV/DL/React. Add a screenshot; consider a Streamlit Cloud demo link. |
| [afterImage](https://github.com/Najma222/afterImage) | **5** | Supporting | Polished hackathon app: local Gemma via Ollama, Flask, input safety, reduced-motion styles, a test. | Needs Ollama to generate, so add screenshots / a GIF of a real run. |
| [Student_management](https://github.com/Najma222/Student_management) | **4** | Supporting (after fixes) | Real full-stack Flask app (roles, courses, assignments, email verification). | **Secrets/privacy:** `app.py` has a hardcoded fallback `secret_key`; the README shows a real-looking `DB_PASS`; `uploads/` contains user-uploaded screenshots. Remove all three (rotate the secret key and DB password if they were ever used for real). Add the `.env.example` the README refers to. `app.py` is 1,655 lines: splitting it would help readability. |
| [pantry-chef](https://github.com/Najma222/pantry-chef) | **3** | Supporting (or Flagship once fixed) | React + TypeScript + Supabase recipe app with a meal-planner agent, but the README is Lovable boilerplate. | **`.env` is committed** (Supabase project ID, URL, publishable key). The publishable key is designed to be public, so the risk is low, but delete the file, add `.env` to `.gitignore`, and make sure Row Level Security is on. Write a real README. The portfolio says "works offline": I found no service worker or offline storage in `src/`, so either add it or change that line. |
| [bob-review-coach-demo](https://github.com/Najma222/bob-review-coach-demo) | **1** | Skip | Demo repo for an AI code-review coach with deliberately seeded bugs; no README. | Contains a seeded fake `sk_live_…` key (intentional, commented as "SEEDED ISSUE #1"). Secret scanners and recruiters will still flag it: make the repo private or rename the key to something obviously fake (e.g. `sk_live_FAKE_FOR_DEMO`). |
| [new](https://github.com/Najma222/new) | **1** | Skip (or Experiment if renamed) | Single Colab notebook (ocean data pipeline), README is just "# new". | Credentials are read safely at runtime (Colab secrets / `getpass`), so nothing to rotate. Rename the repo and write 3 lines on what it does if you want it shown. |

## Secrets scan summary

- No live third-party keys found in any history.
- `pantry-chef`: committed `.env` with publishable Supabase values (low risk, still remove).
- `Student_management`: hardcoded fallback secret key in code, DB password in README, user uploads committed.
- `bob-review-coach-demo`: intentional fake key (will trip scanners).
- `TravelMate`: only test-fixture passwords in tests (fine).

## Compared with the current `src/data/projects.json`

| Current entry | Finding |
|---|---|
| Hyperlocal Marketplace (in-progress, "Repo not pushed yet") | Looks like **local-connect**: public, live demo at https://local-connect-six.vercel.app. Could become `live` with repo + demo links. |
| Pantry Chef (flagship, "works offline") | Offline claim not found in code; README needs work (see above). |
| Student Management System (supporting) | Fix the secrets/privacy items before linking it. |
| VocalEye, Alumni Connect, Deepfake Detection | Not public (no repo / private / planned): fine as "forming" lanterns with notes. |
| — | **TravelMate** is missing from the portfolio and is one of the strongest repos. |

## A possible line-up (4–6 lanterns, your call)

- Flagship: local-connect (Hyperlocal Marketplace, live), TravelMate, Deepfake Detection (planned) or VocalEye
- Supporting: REVrecover or afterImage, Pantry Chef (after README fix), Student Management (after fixes)
