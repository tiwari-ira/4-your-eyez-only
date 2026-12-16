# 4 Your Eyez Only

A password-only diary inspired by The Fall-Off, 2014 Forest Hills Drive, 4 Your Eyez Only, and KOD.

## Run locally

Install Node.js 24 or newer. Run `npm run preview` to build and open the local archive at http://localhost:4173. On first launch, the terminal prompts for a local password with typing hidden. The preview saves its SQLite database and photos in .diary-local. That directory is ignored by Git. Release deployments have their own separate database.

Run `npm run build` to generate the Sites Worker and `npm test` to exercise authentication, privacy, persistent entry operations, and conflicts against SQLite.

## Hosting

The production diary runs at https://four-your-eyez-only.pages.dev. Run `node scripts/build-pages.mjs` and upload the contents of `dist/pages` through Cloudflare Pages Direct Upload to deploy an update. The production environment binds the `four-your-eyez-only` D1 database as `DB`. Apply migrations from `drizzle/` before deploying changes that use new tables. Pages stores both entries and private photo chunks in D1. The existing Sites configuration can still use an optional R2 bucket for photos.

Set the initial verifier as the encrypted runtime secret `DIARY_INITIAL_VERIFIER`. Use 100,000 PBKDF2-SHA-256 iterations, a random 24-byte salt written as 48 lowercase hex characters, and a 32-byte digest written as 64 lowercase hex characters. Store the result as `salt.digest`, using the hex text of the salt as the PBKDF2 salt.

Neither the local database nor the hosted runtime secrets belong in the source repository.

## Password and backups

Go to **Settings → Archive password** to replace the initial password. Changing it ends existing sessions and hides the optional password hint. A phone number can be guessed. Use a unique password before sharing the link.

Go to **Settings → Backup & storage** to export JSON, Markdown, or plain text. A JSON backup includes photos and entries in Recently Deleted. Restore skips dates already present. Large backups are assembled in browser memory, so download backups periodically. Each photo is compressed in the browser, then uploaded to private storage. The application caps compressed files at 3 MB each. The production Pages deployment has a 200 MB photo storage cap.

Entries autosave after a short pause. If a connection drops, leave the tab open for reconnection. When another device edits the same date, download the local draft, reload the saved version, or choose to replace it. The app warns before leaving a tab with pending changes. Plaintext drafts are kept in memory. Download an entry from its editor to retain a copy while offline.
