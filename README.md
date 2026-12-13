# Wortgarten — German practice

A browser-playable German vocabulary and grammar game. Open `index.html` in a modern browser; no build step is required. With Supabase configured, players can create an account and use their vocabulary, grammar notes, and scores on different devices.

## What’s included

- A first-visit nickname prompt and a personal start page with score, right/wrong answer counts, and accuracy.
- The **Find the gender** game, with `Der`, `Die`, `Das`, and article-less (`-`) answers. Correct answers award one point.
- A personal word list with Nomen, Verben, Adjektive, and Andere Wörter. Nouns can be assigned a gender/article and plural form/article.
- Add, edit, and delete grammar notes.

## Enable cross-device accounts

1. Create a Supabase project and run [`supabase-schema.sql`](supabase-schema.sql) once in its SQL Editor.
2. In the project’s API settings, copy the **Project URL** and the **publishable/anon key** into `supabase-config.js` as `url` and `anonKey`. These are browser-visible settings; **never use the `service_role` secret key**.
3. In Supabase Authentication settings, enable email/password sign-in and choose the email-confirmation behavior you want. Add your deployed GitHub Pages URL to the allowed redirect URLs if you enable confirmation.
4. Merge this app to `main`. The included GitHub Actions workflow publishes it to GitHub Pages. If Pages has not been enabled for the repository before, enable **Settings → Pages → Build and deployment → GitHub Actions** once.
5. Players create an account with an email and password, then sign in with that account on another device. Their nickname, word list, grammar rules, and statistics are saved to their account.

The app remains usable without Supabase settings, but then saves only in that browser. Local progress is kept when a new cloud account is created; signing in to an account that already has saved progress loads that cloud copy. Cloud updates use last-write-wins if the same account edits data on multiple devices at the same time. Passwords are handled by Supabase Auth and are never saved in the game data.

## Local development

Open `index.html` directly or serve this folder with any static web server. The game has no build step.