<img width=35% height=35% alt="projecttachibana" src="https://github.com/user-attachments/assets/8895a131-6663-4068-be51-008d0a4b5915" />


An AI-first, collaborative IDE for the browser. The layout recalls VS Code: a
title bar, an activity bar, a file explorer, editor tabs, a bottom panel and a
status bar. You sign in, pick a workspace, and an assistant reads the files in
it.

Live: https://tachibana.freebuff.site

## What it does

- **Workspaces for each project.** The site opens on a grid of the workspaces
  you own or joined. Make a new one in the grid and start with no files.
- **Files live on the server.** Everyone in a workspace sees the same tree and
  the same buffers.
- **Real presence.** The app shows who is signed in, which file they have open,
  their cursor line and their editing state.
- **AI edits with review.** The assistant answers with a proposal. You see a
  line diff and choose Apply or Reject. Nothing reaches a buffer on its own.
- **Your own AI key.** Each person brings an OpenRouter key. The key stays in
  the browser, in `localStorage`, and goes only to `openrouter.ai`. The server
  never sees it.
- **Freebuff accounts.** Sign-in uses Freebuff (OpenID Connect with PKCE). The
  app receives a name, an email and a subject id. It never sees a password.
- **VS Code habits.** Command palette (`Ctrl+P` / `Ctrl+Shift+P`), menus,
  keyboard shortcuts, problems, terminal and output views.

## Stack

| Part | Choice |
| --- | --- |
| UI | React 18, TypeScript, Vite |
| Editor | CodeMirror 6 with the One Dark theme |
| Icons | lucide-react |
| Sign-in | `@freebuff/auth` |
| Server | One shared API module in `server/app.js` |
| Deployed server | Cloudflare Worker (`worker/index.js`) on Freebuff Sites |
| Database (deployed) | D1, binding `DB` |
| Database (local) | JSON file in `data/workspace.json` |
| AI | OpenRouter chat completions, called from the browser |

## Run it locally

You need Node 20 or newer.

```bash
npm ci
npm run dev
```

The dev server runs on `http://localhost:3000`.

Sign-in needs a Freebuff client id. Without it the page shows a warning and the
IDE does not open.

```bash
npx @freebuff/auth register --project project-tachibana
```

Then start the server with the id it prints:

```bash
FREEBUFF_CLIENT_ID=<id> npm run dev
```

Local files are stored in `data/workspace.json`. The folder is ignored by Git.

## Scripts

| Script | Effect |
| --- | --- |
| `npm run dev` | Vite in middleware mode plus the API, port 3000 |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run build` | Typecheck, then build the client to `dist/` |
| `npm run build:worker` | Bundle the Worker to `worker/dist/worker.js` and write `deploy.json` |
| `npm run build:site` | Both of the above, in the order a deploy needs |

## Use the assistant

1. Open the AI panel (`Ctrl+Shift+A`).
2. Paste an OpenRouter key (`sk-or-v1-…`) and press **Save key**.
3. Pick a model. The default is `google/gemini-2.5-flash`.
4. Ask a question, or describe an edit.

The key is kept per browser. To remove it, clear the field and press **Save
key**. The status bar shows `AI ready` when a key is set.

The model must answer with a ```json block that names a `file`, a `summary` and
the full new `content`. The client turns that into a diff, so you can review it.

## API

Every route is under `/api/` and needs a signed-in user. Writes also need the
same origin.

| Route | Purpose |
| --- | --- |
| `GET /api/workspaces` | Your workspaces, with file and member counts, plus your profile |
| `POST /api/workspaces` | Make a workspace: `{ name }` |
| `GET /api/state?workspace=<id>` | One workspace: files, presence, members, you |
| `POST /api/file` | Save one file: `{ workspace, path, content }` |
| `POST /api/file/create` | Create an empty file: `{ workspace, path }` |
| `POST /api/presence` | Heartbeat: `{ workspace, file, line, status }` |

The page routes are `/` for the grid and `/w/<id>` for one workspace. A
signed-in person who opens a workspace link joins it, and then sees it in the
grid.

`/auth/freebuff/*` is served by `@freebuff/auth`:

- `GET /auth/freebuff/session` gives the user, or `null`.
- `GET /auth/freebuff/signin` starts the redirect to Freebuff.
- `POST /auth/freebuff/signout` ends the session.

Limits: a workspace name is 1 to 60 characters. A path is at most 200
characters and uses letters, digits, `_@.-/ `. A file is at most 500 KB. A body
is at most 1 MB.

## How presence stays cheap

There is no WebSocket in the deployed build. The client polls
`GET /api/state?workspace=<id>` every 3 seconds and sends a presence heartbeat
every 30 seconds. A person who sends no heartbeat for 90 seconds drops off the
list. Presence belongs to one workspace, so people in other workspaces never
appear. This keeps the database writes low enough for a free tier.

## Project layout

```
index.html            page shell and favicon link
public/
  wordmark.svg        "projecttachibana" wordmark
  favicon.svg         "pj / tb" app icon
src/
  App.tsx             shell, keyboard shortcuts, sign-in gate
  components/         workspace grid, title bar, sidebar, editor, AI panel, ...
  lib/
    store.tsx         app state, polling, presence, AI requests
    ai.ts             OpenRouter call, answer parsing, line diff
    collab.ts         API client for workspaces and files
    route.ts          the two page routes, `/` and `/w/<id>`
    settings.ts       OpenRouter key and model on this device
    files.ts          tree building and language names
  styles/globals.css  design tokens and all styles
server/
  app.js              shared API, used by the Worker and the Node server
  index.mjs           local dev server (Vite plus the API)
  store-node.js       JSON file store for local dev
worker/
  index.js            deployed entry point
  store.js            D1 store
scripts/
  build-worker.mjs    esbuild bundle plus deploy manifest
  make-logo.py        rebuilds the SVG logo files from a font
deploy.json           Sites manifest, written by build-worker.mjs
```

## Deploy to Freebuff Sites

```bash
npm run build:site
```

Then deploy `deploy.json` with the Sites tools, in the `preview` or
`production` environment. The manifest points at `worker/dist/worker.js` and
`dist/`.

The platform supplies three variables on deploy:

- `FREEBUFF_CLIENT_ID`
- `FREEBUFF_ISSUER`
- `APP_ORIGIN`

The D1 database is bound as `DB`. Tables are created on the first request. A
database from the first release, with one flat `files` table, is moved into a
shared workspace called `tachibana-web` the first time the new code runs. That
workspace stays open to everyone, so old files stay reachable.

`worker/index.js` sends `/api/*` and `/auth/freebuff/*` to the API and every
other request to the static files.

## Security notes

- Writes must come from the same origin. A cross-origin POST gets 403.
- `/api/state` answers `private, no-store`.
- Every request is checked for a signed-in user. A missing session gets 401.
- File paths are cleaned and checked before they reach the store.
- The OpenRouter key is never sent to this server, logged, or stored in the
  database. It lives in the browser only. Use a key with a low spending limit.

## Known limits

- Workspaces cannot be renamed or deleted yet.
- Files cannot be renamed or deleted yet.
- The assistant is not streamed. The answer arrives in one piece.
- Presence is polled, so a collaborator can appear a few seconds late.
- The logo files are a vector redraw of the brand art, not the original font.
