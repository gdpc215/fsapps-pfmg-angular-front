# PFMG final plan: rebuild to MVP

**Date:** 2026-12-08. **Status:** M0 to M7 are built on `feature/mvp-rebuild`; the hand checks in [05](05-backfill-and-acceptance.md) are still open. This folder is the current plan. Where it disagrees with an older document, this folder wins.

**Approach:** rebuild the core. No backward compatibility with the current code, models or stored data. The history is reloaded from the bank files anyway.

| File | Read it for |
|---|---|
| [01-current-state.md](01-current-state.md) | What is wrong today, and what the real bank files look like |
| [02-mvp-scope.md](02-mvp-scope.md) | What the MVP must do |
| [03-design.md](03-design.md) | Data model, import rules, code structure |
| [04-work-plan.md](04-work-plan.md) | Milestones in build order |
| [05-backfill-and-acceptance.md](05-backfill-and-acceptance.md) | Loading the history and declaring the MVP done |

## What the app is for

A private, single-user ledger for the owner's BCP accounts and VISA card. It turns overlapping, capped bank exports into **one trustworthy, categorized history**, and answers:

1. What do I owe, and what do I have?
2. Where did the money go?
3. Which recurring payments are still due?
4. How much interest did the card charge?

## How the plan evolved

| When (2026) | Documents | What changed |
|---|---|---|
| 05-12 | `prompts/initial.md`, `DESIGN_v1`, `DESIGN_LOCAL_v1` | Credit card tracker: import, dedupe, categories, interest by reconciliation. Full-stack and browser-only designs side by side. |
| 05-12 | `prompts/prompt2.md`, `DESIGN_v2`, `DESIGN_LOCAL_v2` | Becomes personal finance: debit accounts, transfers, recurrents, PENDING. |
| 05-14 | `prompts/prompt3.md`, `prompt4.md`, `DESIGN_LOCAL_v3`, `_v4` | 3-step import wizard; then dashboards and explorer. |
| 05-14 to 05-20 | `edge-cases/`, `DESIGN_LOCAL_v5`, `BUSINESS_LOGIC_v2` | Hardening decisions. Local use only, about 1,000 transactions. |
| 05-21 | `local_v2/WP01`–`WP14` | Build packages. The app gets built. |
| September | `PROJECT_OVERVIEW.md`, Gmail sync | BCP email notifications added as a second source. |
| 10-21 | `REVIEW_AND_ROADMAP_20261021.md` | First check against real files. Finds gaps in the core promise. |

The product grew (one card, then all accounts, then dashboards and email) while the platform shrank (Azure and SQL, then a browser). The data model never caught up: it still treats each import as new rows to filter, when the bank files are really **repeated, changing snapshots of the same ledger**. The rebuild starts from that.

## What changes in the rebuild

| Today | MVP |
|---|---|
| Imported rows are compared and then discarded or saved | Every statement line is kept; ledger entries are matched to them |
| Pending-to-posted means deleting one row and adding another | The entry stays and is updated, so category and notes survive |
| Six duplicate rules run row by row | One matcher over the whole file |
| Cards and debit accounts are separate | One account type with a kind and a currency |
| `localStorage`, about 5 MB, no atomic save | IndexedDB; one import is one transaction and can be undone |
| 3-step wizard, one file at a time | Drop a folder; only exceptions need you |

## Decisions

| Decision | Source |
|---|---|
| Browser only, no backend, JSON backup | Owner |
| Excel is the only source for the MVP | Owner |
| Backfill all snapshot folders | Owner |
| Full rebuild allowed, no backward compatibility | Owner |
| **IndexedDB instead of `localStorage`.** This revisits the earlier choice, which was made when changing storage meant migrating. | Proposed here |
| **Gmail sync is removed in the rebuild** and returns later as a second statement source. Earlier you chose to keep it unhardened; porting it now would cost work the MVP does not need. The code stays in git; the connector repository is untouched. | Proposed here |
| No charts in the MVP | Proposed here |
| Stay on Angular 19, Material and Tailwind | Proposed here |

## After the MVP

1. Gmail sync as a statement source.
2. Charts and merchant name cleanup.
3. Automatic suggestion of recurring payments.
4. Java backend, SQL Server and cloud hosting (`DESIGN_v2`), with the security work.

## Older documents

All earlier documents are history. `DESIGN_v2.md` is parked as an idea for the backend, but its data model no longer matches. `BUSINESS_LOGIC_v2.md` is still useful for the conciliation formula and recurrent matching.
