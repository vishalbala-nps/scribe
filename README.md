# Scribe

A simple, fast notes app to capture ideas and stay organized — from any device. Sign in with email/password or Google, write rich-text notes that auto-save as you type, organize them into folders, and star the ones that matter most.

**Live demo:** [scribe-vishalb.vercel.app](https://scribe-vishalb.vercel.app)

## Features

* **Rich Markdown Editing** — Fully featured Markdown editor supporting bold, italic, underline, strikethrough, headings, blockquotes, lists, tables, and inline code.
* **Code blocks** — Syntax-highlighted code blocks with language selection (JS, TS, Python, CSS, HTML, JSON)
* **Images** — Embed images via URL
* **Links** — Insert and edit hyperlinks inline
* **Auto-save** — Notes save automatically as you type
* **Download notes** — Export any note as a `.md` file
* **Import from Markdown** — Import `.md` files as new notes
* **Folders** — Organize notes into nested folders with right-click context menus
* **Pinned notes** — Star notes to pin them to the top of the list

## Tech Stack

* [Next.js 16](https://nextjs.org/) (App Router)
* [Supabase](https://supabase.com/) — Auth + Postgres database
* [Tailwind CSS v4](https://tailwindcss.com/) + [shadcn/ui](https://ui.shadcn.com/)
* [MDXEditor](https://mdxeditor.dev/) — Rich text / Markdown editor
* [CodeMirror 6](https://codemirror.net/) — Source mode with `cm6-theme-basic-dark`
* [next-themes](https://github.com/pacocoursey/next-themes) — Dark mode

## Repository

* `web/` — the website. Run all `npm` commands here.
* `frontend/` — the new website, which uses the API in `server/` and will replace `web/`. So far it has the public pages, the sign-in with Firebase and the dashboard with notes: write, star and delete them, save while typing, and offer text again that was not saved. Notes can be put into nested folders, from a menu or by dragging. Search, import and export come next. It has the same `npm` commands as `web/`.
  A new note has the shortcut ⌘⌥N on a Mac and Ctrl+Alt+N elsewhere.
  If a note was changed on two devices, it shows both texts and asks which one to keep.
  Its settings are in `frontend/.env`, which Git ignores. Copy `.env.example` and fill in the address of the API and the values from Firebase → Project settings → General → Your apps. In Firebase → Authentication, turn on Email/Password and Google.
  The browser tests (`npm run test:e2e`) use Firebase's emulator and a fake API on your own computer, with their own settings.
  `npm run api:types` writes the types of the API again when `server/openapi.json` changes.
* `server/` — the new API, in Java 17 with Spring Boot. It stores the notes. Only the new website uses it. Each request needs the Firebase token of a person with a confirmed email (`Authorization: Bearer ...`), and the first one creates the user. `GET /api/v1/me` shows the ID of the user. `POST /api/v1/account/sign-out-everywhere` signs the person out on all devices: the API remembers the time and refuses all older sign-ins. `DELETE /api/v1/account` deletes the person here and at Firebase, with all notes and folders.
  The notes are at `/api/v1/notes`: list (`page`, `limit`, `folderId`, `pinned`, and `q` to search), create, open, change, move to a folder and delete.
  Every note has a `version`, which grows with each new title or text. Send it along when you change one of them. If the note has another version by now, the answer is 409 with the current note, and nothing is saved.
  The folders are at `/api/v1/folders`: list with the number of notes, create, rename, move into another folder and delete with everything inside.
  `GET /api/v1/export` gives all notes as a zip of `.md` files.
  `./start.sh` also starts Swagger UI at `http://localhost:8080/swagger-ui.html`, a page to try all addresses. It is off unless `SCRIBE_SWAGGER_UI` is `true`.
  `openapi.json` describes all addresses. The tests write it, so commit it when it changes.
  Its data is in PostgreSQL 17, which also has to run for the tests. Start one in Docker as a container called `postgres`, for example with `docker run -d --name postgres -e POSTGRES_PASSWORD=<your password> -v scribe-data:/var/lib/postgresql/data -p 127.0.0.1:5432:5432 postgres:17`. Then run `db/setup.sh` once and choose "local". It creates the databases `scribe` and `scribe_test` (for the tests, which empty it), and the account `scribe_api`, which can only read and write rows. It saves the address and the passwords in `server/keys/db.properties`, which Git ignores. Environment variables with the same names win over this file.
  For a database on the internet, such as Supabase, run `db/setup.sh` and choose "remote". It creates only the account `scribe_api`, and saves the settings for the host of the API in `server/keys/db.remote.properties`. Nothing on your computer uses that file.
  Flyway creates the tables when the API starts, from the files in `src/main/resources/db/migration`. To change a table, add a new file there, like `V2__what_it_does.sql`. Never change a file that has already run.
  Its key is `server/keys/firebase.json`, which Git ignores: the key file of a Firebase project, from Project settings → Service accounts → Generate new private key. `./start.sh` passes its place on as `GOOGLE_APPLICATION_CREDENTIALS`. A host without a place for files can have the whole text of the file in the setting `SCRIBE_FIREBASE_KEY` instead. The tests do not need it.
  `SCRIBE_ALLOWED_ORIGINS` lists the websites that may call the API from a browser.
  Run `./start.sh` here to start it on `http://localhost:8080`, and `./mvnw verify` to test it.
  To try the sign-in by hand, serve the page in `server/auth-test/` with `python3 -m http.server 5500 -d auth-test` and open `http://localhost:5500`.
* `supabase/` — database migrations and the account deletion function. Run `supabase` commands from the root.

## Local Setup

### Prerequisites

* Node.js 22.12 or newer
* A [Supabase](https://supabase.com/) project

### 1. Clone and install

```bash
git clone https://github.com/vishalbala-nps/scribe.git
cd scribe/web
npm install
```

### 2. Set up environment variables

Create a file named `.env.local` in `web/` with these two values. Git ignores it.

```bash
NEXT_PUBLIC_SUPABASE_URL=<your project URL>
NEXT_PUBLIC_SUPABASE_ANON_KEY=<your anon key>
```

You can find these in your Supabase project under **Settings → API**.

### 3. Apply the database schema

From the root of the repository:

```bash
supabase link --project-ref <your-project-ref>
supabase db push
```

### 4. Configure Auth

In your Supabase project → **Authentication → URL Configuration**:

* Set **Site URL** to `http://localhost:3000`
* Add `http://localhost:3000/auth/callback` to **Redirect URLs**

To enable **Google OAuth**:

1. Create OAuth credentials in [Google Cloud Console](https://console.cloud.google.com/)
2. In Supabase → **Authentication → Providers → Google**, enter your Client ID and Secret

### 5. Run the app

In `web/`:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Deployment (Vercel)

1. Push the repo to GitHub
2. Import the project on [Vercel](https://vercel.com/) and set **Root Directory** to `web`
3. Add the environment variables (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`) under **Settings → Environment Variables**
4. Deploy

After the first deploy, update your Supabase Auth settings:

* **Site URL** → your Vercel URL (e.g. [`https://your-app.vercel.app`)](https://your-app.vercel.app\))
* **Redirect URLs** → add [`https://your-app.vercel.app/auth/callback`](https://your-app.vercel.app/auth/callback)

## Scripts

In `web/`:

```bash
npm run dev        # Start development server
npm run build      # Build for production
npm run lint       # Run ESLint
npm run typecheck  # Run TypeScript type checking
npm run format     # Format with Prettier
npm test           # Run unit tests
npm run test:e2e   # Build, then run browser tests against a fake Supabase
```

## Tests

Unit tests are in `web/tests/unit`. Browser tests are in `web/tests/e2e` and use a small fake Supabase server on your own computer, so they never touch a real project. Install the test browser once with `npx playwright install chromium`.

`npm run test:e2e` leaves a build in `web/.next` that only works with the fake server. Run `npm run build` again before `npm run start`.

GitHub Actions runs type checking, linting and all tests on every push.

If ESLint reports unused suppressions after you fix an old error, run `npx eslint --prune-suppressions`.