# Project Tachibana

An AI-first, collaborative IDE for the browser. The layout recalls VS Code: a
title bar, an activity bar, a file explorer, editor tabs, a bottom panel and a
status bar. You sign in, pick a workspace, and an assistant reads the files in
it.

Live: https://tachibana.freebuff.site

## What it does

- **Workspaces for each project.** The site opens on a grid of the workspaces
  you own or joined. Make a new one in the grid and start with no files.
- **Linked accounts.** Sign in with GitHub, then link Freebuff (or the other way
  round). After that, either account opens the same workspaces and files. You
  can unlink one account later; the other account keeps the workspaces.
- **Desktop app link.** The landing page, the workspace grid and the title bar
  link to the [Windows desktop app release](https://github.com/OneLyteAssociation/ProjectTachibanaWin/releases/tag/v0.1.0).
  The link is hidden when the page runs inside the desktop app. That app is
  Electron: its preload script sets `window.tachibanaDesktop`, and its user
  agent names Electron.
- **Files live on the server.** Everyone in a workspace sees the same tree and
  the same buffers.
- **Real presence.** The app shows who is signed in, which file they have open,
  their cursor line and their editing state.
- **AI edits with review.** The assistant answers with a proposal. You see a
  line diff and choose Apply or Reject. Nothing reaches a buffer on its own.
- **Your own AI key.** Each person brings an OpenRouter key. The key stays in
  the browser, in `localStorage`, and goes only to `openrouter.ai`. The server
  never sees it.
- **GitHub or Freebuff accounts.** Sign-in uses a GitHub OAuth App or Freebuff
  (OpenID Connect with PKCE). The app receives a name, an email and a subject
  id. It never sees a password.
- **Markdown preview.** The Markdown Preview extension (`Ctrl+Shift+X` to
  open Extensions) turns any `.md` file into a readable page. Open a Markdown
  file and press **Preview** in the breadcrumb bar (or `Ctrl+Shift+V`). The
  page renders headings, lists, code blocks with the editor's One Dark syntax
  colors, tables, quotes, links and images, and it updates as you or a
  collaborator edit the source. Images load from `https` links or from
  workspace files by relative path. SVG files become data URLs. PNG and JPEG
  files load from `/api/asset` as they scroll into view, and open in their own
  tab from the explorer. Click a task checkbox to change its `- [ ]` or
  `- [x]` marker in the source. Raw HTML stays as text. Installed extensions
  are kept in this browser.
- **VS Code habits.** Command palette (`Ctrl+P` / `Ctrl+Shift+P`), menus,
  keyboard shortcuts, problems, terminal and output views.

## Stack

| Part | Choice |
| --- | --- |
| UI | React 18, TypeScript, Vite |
| Editor | CodeMirror 6 with the One Dark theme |
| Icons | lucide-react |
| Sign-in | `@freebuff/auth` and GitHub OAuth 2.0 |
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

### Sign in with GitHub

GitHub sign-in uses an OAuth App. Create one in GitHub under Settings →
Developer settings → OAuth Apps → New OAuth App. Use the site origin as the
Homepage URL and this callback URL:

- Production: `https://tachibana.freebuff.site/auth/github/callback`
- Local: `http://localhost:3000/auth/github/callback`

Then start the server with the app's client ID and secret:

```bash
GITHUB_CLIENT_ID=<id> GITHUB_CLIENT_SECRET=<secret> npm run dev
```

| Variable | Effect |
| --- | --- |
| `GITHUB_REDIRECT_URI` | Override the callback URL. Default: `<origin>/auth/github/callback`. |
| `SESSION_SECRET` | Key for the signed GitHub session cookie. Default: a key derived from `GITHUB_CLIENT_SECRET`. |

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
| `GET /api/state?workspace=<id>` | One workspace: files, image paths, presence, members, you |
| `GET /api/asset?workspace=<id>&path=<path>` | One PNG or JPEG image file from a workspace |
| `POST /api/file` | Save one file: `{ workspace, path, content }` |
| `POST /api/file/create` | Create an empty file: `{ workspace, path }` |
| `POST /api/presence` | Heartbeat: `{ workspace, file, line, status }` |

The page routes are `/` for the grid and `/w/<id>` for one workspace. A
signed-in person who opens a workspace link joins it, and then sees it in the
grid.

`/auth/*` handles sign-in for both providers:

- `GET /auth/session` gives the user (or `null`), which providers are set up, the provider used for this sign-in, the linked providers, and the GitHub callback URL.
- `GET /auth/github/signin?returnTo=/somewhere` starts the redirect to GitHub.
- `GET /auth/github/callback` completes GitHub sign-in and sets the signed `tachibana_session` cookie.
- `GET /auth/github/session` gives the GitHub user, or `null`.
- `POST /auth/link` joins the GitHub sign-in and the Freebuff sign-in in this browser into one account. Both cookies must be present and the request must come from the same origin.
- `POST /auth/unlink` removes one provider from a linked account: `{ provider }`. The other provider keeps all the workspaces, and the browser signs out of the provider that was unlinked. The request must come from the same origin.
- `POST /auth/signout` ends the session for either provider.
- `/auth/freebuff/*` is served by `@freebuff/auth`: `GET /session`, `GET /signin`, `GET /callback`, `POST /signout`.

Limits: a workspace name is 1 to 60 characters. A path is at most 200
characters and uses letters, digits, `_@.-/ `. A file is at most 500 KB. A body
is at most 1 MB. A cloned PNG or JPEG is at most 1 MB, and a clone keeps at
most 4 MB of images.

## How presence stays cheap

There is no WebSocket in the deployed build. The client polls
`GET /api/state?workspace=<id>` every 3 seconds and sends a presence heartbeat
every 30 seconds. A person who sends no heartbeat for 90 seconds drops off the
list. Presence belongs to one workspace, so people in other workspaces never
appear. This keeps the database writes low enough for a free tier.

Image bytes stay out of the poll. The workspace state lists only the paths of
PNG and JPEG files, and the browser loads each picture from `/api/asset` when
it is shown.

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
    desktop.ts        desktop app detection and release link
    extensions.ts     extension list and installed state on this device
    markdown.tsx      Markdown to React renderer for the preview
  styles/globals.css  design tokens and all styles
server/
  app.js              shared API, used by the Worker and the Node server
  accounts.js         linked accounts and account id resolution
  auth.js             sign-in router for GitHub and Freebuff
  github-auth.js      GitHub OAuth flow and signed session cookie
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

GitHub sign-in needs two secrets in the site environment (Sites → Secrets):

- `GITHUB_CLIENT_ID`
- `GITHUB_CLIENT_SECRET`

The GitHub OAuth App must have `https://tachibana.freebuff.site/auth/github/callback`
as its Authorization callback URL. The app also reads optional
`GITHUB_REDIRECT_URI` and `SESSION_SECRET` variables. Without the GitHub
secrets, the landing page still offers Freebuff sign-in and the GitHub routes
answer 503.

The D1 database is bound as `DB`. Tables are created on the first request. A
database from the first release, with one flat `files` table, is moved into a
shared workspace called `tachibana-web` the first time the new code runs. That
workspace stays open to everyone, so old files stay reachable.

Linked sign-ins live in the `account_links` table. Linking keeps the GitHub
account id as the shared id and moves the workspaces, ownership and member rows
of the Freebuff account to it. Unlinking removes both link rows; the remaining
provider keeps the workspaces under its own account id. Local dev keeps the
same links in `data/workspaces.json`.

`worker/index.js` sends `/api/*` and `/auth/*` to the API and every
other request to the static files.

## Security notes

- Writes must come from the same origin. A cross-origin POST gets 403.
- `/api/state` answers `private, no-store`.
- Every request is checked for a signed-in user. A missing session gets 401.
- Linking requires both signed-in cookies in the same browser and a same-origin POST.
- Unlinking requires a signed-in linked account and a same-origin POST. It signs out the provider that was removed.
- File paths are cleaned and checked before they reach the store.
- The OpenRouter key is never sent to this server, logged, or stored in the
  database. It lives in the browser only. Use a key with a low spending limit.

## Known limits

- Workspaces cannot be renamed or deleted yet.
- Files cannot be renamed or deleted yet.
- The assistant is not streamed. The answer arrives in one piece.
- Presence is polled, so a collaborator can appear a few seconds late.
- Clone keeps text files and PNG/JPEG images up to 1 MB each. Other binary
  files are skipped. Images can be viewed but not uploaded or edited yet.
- The logo files are a vector redraw of the brand art, not the original font.
