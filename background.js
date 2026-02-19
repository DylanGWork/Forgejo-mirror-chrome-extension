import { GitHubClient } from './api/github.js';
import { ForgejoClient } from './api/forgejo.js';
import {
  getConfig, getJobState, setJobState, appendError,
  JOB_STATUS,
} from './lib/storage.js';

// ── Message Dispatcher ────────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message).then(sendResponse).catch(err => {
    sendResponse({ error: err.message });
  });
  return true; // keep channel open for async response
});

async function handleMessage(message) {
  switch (message.type) {
    case 'START_MIGRATION':
      startMigration(message.githubOrg); // intentionally not awaited
      return { started: true };

    case 'STOP_MIGRATION':
      return stopMigration();

    case 'GET_STATE':
      return getJobState();

    case 'CONFIRM_DECISION':
      // Popup sends 'mirror' | 'skip' | 'stop' for a large-repo warning
      return setJobState({ confirmDecision: message.decision });

    case 'CLEAR_STATE':
      return setJobState({ status: JOB_STATUS.IDLE, done: 0, skipped: 0, errors: 0, total: 0, currentRepo: '', lastError: '', confirmRepo: null, confirmDecision: null });

    default:
      throw new Error(`Unknown message type: ${message.type}`);
  }
}

// ── Abort flag ────────────────────────────────────────────────────────────────
// Module-level: persists across popup open/close cycles within the same SW lifetime.
let abortRequested = false;

async function stopMigration() {
  abortRequested = true;
  await setJobState({ status: JOB_STATUS.PAUSED });
  return { stopped: true };
}

// ── Core Migration State Machine ──────────────────────────────────────────────

async function startMigration(githubOrg) {
  const currentState = await getJobState();
  if (
    currentState.status === JOB_STATUS.RUNNING ||
    currentState.status === JOB_STATUS.FETCHING_REPOS
  ) {
    return;
  }

  abortRequested = false;

  const config = await getConfig();
  if (!config.forgejoUrl || !config.forgejoToken) {
    await setJobState({
      status: JOB_STATUS.ERROR,
      lastError: 'Missing required settings. Open Settings and fill in Forgejo URL and token.',
    });
    return;
  }

  const github = new GitHubClient(config.githubToken);
  const forgejo = new ForgejoClient(config.forgejoUrl, config.forgejoToken);

  await setJobState({
    status: JOB_STATUS.FETCHING_REPOS,
    githubOrg,
    startedAt: Date.now(),
    total: 0,
    done: 0,
    skipped: 0,
    errors: 0,
    currentRepo: 'Fetching repo list from GitHub...',
    lastError: '',
  });

  // ── Phase 1: Fetch all GitHub repos ──────────────────────────────────────
  let allRepos;
  try {
    allRepos = await github.fetchAllRepos(githubOrg, async (count) => {
      await setJobState({ currentRepo: `Fetching repo list... (${count} found so far)` });
    });
  } catch (err) {
    await setJobState({
      status: JOB_STATUS.ERROR,
      lastError: `Failed to fetch repos from GitHub: ${err.message}`,
    });
    return;
  }

  if (allRepos.length === 0) {
    await setJobState({
      status: JOB_STATUS.ERROR,
      lastError: `No repos found for GitHub org "${githubOrg}". Check the org name.`,
    });
    return;
  }

  await setJobState({ total: allRepos.length, status: JOB_STATUS.RUNNING });

  // ── Phase 2: Get or create Forgejo org (same name as the GitHub org) ────
  let forgejoOrgId;
  try {
    await setJobState({ currentRepo: `Setting up Forgejo org "${githubOrg}"...` });
    const orgInfo = await forgejo.getOrCreateOrg(githubOrg);
    forgejoOrgId = orgInfo.id;
  } catch (err) {
    await setJobState({ status: JOB_STATUS.ERROR, lastError: err.message });
    return;
  }

  // ── Phase 3: Sequential mirror loop ──────────────────────────────────────
  let done = 0, skipped = 0, errors = 0;
  const warnThresholdKB = (config.warnRepoSizeMB || 0) * 1024;

  for (const repo of allRepos) {
    if (abortRequested) {
      await setJobState({ status: JOB_STATUS.PAUSED, done, skipped, errors });
      return;
    }

    await setJobState({ currentRepo: repo.name, done, skipped, errors });

    try {
      const exists = await forgejo.repoExists(githubOrg, repo.name);

      if (exists) {
        skipped++;
        continue;
      }

      // ── Large repo warning ──────────────────────────────────────────────
      if (warnThresholdKB > 0 && repo.sizeKB > warnThresholdKB) {
        const sizeMB = (repo.sizeKB / 1024).toFixed(1);
        await setJobState({
          status: JOB_STATUS.WAITING_CONFIRM,
          confirmRepo: { name: repo.name, sizeMB },
          confirmDecision: null,
          done,
          skipped,
          errors,
        });

        // Poll storage until the popup writes a decision
        const decision = await waitForDecision();

        // Restore running state
        await setJobState({
          status: JOB_STATUS.RUNNING,
          confirmRepo: null,
          confirmDecision: null,
        });

        if (decision === 'stop') {
          await setJobState({ status: JOB_STATUS.PAUSED, done, skipped, errors });
          return;
        }
        if (decision === 'skip') {
          skipped++;
          continue;
        }
        // 'mirror' — fall through to createMirror below
      }

      const result = await forgejo.createMirror(
        forgejoOrgId,
        githubOrg,
        repo.name,
        config
      );

      if (result.alreadyExists) {
        skipped++;
      } else {
        done++;
      }
    } catch (err) {
      errors++;
      await appendError(repo.name, err.message);
    }

    await sleep(150);
  }

  await setJobState({
    status: JOB_STATUS.COMPLETE,
    done,
    skipped,
    errors,
    currentRepo: '',
  });
}

// ── Service Worker Keepalive ──────────────────────────────────────────────────
// Alarm fires every ~24s to keep the SW alive during long migrations.

chrome.alarms.onAlarm.addListener((_alarm) => {
  // No-op: waking the SW is enough.
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create('keepalive', { periodInMinutes: 0.4 });
});

chrome.runtime.onStartup.addListener(() => {
  chrome.alarms.create('keepalive', { periodInMinutes: 0.4 });
});

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// Polls chrome.storage every 500ms until the popup writes a confirmDecision.
// Returns the decision string: 'mirror' | 'skip' | 'stop'.
async function waitForDecision() {
  while (true) {
    const state = await getJobState();
    if (state.confirmDecision) return state.confirmDecision;
    await sleep(500);
  }
}
