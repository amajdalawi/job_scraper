# Job Scraper

A Firefox extension that saves job posts and companies from LinkedIn and Indeed while you browse.

- Search results: every job in the list is saved as it loads.
- Opening a job: its full description is added to that same job, and its company is saved.
- Everything is kept in the browser. If you set a backend address, changes are sent there every 5 minutes.

It only reads pages you open. It never clicks, scrolls or loads anything itself.

## Run it

    npm install
    npm start        # opens Firefox with a temporary profile (you must log in there)

To use it in your normal Firefox: open `about:debugging#/runtime/this-firefox`, choose
"Load Temporary Add-on" and pick `extension/manifest.json`. Firefox removes temporary add-ons
when it restarts; a permanent install needs signing by Mozilla (`npx web-ext sign`).

    npm test         # parser, storage and sync tests
    npm run lint
    npm run build    # zip in dist/

## Layout

    extension/parsers/     one file per site: page -> records
    extension/content/     decides when to read the page
    extension/background/  storage, merging, sync, export
    extension/lib/         record shape, text helpers, label parsing, CSV
    extension/popup/       status, sync address, export

## What has been checked

| Page | Status |
| --- | --- |
| LinkedIn job search, with an open job | Tested on a real page (December 2026, English interface) |
| LinkedIn job on its own page | Shares the open-job code, not tested on a real page |
| LinkedIn company page | Written without a real page |
| Indeed job list, and the open job beside it | Tested on real pages (December 2026, English interface) |
| Indeed job in its own tab, company page | Written without a real page |

To fix a page, save its HTML in `tests/private/` (git-ignored, since pages can contain
personal data) and adjust the parser against it. The popup's "This page" line shows what is
being recognised. LinkedIn's class names are scrambled, so parsers use `componentkey`,
`data-*` attributes, links and text instead.

## Backend contract

The extension sends `POST <your address>` with JSON, at most 100 records per request:

    { "records": [ { "key": "job:linkedin:4504458481", "type": "job", "rev": 2, ... } ] }

- Insert or replace by `key`. Each record is complete, not a partial update.
- Answer with any 2xx status once stored. Anything else and the records are sent again later,
  so the same record can arrive twice. Ignore a `rev` lower than the one you have.
- After "Delete all" in the extension, `rev` starts again from 1. Compare `updatedAt` if that matters.
- `type` is `job` or `company`; a job's `companyId` matches a company's `id` for the same `source`.
  Jobs only seen in a list have a `companyName` but no `companyId` yet.
- `detail` is `full` once the job or company itself was opened, otherwise `card`.
- `postedDate` is estimated from text like "2 weeks ago".

Only `localhost` and `127.0.0.1` are allowed for now. For a remote server, add its address to
`permissions` in `manifest.json` and to `isAllowedSyncUrl` in `background/sync.js`, and add
authentication.
