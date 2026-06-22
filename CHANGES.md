# v3 — One-click draft posting (login-based, no passwords)

This branch upgrades the posting side of the extension. **Your extraction stays
exactly the same** — `content.js` and `Readability.js` are untouched, so all your
cleaning, ad-removal, and category-detection logic is preserved.

## What changed

| File | Status | What it does now |
|------|--------|------------------|
| `manifest.json` | updated | v3, adds a background service worker; drops the unused `downloads` / `clipboardWrite` permissions |
| `popup.html` | rewritten | Site dropdown + one button + a local Settings panel |
| `popup.js` | rewritten | Extracts the article, then hands off to the background worker |
| `background.js` | **new** | Opens the chosen site's editor and fills the draft under your session |
| `content.js` | **unchanged** | keep your existing file |
| `Readability.js` | **unchanged** | keep your existing file |

## The new flow

1. You get the WhatsApp message ("post X to PEconomist").
2. Open the article, click the extension, pick the target site, click **Extract & Create Draft**.
3. The extension extracts + cleans the article (same as before), then **automatically opens that site's New Post editor in a new tab** and fills in:
   - title
   - the cleaned body blocks (tables/lists become native Gutenberg blocks)
   - author / published date / source header
   - the **category** (auto-detected, matched against that site's live categories)
   - the **cover image as the featured image** (uploaded for you)
4. You review (ads, formatting, category) and hit **Publish**.

It is always created as a **draft** — nothing goes live without your click.

## One-time setup

1. In Chrome: `chrome://extensions` → enable **Developer mode** → **Load unpacked** → select this folder. (Or **Update** if you already have it loaded.)
2. Log in to each site's admin in this browser (your normal login — the secret admin path is fine).
3. Click the extension → **Settings**. For each site, paste its **New Post** link — the exact URL of the page that opens when you click "Add New Post" in that site's admin. Click **Save**.
   - These links are stored **only on this computer** (`chrome.storage.local`). They are never uploaded, and they are not in the code, so your custom admin path stays private.

## Security model

- **No passwords anywhere.** The extension never asks for, stores, or sends a WordPress password or application password.
- Posting works only through **your existing logged-in session** in the editor tab. If your session has expired, the editor shows the login screen; just log in and click again — the draft will fill once you're in.
- Nothing is sent to any third-party server. The extension talks only to the WordPress sites you configured.
- The only stored data is: your two site links (local), and the article being posted (held briefly in session storage, auto-cleared after posting or if you close the tab).

## Troubleshooting

- **"That site has no New Post link saved"** → open Settings and paste the site's New Post URL.
- **Draft opened but stayed empty** → you were probably logged out on that tab. Log in; the extension retries automatically on the next load (up to a few tries). If it still doesn't fill, re-click Extract.
- **Category not selected** → the detected category name didn't match a category on that site. Pick it manually in the editor; everything else is still filled.
- **Featured image missing** → the source image couldn't be fetched/converted. Add it manually; the post is otherwise complete.
- **Both sites must use the Block (Gutenberg) editor.** If a site is switched to the Classic editor, injection won't run there.
