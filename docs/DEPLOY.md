# Deploying Apex Command Centre (Supabase + Render, dev and prod)

You end up with **two Supabase projects** (dev, prod) and **four Render services**:

| Render service | Branch | Environment | Reads |
| --- | --- | --- | --- |
| `apex-api` | `prod` | production | `PROD_*` keys from `backend/.env` |
| `apex-command-centre` | `prod` | production | `VITE_PROD_*` keys from `frontend/.env` |
| `apex-api-dev` | `dev` | development | `DEV_*` keys from `backend/.env` |
| `apex-command-centre-dev` | `dev` | development | `VITE_DEV_*` keys from `frontend/.env` |

`render.yaml` sets `APP_ENV` on each service, so the same `.env` file is uploaded to both services of a side. Deployed services **refuse to start or build without Supabase Auth**, so a public site can never fall back to demo personas.

Replace the example URLs below if your Render service names differ.

---

## 1. Supabase: do this in BOTH projects (dev and prod)

### 1.1 Database

In **SQL Editor**, run these three files in order:

1. `backend/supabase/migrations/20261201000000_init.sql`: tables, indexes and RLS.
2. `backend/supabase/migrations/20261202000000_auth_and_hardening.sql`: the `profiles` table (user roles), the sign-up trigger, and the locked-down `adjust_part_stock` function. It is safe to re-run.
3. `backend/supabase/migrations/20261203000000_edit_locks.sql`: the `edit_locks` table, which shows who is editing which item right now. It is safe to re-run.

Optional demo data: fill in `backend/.env` (step 3) and run `npm run db:seed` for dev. For prod, run `$env:APP_ENV="production"; npm run db:seed` in PowerShell.

### 1.2 Auth URLs

Go to **Authentication → URL Configuration**:

| | Dev project | Prod project |
| --- | --- | --- |
| Site URL | `https://apex-command-centre-dev.onrender.com` | `https://apex-command-centre.onrender.com` |
| Redirect URLs | `https://apex-command-centre-dev.onrender.com/**` and `http://localhost:5173/**` | `https://apex-command-centre.onrender.com/**` |

Sign-up confirmations, Google sign-in and password-reset links only return to URLs on this list.

### 1.3 Email and password

Go to **Authentication → Providers → Email**:

- Keep the provider **enabled**.
- Keep **Confirm email ON**. Owner promotion only works for confirmed addresses.
- For production, set up **custom SMTP** (Authentication → Emails → SMTP settings). Supabase's built-in mailer only sends a few emails per hour and is meant for testing.

### 1.4 Google

1. Open [Google Cloud Console](https://console.cloud.google.com/) → **APIs & Services → OAuth consent screen**. Set it up with an app name and support email, then publish it.
2. Go to **Credentials → Create credentials → OAuth client ID → Web application**:
   - **Authorized JavaScript origins:** your site URL (e.g. `https://apex-command-centre.onrender.com`). For dev, also add `http://localhost:5173`.
   - **Authorized redirect URI:** `https://<project-ref>.supabase.co/auth/v1/callback`. Copy the exact value shown in Supabase under Providers → Google.
3. In Supabase, open **Authentication → Providers → Google**: enable it and paste the **Client ID** and **Client secret**.

Use one OAuth client per project, or one client that lists both projects' callback URLs.

### 1.5 Keys you will need

Go to **Project Settings → API** and note:

- **Project URL**
- **anon / publishable key**: public, goes in `frontend/.env`
- **service_role / secret key**: secret, goes in `backend/.env` only

---

## 2. Roles

- Every new user starts as **Technician**.
- Emails listed in `DEV_OWNER_EMAILS` / `PROD_OWNER_EMAILS` become **Owner** on their next sign-in, once the email is confirmed.
- To change anyone's role, run this in the SQL editor (it takes effect within a minute):

  ```sql
  update public.profiles set role = 'dispatcher' where email = 'person@example.com';
  ```

The browser can read only its own profile and can never change a role. The API reads roles with the service-role key.

---

## 3. Fill in the two `.env` files

**`backend/.env`**:

```
DEV_SUPABASE_URL=https://<dev-ref>.supabase.co
DEV_SUPABASE_SERVICE_ROLE_KEY=<dev service_role key>
DEV_OWNER_EMAILS=you@company.com
PROD_SUPABASE_URL=https://<prod-ref>.supabase.co
PROD_SUPABASE_SERVICE_ROLE_KEY=<prod service_role key>
PROD_OWNER_EMAILS=you@company.com
```

Leave `*_SUPABASE_JWT_SECRET` empty unless your project still uses legacy HS256 JWT signing. Check Project Settings → JWT Keys.

**`frontend/.env`**:

```
VITE_DEV_SUPABASE_URL=https://<dev-ref>.supabase.co
VITE_DEV_SUPABASE_ANON_KEY=<dev anon key>
VITE_PROD_SUPABASE_URL=https://<prod-ref>.supabase.co
VITE_PROD_SUPABASE_ANON_KEY=<prod anon key>
```

Check the CORS and backend URLs (`*_CORS_ORIGINS`, `VITE_*_BACKEND_URL`) against your Render service names.

To use real sign-in locally, fill in the `DEV_` values on both sides and run `npm run dev`. If both are empty, local runs use demo personas. **Fill both sides or neither.**

---

## 4. Render

1. Push the code to GitHub with a `prod` branch (production) and a `dev` branch (development).
2. In Render, go to **New → Blueprint** and pick the repository. It reads `render.yaml` and creates the four services.
3. For each service, open **Environment → Add from .env**:
   - `apex-api` and `apex-api-dev`: paste `backend/.env`.
   - `apex-command-centre` and `apex-command-centre-dev`: paste `frontend/.env`.
4. Click **Manual Deploy → Deploy latest commit** on each service, or push to the branch.

As an alternative for the APIs, add `backend/.env` as a **Secret File** named `.env`. The API also reads `/etc/secrets/.env`.

---

## 5. Check the deploy

- `https://apex-api.onrender.com/api/health` should return `"authMode":"supabase"` and `"dataSource":"supabase"`.
- `https://apex-api.onrender.com/api/dashboard` with no sign-in should return **401**.
- The static site build log should show `[apex] building for production -> backend https://apex-api.onrender.com` and `sign-in: Supabase Auth (...)`.
- Open the site, create an account (or use Google), confirm the email, and sign in. Your owner email should show **Owner** in the user menu.
- Repeat for the `-dev` services. The logs should say `development`.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| Build fails: `This build needs VITE_PROD_SUPABASE_URL…` | Add the frontend Supabase values to that static site's environment. |
| API exits: `Deployed servers require Supabase Auth…` | Add `*_SUPABASE_URL` and `*_SUPABASE_SERVICE_ROLE_KEY` to that API's environment. |
| Google returns `redirect_uri_mismatch` | The Google client's redirect URI must be exactly `https://<ref>.supabase.co/auth/v1/callback`. |
| After Google or an email link you land on the wrong site | Add the site to Supabase **Redirect URLs** and check the **Site URL**. |
| Signed in, but "We could not load your account" | The API cannot reach Supabase, or migration 2 was not run (no `profiles` table). Check the API logs. |
| Browser console shows CORS errors | Add the site's exact origin to `PROD_CORS_ORIGINS` / `DEV_CORS_ORIGINS`. |
| Free Render services are slow on the first request | Free instances sleep when idle. The first call wakes them up (about 30 to 60 s). |
