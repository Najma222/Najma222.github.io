# Admin backend setup (Supabase)

How it fits together:
- `/admin/` (Supabase Auth + Row Level Security) is where the owner edits projects.
- The **public site never talks to the database**. At build time
  `scripts/snapshot-projects.mjs` copies the **published** projects into
  `src/data/projects.json`, which ships with the site. So the garden loads
  instantly, drafts are never shipped, and a paused or down database can't break it.
- The deploy workflow runs the snapshot on every push, on "Run workflow", and
  **daily** (cron). Admin edits appear on the live site after the next run; run the
  workflow by hand to publish immediately. The daily run is also an API request,
  which keeps a free Supabase project from pausing for inactivity.
- Without Supabase configured, the committed `projects.json` is used as-is.

## 1. Create the project
1. Create a free project at https://supabase.com (any region near your visitors).
2. **Authentication -> Sign In / Providers -> Email**: keep Email enabled and turn
   **"Allow new users to sign up" OFF**. (No public registration.)
3. **Authentication -> Users -> Add user -> Create new user**: your owner email and a
   strong password (tick "Auto confirm user").

## 2. Database
In **SQL Editor**, run in order:
1. `supabase/schema.sql` (tables, Row Level Security, storage bucket + policies)
2. `supabase/seed.sql` (your six current projects, published)
3. Make your account the owner (replace the email):
   ```sql
   insert into public.portfolio_admins (user_id)
   select id from auth.users where email = 'YOUR-OWNER-EMAIL';
   ```

## 3. Environment variables
Copy `.env.example` to `.env.local` (never commit it) and fill in, from
**Project Settings -> API**:
- `VITE_SUPABASE_URL` = Project URL
- `VITE_SUPABASE_ANON_KEY` = the **anon / publishable** key

Only the anon key ever goes into the website. It is designed to be public: all
access is limited by the RLS policies. **Never** put the `service_role` / secret key
in any `VITE_` variable, in the repo, or in GitHub Actions for this site.

For GitHub Pages, add the same two values as repository **Actions variables**
(Settings -> Secrets and variables -> Actions -> Variables): `VITE_SUPABASE_URL`,
`VITE_SUPABASE_ANON_KEY`. The workflow already passes them to the snapshot and build.
Note: GitHub pauses scheduled workflows in repos with no commits for 60 days; re-enable
it from the Actions tab if that happens.

## 4. Verify (5 minutes)
1. `npm run dev`, open `/admin/`, sign in, edit a project, save, refresh: it persists.
2. Unpublish a project, run `npm run snapshot`: it is gone from `src/data/projects.json`
   (and from the public site after the next build).
3. Signed out, the browser console of the public site:
   ```js
   await fetch(`${URL}/rest/v1/projects`, { method: 'POST', headers: { apikey: ANON,
     Authorization: `Bearer ${ANON}`, 'Content-Type': 'application/json' },
     body: JSON.stringify({ slug: 'x', title: 'x' }) }).then(r => r.status)
   ```
   must return **401/403** (RLS rejects the write). A `select` without `published=eq.true`
   must only return published rows.
4. Sign in to `/admin/` with any other account (if one exists): it is refused
   ("not an authorised owner") and cannot write (RLS), even via the API.
