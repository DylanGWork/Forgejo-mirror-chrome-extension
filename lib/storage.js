// Storage schema constants and typed wrappers

export const STORAGE_KEYS = {
  CONFIG: 'config',
  JOB_STATE: 'jobState',
  ERROR_LOG: 'errorLog',
};

export const DEFAULT_CONFIG = {
  forgejoUrl: '',
  forgejoToken: '',
  githubToken: '',
  mirrorInterval: '12h0m0s',
  mirrorLFS: true,
  mirrorPrivate: false,
  warnRepoSizeMB: 50, // 0 = disabled; warn when repo size exceeds this threshold
};

export const JOB_STATUS = {
  IDLE: 'idle',
  FETCHING_REPOS: 'fetching_repos',
  RUNNING: 'running',
  WAITING_CONFIRM: 'waiting_confirm', // paused pending user decision on a large repo
  PAUSED: 'paused',
  COMPLETE: 'complete',
  ERROR: 'error',
};

export const DEFAULT_JOB_STATE = {
  status: JOB_STATUS.IDLE,
  githubOrg: '',
  startedAt: null,
  total: 0,
  done: 0,
  skipped: 0,
  errors: 0,
  currentRepo: '',
  lastError: '',
  // Large repo warning fields (only set when status === WAITING_CONFIRM)
  confirmRepo: null,   // { name, sizeMB }
  confirmDecision: null, // 'mirror' | 'skip' | 'stop' — written by popup, read by background
};

export async function getConfig() {
  const result = await chrome.storage.sync.get(STORAGE_KEYS.CONFIG);
  return { ...DEFAULT_CONFIG, ...(result[STORAGE_KEYS.CONFIG] || {}) };
}

export async function saveConfig(config) {
  await chrome.storage.sync.set({ [STORAGE_KEYS.CONFIG]: config });
}

export async function getJobState() {
  const result = await chrome.storage.local.get(STORAGE_KEYS.JOB_STATE);
  return { ...DEFAULT_JOB_STATE, ...(result[STORAGE_KEYS.JOB_STATE] || {}) };
}

export async function setJobState(patch) {
  const current = await getJobState();
  const next = { ...current, ...patch };
  await chrome.storage.local.set({ [STORAGE_KEYS.JOB_STATE]: next });
  return next;
}

export async function appendError(repo, errorMessage) {
  const result = await chrome.storage.local.get(STORAGE_KEYS.ERROR_LOG);
  const log = result[STORAGE_KEYS.ERROR_LOG] || [];
  log.push({ repo, error: errorMessage, timestamp: Date.now() });
  const trimmed = log.slice(-500);
  await chrome.storage.local.set({ [STORAGE_KEYS.ERROR_LOG]: trimmed });
}
