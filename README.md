# Wortgarten — German practice

A browser-playable German vocabulary and grammar game. Open `index.html` in a modern browser; no build step or account is required.

## What’s included

- A first-visit nickname prompt and a personal start page with score, right/wrong answer counts, and accuracy.
- The **Find the gender** game, with `Der`, `Die`, `Das`, and article-less (`-`) answers. Correct answers award one point.
- A shared word list with Nomen, Verben, Adjektive, and Andere Wörter. Each word can be assigned a CEFR level (A1 or A2) and Kapitel (A1: 1–16; A2: 1), and the list can be filtered by level and Kapitel. Nouns can be assigned a gender/article and plural form/article.
- The gender game can be practiced for an individual A1 chapter, one of four A1 chapter groups (1–4, 5–8, 9–12, or 13–16), all A1 chapters together, or A2 Kapitel 1. Questions and available-word counts use the selected scope.
- Add, edit, and delete grammar notes.

## Player privacy and saved progress

The game always saves a local copy in browser storage. Nickname and score remain local to the browser. Vocabulary and grammar are shared publicly in [`data/shared-data.json`](data/shared-data.json); edits are committed to this public repository under the connected GitHub account. Do not add private or identifying information to words or grammar notes. Local changes remain available if GitHub is unavailable and are published after reconnecting.

Existing browser-local words and grammar are merged by ID with the public list on first load; local entries take precedence when IDs match. Later loads use the public list, keeping any unsent local edits. Deletions are retained locally until they can be published.

### Enable public GitHub edits

Live writes require a GitHub App and a Cloudflare Worker. Do not use a personal access token or an OAuth App with `public_repo`: that scope grants write access to every public repository the authorizing user can access.

1. Register a **GitHub App** owned by Blutfluss. Set its homepage and user authorization callback URL to `https://blutfluss.github.io/DeutschPractikum/`. Grant only the repository permission **Contents: read and write**; no webhook or other permissions are needed. Install it only on `Blutfluss/DeutschPractikum` and enable user authorization. The callback URL must match exactly.
2. In `github-auth/wrangler.toml`, replace `REPLACE_WITH_GITHUB_APP_CLIENT_ID` with the App's client ID. Keep `APP_ORIGIN` and `APP_REDIRECT_URI` matched to the published Pages site.
3. In Cloudflare, create an API token using the **Edit Cloudflare Workers** template, scoped only to the account that will host this Worker. Add it and the account ID as repository Actions secrets named `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. Set the Actions variable `CLOUDFLARE_WORKER_DEPLOY` to `enabled` only after the App client ID is configured. This allows deploys from `main` and the manual workflow; deploys from other branches are blocked. Never commit the API token.
4. Deploy the Worker from **Actions → Deploy GitHub sync Worker → Run workflow** on `main` (or use `npx wrangler deploy` from `github-auth`). After the first deployment, set the GitHub App client secret in Cloudflare as a Worker secret named `GITHUB_APP_CLIENT_SECRET` (for example, `npx wrangler secret put GITHUB_APP_CLIENT_SECRET` from `github-auth`). This secret stays in Cloudflare and is not sent to GitHub Actions. The workflow deploys later changes to `github-auth/` on `main`.
5. Open **Shared list** in the game and enter the Worker’s HTTPS `workers.dev` URL. Connect GitHub and authorize the App. Use the same GitHub account on other devices; sign in again after closing or reloading the page.

The Worker exchanges the OAuth code using the secret stored server-side. The short-lived GitHub access and refresh tokens exist only in page memory, never in `localStorage`; reauthorization is required after a reload. The Worker accepts requests only from the Pages origin and uses PKCE and state validation. GitHub App installation scope limits writes to the selected repository. GitHub records the author of each public data commit.

GitHub Pages hosts the app and public dataset. Without the GitHub App and Worker setup, the game still works with a browser-local copy, but edits will not be shared. Existing saved words without level or Kapitel metadata are kept and assigned to A1, Kapitel 1.

The included GitHub Actions workflow publishes the site after changes reach `main`.

## Local development

Open `index.html` directly or serve this folder with any static web server. The game has no build step.