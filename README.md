# Wortgarten — German practice

A browser-playable German vocabulary and grammar game. The game reads the shared vocabulary and grammar from [`data/shared-data.json`](data/shared-data.json). Nickname, score, answers, and local editor changes are stored only in each browser.

## What’s included

- The **Find the gender** game, with `Der`, `Die`, `Das`, and article-less (`-`) answers. Correct answers award one point.
- A first-visit nickname prompt and a personal start page with score, answer counts, and accuracy.
- A word editor with Nomen, Verben, Adjektive, and Andere Wörter categories; search and CEFR/Kapitel filters; A1 chapters 1–16 and A2 Kapitel 1. Nouns also support gender, article, and plural.
- Grammar notes with add, edit, and delete controls.
- Game practice for an A1 chapter, A1 chapter groups, all A1 chapters, or A2 Kapitel 1.

## Local editor and manual publishing

The GitHub Pages site is game-only: the vocabulary editor and grammar editing controls are available only when running the project locally. The local editor is a working copy, not an online write interface. It saves changes in the current browser; it does not write to GitHub and needs no Cloudflare Worker.

1. Start a local static web server in the repository directory (for example `python -m http.server 8000`) and open `http://localhost:8000`. The local editor is enabled only on `localhost`.
2. In **Edit words**, choose a category, fill in the word and its level/Kapitel (and noun details when applicable), then select **Add word**. In **Grammatik**, fill in the rule title and explanation, then select **Add rule**. Changes are saved in that browser.
3. Select the single **Download dataset** button in the header. The exported `shared-data.json` contains the exact `{ "words": [...], "grammar": [...] }` format the game reads. Keep IDs unique; every word needs a category, German word, level (`A1` or `A2`), and valid chapter. Nouns also need a matching gender and article. Grammar notes need an ID, title, and body.
4. Replace the repository file `data/shared-data.json` with the downloaded file. Review the diff, then manually commit and push it to `main` (or create a pull request).
5. The GitHub Actions Pages workflow publishes the new shared list with the site. Nicknames and scores are never included in the exported file.

The next time the published site loads, everyone gets the updated shared list. There is no editor UI on the GitHub Pages site. Nicknames and scores remain local to each player’s browser.

## Player data and local development

Nickname and progress remain in browser storage and are not shared across browsers or devices. On startup, the app merges saved local vocabulary/grammar with the published file by ID, preserving local additions and edits rather than replacing them with only the downloaded list. If the public file cannot be loaded, the current browser copy remains available. Before clearing browser storage or changing browsers/origins, use **Download dataset** in that same browser and keep the exported backup.

To play locally with the shared data file, use the same local server command above. Opening `index.html` directly may prevent the browser from loading the JSON dataset.

The `github-auth` Worker source remains as legacy code, but this workflow does not use it. Future online accounts and shared edits will require a hosted authentication and data service; the preferred future path is a managed provider, not a requirement for users to configure Wrangler.
