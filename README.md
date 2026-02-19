# Forgejo Mirror

A Chrome extension that mirrors entire GitHub organisations (or user accounts) to your self-hosted [Forgejo](https://forgejo.org) instance in one click.

![Chrome Web Store](https://img.shields.io/chrome-web-store/v/EXTENSION_ID?label=Chrome%20Web%20Store)
![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)

---

## Features

- **One-click mirroring** — detects the GitHub org/user from your current tab automatically
- **Works with orgs and personal accounts** — handles both `github.com/some-org` and `github.com/some-user`
- **Auto-creates the Forgejo org** — no manual setup needed, the org is created if it doesn't exist
- **Skips existing repos** — safe to re-run, already-mirrored repos are skipped
- **Large repo warnings** — configurable size threshold pauses and asks before mirroring huge repos
- **Runs in the background** — close the popup and the migration keeps going; reopen it to see live progress
- **Stop / resume** — stop a migration mid-way and pick it up later
- **Error log** — per-repo errors are captured and viewable without blocking the rest of the run
- **Git LFS support** — optionally mirrors LFS objects alongside the repo

---

## Installation

### From the Chrome Web Store
*(Coming soon — link will be added here once published)*

### Load unpacked (developer mode)
1. Clone or download this repository
2. Open Chrome and go to `chrome://extensions`
3. Enable **Developer mode** (top-right toggle)
4. Click **Load unpacked** and select the repository folder

---

## Setup

1. Open the extension settings (click the icon → **Settings**, or right-click → **Options**)
2. Fill in:
   - **Forgejo URL** — e.g. `http://192.168.1.193:3000`
   - **Forgejo API Token** — generate at `Settings → Applications → Generate Token` in your Forgejo instance (needs *repository: Read & Write* and *organization: Read & Write*)
   - **GitHub Token** *(optional)* — only needed for private repos or to raise the API rate limit from 60 to 5,000 requests/hour
3. Adjust the **large repo warning threshold** if desired (default: 50 MB — set to 0 to disable)
4. Click **Test Forgejo Connection** to verify, then **Save Settings**

---

## Usage

1. Navigate to any GitHub org or user page, e.g. `github.com/adafruit`
2. Click the Forgejo Mirror extension icon
3. The detected org name appears — click **Mirror All Repos**
4. The extension will:
   - Fetch all repositories from the GitHub org/user
   - Create the matching org in Forgejo if it doesn't exist
   - Mirror each repo one by one, showing live progress
   - Pause and ask your permission before mirroring any repo over your size threshold
5. When complete, the stats show total mirrored / skipped / errors

You can close the popup at any time — the migration continues in the background. Reopen the popup to see current progress.

---

## How mirroring works

The extension calls Forgejo's `/api/v1/repos/migrate` API endpoint, which instructs your Forgejo instance to clone the repository directly from GitHub and set up periodic sync (at the interval you configure — default 12 hours). The actual git data goes directly from GitHub to your Forgejo server — it does not pass through the extension or your browser.

---

## Settings reference

| Setting | Default | Description |
|---|---|---|
| Forgejo URL | — | Base URL of your Forgejo instance |
| Forgejo API Token | — | Token for authenticating with Forgejo |
| GitHub Token | *(empty)* | Optional — for private repos or higher rate limits |
| Sync Interval | 12 hours | How often Forgejo re-syncs from GitHub |
| Warn on repos larger than | 50 MB | Set to 0 to disable |
| Mirror LFS objects | ✓ | Include Git Large File Storage objects |
| Create mirrors as private | ✗ | Make mirrored repos private in Forgejo |

---

## Building a release ZIP (for Chrome Web Store)

```bash
# From the repo root — excludes dev files
zip -r forgejo-mirror.zip . \
  --exclude "*.git*" \
  --exclude "*.md" \
  --exclude "privacy-policy.html" \
  --exclude "icons/make_icons.py" \
  --exclude ".gitignore"
```

Or on Windows (PowerShell):
```powershell
Compress-Archive -Path * -DestinationPath forgejo-mirror.zip -Force
```

---

## Contributing

Issues and pull requests welcome! See the [issues page](https://github.com/DylanGWork/Forgejo-mirror-chrome-extension/issues).

---

## Licence

[MIT](LICENSE) © Dylan
