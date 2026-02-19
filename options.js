import { getConfig, saveConfig } from './lib/storage.js';
import { ForgejoClient } from './api/forgejo.js';

const fields = {
  forgejoUrl:      document.getElementById('forgejoUrl'),
  forgejoToken:    document.getElementById('forgejoToken'),
  githubToken:     document.getElementById('githubToken'),
  mirrorInterval:  document.getElementById('mirrorInterval'),
  warnRepoSizeMB:  document.getElementById('warnRepoSizeMB'),
  mirrorLFS:       document.getElementById('mirrorLFS'),
  mirrorPrivate:   document.getElementById('mirrorPrivate'),
};

const btnSave   = document.getElementById('btn-save');
const btnTest   = document.getElementById('btn-test');
const statusEl  = document.getElementById('save-status');

// ── Load saved config into form ───────────────────────────────────────────────

async function loadSettings() {
  const config = await getConfig();
  fields.forgejoUrl.value      = config.forgejoUrl;
  fields.forgejoToken.value    = config.forgejoToken;
  fields.githubToken.value     = config.githubToken;
  fields.mirrorInterval.value  = config.mirrorInterval;
  fields.warnRepoSizeMB.value  = config.warnRepoSizeMB;
  fields.mirrorLFS.checked     = config.mirrorLFS;
  fields.mirrorPrivate.checked = config.mirrorPrivate;
}

// ── Read form → config object ─────────────────────────────────────────────────

function readForm() {
  return {
    forgejoUrl:     fields.forgejoUrl.value.trim().replace(/\/$/, ''),
    forgejoToken:   fields.forgejoToken.value.trim(),
    githubToken:    fields.githubToken.value.trim(),
    mirrorInterval: fields.mirrorInterval.value,
    warnRepoSizeMB: Math.max(0, parseInt(fields.warnRepoSizeMB.value, 10) || 0),
    mirrorLFS:      fields.mirrorLFS.checked,
    mirrorPrivate:  fields.mirrorPrivate.checked,
  };
}

// ── Validation ────────────────────────────────────────────────────────────────

function validate(config) {
  if (!config.forgejoUrl)   return 'Forgejo URL is required.';
  if (!config.forgejoToken) return 'Forgejo API token is required.';
  try {
    new URL(config.forgejoUrl);
  } catch {
    return 'Forgejo URL must be a valid URL (e.g., http://192.168.1.193:3000).';
  }
  return null;
}

// ── Save ──────────────────────────────────────────────────────────────────────

btnSave.addEventListener('click', async () => {
  const config = readForm();
  const err = validate(config);
  if (err) { showStatus(err, 'error'); return; }
  await saveConfig(config);
  showStatus('Settings saved.', 'success');
});

// ── Test connection ───────────────────────────────────────────────────────────

btnTest.addEventListener('click', async () => {
  const config = readForm();
  if (!config.forgejoUrl || !config.forgejoToken) {
    showStatus('Enter Forgejo URL and token first.', 'error');
    return;
  }
  btnTest.disabled = true;
  btnTest.textContent = 'Testing...';
  try {
    const client = new ForgejoClient(config.forgejoUrl, config.forgejoToken);
    const user = await client.testConnection();
    showStatus(`Connected as ${user.login}`, 'success');
  } catch (err) {
    showStatus(err.message, 'error');
  } finally {
    btnTest.disabled = false;
    btnTest.textContent = 'Test Forgejo Connection';
  }
});

// ── Helpers ───────────────────────────────────────────────────────────────────

function showStatus(msg, type) {
  statusEl.textContent = msg;
  statusEl.className = type;
  clearTimeout(showStatus._timer);
  showStatus._timer = setTimeout(() => {
    statusEl.textContent = '';
    statusEl.className = '';
  }, 5000);
}

loadSettings();
