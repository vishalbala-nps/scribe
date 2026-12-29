# Scribe

A simple, fast notes app to capture ideas and stay organized — from any device. Sign in with email/password or Google, write rich-text notes that auto-save as you type, organize them into folders, and star the ones that matter most.

**Live demo:** [scribe-vishalb.vercel.app](https://scribe-vishalb.vercel.app)

## Features

* **Rich Markdown Editing** — Fully featured Markdown editor supporting bold, italic, underline, strikethrough, headings, blockquotes, lists, tables, and inline code.
* **Code blocks** — Syntax-highlighted code blocks with language selection (JS, TS, Python, CSS, HTML, JSON)
* **Images** — Embed images via URL
* **Links** — Insert and edit hyperlinks inline
* **Auto-save** — Notes save automatically as you type
* **Search** — Search the titles and texts of all notes
* **Export** — Download one note as a `.md` file, or all notes as a zip
* **Import** — Import `.md` files or a zip with folders
* **Folders** — Organize notes into nested folders, from a menu or by dragging
* **Several devices** — If a note was changed on two devices, Scribe shows both texts and asks which one to keep
* **Starred notes** — Star the notes that matter most to find them quickly

## Tech Stack

* [Next.js 16](https://nextjs.org/) (App Router)
* [Spring Boot 4](https://spring.io/projects/spring-boot) with Java 17 — REST API
* [PostgreSQL 17](https://www.postgresql.org/) — Database, with [Flyway](https://github.com/flyway/flyway) for changes to the tables
* [Firebase Authentication](https://firebase.google.com/docs/auth) — Sign-in with email or Google
* [Tailwind CSS v4](https://tailwindcss.com/) + [shadcn/ui](https://ui.shadcn.com/)
* [MDXEditor](https://mdxeditor.dev/) — Rich text / Markdown editor
* [CodeMirror 6](https://codemirror.net/) — Source mode with `cm6-theme-basic-dark`
* [next-themes](https://github.com/pacocoursey/next-themes) — Dark mode

## Repository

* `frontend/` — the website. Run all `npm` commands here. The browser talks to Firebase to sign in, and to the API for everything else.
  A new note has the shortcut ⌘⌥N on a Mac and Ctrl+Alt+N elsewhere.
  Its settings are in `frontend/.env`, which Git ignores. Copy `.env.example` and fill in the address of the API and the values from Firebase → Project settings → General → Your apps. In Firebase → Authentication, turn on Email/Password and Google.
  The browser tests (`npm run test:e2e`) use Firebase's emulator and a fake API on your own computer, with their own settings.
  `npm run api:types` writes the types of the API again when `server/openapi.json` changes.
* `server/` — the API, in Java 17 with Spring Boot. It stores the notes, and only it talks to the database. Each request needs the Firebase token of a person with a confirmed email (`Authorization: Bearer ...`), and the first one creates the user. `GET /api/v1/me` shows the ID of the user. `POST /api/v1/account/sign-out-everywhere` signs the person out on all devices: the API remembers the time and refuses all older sign-ins. `DELETE /api/v1/account` deletes the person here and at Firebase, with all notes and folders.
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

## Local Setup

### Prerequisites

* Node.js 22.12 or newer
* Java 17
* Docker, for PostgreSQL
* A [Firebase](https://firebase.google.com/) project. The free plan is enough.

### 1. Clone and install

```bash
git clone https://github.com/vishalbala-nps/scribe.git
cd scribe/frontend
npm install
```

### 2. Set up Firebase

1. **Authentication → Sign-in method**: turn on Email/Password and Google
2. **Project settings → Service accounts → Generate new private key**: save the file as `server/keys/firebase.json`. It is a secret, and Git ignores it.
3. **Project settings → General → Your apps**: add a web app. You need its values in step 5.

### 3. Prepare the database

Start PostgreSQL once, with a password of your own:

```bash
docker run -d --name postgres -e POSTGRES_PASSWORD=<your password> -v scribe-data:/var/lib/postgresql/data -p 127.0.0.1:5432:5432 postgres:17
```

Then, in `server/`, run this once and choose "local":

```bash
./db/setup.sh
```

### 4. Start the API

In `server/`:

```bash
./start.sh
```

It creates its tables and runs on `http://localhost:8080`.

### 5. Start the website

In `frontend/`, copy `.env.example` to `.env` and fill in the values from Firebase. Every visitor can see them, so they are no secret. Then:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Deployment

The live site runs on [Vercel](https://vercel.com/) as two projects, with a PostgreSQL database at Supabase. Nothing in the code depends on either of them.

| | API | Website |
|---|---|---|
| **Root Directory** | `server` | `frontend` |
| **Preset** | Container (uses the `Dockerfile`) | Next.js |
| **Production branch** | `api-production` | `frontend-production` |

Choose a region near the database for both.

1. Run `server/db/setup.sh` and choose "remote". Then commit the certificate `server/db/remote-ca.crt`.
2. Settings of the API:
   * the five `SCRIBE_DB_...` values from `server/keys/db.remote.properties`
   * `SCRIBE_FIREBASE_KEY`: the whole text of the key file
   * `SCRIBE_ALLOWED_ORIGINS`: the address of the website, without a `/` at the end
   * `PORT`: `8080`
3. Settings of the website: the values from `frontend/.env.example`, with the address of the API. They are built in, so a change needs a new build.
4. In Firebase → **Authentication → Settings → Authorized domains**, add the address of the website.

`/actuator/health` of the API shows whether it runs.

## Scripts

In `frontend/`:

```bash
npm run dev        # Start development server
npm run build      # Build for production
npm run lint       # Run ESLint
npm run typecheck  # Run TypeScript type checking
npm run format     # Format with Prettier
npm test           # Run unit tests
npm run test:e2e   # Build, then run browser tests
npm run api:types  # Write the types of the API again
```

In `server/`:

```bash
./start.sh         # Start the API
./mvnw verify      # Build and run all tests
```

## Tests

The tests of the website are in `frontend/tests/unit` and `frontend/tests/e2e`. The browser tests use Firebase's emulator and a fake API on your own computer, so they never touch a real project. Install the test browser once with `npx playwright install chromium`.

`npm run test:e2e` leaves a build in `frontend/.next` that only works with these. Run `npm run build` again before `npm run start`.

The tests of the API are in `server/src/test`. They need the running PostgreSQL and only use the database `scribe_test`, which they empty.

GitHub Actions runs type checking, linting and all tests on every push.
