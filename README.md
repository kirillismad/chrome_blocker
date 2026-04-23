# Site Blocker

A Manifest V3 Chrome extension that blocks access to user-defined sites.

## Features

- **Password protection** — settings are locked behind a password set on first launch; the password is stored as a SHA-256 hash in `chrome.storage.local`.
- **View list without password** — the blocked sites list is visible to anyone; a password is required only to add or remove entries.
- **Domain & wildcard support** — accepts `example.com` and `*.example.com` patterns.
- **Blocking via `declarativeNetRequest`** — the browser returns `ERR_BLOCKED_BY_CLIENT` when a blocked site is opened.
- **Context menu** — right-click any page or link and choose **Add to block list** to block that domain instantly (password required).
- **Import / Export** — export the list as a plain-text file (one domain per line); import from `.txt` (one domain per line) or `.json` (array of strings). Duplicates and invalid entries are skipped automatically. Import requires password confirmation.
- **All data stored locally** — no external servers, no network requests.

## Project structure

```
chrome_blocker/
├── manifest.json
├── background.js          # service worker: blocking rules, context menu
└── options/
    ├── options.html
    ├── options.js         # settings page logic
    └── options.css
```

## Installation

1. Open `chrome://extensions` in Chrome.
2. Enable **Developer mode**.
3. Click **Load unpacked** and select the `chrome_blocker` folder.
4. The settings page opens automatically on first install — set your password to activate the extension.

## Usage

| Action | How |
|---|---|
| Block a site | Type a domain in the settings page and click **Add** |
| Block from context menu | Right-click any page or link → **Add to block list** |
| Remove a site | Click **×** next to the domain (password required) |
| Export list | Click **Export** — downloads `blocked-sites.txt` |
| Import list | Click **Import** — select a `.txt` or `.json` file (password required) |

## Notes

> Protection is voluntary — the user can disable or uninstall the extension at any time. The extension works in Incognito only if **Allow in Incognito** is enabled on the extensions page.
