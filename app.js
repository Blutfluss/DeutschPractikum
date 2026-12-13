(() => {
  "use strict";

  const STORAGE_KEY = "wortgarten.browser-data.v1";
  const SUPABASE_CONFIG_KEY = "wortgarten.supabase-config.v1";
  const SUPABASE_SESSION_KEY = "wortgarten.supabase-session.v1";
  const SUPABASE_SYNC_STATE_KEY = "wortgarten.supabase-sync-state.v1";
  const CATEGORIES = [
    { id: "noun", label: "Nomen" },
    { id: "verb", label: "Verben" },
    { id: "adjective", label: "Adjektive" },
    { id: "other", label: "Andere Wörter" }
  ];
  const LEVELS = ["A1", "A2"];
  const GENDERS = {
    masculine: { label: "Maskulin", article: "Der", className: "gender-masculine" },
    feminine: { label: "Feminin", article: "Die", className: "gender-feminine" },
    neuter: { label: "Neutral", article: "Das", className: "gender-neuter" },
    exception: { label: "Ohne Artikel", article: "-", className: "gender-exception" }
  };
  const ANSWERS = ["Der", "Die", "Das", "-"];

  const initialWords = [
    { id: "noun-hund", category: "noun", word: "Hund", translation: "dog", gender: "masculine", article: "Der", plural: "Hunde", pluralArticle: "Die", level: "A1", chapter: 1 },
    { id: "noun-katze", category: "noun", word: "Katze", translation: "cat", gender: "feminine", article: "Die", plural: "Katzen", pluralArticle: "Die", level: "A1", chapter: 1 },
    { id: "noun-buch", category: "noun", word: "Buch", translation: "book", gender: "neuter", article: "Das", plural: "Bücher", pluralArticle: "Die", level: "A1", chapter: 1 },
    { id: "noun-maedchen", category: "noun", word: "Mädchen", translation: "girl", gender: "neuter", article: "Das", plural: "Mädchen", pluralArticle: "Die", level: "A1", chapter: 1 },
    { id: "noun-berlin", category: "noun", word: "Berlin", translation: "Berlin", gender: "exception", article: "-", plural: "", pluralArticle: "Die", level: "A1", chapter: 1 },
    { id: "verb-lernen", category: "verb", word: "lernen", translation: "to learn", level: "A1", chapter: 1 },
    { id: "verb-spielen", category: "verb", word: "spielen", translation: "to play", level: "A1", chapter: 1 },
    { id: "adjective-schoen", category: "adjective", word: "schön", translation: "beautiful", level: "A1", chapter: 1 },
    { id: "adjective-klein", category: "adjective", word: "klein", translation: "small", level: "A1", chapter: 1 },
    { id: "other-heute", category: "other", word: "heute", translation: "today", level: "A1", chapter: 1 },
    { id: "other-aber", category: "other", word: "aber", translation: "but", level: "A1", chapter: 1 }
  ];
  const initialGrammar = [
    { id: "grammar-noun-capital", title: "Nouns are always capitalized", body: "In German, every noun starts with a capital letter: der Hund, die Stadt, das Buch." },
    { id: "grammar-plural-article", title: "The plural article is always “die”", body: "All German nouns use die in the plural, whatever their singular gender: der Hund → die Hunde." },
    { id: "grammar-verb-position", title: "The verb takes second place", body: "In a regular main clause, the conjugated verb is in position two: Heute lerne ich Deutsch." }
  ];

  const main = document.querySelector("#main-content");
  const dialog = document.querySelector("#nickname-dialog");
  const cloudDialog = document.querySelector("#cloud-sync-dialog");
  const nicknameForm = document.querySelector("#nickname-form");
  const nicknameInput = document.querySelector("#nickname-input");
  const nicknameError = document.querySelector("#nickname-error");
  const cloudSyncForm = document.querySelector("#cloud-sync-form");
  const cloudSyncError = document.querySelector("#cloud-sync-error");
  const toast = document.querySelector("#toast");
  let toastTimer;
  let cloudSaveTimer;
  let cloudSyncQueue = Promise.resolve();
  let activeView = "home";
  let editingWordId = null;
  let editingGrammarId = null;
  let gameRound = 0;
  let currentWordId = null;
  let previousWordId = null;
  let answerLocked = false;
  let wordFilter = "all";
  let levelFilter = "all";
  let chapterFilter = "all";
  let gameLevel = "A1";
  let gameScope = "chapter:1";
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

  function chaptersForLevel(level) {
    return Array.from({ length: level === "A1" ? 16 : 1 }, (_, index) => index + 1);
  }

  function normalizeWord(word) {
    const savedWord = word && typeof word === "object" ? word : {};
    const level = LEVELS.includes(savedWord.level) ? savedWord.level : "A1";
    const chapter = Number(savedWord.chapter);
    const validChapter = Number.isInteger(chapter) && chaptersForLevel(level).includes(chapter);
    return { ...savedWord, level, chapter: validChapter ? chapter : 1 };
  }

  function normalizeData(saved) {
    const defaults = freshData();
    if (!saved || typeof saved !== "object") return defaults;
    return {
      profile: { ...defaults.profile, ...(saved.profile || {}) },
      words: Array.isArray(saved.words) ? saved.words.map(normalizeWord) : defaults.words,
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

  function readStoredObject(key) {
    try {
      const value = JSON.parse(localStorage.getItem(key));
      return value && typeof value === "object" ? value : null;
    } catch (error) {
      console.warn("Could not read saved Wortgarten sync settings.", error);
      return null;
    }
  }

  const hadSavedData = (() => {
    try {
      return localStorage.getItem(STORAGE_KEY) !== null;
    } catch (error) {
      console.warn("Could not check saved Wortgarten progress.", error);
      return false;
    }
  })();
  let supabaseConfig = readStoredObject(SUPABASE_CONFIG_KEY);
  let cloudSession = readStoredObject(SUPABASE_SESSION_KEY);
  let cloudSyncState = readStoredObject(SUPABASE_SYNC_STATE_KEY) || { userId: null, pending: false };
  let localRevision = 0;

  let data = loadData();

  function setCloudStatus(message) {
    const status = document.querySelector("#cloud-sync-status");
    if (status) status.textContent = message;
  }

  function cloudErrorMessage(error) {
    return error instanceof Error ? error.message : "An unexpected sync error occurred.";
  }

  function validateSupabaseConfig(url, anonKey) {
    let parsedUrl;
    try {
      parsedUrl = new URL(url.trim());
    } catch {
      throw new Error("Enter a valid Supabase project URL.");
    }
    if (parsedUrl.protocol !== "https:" && !(parsedUrl.protocol === "http:" && ["localhost", "127.0.0.1"].includes(parsedUrl.hostname))) {
      throw new Error("The project URL must use HTTPS.");
    }
    if (!anonKey.trim()) throw new Error("Enter your Supabase anon/public key.");
    return { url: parsedUrl.origin, anonKey: anonKey.trim() };
  }

  async function supabaseRequest(path, { method = "GET", body, accessToken } = {}) {
    if (!supabaseConfig?.url || !supabaseConfig?.anonKey) {
      throw new Error("Add your Supabase project URL and anon/public key first.");
    }
    let response;
    try {
      response = await fetch(`${supabaseConfig.url}${path}`, {
        method,
        headers: {
          apikey: supabaseConfig.anonKey,
          Authorization: `Bearer ${accessToken || supabaseConfig.anonKey}`,
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
          ...(method === "POST" && path.startsWith("/rest/v1/") ? { Prefer: "resolution=merge-duplicates,return=minimal" } : {})
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) })
      });
    } catch {
      throw new Error("Could not reach Supabase. Check the project URL and your connection.");
    }
    const responseText = await response.text();
    let result = null;
    if (responseText) {
      try {
        result = JSON.parse(responseText);
      } catch {
        throw new Error("Supabase returned an unreadable response.");
      }
    }
    if (!response.ok) {
      const message = result?.msg || result?.message || result?.error_description || result?.error;
      throw new Error(typeof message === "string" ? message : `Supabase request failed (${response.status}).`);
    }
    return result;
  }

  function saveCloudSession(session) {
    cloudSession = session;
    try {
      if (session) localStorage.setItem(SUPABASE_SESSION_KEY, JSON.stringify(session));
      else localStorage.removeItem(SUPABASE_SESSION_KEY);
    } catch (error) {
      console.error("Could not save the Supabase session in this browser.", error);
      throw new Error("Signed in, but this browser could not save the session. Cloud sync may not persist after closing it.");
    }
  }

  async function validCloudSession() {
    if (!cloudSession?.access_token || !cloudSession?.refresh_token) return null;
    if (Number(cloudSession.expires_at) > Date.now() + 30_000) return cloudSession;
    const refreshed = await supabaseRequest("/auth/v1/token?grant_type=refresh_token", {
      method: "POST",
      body: { refresh_token: cloudSession.refresh_token }
    });
    const session = {
      ...refreshed,
      expires_at: Date.now() + Number(refreshed.expires_in || 3600) * 1000
    };
    saveCloudSession(session);
    return session;
  }

  function mergeById(localEntries, remoteEntries) {
    const merged = new Map((localEntries || []).map((entry) => [entry.id, entry]));
    (remoteEntries || []).forEach((entry) => {
      if (!merged.has(entry.id)) merged.set(entry.id, entry);
    });
    return Array.from(merged.values());
  }

  function persistLocalData() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      return true;
    } catch (error) {
      console.error("Could not save Wortgarten progress.", error);
      showToast("Could not save changes in this browser.");
      return false;
    }
  }

  function persistCloudSyncState() {
    try {
      localStorage.setItem(SUPABASE_SYNC_STATE_KEY, JSON.stringify(cloudSyncState));
    } catch (error) {
      console.error("Could not save Wortgarten sync state in this browser.", error);
    }
  }

  async function readCloudData(session) {
    const rows = await supabaseRequest(
      `/rest/v1/wortgarten_data?select=data&user_id=eq.${encodeURIComponent(session.user.id)}&limit=1`,
      { accessToken: session.access_token }
    );
    return Array.isArray(rows) && rows.length ? rows[0].data : null;
  }

  async function uploadCloudData() {
    const session = await validCloudSession();
    if (!session) {
      setCloudStatus("Local only");
      return;
    }
    setCloudStatus("Syncing…");
    const revision = localRevision;
    await supabaseRequest("/rest/v1/wortgarten_data?on_conflict=user_id", {
      method: "POST",
      accessToken: session.access_token,
      body: {
        user_id: session.user.id,
        data: { words: data.words, grammar: data.grammar },
        updated_at: new Date().toISOString()
      }
    });
    cloudSyncState = { userId: session.user.id, pending: revision !== localRevision };
    persistCloudSyncState();
    if (cloudSyncState.pending) scheduleCloudSave();
    else setCloudStatus("Saved to cloud");
  }

  async function initializeCloudSync() {
    if (!cloudSession?.access_token || !supabaseConfig?.url || !supabaseConfig?.anonKey) {
      setCloudStatus("Local only");
      return false;
    }
    try {
      setCloudStatus("Syncing…");
      const session = await validCloudSession();
      if (!session) {
        setCloudStatus("Local only");
        return false;
      }
      const remote = await readCloudData(session);
      if (remote && Array.isArray(remote.words) && Array.isArray(remote.grammar)) {
        const mergeLocal = cloudSyncState.pending || (
          cloudSyncState.userId !== session.user.id && (hadSavedData || localRevision > 0)
        );
        if (mergeLocal) {
          data.words = mergeById(data.words, remote.words);
          data.grammar = mergeById(data.grammar, remote.grammar);
        } else {
          data.words = remote.words.map(normalizeWord);
          data.grammar = remote.grammar;
        }
      }
      persistLocalData();
      await uploadCloudData();
      render();
      return true;
    } catch (error) {
      setCloudStatus("Saved locally · sync failed");
      showToast(`Saved locally; cloud sync failed: ${cloudErrorMessage(error)}`);
      return false;
    }
  }

  function scheduleCloudSave() {
    if (!cloudSession?.access_token) return;
    setCloudStatus("Saved locally · syncing…");
    clearTimeout(cloudSaveTimer);
    cloudSaveTimer = setTimeout(() => {
      cloudSyncQueue = cloudSyncQueue
        .catch(() => {})
        .then(uploadCloudData)
        .catch((error) => {
          setCloudStatus("Saved locally · sync failed");
          showToast(`Saved locally; cloud sync failed: ${cloudErrorMessage(error)}`);
        });
    }, 350);
  }

  function saveData(syncVocabulary = true) {
    if (syncVocabulary) {
      localRevision += 1;
      cloudSyncState = { ...cloudSyncState, pending: true };
      persistCloudSyncState();
    }
    persistLocalData();
    if (syncVocabulary) scheduleCloudSave();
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

  function levelOptions(selectedLevel) {
    return LEVELS.map((level) => `<option value="${level}" ${selectedLevel === level ? "selected" : ""}>${level}</option>`).join("");
  }

  function chapterOptions(level, selectedChapter) {
    return chaptersForLevel(level).map((chapter) => `<option value="${chapter}" ${Number(selectedChapter) === chapter ? "selected" : ""}>Kapitel ${chapter}</option>`).join("");
  }

  function gameScopeOptions(level, selectedScope) {
    const chapters = chaptersForLevel(level);
    const options = chapters.map((chapter) =>
      `<option value="chapter:${chapter}" ${selectedScope === `chapter:${chapter}` ? "selected" : ""}>Kapitel ${chapter}</option>`
    );
    if (level === "A1") {
      options.push(
        `<option value="group:1" ${selectedScope === "group:1" ? "selected" : ""}>Gruppe 1 · Kapitel 1–4</option>`,
        `<option value="group:2" ${selectedScope === "group:2" ? "selected" : ""}>Gruppe 2 · Kapitel 5–8</option>`,
        `<option value="group:3" ${selectedScope === "group:3" ? "selected" : ""}>Gruppe 3 · Kapitel 9–12</option>`,
        `<option value="group:4" ${selectedScope === "group:4" ? "selected" : ""}>Gruppe 4 · Kapitel 13–16</option>`,
        `<option value="all" ${selectedScope === "all" ? "selected" : ""}>Alle A1-Kapitel · Kapitel 1–16</option>`
      );
    }
    return options.join("");
  }

  function gameScopeLabel() {
    if (gameScope === "all") return "Alle A1-Kapitel · Kapitel 1–16";
    const [type, value] = gameScope.split(":");
    if (type === "group") {
      const start = (Number(value) - 1) * 4 + 1;
      return `Gruppe ${value} · Kapitel ${start}–${start + 3}`;
    }
    return `Kapitel ${Number(value) || 1}`;
  }

  function wordMatchesGameScope(word) {
    if (word.level !== gameLevel) return false;
    if (gameScope === "all") return true;
    const [type, value] = gameScope.split(":");
    const chapter = Number(word.chapter);
    if (type === "group") {
      const start = (Number(value) - 1) * 4 + 1;
      return chapter >= start && chapter <= start + 3;
    }
    return chapter === Number(value);
  }

  function populateChapterSelect(select, level, selectedChapter) {
    if (!select) return;
    select.innerHTML = chapterOptions(level, selectedChapter);
    select.value = String(chaptersForLevel(level).includes(Number(selectedChapter)) ? Number(selectedChapter) : 1);
  }

  function countGameNouns() {
    return data.words.filter((word) =>
      word.category === "noun" && word.word && ANSWERS.includes(word.article) &&
      wordMatchesGameScope(word)
    ).length;
  }

  function updateGameWordCount() {
    const count = document.querySelector("#game-word-count");
    if (count) count.textContent = `${countGameNouns()} words for ${gameLevel} · ${gameScopeLabel()}`;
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
      <div class="section-heading"><div><h2>Choose your practice</h2><p>Your nickname and score stay in this browser. Connect Supabase to sync words and grammar across devices.</p></div></div>
      <section class="surface game-option">
        <div class="game-icon" aria-hidden="true">✦</div>
        <div class="game-copy"><h3>Find the gender</h3><p id="game-word-count">${countGameNouns()} words for ${gameLevel} · ${gameScopeLabel()}</p></div>
        <div class="game-selectors">
          <label class="sr-only" for="game-level">CEFR level</label>
          <select id="game-level" aria-label="Practice level">${levelOptions(gameLevel)}</select>
          <label class="sr-only" for="game-scope">Kapitel selection</label>
          <select id="game-scope" aria-label="Practice Kapitel scope">${gameScopeOptions(gameLevel, gameScope)}</select>
        </div>
        <button type="button" class="button button-primary" data-action="start-game">Start <span aria-hidden="true">→</span></button>
      </section>`;
  }

  function getNouns() {
    return data.words.filter((word) =>
      word.category === "noun" && word.word && ANSWERS.includes(word.article) &&
      wordMatchesGameScope(word)
    );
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
        <div class="page-heading"><div><p class="eyebrow">PRACTICE · ${gameLevel} · ${gameScopeLabel()}</p><h1>Find the gender</h1><p>Choose the correct article for each noun.</p></div></div>
        <section class="surface empty-state"><h2>No nouns in ${gameLevel} · ${gameScopeLabel()} yet.</h2><p>Add nouns for this level and Kapitel in the Edit words section to start practicing.</p><button class="button button-primary" type="button" data-action="go-edit">Add words</button></section>`;
      return;
    }
    const gender = GENDERS[word.gender] || GENDERS.exception;
    const wordClass = answerLocked ? (data.lastAnswerCorrect ? genderClass(word.gender) : "feedback-wrong") : "";
    const plural = word.plural ? `<p class="plural-line">Plural: <strong>${escapeHtml(word.pluralArticle || "Die")} ${escapeHtml(word.plural)}</strong></p>` : "";
    const feedback = answerLocked
      ? `<p class="feedback-line ${data.lastAnswerCorrect ? "correct" : "incorrect"}">${data.lastAnswerCorrect ? "Richtig! Well done." : `Not quite — the answer is ${escapeHtml(word.article)}.`}</p>`
      : `<p class="feedback-line">Choose the right article to reveal the word’s color.</p>`;
    main.innerHTML = `
      <div class="page-heading"><div><p class="eyebrow">PRACTICE · ${gameLevel} · ${gameScopeLabel()} · ROUND ${gameRound}</p><h1>Find the gender</h1><p>Which article belongs with this noun?</p></div><button type="button" class="button button-quiet button-small" data-action="home">← Back to Start</button></div>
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
    const selectedLevel = word?.level || "A1";
    const selectedChapter = word?.chapter || 1;
    const selectedGender = word?.gender || "masculine";
    const selectedArticle = word?.article || GENDERS[selectedGender].article;
    const filteredWords = data.words.filter((item) => {
      const matchesCategory = wordFilter === "all" || item.category === wordFilter;
      const matchesLevel = levelFilter === "all" || item.level === levelFilter;
      const matchesChapter = chapterFilter === "all" || Number(item.chapter) === Number(chapterFilter);
      const matchesSearch = `${item.word} ${item.translation || ""}`.toLowerCase().includes(searchTerm.toLowerCase());
      return matchesCategory && matchesLevel && matchesChapter && matchesSearch;
    });
    main.innerHTML = `
      <div class="page-heading"><div><p class="eyebrow">YOUR PERSONAL DICTIONARY</p><h1>Edit words</h1><p>Add, update, and organize the words you want to practice.</p></div></div>
      <div class="editor-grid">
        <form class="surface form-card" id="word-form">
          <h2>${word ? "Edit word" : "Add a new word"}</h2>
          <div class="form-field"><label for="word-category">Word type</label><select id="word-category" name="category">${categoryOptions}</select></div>
          <div class="form-row">
            <div class="form-field"><label for="word-level">CEFR level</label><select id="word-level" name="level">${levelOptions(selectedLevel)}</select></div>
            <div class="form-field"><label for="word-chapter">Kapitel</label><select id="word-chapter" name="chapter">${chapterOptions(selectedLevel, selectedChapter)}</select></div>
          </div>
          <span class="field-hint" id="word-chapter-hint">${selectedLevel === "A1" ? "A1 words can be assigned to Kapitel 1–16." : "A2 words are assigned to Kapitel 1."}</span>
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
          <div class="word-toolbar"><input id="word-search" type="search" placeholder="Search words…" value="${escapeHtml(searchTerm)}" aria-label="Search words"><select id="word-type-filter" aria-label="Filter word type"><option value="all" ${wordFilter === "all" ? "selected" : ""}>All types</option>${CATEGORIES.map((item) => `<option value="${item.id}" ${wordFilter === item.id ? "selected" : ""}>${item.label}</option>`).join("")}</select><select id="word-level-filter" aria-label="Filter CEFR level"><option value="all" ${levelFilter === "all" ? "selected" : ""}>All levels</option>${levelOptions(levelFilter)}</select><select id="word-chapter-filter" aria-label="Filter Kapitel"><option value="all" ${chapterFilter === "all" ? "selected" : ""}>All Kapitel</option>${chapterOptions(levelFilter === "A2" ? "A2" : "A1", chapterFilter)}</select></div>
          <div class="word-list">${filteredWords.length ? filteredWords.map(renderWordRow).join("") : '<p class="muted" style="font-size:12px">No words found. Try another search or add one.</p>'}</div>
        </section>
      </div>`;
  }

  function renderWordRow(word) {
    const details = word.category === "noun"
      ? `${word.article || "—"} · ${GENDERS[word.gender]?.label || "Ohne Artikel"}${word.plural ? ` · Pl. ${word.pluralArticle || "Die"} ${word.plural}` : ""}${word.translation ? ` · ${word.translation}` : ""}`
      : `${categoryLabel(word.category)}${word.translation ? ` · ${word.translation}` : ""}`;
    const detail = `${word.level} · Kapitel ${word.chapter} · ${details}`;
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
    saveData(false);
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

  function showCloudSyncDialog() {
    document.querySelector("#supabase-url").value = supabaseConfig?.url || "";
    document.querySelector("#supabase-anon-key").value = supabaseConfig?.anonKey || "";
    document.querySelector("#cloud-email").value = cloudSession?.user?.email || "";
    document.querySelector("#cloud-password").value = "";
    cloudSyncError.textContent = "";
    const connected = Boolean(cloudSession?.access_token);
    document.querySelector("#cloud-account-state").textContent = connected
      ? `Signed in as ${cloudSession.user?.email || "your Supabase account"}. Changes upload automatically.`
      : "Set up your project URL and public anon key, then create an account or sign in.";
    document.querySelector("#cloud-sign-out").hidden = !connected;
    document.querySelector("#cloud-sync-now").hidden = !connected;
    document.querySelector("#cloud-sign-in").hidden = connected;
    document.querySelector("#cloud-create-account").hidden = connected;
    document.querySelector("#supabase-url").disabled = connected;
    document.querySelector("#supabase-anon-key").disabled = connected;
    document.querySelector("#cloud-email").disabled = connected;
    if (!cloudDialog.open) cloudDialog.showModal();
  }

  function readCloudSettings() {
    const config = validateSupabaseConfig(
      document.querySelector("#supabase-url").value,
      document.querySelector("#supabase-anon-key").value
    );
    try {
      localStorage.setItem(SUPABASE_CONFIG_KEY, JSON.stringify(config));
    } catch (error) {
      console.error("Could not save Supabase project settings.", error);
      throw new Error("Could not save the Supabase project settings in this browser.");
    }
    supabaseConfig = config;
  }

  async function authenticateCloudAccount(createAccount) {
    cloudSyncError.textContent = "";
    if (!cloudSyncForm.reportValidity()) return;
    const email = document.querySelector("#cloud-email").value.trim();
    const password = document.querySelector("#cloud-password").value;
    try {
      readCloudSettings();
      if (!email || !password) throw new Error("Enter your account email and password.");
      const result = await supabaseRequest(
        createAccount ? "/auth/v1/signup" : "/auth/v1/token?grant_type=password",
        { method: "POST", body: { email, password } }
      );
      if (!result?.access_token || !result?.refresh_token || !result?.user?.id) {
        if (createAccount && (result?.user?.id || result?.id)) {
          document.querySelector("#cloud-password").value = "";
          cloudSyncError.textContent = "Account created. Confirm your email, then sign in here to sync.";
          return;
        }
        throw new Error("Supabase did not return a signed-in session.");
      }
      saveCloudSession({
        ...result,
        expires_at: Date.now() + Number(result.expires_in || 3600) * 1000
      });
      document.querySelector("#cloud-password").value = "";
      const synced = await initializeCloudSync();
      if (cloudSession?.access_token) {
        if (synced) {
          cloudDialog.close();
          showToast(createAccount ? "Account created and data synced." : "Signed in and data synced.");
        } else {
          showCloudSyncDialog();
          cloudSyncError.textContent = "Signed in, but cloud data could not sync. Your browser copy is safe; use Sync now to retry.";
        }
      }
    } catch (error) {
      cloudSyncError.textContent = cloudErrorMessage(error);
      setCloudStatus("Saved locally · cloud not connected");
    }
  }

  document.querySelectorAll(".nav-link").forEach((button) => {
    button.addEventListener("click", () => setView(button.dataset.view));
  });
  document.querySelector(".brand").addEventListener("click", (event) => {
    event.preventDefault();
    setView("home");
  });
  document.querySelector("#change-name").addEventListener("click", () => showNicknameDialog(false));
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
    saveData(false);
    dialog.close();
    render();
  });
  dialog.addEventListener("cancel", (event) => {
    if (!data.profile.nickname) event.preventDefault();
  });
  document.querySelector("#cloud-sync-settings").addEventListener("click", showCloudSyncDialog);
  document.querySelector("#cloud-sync-close").addEventListener("click", () => cloudDialog.close());
  document.querySelector("#cloud-create-account").addEventListener("click", () => authenticateCloudAccount(true));
  document.querySelector("#cloud-sign-out").addEventListener("click", () => {
    clearTimeout(cloudSaveTimer);
    saveCloudSession(null);
    setCloudStatus("Local only");
    cloudDialog.close();
    showToast("Signed out. Your browser copy is unchanged.");
  });
  document.querySelector("#cloud-sync-now").addEventListener("click", async () => {
    if (await initializeCloudSync()) {
      showToast("Cloud sync finished.");
      cloudDialog.close();
    }
  });
  cloudSyncForm.addEventListener("submit", (event) => {
    event.preventDefault();
    authenticateCloudAccount(false);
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
    } else if (event.target.id === "word-level") {
      const chapter = document.querySelector("#word-chapter");
      populateChapterSelect(chapter, event.target.value, chapter.value);
      document.querySelector("#word-chapter-hint").textContent = event.target.value === "A1"
        ? "A1 words can be assigned to Kapitel 1–16."
        : "A2 words are assigned to Kapitel 1.";
    } else if (event.target.id === "word-gender") {
      updateArticleFromGender();
    } else if (event.target.id === "word-article") {
      updateGenderFromArticle();
    } else if (event.target.id === "word-type-filter") {
      wordFilter = event.target.value;
      renderEditor();
    } else if (event.target.id === "word-level-filter") {
      levelFilter = event.target.value;
      if (levelFilter === "A2" && chapterFilter !== "all" && Number(chapterFilter) !== 1) chapterFilter = "all";
      renderEditor();
    } else if (event.target.id === "word-chapter-filter") {
      chapterFilter = event.target.value;
      renderEditor();
    } else if (event.target.id === "game-level") {
      gameLevel = event.target.value;
      gameScope = "chapter:1";
      const scope = document.querySelector("#game-scope");
      scope.innerHTML = gameScopeOptions(gameLevel);
      scope.value = gameScope;
      updateGameWordCount();
    } else if (event.target.id === "game-scope") {
      gameScope = event.target.value;
      updateGameWordCount();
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
      const entry = normalizeWord({
        id: editingWordId || makeId("word"),
        category,
        word: wordText,
        translation: String(form.get("translation") || "").trim(),
        level: String(form.get("level") || "A1"),
        chapter: Number(form.get("chapter")) || 1
      });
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
  initializeCloudSync();
  if (!data.profile.nickname) showNicknameDialog(true);
})();
