# Public-release audit — sanitization before GitHub push (2026-10-19)

**Scope:** the complete working tree of `dsh-split-screen` about to be committed and pushed to the public repository `github.com/YEYEYEYESHIFU/dsh-split-screen` (v1.6.0).
**Auditor:** internal alternatives/verification support. **Read-only outside this report and the docs sanitized below** — no code, tests, README, CHANGELOG, `package.json`, or `.github/` changes; no git add/commit/push; no live app/profile touched.
**Verdict: PASS.** After sanitization the to-be-committed tree contains **no tokens/credentials, no personal absolute paths, no private session titles or transcript fragments, no usernames/e-mails, and no account/workspace specifics**. The only remaining hits of the strict scanner are two `?token=<redacted>` placeholder contexts (no token material) and one illustrative UI-stat string in the implementer-owned CHANGELOG (not personal data; see §4).

**Shipped artifact covered by the docs:** `lib/client.js` SHA256 `8306116804f96c358b22a17dea01f44c353bac3da111d2d358a52ecac0d95ba8`, 7,935 lines / 414,427 bytes; `package.json` 1.6.0; test suites 16 smoke + 117 safety assertions.

---

## 1. Final to-be-committed file set (14 files)

**New docs (7):** `docs/AUDIT-2026-10-19.md` · `docs/DIAGNOSIS-2026-10-19.md` · `docs/RESEARCH-2026-10-19.md` · `docs/SPIKE-2026-10-19.md` · `docs/ROBUSTNESS-REPORT-2026-10-19.md` · `docs/VERIFICATION-2026-10-19.md` (final, §14) · `docs/PUBLIC-RELEASE-AUDIT-2026-10-19.md` (this report).
**Modified tracked files (5):** `CHANGELOG.md` · `README.md` · `lib/client.js` · `package.json` · `docs/REVIEW-2026-10-03.md` (one stale personal path sanitized).
**Other new files (2):** `tests/safety.mjs` · `.github/workflows/ci.yml`.
**Unchanged but scanned:** `lib/index.js`, `tests/smoke.mjs`, `cordis.patch.yml`, `LICENSE`, `.gitignore`.

**Not present / not committed:** screenshots, GIFs, logs, `.env`, `.tgz`, session copies, `node_modules/`, harness scripts, raw evidence, scratch DSH homes — the entire internal harness lives outside the repo. Recursive artifact scan of the tree found no image/log/archive/evidence files (`package.json` is the only `.json` in the repo).

Method: strict regex category scan over every to-be-committed file; before/after comparison against backups of every sanitized doc; `git status`/`git ls-files` inventory; `git status --ignored` hygiene check; `git diff` scan of modified tracked files; manual review of session/transcript and cost references; encoding-integrity check (no U+FFFD; CJK preserved). No secret values are reproduced in this report.

---

## 2. Findings and fixes — 170 sensitive occurrences across 7 docs, all fixed

| Category | Found | Remaining | Files affected (before → after) |
|---|---|---|---|
| Windows user-profile absolute paths (OS user-profile dir, npm-global dir, `.dsh` home) | 7 | **0** | AUDIT 3, DIAGNOSIS 1, SPIKE 1, ROBUSTNESS 1, REVIEW 1 |
| Private workspace absolute paths (internal workspace root, both slash styles) | 44 | **0** | DIAGNOSIS 11, VERIFICATION 15, SPIKE 6, AUDIT 5, RESEARCH 5, ROBUSTNESS 2 |
| Local DSH-install absolute paths (app install dir) | 8 | **0** | RESEARCH 4, DIAGNOSIS 2, AUDIT 1, VERIFICATION 1 |
| Scratch harness identifiers (scratch homes, mirror/clean profile names, extract dir, verify dir) | 79 | **0** | VERIFICATION 28, SPIKE 23, DIAGNOSIS 19, AUDIT 8, ROBUSTNESS 1 |
| Loopback/scratch ports | 17 | **0** | SPIKE 9, DIAGNOSIS 7, VERIFICATION 1 |
| Session UUIDs | 7 | **0** | DIAGNOSIS 4, VERIFICATION 2, SPIKE 1 |
| Private session titles / transcript fragments | 5 | **0** | SPIKE 2, VERIFICATION 2, DIAGNOSIS 1 |
| Exact account cost amounts | 1 | **0** | VERIFICATION 1 |
| Tokenized URLs (`?token=…`) | 2 | **2** (both now `?token=<redacted>`; no token material) | DIAGNOSIS 1, SPIKE 1 |
| E-mail addresses | 0 | 0 | — |
| API keys / token prefixes (`sk-`, `gho_`, `xox`, `Bearer …`) | 0 | 0 | — |

**Placeholder convention used:** `<DSH_HOME>` (harness data dir), `<scratch>` (internal harness root), `<scratch-home>` / `<spike-home>` / `<verify-scratch>` / `<verify-scratch-home>` (isolated DSH homes), `<mirror-profile>` / `<clean-profile>` (profile copies), `<repo>` (this checkout), `<catalog>` (internal plugin-catalog checkout), `<workspace>` (internal workspace root), `<DSH_INSTALL>` (app install dir), `<npm-global>` (global npm dir), `<user-home>` (OS user profile), `<scratch-port>` / `<scratch-port-range>` / `<live-port>`, `<old-pnpm-store>` / `<new-pnpm-store>`, `session-…` (session UUID), `<redacted>` (auth token).

**Files edited (meaning-preserving; technical evidence, numbers, hashes, verification counts and third-party facts left intact):**

| File | Changed lines | What changed |
|---|---|---|
| `docs/VERIFICATION-2026-10-19.md` | 25 | scratch/mirror/verify-home paths and profile names → placeholders; session UUIDs → `session-…`; **two quoted pane-transcript fragments → "content from two real sessions, no placeholders"**; exact test-cost amount → "a negligible provider charge"; §14 FAIL→fix→PASS verdicts, artifact hashes (`83061168…`, `b24eca13…`, `0c80e969…`) and check counts kept verbatim |
| `docs/SPIKE-2026-10-19.md` | 27 | command block rebuilt on `<scratch>`/`<spike-home>` placeholders; private session title in the pane-history row → "an existing session"; session UUID, profile names, ports → placeholders |
| `docs/DIAGNOSIS-2026-10-19.md` | 21 | harness table/commands → placeholders; session UUIDs → `session-…`; workspace-name encoding removed; port/token contexts |
| `docs/ROBUSTNESS-REPORT-2026-10-19.md` | 6 | repo/installed-copy/file: paths → `<repo>`, `<DSH_HOME>`; scratch evidence row → `<scratch>`; one spike-console wording tightened for accuracy (Lead's final hash/count edits untouched) |
| `docs/RESEARCH-2026-10-19.md` | 8 | catalog/app-bundle paths → `<catalog>`, `<DSH_INSTALL>`; local file link → code path; internal author line generalized |
| `docs/AUDIT-2026-10-19.md` | 7 | install/extract/npm-global paths → placeholders; live-home path → `<DSH_HOME>`; local install timestamp softened |
| `docs/REVIEW-2026-10-03.md` | 1 | one stale personal path in the already-public doc → `<DSH_HOME>` |

Total ≈95 changed lines across ≈3.6k doc lines; no section removed, no evidence number altered.

**Non-doc files result:** 0 sensitive hits — no personal paths, tokens, e-mails, session IDs, private titles, or account data in any of the 12 scanned non-doc files or in the pending diff of the 5 modified tracked files. `lib/client.js` contains only ordinary product strings (e.g. `tok/s`, `Cache hit`) as code/comments.

---

## 3. Git hygiene / final status

`git status --short` (the exact push set):

```
 M CHANGELOG.md
 M README.md
 M docs/REVIEW-2026-10-03.md
 M lib/client.js
 M package.json
?? .github/
?? docs/AUDIT-2026-10-19.md
?? docs/DIAGNOSIS-2026-10-19.md
?? docs/PUBLIC-RELEASE-AUDIT-2026-10-19.md
?? docs/RESEARCH-2026-10-19.md
?? docs/ROBUSTNESS-REPORT-2026-10-19.md
?? docs/SPIKE-2026-10-19.md
?? docs/VERIFICATION-2026-10-19.md
?? tests/safety.mjs
```

Only intended paths; no scratch artifacts, screenshots, logs, tokens, `.env`, archives, or session copies. `.gitignore` covers `node_modules/`, `*.tgz`, `package-lock.json`; `git status --ignored` shows nothing overlooked.

---

## 4. Residual notes (none blocking; decisions for the Lead)

1. **CHANGELOG wording example** (implementer-owned, not edited): one bug description quotes an illustrative composer-stats row (a token count plus a cache-hit percentage). It is an example of the UI text, contains no identity, session, path, or account reference; optional cosmetic genericisation to `X tok · Cache hit Y%` if the Lead prefers zero usage-looking numbers before push.
2. **Public author identity:** `package.json` `author: "Hermes"` and `LICENSE` "Copyright (c) 2026 Hermes" — pseudonymous brand already public on npm for this package; keep or change (Lead's call; no new exposure).
3. **README links to the same GitHub account's other public repos** (companion plugins) — public by design; no action.
4. **Docs are candid engineering reports** (they describe the plugin's historical defects, the 0.2.1 activation no-op, the failing candidate-plugin spike, and verification results). Intentional for a transparent public release; no user names, account details, or private conversation text remain.
5. **CI workflow** `.github/workflows/ci.yml` is clean of secrets/paths; actions use major tags (`@v4`) — optional supply-chain hygiene suggestion, not a leak.
6. Hashes quoted throughout the docs (shipped artifact and earlier builds) are SHA-256 digests of public code — not secrets.

---

## 5. Verdict

- **Seven documentation files incl. `VERIFICATION` §14 and the pre-existing `REVIEW`: PASS** — 170 personal-data occurrences fixed; 0 remaining personal paths / tokens / session IDs / titles / transcript fragments / e-mails / account specifics (2 sanitized `?token=<redacted>` placeholders carry no secret).
- **Twelve non-doc to-be-committed files + pending diff: PASS** — clean.
- **Artifacts/git hygiene: PASS** — only the 14 intended files, no scratch artifacts.
- **Overall: PASS — the working tree is safe to publish.** The shipped artifact documented by the docs is `lib/client.js` SHA256 `8306116804f96c358b22a17dea01f44c353bac3da111d2d358a52ecac0d95ba8` (7,935 lines / 414,427 bytes), `package.json` 1.6.0, 16 smoke + 117 safety assertions.

*This audit report contains no secrets, real paths, session IDs, or private titles — categories and counts only.*
