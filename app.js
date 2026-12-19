(() => {
  "use strict";

  const STORAGE_KEY = "wortgarten.browser-data.v1";
  const EDITOR_PREFERENCES_KEY = "wortgarten.editor-preferences.v1";
  const GITHUB_SETTINGS_KEY = "wortgarten.github-settings.v1";
  const GITHUB_SYNC_STATE_KEY = "wortgarten.github-sync-state.v1";
  const GITHUB_REPOSITORY = "Blutfluss/DeutschPractikum";
  const SHARED_DATA_PATH = "data/shared-data.json";
  const GITHUB_API_BASE = `https://api.github.com/repos/${GITHUB_REPOSITORY}`;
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
  const githubDialog = document.querySelector("#github-sharing-dialog");
  const nicknameForm = document.querySelector("#nickname-form");
  const nicknameInput = document.querySelector("#nickname-input");
  const nicknameError = document.querySelector("#nickname-error");
  const githubSharingForm = document.querySelector("#github-sharing-form");
  const githubSharingError = document.querySelector("#github-sharing-error");
  const toast = document.querySelector("#toast");
  let toastTimer;
  let githubSaveTimer;
  let githubSaveQueue = Promise.resolve();
  let githubAccessToken = null;
  let githubRefreshToken = null;
  let githubTokenExpiresAt = 0;
  let activeView = "home";
  let editingWordId = null;
  let editingGrammarId = null;
  let gameRound = 0;
  let currentWordId = null;
  let previousWordId = null;
  let answerLocked = false;
  let wordFilter = "noun";
  let addDefaults = { level: "A1", chapter: 1 };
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
      console.warn("Could not read saved Wortgarten settings.", error);
      return null;
    }
  }

  function persistEditorPreferences() {
    try {
      localStorage.setItem(EDITOR_PREFERENCES_KEY, JSON.stringify({ category: wordFilter, addDefaults }));
    } catch (error) {
      console.warn("Could not save Wortgarten editor preferences.", error);
    }
  }

  function loadEditorPreferences() {
    const savedPreferences = readStoredObject(EDITOR_PREFERENCES_KEY);
    if (!savedPreferences) return;
    if (CATEGORIES.some((category) => category.id === savedPreferences.category)) {
      wordFilter = savedPreferences.category;
    }
    const level = LEVELS.includes(savedPreferences.addDefaults?.level) ? savedPreferences.addDefaults.level : "A1";
    const chapter = Number(savedPreferences.addDefaults?.chapter);
    addDefaults = {
      level,
      chapter: Number.isInteger(chapter) && chaptersForLevel(level).includes(chapter) ? chapter : 1
    };
  }

  const hadSavedData = (() => {
    try {
      return localStorage.getItem(STORAGE_KEY) !== null;
    } catch (error) {
      console.warn("Could not check saved Wortgarten progress.", error);
      return false;
    }
  })();
  const githubSettings = readStoredObject(GITHUB_SETTINGS_KEY) || { workerUrl: "" };
  const savedGithubState = readStoredObject(GITHUB_SYNC_STATE_KEY);
  const githubSyncState = {
    initialized: Boolean(savedGithubState?.initialized),
    pending: Boolean(savedGithubState?.pending),
    baseData: savedGithubState?.baseData || null,
    deletedWordIds: Array.isArray(savedGithubState?.deletedWordIds) ? savedGithubState.deletedWordIds : [],
    deletedGrammarIds: Array.isArray(savedGithubState?.deletedGrammarIds) ? savedGithubState.deletedGrammarIds : []
  };
  let localRevision = 0;
  let data = loadData();
  loadEditorPreferences();

  for (const key of ["wortgarten.supabase-config.v1", "wortgarten.supabase-session.v1", "wortgarten.supabase-sync-state.v1"]) {
    try {
      localStorage.removeItem(key);
    } catch (error) {
      console.warn("Could not remove obsolete cloud credentials.", error);
    }
  }

  if (!githubSyncState.initialized && hadSavedData) githubSyncState.pending = true;

  function setGithubStatus(message) {
    const status = document.querySelector("#github-sync-status");
    if (status) status.textContent = message;
  }

  function githubErrorMessage(error) {
    return error instanceof Error ? error.message : "An unexpected GitHub error occurred.";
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

  function persistGithubSyncState() {
    try {
      localStorage.setItem(GITHUB_SYNC_STATE_KEY, JSON.stringify(githubSyncState));
    } catch (error) {
      console.error("Could not save the shared-list sync state.", error);
    }
  }

  function sharedDataFrom(source) {
    return {
      words: Array.isArray(source?.words) ? source.words.map(normalizeWord) : [],
      grammar: Array.isArray(source?.grammar)
        ? source.grammar.filter((rule) => rule && typeof rule.id === "string" && typeof rule.title === "string" && typeof rule.body === "string")
        : []
    };
  }

  function currentSharedData() {
    return { words: data.words, grammar: data.grammar };
  }

  function sameValue(left, right) {
    return JSON.stringify(left) === JSON.stringify(right);
  }

  function mergeInitialEntries(localEntries, remoteEntries) {
    const merged = new Map((remoteEntries || []).map((entry) => [entry.id, entry]));
    (localEntries || []).forEach((entry) => merged.set(entry.id, entry));
    return Array.from(merged.values());
  }

  function mergeChangedEntries(baseEntries, localEntries, remoteEntries, deletedIds) {
    const base = new Map((baseEntries || []).map((entry) => [entry.id, entry]));
    const merged = new Map((remoteEntries || []).map((entry) => [entry.id, entry]));
    (localEntries || []).forEach((entry) => {
      if (!base.has(entry.id) || !sameValue(base.get(entry.id), entry)) merged.set(entry.id, entry);
    });
    (deletedIds || []).forEach((id) => merged.delete(id));
    return Array.from(merged.values());
  }

  function mergeSharedData(remoteData, baseData = githubSyncState.baseData) {
    const local = currentSharedData();
    const merged = baseData
      ? {
          words: mergeChangedEntries(baseData.words, local.words, remoteData.words, githubSyncState.deletedWordIds),
          grammar: mergeChangedEntries(baseData.grammar, local.grammar, remoteData.grammar, githubSyncState.deletedGrammarIds)
        }
      : {
          words: mergeInitialEntries(local.words, remoteData.words),
          grammar: mergeInitialEntries(local.grammar, remoteData.grammar)
        };
    return sharedDataFrom(merged);
  }

  function applySharedData(sharedData) {
    data.words = sharedData.words;
    data.grammar = sharedData.grammar;
  }

  function encodeBase64Utf8(value) {
    const bytes = new TextEncoder().encode(value);
    let binary = "";
    for (let offset = 0; offset < bytes.length; offset += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
    }
    return btoa(binary);
  }

  function decodeBase64Utf8(value) {
    const binary = atob(value.replace(/\s/g, ""));
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  }

  async function githubApi(path, { method = "GET", body, token } = {}) {
    const response = await fetch(`${GITHUB_API_BASE}${path}`, {
      method,
      headers: {
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body === undefined ? {} : { "Content-Type": "application/json" })
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      cache: "no-store"
    });
    const responseText = await response.text();
    let result = null;
    if (responseText) {
      try {
        result = JSON.parse(responseText);
      } catch {
        throw new Error("GitHub returned an unreadable response.");
      }
    }
    if (!response.ok) {
      const error = new Error(result?.message || `GitHub request failed (${response.status}).`);
      error.status = response.status;
      throw error;
    }
    return result;
  }

  async function readPublishedDataset() {
    const response = await fetch(new URL(SHARED_DATA_PATH, document.baseURI), { cache: "no-store" });
    if (!response.ok) throw new Error(`Could not load the public list (${response.status}).`);
    return sharedDataFrom(await response.json());
  }

  async function readGitHubDataset(token) {
    const file = await githubApi(`/contents/${SHARED_DATA_PATH}?ref=main`, { token });
    if (file.encoding !== "base64" || typeof file.content !== "string") {
      throw new Error("The shared list file has an unsupported format.");
    }
    return { data: sharedDataFrom(JSON.parse(decodeBase64Utf8(file.content))), sha: file.sha };
  }

  function saveData(syncSharedData = true) {
    if (syncSharedData) {
      localRevision += 1;
      githubSyncState.pending = true;
      persistGithubSyncState();
    }
    persistLocalData();
    if (syncSharedData) scheduleGithubSave();
  }

  async function loadSharedDataset() {
    try {
      const remote = await readPublishedDataset();
      const shouldMigrateLocal = !githubSyncState.initialized && hadSavedData;
      const hadPendingChanges = githubSyncState.pending || shouldMigrateLocal;
      if (hadPendingChanges) {
        const merged = mergeSharedData(remote, shouldMigrateLocal ? null : githubSyncState.baseData);
        applySharedData(merged);
        githubSyncState.pending = !sameValue(merged, remote) ||
          githubSyncState.deletedWordIds.length > 0 ||
          githubSyncState.deletedGrammarIds.length > 0;
      } else {
        applySharedData(remote);
      }
      githubSyncState.baseData = remote;
      githubSyncState.initialized = true;
      persistGithubSyncState();
      persistLocalData();
      render();
      setGithubStatus(githubSyncState.pending ? "Local edits · connect to publish" : "Public list loaded");
      if (githubSyncState.pending && githubAccessToken) scheduleGithubSave();
    } catch (error) {
      setGithubStatus("Using local copy");
      console.warn("Could not load the public Wortgarten list.", error);
    }
  }

  async function githubWorkerRequest(path, body) {
    if (!githubSettings.workerUrl) throw new Error("Enter the Cloudflare Worker URL first.");
    let workerUrl;
    try {
      workerUrl = new URL(githubSettings.workerUrl);
    } catch {
      throw new Error("The saved Cloudflare Worker URL is invalid.");
    }
    if (workerUrl.protocol !== "https:" || workerUrl.username || workerUrl.password || workerUrl.pathname !== "/") {
      throw new Error("The saved Cloudflare Worker URL must be an HTTPS origin.");
    }
    const response = await fetch(`${workerUrl.origin}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: body === undefined ? {} : { "Content-Type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      cache: "no-store"
    });
    const result = await response.json().catch(() => null);
    if (!response.ok) throw new Error(result?.error || `Authorization service failed (${response.status}).`);
    return result;
  }

  function randomBase64Url(bytes) {
    const value = crypto.getRandomValues(new Uint8Array(bytes));
    return encodeBase64Url(value);
  }

  function encodeBase64Url(bytes) {
    let binary = "";
    for (let offset = 0; offset < bytes.length; offset += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
    }
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }

  function githubRedirectUri() {
    return `${window.location.origin}${window.location.pathname}`;
  }

  async function startGithubAuthorization() {
    githubSharingError.textContent = "";
    if (!githubSharingForm.reportValidity()) return;
    const workerUrl = document.querySelector("#github-worker-url").value.trim().replace(/\/+$/, "");
    let parsedWorkerUrl;
    try {
      parsedWorkerUrl = new URL(workerUrl);
    } catch {
      githubSharingError.textContent = "Enter a valid Cloudflare Worker URL.";
      return;
    }
    if (
      parsedWorkerUrl.protocol !== "https:" ||
      parsedWorkerUrl.username ||
      parsedWorkerUrl.password ||
      parsedWorkerUrl.pathname !== "/" ||
      parsedWorkerUrl.search ||
      parsedWorkerUrl.hash
    ) {
      githubSharingError.textContent = "Enter the HTTPS origin of your Cloudflare Worker.";
      return;
    }
    githubSettings.workerUrl = parsedWorkerUrl.origin;
    try {
      localStorage.setItem(GITHUB_SETTINGS_KEY, JSON.stringify(githubSettings));
      setGithubStatus("Connecting to GitHub…");
      const workerConfig = await githubWorkerRequest("/config");
      if (!workerConfig?.clientId || workerConfig.redirectUri !== githubRedirectUri()) {
        throw new Error("The Worker GitHub App settings do not match this site’s callback URL.");
      }
      const state = randomBase64Url(32);
      const verifier = randomBase64Url(32);
      const challenge = encodeBase64Url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
      sessionStorage.setItem("wortgarten.github-oauth-state.v1", state);
      sessionStorage.setItem("wortgarten.github-oauth-verifier.v1", verifier);
      const authorizationUrl = new URL("https://github.com/login/oauth/authorize");
      authorizationUrl.searchParams.set("client_id", workerConfig.clientId);
      authorizationUrl.searchParams.set("redirect_uri", workerConfig.redirectUri);
      authorizationUrl.searchParams.set("state", state);
      authorizationUrl.searchParams.set("code_challenge", challenge);
      authorizationUrl.searchParams.set("code_challenge_method", "S256");
      authorizationUrl.searchParams.set("scope", "offline_access");
      window.location.assign(authorizationUrl);
    } catch (error) {
      githubSharingError.textContent = githubErrorMessage(error);
      setGithubStatus("Local edits only");
    }
  }

  async function refreshGithubToken() {
    if (!githubAccessToken || !githubRefreshToken) throw new Error("Reconnect GitHub to publish your local edits.");
    if (githubTokenExpiresAt > Date.now() + 30_000) return;
    const refreshed = await githubWorkerRequest("/oauth/token", {
      grant_type: "refresh_token",
      refresh_token: githubRefreshToken
    });
    if (!refreshed?.access_token) throw new Error("GitHub authorization expired. Reconnect to publish your local edits.");
    githubAccessToken = refreshed.access_token;
    githubRefreshToken = refreshed.refresh_token || githubRefreshToken;
    githubTokenExpiresAt = Date.now() + Number(refreshed.expires_in || 28800) * 1000;
  }

  async function handleGithubCallback() {
    const parameters = new URLSearchParams(window.location.search);
    const code = parameters.get("code");
    if (!code && !parameters.has("error")) return;
    const state = parameters.get("state");
    const expectedState = sessionStorage.getItem("wortgarten.github-oauth-state.v1");
    const verifier = sessionStorage.getItem("wortgarten.github-oauth-verifier.v1");
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.hash}`);
    sessionStorage.removeItem("wortgarten.github-oauth-state.v1");
    sessionStorage.removeItem("wortgarten.github-oauth-verifier.v1");
    if (parameters.has("error")) {
      setGithubStatus("Local edits only");
      showToast("GitHub authorization was not completed.");
      return;
    }
    if (!code || !state || state !== expectedState || !verifier) {
      setGithubStatus("Local edits only");
      showToast("GitHub sign-in could not be verified. Connect again.");
      return;
    }
    try {
      setGithubStatus("Finishing GitHub sign-in…");
      const workerConfig = await githubWorkerRequest("/config");
      const session = await githubWorkerRequest("/oauth/token", {
        grant_type: "authorization_code",
        code,
        code_verifier: verifier,
        redirect_uri: workerConfig.redirectUri
      });
      if (!session?.access_token) throw new Error("GitHub did not return an access token.");
      githubAccessToken = session.access_token;
      githubRefreshToken = session.refresh_token || null;
      githubTokenExpiresAt = Date.now() + Number(session.expires_in || 28800) * 1000;
      document.querySelector("#github-account-state").textContent = "Connected to GitHub for this browser session. Your edits will be public.";
      await publishSharedDataset();
      if (githubDialog.open) githubDialog.close();
      showToast("Connected to GitHub.");
    } catch (error) {
      setGithubStatus("Local edits only");
      showToast(`GitHub sign-in failed: ${githubErrorMessage(error)}`);
    }
  }

  async function publishSharedDataset() {
    await refreshGithubToken();
    setGithubStatus("Publishing public edits…");
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const revision = localRevision;
      const latest = await readGitHubDataset(githubAccessToken);
      const needsPublish = githubSyncState.pending ||
        githubSyncState.deletedWordIds.length > 0 ||
        githubSyncState.deletedGrammarIds.length > 0;
      const merged = needsPublish ? mergeSharedData(latest.data, githubSyncState.baseData) : latest.data;
      if (revision !== localRevision) continue;
      const hasDeletions = githubSyncState.deletedWordIds.length > 0 || githubSyncState.deletedGrammarIds.length > 0;
      if (sameValue(merged, latest.data) && !hasDeletions) {
        githubSyncState.baseData = latest.data;
        githubSyncState.pending = false;
        persistGithubSyncState();
        applySharedData(latest.data);
        persistLocalData();
        setGithubStatus("Public list is up to date");
        return;
      }
      try {
        await githubApi(`/contents/${SHARED_DATA_PATH}`, {
          method: "PUT",
          token: githubAccessToken,
          body: {
            message: "Update shared vocabulary and grammar",
            sha: latest.sha,
            content: encodeBase64Utf8(`${JSON.stringify(merged, null, 2)}\n`)
          }
        });
        githubSyncState.baseData = merged;
        githubSyncState.deletedWordIds = [];
        githubSyncState.deletedGrammarIds = [];
        githubSyncState.pending = revision !== localRevision;
        if (revision === localRevision) applySharedData(merged);
        persistGithubSyncState();
        persistLocalData();
        setGithubStatus(githubSyncState.pending ? "More local edits · publishing…" : "Saved publicly");
        if (githubSyncState.pending) scheduleGithubSave();
        return;
      } catch (error) {
        if (error.status === 409 && attempt < 2) continue;
        throw error;
      }
    }
    throw new Error("The public list changed repeatedly. Try publishing again.");
  }

  function scheduleGithubSave() {
    if (!githubSyncState.pending) return;
    if (!githubAccessToken) {
      setGithubStatus("Saved locally · connect to publish");
      return;
    }
    setGithubStatus("Saved locally · publishing…");
    clearTimeout(githubSaveTimer);
    githubSaveTimer = setTimeout(() => {
      githubSaveQueue = githubSaveQueue
        .catch(() => {})
        .then(publishSharedDataset)
        .catch((error) => {
          setGithubStatus("Saved locally · publish failed");
          showToast(`Saved locally; publishing failed: ${githubErrorMessage(error)}`);
        });
    }, 350);
  }

  async function syncFromGitHub() {
    await refreshGithubToken();
    const remote = await readGitHubDataset(githubAccessToken);
    if (githubSyncState.pending) {
      const merged = mergeSharedData(remote.data, githubSyncState.baseData);
      applySharedData(merged);
      githubSyncState.baseData = remote.data;
      persistGithubSyncState();
      await publishSharedDataset();
    } else {
      applySharedData(remote.data);
      githubSyncState.baseData = remote.data;
      persistGithubSyncState();
      persistLocalData();
      render();
      setGithubStatus("Public list is up to date");
    }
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
      <div class="section-heading"><div><h2>Choose your practice</h2><p>Your nickname and score are local. Vocabulary and grammar are shared publicly with other learners.</p></div></div>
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
    const category = word?.category || wordFilter;
    const categoryOptions = CATEGORIES.map((item) => `<option value="${item.id}" ${category === item.id ? "selected" : ""}>${item.label}</option>`).join("");
    const selectedLevel = word?.level || addDefaults.level;
    const selectedChapter = word?.chapter || addDefaults.chapter;
    const selectedGender = word?.gender || "masculine";
    const selectedArticle = word?.article || GENDERS[selectedGender].article;
    const filteredWords = data.words.filter((item) => {
      const matchesCategory = item.category === wordFilter;
      const matchesLevel = levelFilter === "all" || item.level === levelFilter;
      const matchesChapter = chapterFilter === "all" || Number(item.chapter) === Number(chapterFilter);
      const matchesSearch = `${item.word} ${item.translation || ""}`.toLowerCase().includes(searchTerm.toLowerCase());
      return matchesCategory && matchesLevel && matchesChapter && matchesSearch;
    });
    const categoryCount = data.words.filter((item) => item.category === wordFilter).length;
    main.innerHTML = `
      <div class="page-heading"><div><p class="eyebrow">SHARED PUBLIC DICTIONARY</p><h1>Edit words</h1><p>Changes to words and grammar are shared with everyone and committed under your GitHub account.</p></div></div>
      <div class="category-tabs" role="group" aria-label="Vocabulary categories">
        ${CATEGORIES.map((item) => {
          const count = data.words.filter((entry) => entry.category === item.id).length;
          return `<button class="category-tab ${wordFilter === item.id ? "active" : ""}" type="button" data-filter="${item.id}" aria-pressed="${wordFilter === item.id}"><span>${item.label}</span><span class="category-count">${count}</span></button>`;
        }).join("")}
      </div>
      <div class="editor-grid has-word-form">
        <form class="surface form-card" id="word-form">
          <h2>${word ? "Edit word" : `Add ${categoryLabel(wordFilter)}`}</h2>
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
          <div class="section-heading list-heading">
            <div><h2>${categoryLabel(wordFilter)} <span class="muted">(${filteredWords.length}${filteredWords.length !== categoryCount ? ` of ${categoryCount}` : ""})</span></h2><p>Words in this category</p></div>
            <button type="button" class="button button-primary button-small" data-action="add-word">+ Add ${categoryLabel(wordFilter)}</button>
          </div>
          <div class="word-toolbar"><input id="word-search" type="search" placeholder="Search words…" value="${escapeHtml(searchTerm)}" aria-label="Search ${categoryLabel(wordFilter).toLowerCase()}"><select id="word-level-filter" aria-label="Filter CEFR level"><option value="all" ${levelFilter === "all" ? "selected" : ""}>All levels</option>${levelOptions(levelFilter)}</select><select id="word-chapter-filter" aria-label="Filter Kapitel"><option value="all" ${chapterFilter === "all" ? "selected" : ""}>All Kapitel</option>${chapterOptions(levelFilter === "A2" ? "A2" : "A1", chapterFilter)}</select></div>
          <div class="word-list">${filteredWords.length ? filteredWords.map(renderWordRow).join("") : `<p class="muted empty-list">${categoryCount ? "No words match these filters." : `No ${categoryLabel(wordFilter).toLowerCase()} yet. Add the first word to this category.`}</p>`}</div>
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
      <div class="page-heading"><div><p class="eyebrow">LEARN THE PATTERNS</p><h1>Grammatik</h1><p>A shared collection of rules, tips, and examples.</p></div></div>
      <div class="grammar-layout">
        <form class="surface form-card" id="grammar-form">
          <h2>${rule ? "Edit grammar rule" : "Add a grammar rule"}</h2>
          <div class="form-field"><label for="grammar-title">Rule or topic</label><input id="grammar-title" name="title" maxlength="100" required value="${escapeHtml(rule?.title || "")}" placeholder="e.g. Noun gender"></div>
          <div class="form-field"><label for="grammar-body">Explanation / example</label><textarea id="grammar-body" name="body" maxlength="1000" required placeholder="Write a short explanation or example…">${escapeHtml(rule?.body || "")}</textarea></div>
          <p class="form-error" id="grammar-error" aria-live="polite"></p>
          <div class="form-actions"><button type="submit" class="button button-primary">${rule ? "Save changes" : "Add rule"}</button>${rule ? '<button type="button" class="button button-quiet" data-action="cancel-grammar-edit">Cancel</button>' : ""}</div>
        </form>
        <section class="surface grammar-card">
          <div class="section-heading"><div><h2>Shared grammar notes <span class="muted">(${data.grammar.length})</span></h2></div></div>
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

  function showGithubSharingDialog() {
    document.querySelector("#github-worker-url").value = githubSettings.workerUrl || "";
    document.querySelector("#github-worker-url").disabled = Boolean(githubAccessToken);
    document.querySelector("#github-account-state").textContent = githubAccessToken
      ? "Connected for this browser session. Public edits are committed to GitHub under your account."
      : "Connect with the Cloudflare Worker to authorize public edits. Your GitHub token stays in memory and is cleared when you close or reload this page.";
    document.querySelector("#github-connect").textContent = githubAccessToken ? "Publish / refresh" : "Connect GitHub";
    document.querySelector("#github-disconnect").hidden = !githubAccessToken;
    githubSharingError.textContent = "";
    if (!githubDialog.open) githubDialog.showModal();
  }

  function disconnectGithub() {
    githubAccessToken = null;
    githubRefreshToken = null;
    githubTokenExpiresAt = 0;
    clearTimeout(githubSaveTimer);
    setGithubStatus(githubSyncState.pending ? "Saved locally · connect to publish" : "Public list loaded");
    showGithubSharingDialog();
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
  document.querySelector("#github-sharing-settings").addEventListener("click", showGithubSharingDialog);
  document.querySelector("#github-sharing-close").addEventListener("click", () => githubDialog.close());
  document.querySelector("#github-connect").addEventListener("click", async () => {
    if (!githubAccessToken) {
      await startGithubAuthorization();
      return;
    }
    githubSharingError.textContent = "";
    try {
      const workerUrl = document.querySelector("#github-worker-url").value.trim().replace(/\/+$/, "");
      if (workerUrl) {
        const parsed = new URL(workerUrl);
        if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.pathname !== "/" || parsed.search || parsed.hash) {
          throw new Error("Enter the HTTPS origin of your Cloudflare Worker.");
        }
        githubSettings.workerUrl = parsed.origin;
      }
      await syncFromGitHub();
      githubDialog.close();
      showToast("The public list is up to date.");
    } catch (error) {
      githubSharingError.textContent = githubErrorMessage(error);
      setGithubStatus("Saved locally · publish failed");
    }
  });
  document.querySelector("#github-disconnect").addEventListener("click", disconnectGithub);
  githubSharingForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!githubAccessToken) startGithubAuthorization();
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
      if (!editingWordId) {
        addDefaults = { level: event.target.value, chapter: Number(chapter.value) || 1 };
        persistEditorPreferences();
      }
    } else if (event.target.id === "word-chapter") {
      if (!editingWordId) {
        addDefaults = { level: document.querySelector("#word-level").value, chapter: Number(event.target.value) || 1 };
        persistEditorPreferences();
      }
    } else if (event.target.id === "word-gender") {
      updateArticleFromGender();
    } else if (event.target.id === "word-article") {
      updateGenderFromArticle();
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
      wordFilter = category;
      if (index < 0) {
        addDefaults = { level: entry.level, chapter: entry.chapter };
      }
      persistEditorPreferences();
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
    else if (action === "add-word") {
      editingWordId = null;
      renderEditor();
      document.querySelector("#word-text").focus();
    }
    else if (action === "edit-word") {
      editingWordId = button.dataset.id;
      wordFilter = data.words.find((item) => item.id === editingWordId)?.category || wordFilter;
      persistEditorPreferences();
      renderEditor();
      document.querySelector("#word-text").focus();
    } else if (action === "cancel-word-edit") {
      editingWordId = null;
      renderEditor();
    } else if (action === "delete-word") {
      const word = data.words.find((item) => item.id === button.dataset.id);
      if (word && window.confirm(`Delete “${word.word}” from your word list?`)) {
        if (!githubSyncState.deletedWordIds.includes(word.id)) githubSyncState.deletedWordIds.push(word.id);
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
        if (!githubSyncState.deletedGrammarIds.includes(rule.id)) githubSyncState.deletedGrammarIds.push(rule.id);
        data.grammar = data.grammar.filter((item) => item.id !== rule.id);
        saveData();
        renderGrammar();
        showToast("Grammar rule deleted.");
      }
    }
    if (button.dataset.filter) {
      wordFilter = button.dataset.filter;
      persistEditorPreferences();
      renderEditor();
    }
  });

  render();
  loadSharedDataset().then(handleGithubCallback);
  if (!data.profile.nickname) showNicknameDialog(true);
})();
