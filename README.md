# Wortgarten — German practice

A browser-playable German vocabulary and grammar game. Open `index.html` in a modern browser; no build step or account is required.

## What’s included

- A first-visit nickname prompt and a personal start page with score, right/wrong answer counts, and accuracy.
- The **Find the gender** game, with `Der`, `Die`, `Das`, and article-less (`-`) answers. Correct answers award one point.
- A personal word list with Nomen, Verben, Adjektive, and Andere Wörter. Each word can be assigned a CEFR level (A1 or A2) and Kapitel (A1: 1–16; A2: 1), and the list can be filtered by level and Kapitel. Nouns can be assigned a gender/article and plural form/article.
- The gender game can be practiced for an individual A1 chapter, one of four A1 chapter groups (1–4, 5–8, 9–12, or 13–16), all A1 chapters together, or A2 Kapitel 1. Questions and available-word counts use the selected scope.
- Add, edit, and delete grammar notes.

## Player privacy and saved progress

The game stores a nickname, vocabulary, grammar notes, and score in the browser’s local storage. The app does not send player data to GitHub or another service. The same browser profile keeps the same player; another browser or browser profile starts a new player. Clearing the browser’s site data removes that local progress. Progress does not sync across devices.

Existing saved words without level or Kapitel metadata are kept and assigned to A1, Kapitel 1.

GitHub Pages hosts the game files only. As with any hosted website, GitHub may process ordinary requests to serve the page, but the game does not send it player names or progress. GitHub is not a safe writable database for anonymous player data; writing to the repository from the browser would require authentication and expose it to unwanted edits or spam. Cross-device sync would need a separate service and player identifier, which this privacy-first version intentionally avoids.

The included GitHub Actions workflow publishes the site after changes reach `main`.

## Local development

Open `index.html` directly or serve this folder with any static web server. The game has no build step.