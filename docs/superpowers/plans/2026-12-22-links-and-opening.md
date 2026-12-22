# Links and Opening Animation Implementation Plan

**Goal:** Save, auto-sort, open and copy links in Prompt Vault, and play a short opening animation.

**Architecture:** A link is a library item with `kind: 'link'` in the existing `prompts` array, so search,
trash, favorites, tags, export and import work unchanged. URL and sorting rules are pure shared code;
only the main process touches the network.

**Spec:** docs/superpowers/specs/2026-12-22-links-and-opening-design.md

## Global constraints
- No new dependencies. Renderer stays sandboxed with its current CSP.
- Existing libraries load unchanged.

## Review focus
- `javascript:` / `file:` URLs, from typing or an imported file, must never be opened.
- A page that is slow, huge, not HTML, an error page, or redirects to a private address leaves the link usable.
- Details arriving while the user is typing must not steal focus or overwrite their title.
- Deleting or changing a link's address while its page is being read must not apply stale details.
- Keys pressed to skip the opening must not act on the library (such as `Delete`).

## Tasks
- [x] **1. `src/shared/links.js`** (test/links.test.js): `normalizeUrl(text) -> string|null`, `pastedUrl(text)`,
  `linkKey(url)`, `hostOf(url)`, `titleFromUrl(url)`, `isPublicUrl(url)`, `isRepoUrl(url)`,
  `classifyLink({url,title,description}, links) -> typeId`, `LINK_TYPES`.
- [x] **2. `src/shared/lib.js`** (test/lib.test.js): link fields, `newLink(url, lib)`, `findLink(lib, url)`,
  `applyPreview(lib, link, preview)`, views `links` and `link:<type>`, counts, search, settings `linkPreviews` and `intro`.
- [x] **3. `src/main/link-preview.js`** (test/link-preview.test.js): `parsePreview(html, baseUrl)`,
  `fetchPreview(url, {fetch}) -> {title, description, icon}|null`; IPC `link:preview`, `link:open`.
- [x] **4. Renderer**: sidebar, rows, detail, add sheet, paste, menus, drag and drop, settings.
- [x] **5. `src/renderer/intro.js`** and its styles.
- [x] **6. README, version 1.2.0**, and a run of the real Electron app.
