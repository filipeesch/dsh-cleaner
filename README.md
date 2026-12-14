# dsh-cleaner

Retention cleanup for archived DeepSeek Harness conversations.

`dsh-cleaner` adds a **Cleaner** page under **Settings**. You choose how many days an archived conversation may stay inactive, turn automatic cleanup on or off, inspect what will expire, and permanently delete expired or all archived conversations. Delete operations are local and irreversible.

## Install

Install the local directory through **Plugins → Add plugin** in DeepSeek Harness. The bundle inserts one Host row (`dsh-cleaner`) and exposes the browser half through the package's `dsh.client` declaration. The plugin targets DSH `0.2.2-rc.x` and Node.js 24 or newer.

## Use

1. Open **Settings → Cleaner**.
2. Set **Delete after inactivity** in days (1–3650; the default is 30). Presets are 7, 30, 90, and 365.
3. Turn **Automatic cleanup** on or off and save.
4. Review **Expired conversations**. The page shows each conversation's last activity, subagent count, and log size.
5. Use **Purge expired now** for conversations past the retention period, or **Purge all archived now** to ignore the retention period. Both actions first show the complete counts and ask for confirmation; **Purge all** additionally requires an acknowledgement.

Automatic cleanup starts disabled. Enabling it runs a check immediately, then checks at startup and every hour while DSH is running. If another cleanup run is active when an automatic check is due, that check is deferred until the active run ends. A missed check runs at the next startup. The Host must be running for any automatic check to happen.

## Retention rule

A conversation is eligible when it is in DSH's global archive set and has gone at least the configured number of days without a **user or assistant message**. Tool events, title changes, injected context, and other internal events do not renew the clock. An archived conversation with no messages uses its creation time. Unarchiving removes it from the rule; if it is archived again, it is judged by the same last-message time.

To keep the page usable with a large archive, the first preview uses DSH's durable projection summary for last activity. When no projection exists, it uses the current JSONL file's mtime as a conservative hint. An automatic deletion re-reads the root log before deleting, so the approved inactivity rule remains authoritative at execution time. The page therefore opens quickly without replaying every archived conversation.

Ordinary forks are independent conversations. They expire on their own archived state and are not included merely because they share a parent. Subagent descendants—sessions whose `origin` is `subagent`—are always included in the deletion of an archived ancestor, at every depth, even when they were never archived individually.

## What is deleted

For each target conversation and its subagent descendants, the cleaner removes:

- the exclusive session directory, including its committed session log, lock file, and other session-owned files;
- the session's workspace membership slot, DSH archive entry, and workspace-registry header caches;
- the current per-session projection-cache record;
- content-addressed attachment objects and file aliases that are referenced by **no remaining session log**; and
- the cleaner's own summary-cache entry for the session.

The deletion engine only uses the Host's JSONL session storage layout. The target's session directory must be a real, non-linking, session-scoped directory and must not overlap another session's directory. A Host without per-session JSONL locations (for example a SQLite-only store) is refused; no files are removed.

A live archived session or agent is cancelled and detached through the Host's lifecycle interfaces before its files are removed. If that cannot be completed, the target is skipped and retried by a later run.

## What is preserved

- ordinary forks that are not themselves archived and expired;
- project files, Git repositories, worktrees, and user files;
- attachments still referenced by a remaining session;
- exported backups, repair backups, legacy aggregate projection-cache files, request-image caches, and other global caches;
- records owned by other plugins: Kanban cards, schedules, archive tags and notes, and similar data. The cleaner does not edit them, so references to a deleted conversation can remain and show as missing.

Attachment exclusivity is computed from the logs of **remaining sessions**. An attachment referenced only by non-session plugin data is not discoverable by that scan and can be removed with the purged sessions. Legacy aggregate cache files and repair backups are intentionally preserved, so they may still contain data from a deleted conversation.

## Automatic versus manual

An automatic run only targets archived root conversations past the retention period. No unarchived conversation is ever an automatic target. Subagent descendants of an eligible archived root are included in that root's cascade. An automatic run does not ask for confirmation; the retention period is the warning window. Manual runs re-check the exact previewed selection before deleting; if the selection changed, the operation is refused and the page asks for a fresh preview. The manual **Purge all** action ignores the retention period but still selects archived roots only.

The plugin records compact run history: counts, timings, and error codes for sessions that failed or were skipped. Deleted conversation titles and ids are not written to history; an error entry for a failed or skipped session can include that session's id. Pending metadata cleanup can temporarily hold a deleted session id so an interrupted cleanup can finish. Automatic checks that find no eligible work are not added to history. The Cleaner page shows the most recent runs with their counts and translated error causes.

## Failure behavior

- An archived conversation whose log cannot be read is skipped and reported; the plugin does not delete a session it cannot inspect. An unreadable subagent descendant is still removed as part of its archived ancestor's cascade, but its attachment references cannot be collected, so attachments used only by that descendant may remain; the run history reports the unreadable-log count.
- A file, workspace, archive, or projection-cache cleanup failure after the session directory is removed leaves a durable pending-cleanup entry. Later runs retry those metadata steps. The original session files are not recreated.
- Attachment cleanup is deferred while an agent is active, and a candidate must remain unreferenced for a short safety delay before its objects are removed. It therefore may happen on a later run than the session deletion.
- The page reports pending cleanup steps and the most recent run errors.

## Data and privacy

Everything is stored under `$DSH_HOME/plugin-data/dsh-cleaner` (default `~/.dsh/plugin-data/dsh-cleaner`). The plugin makes no network requests. Its settings file is `settings.json`; the derived session-activity cache, history, and pending work are separate JSON files. Settings use safe defaults when the settings file is missing or invalid; the page shows a warning and a save replaces the file.

## Known limits

- DSH does not expose one public “delete this session” API. The plugin coordinates live-session teardown, session storage, workspace/archive state, projection cache, and attachment storage through their current interfaces. A future DSH release can change those interfaces; check this plugin's compatibility before upgrading.
- Other plugins' records are preserved rather than rewritten, so dangling references are possible.
- Short-lived request-image variants are rebuildable caches and are preserved.
- The plugin cannot inspect or delete sessions whose backend does not expose per-session locations.

## Development

Requires Node.js 24 or newer. No install step is needed for the tests.

```sh
node --test tests/*.test.js
node scripts/check.mjs
```

The tests use isolated fixtures and never touch the real DSH home, the owner's profile, or real model traffic. `tests/integration.real.mjs` additionally runs the cleaner against the JSONL persistence package from a DSH source checkout in a temporary directory; its header describes the command and it requires `DSH_CLEANER_ROOT` to point at this repository.

## License

MIT. See `LICENSE` and `THIRD-PARTY-NOTICES.md`.
