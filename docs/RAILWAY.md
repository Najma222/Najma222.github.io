# Setting up the CMS on Railway (Node server + MySQL)

This guide puts the portfolio's **admin and database** online. The public site
(the 3D garden and `/website/`) keeps running on GitHub Pages and is rebuilt from
your published content.

```
yourdomain.com          → GitHub Pages: the garden (/) and the website (/website/)
cms.yourdomain.com      → Railway: /admin/, /api/..., /uploads/... (Node server)
                           └─ MySQL (private network, never public)
```

Nothing in this guide asks you to paste a password or key into a chat. Values shown
in `CAPITALS` or `<angle brackets>` are placeholders that you fill in **only inside
Railway or GitHub**.

> Railway is a paid service. New accounts get trial credit; after that the Hobby plan
> costs about 5 USD a month (usage included up to that amount). Check
> railway.com/pricing before you start. Nothing has been created for you.

---

## 1. Create a Railway account

1. Go to **railway.com** and click **Login** (top right).
2. Choose **Login with GitHub** and allow Railway to read your GitHub profile.
3. Accept the terms. You land on the **Dashboard**.

## 2. Create a project from this repository

1. On the Dashboard click **New Project** (or **+ New**).
2. Choose **Deploy from GitHub repo**.
3. The first time, click **Configure GitHub App**, pick your account, choose
   **Only select repositories**, select this portfolio repository, click **Install &
   Authorize**, then go back to Railway.
4. Select the repository. Railway creates a **service** (a box on the project canvas)
   and starts a first build. It may fail until the database and variables exist;
   that is expected.

Railway reads `railway.json` in the repository: it builds with `npm run build:cms`
(the site **plus** the private `/admin/` page), starts with `npm start`, and checks
`/api/health`. The public GitHub Pages build (`npm run build`) never contains the
admin page: it only exists on this server, at `https://<your service domain>/admin/`,
reachable from any device once you sign in.

## 3. Add the MySQL database

1. On the project canvas click **+ Create** (top right; older screens say **+ New**).
2. Choose **Database** → **Add MySQL**.
3. A **MySQL** box appears. Railway creates the database, a user and a strong password
   by itself. You never need to copy them.

## 4. The Node.js backend

The service from step 2 *is* the backend (it runs `server/index.js`). Give it:

**A persistent disk for uploaded images (required).**

1. Right-click the backend service box (or click **+ Create** → **Volume**).
2. Choose **Attach volume** / select the backend service.
3. Mount path: `/data`

Without a volume, uploaded images would be deleted at every redeploy.

## 5. Connect the backend to MySQL (private network)

Railway services in one project share a private network. The backend reaches MySQL at
an internal address (`mysql.railway.internal`), which is not reachable from the
internet. You connect them with a **reference variable**, so no password is typed
anywhere:

1. Click the backend service → **Variables** tab → **+ New Variable**.
2. Name: `DATABASE_URL`
3. Value: type `${{` and pick **MySQL → MYSQL_URL** from the list. The value then reads
   `${{MySQL.MYSQL_URL}}`.
4. Click **Add**.

## 6. Environment variables

Still in the backend's **Variables** tab, add these (**+ New Variable** for each, or
**Raw Editor** to paste several lines):

| Name | Value | Why |
| --- | --- | --- |
| `DATABASE_URL` | `${{MySQL.MYSQL_URL}}` | the database (step 5) |
| `NODE_ENV` | `production` | secure cookies, HTTPS-only behaviour |
| `UPLOAD_DIR` | `/data/uploads` | images go onto the volume |
| `PUBLIC_URL` | `https://<your service domain>` | see step 6b; no trailing `/` |
| `TRUST_PROXY` | `1` | real visitor IPs for the sign-in rate limit |
| `ADMIN_SETUP_TOKEN` | a long random string (24+ characters) | one-time owner setup (step 8), delete afterwards |
| `SEED_ON_START` | `1` | puts your six projects and profile in the empty database once; delete afterwards |
| `GITHUB_TOKEN` | *(optional)* a fine-grained GitHub token | "Publish to live site" button (step 9b) |
| `GITHUB_REPO` | *(optional)* `<your-github-name>/<repository>` | same |

To make a random setup token on your own computer (PowerShell):

```powershell
[Convert]::ToBase64String((1..24 | ForEach-Object { Get-Random -Maximum 256 }))
```

Copy the output straight into Railway's value field. Don't share it anywhere else.

**6b. Get the service address.** Backend service → **Settings** → **Networking** →
**Generate Domain**. Railway shows an address like
`https://something.up.railway.app`. Put exactly that into `PUBLIC_URL`.

After changing variables, Railway asks you to **Deploy** the changes: click it.

## 7. Run the SQL migrations

Nothing to type: the server applies `server/migrations/*.sql` automatically every time
it starts, each file only once (they are recorded in the `schema_migrations` table).
With `SEED_ON_START=1` it also inserts the starter content, but only into empty tables.

Check it: backend service → **Deployments** → the latest one → **View logs**. You
should see

```
[server] migrate: applying 001_init.sql
[server] migrate: 1 migration(s) applied
[server] seed: starter content inserted
[server] listening on :8080 ...
```

Then delete the `SEED_ON_START` variable (it would do nothing on later starts anyway).

## 8. Create your owner account

1. Open `https://<your service domain>/admin/` in your browser.
2. Because no owner exists yet and `ADMIN_SETUP_TOKEN` is set, the page shows
   **Create the owner account**.
3. Enter the setup token (from your Railway variables), your email, and a password of
   **at least 12 characters** (twice). Click **Create owner account**.
4. You are signed in. **Now delete the `ADMIN_SETUP_TOKEN` variable** in Railway and
   deploy. Setup can never run again once an owner exists, but there is no reason to
   keep the token around.

There is no sign-up page, and only one owner can exist. The password is stored only as
an argon2id hash. To change it later: **Account** in the admin menu.

*Alternative (advanced):* from your own computer, with the database's **public** URL
(MySQL service → **Variables** → `MYSQL_PUBLIC_URL`, used only in your local terminal):

```powershell
$env:DATABASE_URL = "<paste MYSQL_PUBLIC_URL here, in your terminal only>"
npm run admin:create -- you@example.com
Remove-Item Env:DATABASE_URL
```

It asks for the password without showing it.

## 9. Test the admin

1. At `/admin/`, sign in. The dashboard lists your six projects.
2. **Projects → Edit** a project, change the tagline, click **Save draft**. Visit
   `https://<your service domain>/api/public/portfolio`: the draft change must **not**
   appear there.
3. Click **Save & publish**. Reload `/api/public/portfolio`: now it appears.
4. Upload a cover image (PNG / JPEG / WebP / AVIF up to 5 MB). Open the image link: it
   loads from `/uploads/...`.
5. **Log out**, then open `/api/admin/all`: it must answer `{"error":"Please sign in."}`.
6. Try five wrong passwords: the sixth attempt is blocked for 15 minutes.

**9b. Connect the public site.** In GitHub: repository → **Settings** → **Secrets and
variables** → **Actions** → **Variables** tab → **New repository variable**:

* Name `PORTFOLIO_API_URL`, value `https://<your service domain>` (not a secret: the
  endpoint only returns published content).

The deploy workflow then copies your published content into the site at every build:
on push, daily, or when you run it (**Actions** → **Deploy to GitHub Pages** → **Run
workflow**).

*Optional "Publish to live site" button:* create a fine-grained token at GitHub →
**Settings** → **Developer settings** → **Fine-grained tokens** → **Generate new
token**: repository access *Only select repositories* → this repository; permission
**Contents: Read and write**. Put it into Railway as `GITHUB_TOKEN`, and
`GITHUB_REPO` = `<your-github-name>/<repository>`. The token stays on the server; the
admin page never sees it.

## 10. Backups and restore

**Railway volume backups (if your plan shows them).** Click the **MySQL** service →
**Backups** tab → **Edit schedule** → tick **Daily** (and **Weekly**). **Backup now**
makes one immediately. To restore: same tab → pick a backup → **Restore**, then deploy
the staged change. Do the same for the backend's **/data** volume (your images).

**Your own copy (works on every plan).** On your computer, with the MySQL Workbench /
MySQL Shell tools (or any `mysqldump`), using `MYSQL_PUBLIC_URL`'s parts (host, port,
user, password, database) *only in your terminal*:

```powershell
mysqldump --single-transaction --routines -h <host> -P <port> -u <user> -p <database> > starfall-backup.sql
```

Restore into an empty database:

```powershell
mysql -h <host> -P <port> -u <user> -p <database> < starfall-backup.sql
```

Keep backup files private (they contain your password hash and drafts). Never commit
them.

## 11. Your custom domain

1. Backend service → **Settings** → **Networking** → **Custom Domain** → enter
   `cms.yourdomain.com` → **Add**.
2. Railway shows a **CNAME** record (name `cms`, target something like
   `xxxx.up.railway.app`). At your domain provider's DNS settings, add exactly that
   record.
3. Wait until Railway shows the domain as active (a few minutes to an hour). HTTPS is
   issued automatically.
4. Change `PUBLIC_URL` to `https://cms.yourdomain.com` and the GitHub variable
   `PORTFOLIO_API_URL` to the same.

For the public site on `yourdomain.com`: GitHub repository → **Settings** → **Pages** →
**Custom domain**, and follow GitHub's DNS instructions.

---

## Notes

* **Secrets live only in Railway variables.** The browser never receives the database
  password or the GitHub token. `.env` files are git-ignored; never commit one.
* **Moving away from Railway later:** the server is plain Node 24 + MySQL 8. Any host
  that runs `npm run build:cms && npm start` with the same variables, a MySQL database
  and a persistent folder for `UPLOAD_DIR` works.
* **One domain, later:** the server already serves the whole built site (garden,
  `/website/`, `/admin/`). If you ever want everything on a single host, point
  `yourdomain.com` at Railway instead of GitHub Pages; the routes stay the same.
* **Local development:** see `server/README.md`.
