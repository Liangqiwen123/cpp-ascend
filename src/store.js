const STORAGE_KEY = "cpp-ascend.state.v1";

function createDefaultState() {
  return {
    version: 1,
    completed: {},
    drafts: {},
    prefs: {
      theme: "dark",
      compiler: "gcc-13.2.0",
    },
    stats: {
      runs: 0,
      submissions: 0,
      passedTests: 0,
      totalTests: 0,
    },
  };
}

function readState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultState();
    const parsed = JSON.parse(raw);
    const base = createDefaultState();
    return {
      ...base,
      ...parsed,
      prefs: { ...base.prefs, ...(parsed.prefs || {}) },
      stats: { ...base.stats, ...(parsed.stats || {}) },
      completed: { ...(parsed.completed || {}) },
      drafts: { ...(parsed.drafts || {}) },
    };
  } catch {
    return createDefaultState();
  }
}

let state = readState();

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage may be unavailable in private mode; the app still works in-memory.
  }
  window.dispatchEvent(new CustomEvent("ascend:statechange"));
}

export function getState() {
  return state;
}

export function getTheme() {
  return state.prefs.theme;
}

export function setTheme(theme) {
  state.prefs.theme = theme;
  persist();
}

export function getCompiler() {
  return state.prefs.compiler;
}

export function setCompiler(compiler) {
  state.prefs.compiler = compiler;
  persist();
}

export function getDraft(lessonId) {
  return state.drafts[lessonId];
}

export function saveDraft(lessonId, code) {
  state.drafts[lessonId] = code;
  persist();
}

export function isCompleted(lessonId) {
  return Boolean(state.completed[lessonId]);
}

export function markCompleted(lessonId) {
  if (state.completed[lessonId]) return;
  state.completed[lessonId] = { at: Date.now(), attempts: 1 };
  persist();
}

export function recordRun() {
  state.stats.runs += 1;
  persist();
}

export function recordSubmission(testCount, passedCount) {
  state.stats.submissions += 1;
  state.stats.totalTests += testCount;
  state.stats.passedTests += passedCount;
  persist();
}

export function completedCount() {
  return Object.keys(state.completed).length;
}

export function resetProgress() {
  state = createDefaultState();
  persist();
}

export function exportProgress() {
  return JSON.stringify(
    {
      app: "Native Atlas",
      exportedAt: new Date().toISOString(),
      completed: state.completed,
      stats: state.stats,
    },
    null,
    2,
  );
}

export function getCompletionDates() {
  return Object.entries(state.completed)
    .map(([id, value]) => ({ id, at: value.at }))
    .sort((a, b) => b.at - a.at);
}
