(() => {
  "use strict";

  const STORAGE_KEY = "wortgarten.browser-data.v1";
  const CATEGORIES = [
    { id: "noun", label: "Nomen" },
    { id: "verb", label: "Verben" },
    { id: "adjective", label: "Adjektive" },
    { id: "other", label: "Andere Wörter" }
  ];
  const GENDERS = {
    masculine: { label: "Maskulin", article: "Der", className: "gender-masculine" },
    feminine: { label: "Feminin", article: "Die", className: "gender-feminine" },
    neuter: { label: "Neutral", article: "Das", className: "gender-neuter" },
    exception: { label: "Ohne Artikel", article: "-", className: "gender-exception" }
  };
  const ANSWERS = ["Der", "Die", "Das", "-"];

  const initialWords = [
    { id: "noun-hund", category: "noun", word: "Hund", translation: "dog", gender: "masculine", article: "Der", plural: "Hunde", pluralArticle: "Die" },
    { id: "noun-katze", category: "noun", word: "Katze", translation: "cat", gender: "feminine", article: "Die", plural: "Katzen", pluralArticle: "Die" },
    { id: "noun-buch", category: "noun", word: "Buch", translation: "book", gender: "neuter", article: "Das", plural: "Bücher", pluralArticle: "Die" },
    { id: "noun-maedchen", category: "noun", word: "Mädchen", translation: "girl", gender: "neuter", article: "Das", plural: "Mädchen", pluralArticle: "Die" },
    { id: "noun-berlin", category: "noun", word: "Berlin", translation: "Berlin", gender: "exception", article: "-", plural: "", pluralArticle: "Die" },
    { id: "verb-lernen", category: "verb", word: "lernen", translation: "to learn" },
    { id: "verb-spielen", category: "verb", word: "spielen", translation: "to play" },
    { id: "adjective-schoen", category: "adjective", word: "schön", translation: "beautiful" },
    { id: "adjective-klein", category: "adjective", word: "klein", translation: "small" },
    { id: "other-heute", category: "other", word: "heute", translation: "today" },
    { id: "other-aber", category: "other", word: "aber", translation: "but" }
  ];
  const initialGrammar = [
    { id: "grammar-noun-capital", title: "Nouns are always capitalized", body: "In German, every noun starts with a capital letter: der Hund, die Stadt, das Buch." },
    { id: "grammar-plural-article", title: "The plural article is always “die”", body: "All German nouns use die in the plural, whatever their singular gender: der Hund → die Hunde." },
    { id: "grammar-verb-position", title: "The verb takes second place", body: "In a regular main clause, the conjugated verb is in position two: Heute lerne ich Deutsch." }
  ];

  const main = document.querySelector("#main-content");
  const dialog = document.querySelector("#nickname-dialog");
  const accountDialog = document.querySelector("#account-dialog");
  const accountContent = document.querySelector("#account-content");
  const nicknameForm = document.querySelector("#nickname-form");
  const nicknameInput = document.querySelector("#nickname-input");
  const nicknameError = document.querySelector("#nickname-error");
  const toast = document.querySelector("#toast");
  const supabaseConfig = window.WORTGARTEN_SUPABASE || {};
  let toastTimer;
  let supabaseClient = null;
  let cloudUser = null;
  let syncStatus = "Saved on this device";
  let cloudSaveTimer = null;
  let cloudSaveRunning = false;
  let cloudSavePending = false;
  let authMode = "signin";
  let authMessage = "";
  let activeView = "home";
  let editingWordId = null;
  let editingGrammarId = null;
  let gameRound = 0;
  let currentWordId = null;
  let previousWordId = null;
  let answerLocked = false;
  let wordFilter = "all";
  let searchTerm = "";
  let grammarFilter = "";

  function freshData() {
    return {
      profile: { nickname: "" },
      words: initialWords.map((word) => ({ ...word })),
      grammar: initialGrammar.map((rule) => ({ ...rule })),
      stats: { answered: 0, correct: 0, score: 0 }
    };
  }

  function normalizeData(saved) {
    const defaults = freshData();
    if (!saved || typeof saved !== "object") return defaults;
    return {
      profile: { ...defaults.profile, ...(saved.profile || {}) },
      words: Array.isArray(saved.words) ? saved.words : defaults.words,
      grammar: Array.isArray(saved.grammar) ? saved.grammar : defaults.grammar,
      stats: { ...defaults.stats, ...(saved.stats || {}) }
    };
  }

  function loadData() {
    try {
      return normalizeData(JSON.parse(localStorage.getItem(STORAGE_KEY)));
    } catch (error) {
      console.warn("Could not read saved Wortgarten progress.", error);
      return freshData();
    }
  }

  let data = loadData();

  function saveLocalData() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (error) {
      console.error("Could not save Wortgarten progress.", error);
      showToast("Could not save changes in this browser.");
    }
  }

  function isCloudConfigured() {
    return typeof supabaseConfig.url === "string"
      && /^https?:\/\//i.test(supabaseConfig.url)
      && typeof supabaseConfig.anonKey === "string"
      && supabaseConfig.anonKey.length > 10
      && !supabaseConfig.anonKey.includes("YOUR_");
  }

  function saveData() {
    saveLocalData();
    if (cloudUser && supabaseClient) {
      syncStatus = "Syncing…";
      updateAccountButton();
      window.clearTimeout(cloudSaveTimer);
      cloudSaveTimer = window.setTimeout(syncCloudData, 450);
    }
  }

  function loadSupabaseSdk() {
    if (window.supabase?.createClient) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2";
      script.async = true;
      script.onload = () => window.supabase?.createClient
        ? resolve()
        : reject(new Error("Supabase client library did not load."));
      script.onerror = () => reject(new Error("Could not load the Supabase client library."));
      document.head.append(script);
    });
  }

  async function writeCloudData(snapshot) {
    const { error } = await supabaseClient
      .from("player_progress")
      .upsert({
        user_id: cloudUser.id,
        game_data: snapshot,
        updated_at: new Date().toISOString()
      });
    if (error) throw error;
  }

  async function syncCloudData() {
    if (!cloudUser || !supabaseClient) return;
    if (cloudSaveRunning) {
      cloudSavePending = true;
      return;
    }
    cloudSaveRunning = true;
    do {
      cloudSavePending = false;
      const snapshot = JSON.parse(JSON.stringify(data));
      try {
        await writeCloudData(snapshot);
        syncStatus = "Synced to your account";
      } catch (error) {
        console.error("Could not sync Wortgarten progress.", error);
        syncStatus = "Cloud sync failed";
        showToast(`Cloud sync failed: ${error.message}`);
        cloudSavePending = false;
        break;
      }
    } while (cloudSavePending);
    cloudSaveRunning = false;
    updateAccountButton();
  }

  async function activateCloudUser(user) {
    cloudUser = user;
    syncStatus = "Loading your progress…";
    updateAccountButton();
    render();
    try {
      const { data: saved, error } = await supabaseClient
        .from("player_progress")
        .select("game_data")
        .eq("user_id", user.id)
        .maybeSingle();
      if (error) throw error;
      if (saved?.game_data) {
        data = normalizeData(saved.game_data);
        saveLocalData();
      } else {
        await writeCloudData(data);
      }
      syncStatus = "Synced to your account";
    } catch (error) {
      syncStatus = `Cloud setup issue: ${error.message}`;
      updateAccountButton();
      throw error;
    }
    updateAccountButton();
    render();
  }

  async function initializeCloud() {
    if (!isCloudConfigured()) {
      syncStatus = "Saved on this device";
      updateAccountButton();
      return;
    }
    try {
      await loadSupabaseSdk();
      supabaseClient = window.supabase.createClient(supabaseConfig.url, supabaseConfig.anonKey);
      const { data: result, error } = await supabaseClient.auth.getSession();
      if (error) throw error;
      if (result.session?.user) await activateCloudUser(result.session.user);
    } catch (error) {
      console.error("Could not initialize Supabase.", error);
      syncStatus = "Cloud unavailable";
      updateAccountButton();
      showToast(`Cloud account unavailable: ${error.message}`);
    }
  }

  function updateAccountButton() {
    const button = document.querySelector("#account-button");
    button.textContent = cloudUser ? "Synced account" : "Sign in to sync";
    button.setAttribute("aria-label", cloudUser
      ? `Cloud account ${cloudUser.email || ""}, ${syncStatus}`
      : "Sign in to sync progress across devices");
    button.title = syncStatus;
  }

  function renderAccountDialog() {
    const heading = document.querySelector("#account-heading");
    const description = document.querySelector("#account-description");
    if (!isCloudConfigured()) {
      heading.textContent = "Cloud sync needs setup";
      description.textContent = "Add your Supabase project URL and public anon key to supabase-config.js, then create the database table using supabase-schema.sql.";
      accountContent.innerHTML = '<p class="field-hint">Only the public anon/publishable key belongs in the browser. Never add a service_role key here.</p>';
      return;
    }
    if (cloudUser) {
      heading.textContent = syncStatus === "Synced to your account" ? "Your progress is in sync" : "Account sync status";
      description.textContent = `Signed in as ${escapeHtml(cloudUser.email || "your account")}. ${escapeHtml(syncStatus)}.`;
      accountContent.innerHTML = `<p class="field-hint">${escapeHtml(syncStatus)}</p><button type="button" class="button button-quiet" data-account-action="sync-now">Sync now</button> <button type="button" class="button button-danger" data-account-action="sign-out">Sign out</button>`;
      return;
    }
    heading.textContent = authMode === "signup" ? "Create your player account" : "Use your game on any device";
    description.textContent = authMode === "signup"
      ? "Your nickname, words, grammar notes, and score will follow your account."
      : "Sign in to load your saved words and score on this device.";
    accountContent.innerHTML = `
      <form id="auth-form">
        <div class="form-field"><label for="auth-email">Email</label><input id="auth-email" name="email" type="email" autocomplete="email" required maxlength="254" value="${escapeHtml(authMessage.email || "")}" placeholder="you@example.com"></div>
        <div class="form-field"><label for="auth-password">Password</label><input id="auth-password" name="password" type="password" autocomplete="${authMode === "signup" ? "new-password" : "current-password"}" minlength="8" required placeholder="At least 8 characters"></div>
        <p class="form-error" id="auth-error" aria-live="polite">${escapeHtml(authMessage.text || "")}</p>
        <button type="submit" class="button button-primary">${authMode === "signup" ? "Create account" : "Sign in"}</button>
        <button type="button" class="text-button auth-mode-button" data-account-action="toggle-mode">${authMode === "signup" ? "Already have an account? Sign in" : "New here? Create an account"}</button>
      </form>`;
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (character) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[character]);
  }

  function makeId(prefix) {
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }

  function showToast(message) {
    toast.textContent = message;
    toast.classList.add("visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("visible"), 2400);
  }

  function syncProfile() {
    const name = data.profile.nickname || "Learner";
    document.querySelector("#profile-name").textContent = name;
    document.querySelector("#profile-avatar").textContent = name.trim().charAt(0).toUpperCase() || "?";
  }

  function categoryLabel(id) {
    return CATEGORIES.find((category) => category.id === id)?.label || "Andere Wörter";
  }

  function genderClass(gender) {
    return GENDERS[gender]?.className || GENDERS.exception.className;
  }

  function setView(view) {
    activeView = view;
    document.querySelectorAll(".nav-link").forEach((button) => {
      button.classList.toggle("active", button.dataset.view === view);
    });
    render();
    main.focus({ preventScroll: true });
  }

  function render() {
    syncProfile();
    updateAccountButton();
    document.querySelectorAll(".nav-link").forEach((button) => {
      button.classList.toggle("active", button.dataset.view === (activeView === "game" ? "home" : activeView));
    });
    if (activeView === "game") renderGame();
    else if (activeView === "edit") renderEditor();
    else if (activeView === "grammar") renderGrammar();
    else renderHome();
  }

  function renderHome() {
    const accuracy = data.stats.answered ? Math.round((data.stats.correct / data.stats.answered) * 100) : 0;
    const nounCount = data.words.filter((word) => word.category === "noun").length;
    main.innerHTML = `
      <div class="page-heading">
        <div><p class="eyebrow">YOUR GERMAN JOURNEY</p><h1>Guten Tag, ${escapeHtml(data.profile.nickname || "Learner")}!</h1><p>Ready to grow your German, one word at a time?</p></div>
      </div>
      <section class="welcome-card" aria-label="Welcome">
        <div><p class="eyebrow">WILLKOMMEN</p><h2>A little practice goes a long way.</h2><p>Pick up a few new words, get curious about grammar, and celebrate every small win.</p></div>
        <div class="welcome-art" aria-hidden="true">🌱</div>
      </section>
      <section class="stats-grid" aria-label="Your learning statistics">
        <article class="surface stat-card"><span class="stat-label">TOTAL SCORE</span><strong class="stat-value">${Number(data.stats.score) || 0}</strong><div class="stat-detail">points earned</div></article>
        <article class="surface stat-card"><span class="stat-label">ANSWERS</span><strong class="stat-value">${Number(data.stats.answered) || 0}</strong><div class="stat-detail">${Number(data.stats.correct) || 0} right · ${Math.max(0, (Number(data.stats.answered) || 0) - (Number(data.stats.correct) || 0))} wrong</div></article>
        <article class="surface stat-card"><span class="stat-label">ACCURACY</span><strong class="stat-value">${accuracy}%</strong><div class="stat-detail">correct answers</div></article>
      </section>
      <div class="section-heading"><div><h2>Choose your practice</h2><p>${cloudUser ? "Your progress syncs to your account." : "Sign in to sync your progress across devices."}</p></div></div>
      <section class="surface game-option">
        <div class="game-icon" aria-hidden="true">✦</div>
        <div class="game-copy"><h3>Find the gender</h3><p>Choose the right article for a random noun · ${nounCount} words</p></div>
        <button type="button" class="button button-primary" data-action="start-game">Start <span aria-hidden="true">→</span></button>
      </section>`;
  }

  function getNouns() {
    return data.words.filter((word) => word.category === "noun" && word.word && ANSWERS.includes(word.article));
  }

  function chooseWord() {
    const nouns = getNouns();
    if (!nouns.length) return null;
    const candidates = nouns.filter((word) => word.id !== previousWordId);
    const pool = candidates.length ? candidates : nouns;
    const word = pool[Math.floor(Math.random() * pool.length)];
    previousWordId = word.id;
    return word;
  }

  function renderGame() {
    const word = data.words.find((item) => item.id === currentWordId);
    if (!word) {
      main.innerHTML = `
        <div class="page-heading"><div><p class="eyebrow">PRACTICE</p><h1>Find the gender</h1><p>Choose the correct article for each noun.</p></div></div>
        <section class="surface empty-state"><h2>Let’s add some nouns first.</h2><p>The gender game needs at least one noun with an article or no-article exception.<br>Add your own words in the Edit words section.</p><button class="button button-primary" type="button" data-action="go-edit">Add words</button></section>`;
      return;
    }
    const gender = GENDERS[word.gender] || GENDERS.exception;
    const wordClass = answerLocked ? (data.lastAnswerCorrect ? genderClass(word.gender) : "feedback-wrong") : "";
    const plural = word.plural ? `<p class="plural-line">Plural: <strong>${escapeHtml(word.pluralArticle || "Die")} ${escapeHtml(word.plural)}</strong></p>` : "";
    const feedback = answerLocked
      ? `<p class="feedback-line ${data.lastAnswerCorrect ? "correct" : "incorrect"}">${data.lastAnswerCorrect ? "Richtig! Well done." : `Not quite — the answer is ${escapeHtml(word.article)}.`}</p>`
      : `<p class="feedback-line">Choose the right article to reveal the word’s color.</p>`;
    main.innerHTML = `
      <div class="page-heading"><div><p class="eyebrow">PRACTICE · ROUND ${gameRound}</p><h1>Find the gender</h1><p>Which article belongs with this noun?</p></div><button type="button" class="button button-quiet button-small" data-action="home">← Back to Start</button></div>
      <section class="surface game-panel">
        <div class="game-topline"><h2>Pick the right article</h2><span class="round-count">Round ${gameRound}</span></div>
        <div class="word-card ${wordClass}" aria-live="polite">
          <div><span class="eyebrow">${answerLocked ? escapeHtml(gender.label) : "WHAT GOES HERE?"}</span><h3>${escapeHtml(word.word)}</h3><p class="translation">${escapeHtml(word.translation || "")}</p>${plural}</div>
        </div>
        <p class="answer-label">Choose the article</p>
        <div class="answer-grid" role="group" aria-label="Choose the noun article">
          ${ANSWERS.map((answer) => {
            const isCorrect = answerLocked && answer === word.article;
            const isWrong = answerLocked && data.lastSelectedArticle === answer && answer !== word.article;
            const classes = ["answer-button", isCorrect ? `is-correct ${genderClass(word.gender)}` : "", isWrong ? "is-wrong" : ""].filter(Boolean).join(" ");
            return `<button type="button" class="${classes}" data-action="answer" data-answer="${answer}" ${answerLocked ? "disabled" : ""}>${answer}</button>`;
          }).join("")}
        </div>
        ${feedback}
        <div class="next-row"><button type="button" class="button button-primary" data-action="${answerLocked ? "next-word" : "skip-word"}">${answerLocked ? "Next word →" : "Skip this word →"}</button></div>
      </section>`;
  }

  function renderEditor() {
    const word = data.words.find((item) => item.id === editingWordId) || null;
    const category = word?.category || "noun";
    const categoryOptions = CATEGORIES.map((item) => `<option value="${item.id}" ${category === item.id ? "selected" : ""}>${item.label}</option>`).join("");
    const selectedGender = word?.gender || "masculine";
    const selectedArticle = word?.article || GENDERS[selectedGender].article;
    const filteredWords = data.words.filter((item) => {
      const matchesCategory = wordFilter === "all" || item.category === wordFilter;
      const matchesSearch = `${item.word} ${item.translation || ""}`.toLowerCase().includes(searchTerm.toLowerCase());
      return matchesCategory && matchesSearch;
    });
    main.innerHTML = `
      <div class="page-heading"><div><p class="eyebrow">YOUR PERSONAL DICTIONARY</p><h1>Edit words</h1><p>Add, update, and organize the words you want to practice.</p></div></div>
      <div class="editor-grid">
        <form class="surface form-card" id="word-form">
          <h2>${word ? "Edit word" : "Add a new word"}</h2>
          <div class="form-field"><label for="word-category">Word type</label><select id="word-category" name="category">${categoryOptions}</select></div>
          <div class="form-field"><label for="word-text">German word</label><input id="word-text" name="word" maxlength="80" required value="${escapeHtml(word?.word || "")}" placeholder="e.g. Apfel"></div>
          <div class="form-field"><label for="word-translation">Meaning <span class="muted">(optional)</span></label><input id="word-translation" name="translation" maxlength="100" value="${escapeHtml(word?.translation || "")}" placeholder="e.g. apple"></div>
          <div id="noun-fields" ${category !== "noun" ? "hidden" : ""}>
            <div class="form-row">
              <div class="form-field"><label for="word-gender">Gender</label><select id="word-gender" name="gender">${Object.entries(GENDERS).map(([id, value]) => `<option value="${id}" ${id === selectedGender ? "selected" : ""}>${value.label}</option>`).join("")}</select></div>
              <div class="form-field"><label for="word-article">Singular article</label><select id="word-article" name="article">${ANSWERS.map((value) => `<option value="${value}" ${selectedArticle === value ? "selected" : ""}>${value === "-" ? "No article (-)" : value}</option>`).join("")}</select></div>
            </div>
            <div class="form-row">
              <div class="form-field"><label for="word-plural">Plural form</label><input id="word-plural" name="plural" maxlength="80" value="${escapeHtml(word?.plural || "")}" placeholder="e.g. Äpfel"></div>
              <div class="form-field"><label for="word-plural-article">Plural article</label><input id="word-plural-article" name="pluralArticle" maxlength="12" value="${escapeHtml(word?.pluralArticle || "Die")}" placeholder="Die"></div>
            </div>
            <span class="field-hint">The plural article is usually “Die”; you can enter another form if needed.</span>
          </div>
          <p class="form-error" id="word-error" aria-live="polite"></p>
          <div class="form-actions"><button type="submit" class="button button-primary">${word ? "Save changes" : "Add word"}</button>${word ? '<button type="button" class="button button-quiet" data-action="cancel-word-edit">Cancel</button>' : ""}</div>
        </form>
        <section class="surface list-card">
          <div class="section-heading"><div><h2>Your words <span class="muted">(${data.words.length})</span></h2></div></div>
          <div class="category-tabs" role="group" aria-label="Filter words by type">
            <button class="category-tab ${wordFilter === "all" ? "active" : ""}" type="button" data-filter="all">All</button>
            ${CATEGORIES.map((item) => `<button class="category-tab ${wordFilter === item.id ? "active" : ""}" type="button" data-filter="${item.id}">${item.label}</button>`).join("")}
          </div>
          <div class="word-toolbar"><input id="word-search" type="search" placeholder="Search words…" value="${escapeHtml(searchTerm)}" aria-label="Search words"><select id="word-type-filter" aria-label="Filter word type"><option value="all" ${wordFilter === "all" ? "selected" : ""}>All types</option>${CATEGORIES.map((item) => `<option value="${item.id}" ${wordFilter === item.id ? "selected" : ""}>${item.label}</option>`).join("")}</select></div>
          <div class="word-list">${filteredWords.length ? filteredWords.map(renderWordRow).join("") : '<p class="muted" style="font-size:12px">No words found. Try another search or add one.</p>'}</div>
        </section>
      </div>`;
  }

  function renderWordRow(word) {
    const detail = word.category === "noun"
      ? `${word.article || "—"} · ${GENDERS[word.gender]?.label || "Ohne Artikel"}${word.plural ? ` · Pl. ${word.pluralArticle || "Die"} ${word.plural}` : ""}${word.translation ? ` · ${word.translation}` : ""}`
      : `${categoryLabel(word.category)}${word.translation ? ` · ${word.translation}` : ""}`;
    return `<article class="word-row"><span class="word-dot ${word.category === "noun" ? genderClass(word.gender) : ""}" aria-hidden="true"></span><div class="word-row-copy"><div class="word-row-title">${escapeHtml(word.category === "noun" ? `${word.article} ${word.word}` : word.word)}</div><div class="word-row-detail">${escapeHtml(detail)}</div></div><div class="row-actions"><button type="button" class="icon-button" data-action="edit-word" data-id="${escapeHtml(word.id)}" aria-label="Edit ${escapeHtml(word.word)}">Edit</button><button type="button" class="icon-button delete" data-action="delete-word" data-id="${escapeHtml(word.id)}" aria-label="Delete ${escapeHtml(word.word)}">Delete</button></div></article>`;
  }

  function renderGrammar() {
    const rules = data.grammar.filter((rule) => `${rule.title} ${rule.body}`.toLowerCase().includes(grammarFilter.toLowerCase()));
    const rule = data.grammar.find((item) => item.id === editingGrammarId) || null;
    main.innerHTML = `
      <div class="page-heading"><div><p class="eyebrow">LEARN THE PATTERNS</p><h1>Grammatik</h1><p>Your own collection of rules, tips, and examples.</p></div></div>
      <div class="grammar-layout">
        <form class="surface form-card" id="grammar-form">
          <h2>${rule ? "Edit grammar rule" : "Add a grammar rule"}</h2>
          <div class="form-field"><label for="grammar-title">Rule or topic</label><input id="grammar-title" name="title" maxlength="100" required value="${escapeHtml(rule?.title || "")}" placeholder="e.g. Noun gender"></div>
          <div class="form-field"><label for="grammar-body">Explanation / example</label><textarea id="grammar-body" name="body" maxlength="1000" required placeholder="Write a short explanation or example…">${escapeHtml(rule?.body || "")}</textarea></div>
          <p class="form-error" id="grammar-error" aria-live="polite"></p>
          <div class="form-actions"><button type="submit" class="button button-primary">${rule ? "Save changes" : "Add rule"}</button>${rule ? '<button type="button" class="button button-quiet" data-action="cancel-grammar-edit">Cancel</button>' : ""}</div>
        </form>
        <section class="surface grammar-card">
          <div class="section-heading"><div><h2>Your grammar notes <span class="muted">(${data.grammar.length})</span></h2></div></div>
          <div class="word-toolbar"><input id="grammar-search" type="search" placeholder="Search your rules…" aria-label="Search grammar rules" value="${escapeHtml(grammarFilter)}"></div>
          <div class="grammar-list">${rules.length ? rules.map(renderGrammarRow).join("") : '<p class="muted" style="font-size:12px">No rules found.</p>'}</div>
        </section>
      </div>`;
  }

  function renderGrammarRow(rule) {
    return `<article class="grammar-row"><div class="grammar-symbol" aria-hidden="true">§</div><div class="grammar-row-copy"><h3>${escapeHtml(rule.title)}</h3><p>${escapeHtml(rule.body)}</p></div><div class="row-actions"><button type="button" class="icon-button" data-action="edit-grammar" data-id="${escapeHtml(rule.id)}" aria-label="Edit ${escapeHtml(rule.title)}">Edit</button><button type="button" class="icon-button delete" data-action="delete-grammar" data-id="${escapeHtml(rule.id)}" aria-label="Delete ${escapeHtml(rule.title)}">Delete</button></div></article>`;
  }

  function startGame() {
    activeView = "game";
    gameRound = 1;
    previousWordId = null;
    const word = chooseWord();
    currentWordId = word?.id || null;
    answerLocked = false;
    render();
  }

  function nextWord() {
    const word = chooseWord();
    currentWordId = word?.id || null;
    gameRound += 1;
    answerLocked = false;
    render();
  }

  function recordAnswer(article) {
    if (answerLocked) return;
    const word = data.words.find((item) => item.id === currentWordId);
    if (!word) return;
    const correct = article === word.article;
    data.stats.answered = (Number(data.stats.answered) || 0) + 1;
    if (correct) {
      data.stats.correct = (Number(data.stats.correct) || 0) + 1;
      data.stats.score = (Number(data.stats.score) || 0) + 1;
    }
    data.lastAnswerCorrect = correct;
    data.lastSelectedArticle = article;
    answerLocked = true;
    saveData();
    render();
  }

  function updateGenderFromArticle() {
    const article = document.querySelector("#word-article");
    const gender = document.querySelector("#word-gender");
    if (!article || !gender) return;
    const linkedGender = Object.entries(GENDERS).find(([, value]) => value.article === article.value);
    if (linkedGender) gender.value = linkedGender[0];
  }

  function updateArticleFromGender() {
    const article = document.querySelector("#word-article");
    const gender = document.querySelector("#word-gender");
    if (article && gender) article.value = GENDERS[gender.value].article;
  }

  function showNicknameDialog(isFirstRun) {
    nicknameError.textContent = "";
    nicknameInput.value = data.profile.nickname || "";
    document.querySelector("#cancel-name").hidden = isFirstRun;
    dialog.showModal();
    nicknameInput.focus();
  }

  function showAccountDialog() {
    authMessage = "";
    renderAccountDialog();
    accountDialog.showModal();
  }

  document.querySelectorAll(".nav-link").forEach((button) => {
    button.addEventListener("click", () => setView(button.dataset.view));
  });
  document.querySelector(".brand").addEventListener("click", (event) => {
    event.preventDefault();
    setView("home");
  });
  document.querySelector("#change-name").addEventListener("click", () => showNicknameDialog(false));
  document.querySelector("#account-button").addEventListener("click", showAccountDialog);
  document.querySelector("#close-account").addEventListener("click", () => accountDialog.close());
  document.querySelector("#cancel-name").addEventListener("click", () => dialog.close());
  nicknameForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const nickname = nicknameInput.value.trim();
    if (!nickname) {
      nicknameError.textContent = "Please enter a nickname.";
      nicknameInput.focus();
      return;
    }
    data.profile.nickname = nickname.slice(0, 24);
    saveData();
    dialog.close();
    render();
  });
  dialog.addEventListener("cancel", (event) => {
    if (!data.profile.nickname) event.preventDefault();
  });

  accountContent.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-account-action]");
    if (!button) return;
    if (button.dataset.accountAction === "toggle-mode") {
      authMode = authMode === "signup" ? "signin" : "signup";
      authMessage = "";
      renderAccountDialog();
    } else if (button.dataset.accountAction === "sign-out") {
      button.disabled = true;
      try {
        const { error } = await supabaseClient.auth.signOut();
        if (error) throw error;
      } catch (error) {
        console.error("Could not sign out of Wortgarten.", error);
        showToast(`Could not sign out: ${error.message}`);
        button.disabled = false;
        return;
      }
      cloudUser = null;
      syncStatus = "Saved on this device";
      data = freshData();
      saveLocalData();
      accountDialog.close();
      render();
      showNicknameDialog(true);
    } else if (button.dataset.accountAction === "sync-now") {
      button.disabled = true;
      await syncCloudData();
      renderAccountDialog();
    }
  });

  accountContent.addEventListener("submit", async (event) => {
    if (event.target.id !== "auth-form") return;
    event.preventDefault();
    const form = new FormData(event.target);
    const email = String(form.get("email") || "").trim();
    const password = String(form.get("password") || "");
    const submitButton = event.target.querySelector('button[type="submit"]');
    submitButton.disabled = true;
    authMessage = { email, text: "" };
    try {
      if (authMode === "signup") {
        const { data: result, error } = await supabaseClient.auth.signUp({ email, password });
        if (error) throw error;
        if (!result.session) {
          authMessage.text = "Check your email to confirm your account, then sign in here.";
          renderAccountDialog();
          return;
        }
        await activateCloudUser(result.user);
      } else {
        const { data: result, error } = await supabaseClient.auth.signInWithPassword({ email, password });
        if (error) throw error;
        await activateCloudUser(result.user);
      }
      authMessage = "";
      accountDialog.close();
      showToast("Your progress is synced to your account.");
      if (!data.profile.nickname) showNicknameDialog(true);
    } catch (error) {
      console.error("Could not sign in to Wortgarten.", error);
      authMessage.text = error.message || "Could not connect to your account.";
      renderAccountDialog();
    }
  });

  main.addEventListener("input", (event) => {
    if (event.target.id === "word-search") {
      searchTerm = event.target.value;
      const position = event.target.selectionStart;
      renderEditor();
      const input = document.querySelector("#word-search");
      input.focus();
      input.setSelectionRange(position, position);
    } else if (event.target.id === "grammar-search") {
      grammarFilter = event.target.value;
      const position = event.target.selectionStart;
      renderGrammar();
      const input = document.querySelector("#grammar-search");
      input.focus();
      input.setSelectionRange(position, position);
    }
  });

  main.addEventListener("change", (event) => {
    if (event.target.id === "word-category") {
      document.querySelector("#noun-fields").hidden = event.target.value !== "noun";
    } else if (event.target.id === "word-gender") {
      updateArticleFromGender();
    } else if (event.target.id === "word-article") {
      updateGenderFromArticle();
    } else if (event.target.id === "word-type-filter") {
      wordFilter = event.target.value;
      renderEditor();
    }
  });

  main.addEventListener("submit", (event) => {
    if (event.target.id === "word-form") {
      event.preventDefault();
      const form = new FormData(event.target);
      const category = String(form.get("category") || "noun");
      const wordText = String(form.get("word") || "").trim();
      const error = document.querySelector("#word-error");
      if (!wordText) {
        error.textContent = "Enter a German word.";
        return;
      }
      const entry = {
        id: editingWordId || makeId("word"),
        category,
        word: wordText,
        translation: String(form.get("translation") || "").trim()
      };
      if (category === "noun") {
        const article = String(form.get("article") || "Der");
        const genderMatch = Object.entries(GENDERS).find(([, value]) => value.article === article);
        const pluralArticle = String(form.get("pluralArticle") || "Die").trim();
        entry.gender = genderMatch?.[0] || String(form.get("gender") || "masculine");
        entry.article = article;
        entry.plural = String(form.get("plural") || "").trim();
        entry.pluralArticle = pluralArticle || "Die";
      }
      const index = data.words.findIndex((item) => item.id === editingWordId);
      if (index >= 0) data.words[index] = entry;
      else data.words.unshift(entry);
      editingWordId = null;
      saveData();
      renderEditor();
      showToast(index >= 0 ? "Word updated." : "Word added to your dictionary.");
    } else if (event.target.id === "grammar-form") {
      event.preventDefault();
      const form = new FormData(event.target);
      const title = String(form.get("title") || "").trim();
      const body = String(form.get("body") || "").trim();
      const error = document.querySelector("#grammar-error");
      if (!title || !body) {
        error.textContent = "Add both a title and an explanation.";
        return;
      }
      const index = data.grammar.findIndex((item) => item.id === editingGrammarId);
      const rule = { id: editingGrammarId || makeId("grammar"), title, body };
      if (index >= 0) data.grammar[index] = rule;
      else data.grammar.unshift(rule);
      editingGrammarId = null;
      saveData();
      renderGrammar();
      showToast(index >= 0 ? "Grammar rule updated." : "Grammar rule added.");
    }
  });

  main.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    const action = button.dataset.action;
    if (action === "start-game") startGame();
    else if (action === "home") setView("home");
    else if (action === "go-edit") setView("edit");
    else if (action === "answer") recordAnswer(button.dataset.answer);
    else if (action === "next-word" || action === "skip-word") nextWord();
    else if (action === "edit-word") {
      editingWordId = button.dataset.id;
      renderEditor();
      document.querySelector("#word-text").focus();
    } else if (action === "cancel-word-edit") {
      editingWordId = null;
      renderEditor();
    } else if (action === "delete-word") {
      const word = data.words.find((item) => item.id === button.dataset.id);
      if (word && window.confirm(`Delete “${word.word}” from your word list?`)) {
        data.words = data.words.filter((item) => item.id !== word.id);
        if (currentWordId === word.id) currentWordId = null;
        saveData();
        renderEditor();
        showToast("Word deleted.");
      }
    } else if (action === "edit-grammar") {
      editingGrammarId = button.dataset.id;
      renderGrammar();
      document.querySelector("#grammar-title").focus();
    } else if (action === "cancel-grammar-edit") {
      editingGrammarId = null;
      renderGrammar();
    } else if (action === "delete-grammar") {
      const rule = data.grammar.find((item) => item.id === button.dataset.id);
      if (rule && window.confirm(`Delete the rule “${rule.title}”?`)) {
        data.grammar = data.grammar.filter((item) => item.id !== rule.id);
        saveData();
        renderGrammar();
        showToast("Grammar rule deleted.");
      }
    }
    if (button.dataset.filter) {
      wordFilter = button.dataset.filter;
      renderEditor();
    }
  });

  render();
  initializeCloud().finally(() => {
    render();
    if (!data.profile.nickname) showNicknameDialog(true);
  });
})();
