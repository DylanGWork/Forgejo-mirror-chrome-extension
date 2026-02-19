import { getJobState, JOB_STATUS } from './lib/storage.js';

const orgNameEl       = document.getElementById('org-name');
const statusBadge     = document.getElementById('status-badge');
const progressSec     = document.getElementById('progress-section');
const progressBar     = document.getElementById('progress-bar');
const statDone        = document.getElementById('stat-done');
const statSkipped     = document.getElementById('stat-skipped');
const statErrors      = document.getElementById('stat-errors');
const statTotal       = document.getElementById('stat-total');
const currentRepoEl   = document.getElementById('current-repo');
const errorMsg        = document.getElementById('error-msg');
const warnBox         = document.getElementById('warn-box');
const warnDetail      = document.getElementById('warn-detail');
const btnConfirmMirror = document.getElementById('btn-confirm-mirror');
const btnConfirmSkip  = document.getElementById('btn-confirm-skip');
const btnConfirmStop  = document.getElementById('btn-confirm-stop');
const btnStart        = document.getElementById('btn-start');
const btnStop         = document.getElementById('btn-stop');
const linkSettings    = document.getElementById('link-settings');
const linkErrors      = document.getElementById('link-errors');

let detectedOrg = null;
let pollTimer = null;

// ── Boot ──────────────────────────────────────────────────────────────────────

async function init() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const url = tabs[0]?.url;
  detectedOrg = url ? parseGitHubOrg(url) : null;

  if (detectedOrg) {
    orgNameEl.textContent = detectedOrg;
    orgNameEl.className = 'org-name';
  }

  const state = await getJobState();
  renderState(state);

  if (isActive(state.status)) {
    startPolling();
  }
}

// ── GitHub org URL parser ─────────────────────────────────────────────────────

const GITHUB_EXCLUDED = new Set([
  'login', 'signup', 'logout', 'settings', 'marketplace', 'explore',
  'trending', 'notifications', 'orgs', 'issues', 'pulls', 'codespaces',
  'sponsors', 'features', 'about', 'pricing', 'contact', 'security',
  'new', 'import', 'organizations', 'dashboard',
]);

function parseGitHubOrg(url) {
  try {
    const { hostname, pathname } = new URL(url);
    if (hostname !== 'github.com') return null;
    const parts = pathname.split('/').filter(Boolean);
    if (parts.length === 0) return null;
    if (GITHUB_EXCLUDED.has(parts[0].toLowerCase())) return null;
    return parts[0];
  } catch {
    return null;
  }
}

// ── Render ────────────────────────────────────────────────────────────────────

function isActive(status) {
  return status === JOB_STATUS.RUNNING ||
         status === JOB_STATUS.FETCHING_REPOS ||
         status === JOB_STATUS.WAITING_CONFIRM;
}

function renderState(state) {
  const active   = isActive(state.status);
  const complete = state.status === JOB_STATUS.COMPLETE;
  const error    = state.status === JOB_STATUS.ERROR;
  const paused   = state.status === JOB_STATUS.PAUSED;
  const hasWork  = state.total > 0 || active;

  const waiting = state.status === JOB_STATUS.WAITING_CONFIRM;

  // Warning box
  warnBox.classList.toggle('hidden', !waiting);
  if (waiting && state.confirmRepo) {
    warnDetail.innerHTML =
      `<strong>${state.confirmRepo.name}</strong> is <strong>${state.confirmRepo.sizeMB} MB</strong>. ` +
      `Mirror it anyway, skip it, or stop the migration?`;
  }

  // Buttons — hide start/stop while waiting for confirm decision
  btnStart.style.display = active ? 'none' : 'block';
  btnStop.classList.toggle('hidden', !active || waiting);
  btnStart.disabled = !detectedOrg || active;

  // Status badge
  if (waiting) {
    setBadge('waiting', 'badge-warning');
  } else if (active) {
    const label = state.status === JOB_STATUS.FETCHING_REPOS ? 'fetching' : 'running';
    setBadge(label, state.status === JOB_STATUS.FETCHING_REPOS ? 'badge-fetching' : 'badge-running');
  } else if (complete) {
    setBadge('done', 'badge-complete');
  } else if (error) {
    setBadge('error', 'badge-error');
  } else if (paused) {
    setBadge('paused', 'badge-paused');
  } else {
    statusBadge.classList.add('hidden');
  }

  // Progress section
  progressSec.classList.toggle('hidden', !hasWork);
  if (hasWork) {
    const processed = state.done + state.skipped;
    const pct = state.total > 0 ? Math.round((processed / state.total) * 100) : 0;
    progressBar.style.width = `${pct}%`;
    statDone.textContent    = state.done;
    statSkipped.textContent = state.skipped;
    statErrors.textContent  = state.errors;
    statTotal.textContent   = state.total;
    currentRepoEl.textContent = state.currentRepo || '';
  }

  // Error message
  if (error && state.lastError) {
    errorMsg.textContent = state.lastError;
    errorMsg.classList.remove('hidden');
  } else {
    errorMsg.classList.add('hidden');
  }

  // Errors link
  linkErrors.classList.toggle('hidden', state.errors === 0);
}

function setBadge(label, cls) {
  statusBadge.textContent = label;
  statusBadge.className = `badge ${cls}`;
}

// ── Polling ───────────────────────────────────────────────────────────────────

function startPolling() {
  if (pollTimer) return;
  pollTimer = setInterval(async () => {
    const state = await getJobState();
    renderState(state);
    if (!isActive(state.status)) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }, 800);
}

// Immediate re-render on storage changes (no delay)
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.jobState) {
    renderState(changes.jobState.newValue);
    if (isActive(changes.jobState.newValue?.status)) {
      startPolling();
    }
  }
});

// ── Button handlers ───────────────────────────────────────────────────────────

btnStart.addEventListener('click', () => {
  if (!detectedOrg) return;
  btnStart.disabled = true;
  chrome.runtime.sendMessage({ type: 'START_MIGRATION', githubOrg: detectedOrg });
  startPolling();
});

btnStop.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'STOP_MIGRATION' });
});

function sendDecision(decision) {
  chrome.runtime.sendMessage({ type: 'CONFIRM_DECISION', decision });
}
btnConfirmMirror.addEventListener('click', () => sendDecision('mirror'));
btnConfirmSkip.addEventListener('click',   () => sendDecision('skip'));
btnConfirmStop.addEventListener('click',   () => sendDecision('stop'));

linkSettings.addEventListener('click', () => {
  chrome.runtime.openOptionsPage();
});

linkErrors.addEventListener('click', async () => {
  const result = await chrome.storage.local.get('errorLog');
  const log = (result.errorLog || []).slice(-30);
  if (log.length === 0) {
    alert('No errors logged.');
    return;
  }
  const lines = log.map(e => `${e.repo}:\n  ${e.error}`).join('\n\n');
  alert(`Recent errors (last ${log.length}):\n\n${lines}`);
});

init();
