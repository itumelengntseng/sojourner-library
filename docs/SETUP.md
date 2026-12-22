# Setup — for Itu

The library already runs on its **demo desk** (placeholder texts, reading record kept in the
browser). These steps switch it to the real **library mode**: invite-only accounts, records kept
in Supabase, and your manuscripts in a private bucket. Nothing here deploys to production.

## 1. Put the code on GitHub
The repository exists only in the build session so far.
```bash
git remote add origin git@github.com:<you>/sojourner-library.git
git push -u origin main
```

## 2. Create the Supabase project
1. Sign in at supabase.com → **New project** (any region near Lesotho/South Africa, e.g. `eu-west` or `af-south` if offered). Keep the database password somewhere safe.
2. **SQL Editor** → paste the whole of `supabase/migrations/20261105000000_library.sql` → **Run**.
   (Or with the Supabase CLI: `supabase link --project-ref <ref>` then `supabase db push`.)
3. Make yourself the owner *before* your account exists — in the SQL Editor:
   ```sql
   insert into public.invites (email, role, display_name) values ('<your email>', 'owner', 'Itu');
   ```
4. **Authentication → Sign In / Providers → Email**: keep Email on, turn **"Allow new users to sign up" OFF**.
5. **Authentication → URL Configuration**: Site URL = your preview URL (or `http://localhost:3000`). Add redirect URLs:
   `http://localhost:3000/**` and `https://*-<your-vercel-team>.vercel.app/**`.
6. **Authentication → Emails → Templates**:
   - *Invite user*: change the link to
     `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite`
   - *Magic link*: the default works (the app uses `/auth/callback`).
7. **Authentication → Users → Invite user** → your email. Open the email, set a password on the Welcome page.

## 3. Environment variables
Copy `.env.example` to `.env.local` and fill in (Project Settings → API):
```
NEXT_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon / publishable key>
SUPABASE_SERVICE_ROLE_KEY=<service_role / secret key>   # server only — never share
MANUSCRIPT_SOURCE=supabase
NEXT_PUBLIC_SITE_URL=http://localhost:3000
```
`.env.local` is git-ignored. Never commit keys.

## 4. Shelve the manuscripts
Either use **Owner's room → Shelve a manuscript** (one file at a time, ≤ 5 MB), or in bulk:
```bash
npx tsx --env-file=.env.local scripts/shelve-to-supabase.mts <folder-with-md-files>
```
Each file needs frontmatter — see `docs/ARCHITECTURE.md → Manuscript format`. For the trilogy,
give the two canon versions the same `work:` slug and `canon_version: historical` / `composite`;
they share one cover. Add `synopsis:` in your own words if you want one shown (otherwise the page
says "Synopsis forthcoming"). Re-shelving the same work/canon replaces its text; nothing is deleted.

## 5. Vercel preview
1. vercel.com → **Add New → Project** → import the GitHub repo (framework: Next.js, defaults).
2. Settings → Environment Variables → add the five variables above for **Preview** (set
   `NEXT_PUBLIC_SITE_URL` to the preview domain). For a demo-only preview instead, set just
   `DEMO_ACCESS_CODE` and `DEMO_OWNER_CODE`.
3. Push a branch → Vercel builds a **preview** deployment. Promote to production only when you decide.

## 6. Inviting readers
Owner's room → **Invite a reader** (needs `SUPABASE_SERVICE_ROLE_KEY`), or Supabase dashboard →
Invite user after adding an `invites` row. Guests can read and borrow; drafts stay yours.

## Running the checks
```bash
npm test            # unit tests
npm run build && npm run e2e   # end-to-end (demo mode)
npm run test:rls    # Row Level Security suite (needs a local Postgres 16)
```
