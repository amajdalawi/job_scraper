# Job Scraper

A Firefox extension that saves job posts and companies from LinkedIn, Indeed and Xing while you browse.

- Search results: every job in the list is saved as it loads, along with its company.
- Opening a job: its full description is added to that same job, and the company's page address to its company.
- Everything is kept in the browser. If you set a backend address, changes are sent there every 5 minutes.

- "Browse jobs and companies" in the popup opens a full page with both lists, filters and CSV export.
- "Export JSON" in the popup makes a full backup; "Import JSON" on the browse page adds one back
  to what is already saved.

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
    extension/library/     full-page list of jobs and companies
    extension/data/        city names, built by scripts/build-cities.js

Companies are identified by name within each site, because job lists don't show the site's own
company id. Two different companies with the same name therefore become one.

## Countries

Job lists often show only a city, so each job also gets a `country`, and `countryFrom` says where
it came from: `page` (the site named it), `site` (Indeed's country site, such as be.indeed.com)
or `city` (looked up in a bundled list, nothing is sent anywhere). If a city name is used in
several countries and none clearly dominates, `country` stays empty until the job is opened.

City names come from [GeoNames](https://www.geonames.org/), licensed under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), filtered and regrouped.

## What has been checked

| Page | Status |
| --- | --- |
| LinkedIn job search, with an open job | Tested on a real page (December 2026, English interface) |
| LinkedIn job on its own page | Shares the open-job code, not tested on a real page |
| LinkedIn company page | Written without a real page |
| Indeed job list, and the open job beside it | Tested on real pages (December 2026, English interface) |
| Indeed job in its own tab, company page | Written without a real page |
| Xing job list | Tested on a real page (January 2027, English interface) |
| Xing job on its own page | Tested on one real page, as seen without logging in |
| Xing company page | Not read |

To fix a page, save its HTML in `tests/private/` (git-ignored, since pages can contain
personal data) and adjust the parser against it. The popup's "This page" line shows what is
being recognised. LinkedIn's class names are scrambled, so parsers use `componentkey`,
`data-*` attributes, links and text instead.

## Xing

- Most Xing ads lead to the employer's or a partner's site. Those are saved from the list only,
  without a description, because the extension doesn't run on other sites. They show no id, so
  they are identified by company, title and city: reposts of the same ad become one job.
- Xing shows its own salary estimates ("Gehalts-Prognose") and the list doesn't mark them as such.
  Treat salaries saved from Xing as estimates.

## Backend

`python server/server.py` runs a small server that keeps everything in `server/jobs.db` (SQLite).
In the popup, set the sync address to `http://127.0.0.1:12385/sync`.

To keep the database on another PC, run the server there and forward the port over SSH. The
sync address stays the same and the traffic is encrypted:

    ssh -N -L 12385:127.0.0.1:12385 user@other-pc

## Backend contract

The extension sends `POST <your address>` with JSON, at most 100 records per request:

    { "records": [ { "key": "job:linkedin:4504458481", "type": "job", "rev": 2, ... } ] }

- Insert or replace by `key`. Each record is complete, not a partial update.
- Answer with any 2xx status once stored. Anything else and the records are sent again later,
  so the same record can arrive twice. Ignore a `rev` lower than the one you have.
- After "Delete all" in the extension, `rev` starts again from 1. Compare `updatedAt` if that matters.
- `type` is `job` or `company`; a job's `companyKey` is the `key` of its company.
  `siteId` is the site's own id for a company, empty until one of its jobs is opened.
- `detail` is `full` once the job or company itself was opened, otherwise `card`.
- `postedDate` is estimated from text like "2 weeks ago".

Only `localhost` and `127.0.0.1` are allowed for now. For a remote server, add its address to
`permissions` in `manifest.json` and to `isAllowedSyncUrl` in `background/sync.js`, and add
authentication.
