# Wortgarten — German practice

A browser-playable German vocabulary and grammar game. Open `index.html` in a modern browser; no build step or account is required.

## What’s included

- A first-visit nickname prompt and a personal start page with score, right/wrong answer counts, and accuracy.
- The **Find the gender** game, with `Der`, `Die`, `Das`, and article-less (`-`) answers. Correct answers award one point.
- A personal word list with Nomen, Verben, Adjektive, and Andere Wörter. Each word can be assigned a CEFR level (A1 or A2) and Kapitel (A1: 1–16; A2: 1), and the list can be filtered by level and Kapitel. Nouns can be assigned a gender/article and plural form/article.
- The gender game can be practiced for an individual A1 chapter, one of four A1 chapter groups (1–4, 5–8, 9–12, or 13–16), all A1 chapters together, or A2 Kapitel 1. Questions and available-word counts use the selected scope.
- Add, edit, and delete grammar notes.

## Player privacy and saved progress

The game always saves a local copy in browser storage. Nickname and score remain local. Vocabulary and grammar can optionally sync between browsers through your own Supabase project and account; without connecting Supabase, the game works as before and data stays in that browser. When connected, vocabulary and grammar are uploaded after edits and loaded when you sign in on another device. If a cloud request fails, local changes are kept and the sync status reports the problem.

### Enable Supabase sync

1. Create a Supabase project, enable email/password authentication, and set the Auth **Site URL** (and allowed redirect URL, if configured) to the published app address.
2. Run [`supabase/schema.sql`](supabase/schema.sql) in the Supabase SQL Editor. The table uses row-level security so each signed-in account can read and change only its own data.
3. In the app, open **Cloud sync**, enter the project URL and the anon/public key from the project API settings, then create an account or sign in. Use the same Supabase account on each browser or device.

Only the project URL and public anon key belong in the browser. **Never enter a `service_role` or other secret key.** The app stores the project settings and authentication session in that browser; passwords are sent to Supabase for sign-in and are not saved by the app. Existing locally saved words and grammar are merged by ID with cloud data when first connecting an account; local versions win when the same ID exists. On later visits, synced cloud data is authoritative unless this browser has pending local edits. New edits upload automatically; another device receives them the next time it signs into that account.

Existing saved words without level or Kapitel metadata are kept and assigned to A1, Kapitel 1.

GitHub Pages hosts the game files only. The optional sync sends vocabulary and grammar to the Supabase project you configure; it does not send that data to GitHub.

The included GitHub Actions workflow publishes the site after changes reach `main`.

## Local development

Open `index.html` directly or serve this folder with any static web server. The game has no build step.