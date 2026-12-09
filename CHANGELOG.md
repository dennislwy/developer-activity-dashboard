# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/2.0.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Developer management for admins: create, edit, deactivate/reactivate and delete developers, with colour and Git author email identities.
- Unmapped authors panel on the Developers page, with quick actions to create a developer or map an email to an existing one.
- "Map author" action in the commit detail modal for commits with an unmapped author.
- "Edit developer" button on the developer detail page for admins.
- GitLab groups sync, a grouped Projects view, a Group Detail page, and bulk group tracking.
- Weekday and hourly code activity charts on the developer and project detail pages.
- Dark theme with a toggle in the account menu.
- System Sync page with a calendar range picker for the sync window.
- System Users page, `/api/v1/users` admin API and a user management CLI.
- Admin-only delete endpoints for developers, projects and GitLab connections.
- Project lifecycle dialogs, comparison tables and sortable table headers.
- Table search, sorting and date presets on the Projects, Developer detail, Project detail and Integrations pages.
- Sorting on the Commit log and the Sync page.
- Avatar stacks for project contributors and a redesigned activity notification menu.
- Docker Compose stack (API, sync worker and frontend) at the repository root.
- `--admin-only` option for the backend seed script.
- `start_all.ps1` launcher and PowerShell scripts to start the API and sync worker.
- Backend and frontend documentation, including the API endpoints and database schema references.
- MIT `LICENSE` file and README badges.

### Changed

- Reports now follow the browser timezone dynamically for analytics, commits and CSV export.
- Projects with zero commits in the selected range are hidden from Projects tables.
- Contribution percentages show one decimal place.
- Charts show wrapped x-axis labels for long category names.
- `start_all.ps1` binds the frontend to `0.0.0.0` by default and cleans up reliably on reload.
- The default SQLite database path is now `data/app.db`.
- Developers page uses the admin developer list (active and inactive) with a "show inactive" toggle.

### Removed

- Obsolete login page screenshot and the old handoff and prototype documents from `docs/`.

### Fixed

- GitLab sync stored only the newest 100 commits per project. It now lists branches first, pages through each branch and de-duplicates commit SHAs. `GITLAB_SYNC_ALL_REFS=false` still syncs only the default branch.
