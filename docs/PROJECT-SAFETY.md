# Project recovery, backups, and safe Git publishing

## Recovery when browser saving fails

JXCode normally saves projects to localStorage after a short debounce. If that write fails (for example, browser quota or blocked storage), the editor now:

- Shows a persistent save warning instead of silently reporting success.
- Writes the latest pending project to a dedicated IndexedDB recovery slot after each failed save. Writes are ordered, so an older save cannot finish over newer edits.
- Keeps recovery copies outside the normal rotation of 30 automatic versions. They remain visible in **Projects → Recovery copies** and **Project settings → Versions**, even if the project never reached the Recent list.
- Keeps failed recovery attempts in memory and explicitly labels them **Only in memory**. Export before closing the tab if both storage systems fail.
- Requests the browser's leave-page warning while recovery is pending or unavailable. Browser policies can suppress these dialogs; this is not a substitute for a backup.
- Does not schedule a cloud upload from a failed local save. Switching projects flushes the previous project's pending save first.

Use **Retry save** after freeing space or allowing storage. A successful normal save clears its warning and removes a recovery copy it supersedes; a newer or different recovery is preserved. **Discard** on Projects asks for confirmation before deleting a copy.

Recovery is local to this browser profile and origin. It does not survive clearing site data or device loss. It is not a cloud backup, and it is not a general multi-tab conflict resolution system.

## Portable project backups

Use **Export backup** in the save warning, a recovery card, or **Project settings → Versions → Portable backup**. This makes a `.zip` without compiling the project or contacting integrations:

- `builder.project.json` contains the project data.
- Available uploaded files are included under stable asset IDs, including assets with duplicate display names.
- `BACKUP.txt` explains restoration and lists uploaded files that could not be read. Missing uploads do not prevent an emergency backup of the project data.
- Connection credentials held in the vault are not included. Treat the project data itself as private; reconnect integrations after importing.

To restore, open **Projects → Import → Zip file**, choose the backup, and import it. Restoration creates a separate project; it does not replace the original. Referenced external URLs still depend on their original servers.

## Conflict-aware GitHub publishing

In **Project settings → Git**, **Push now** checks the exact remote commit and tree it will build on:

- On the first sync, replacing files already on that branch requires explicit approval.
- On later syncs, remotely edited, deleted, or renamed paths that the export would rewrite or remove require approval. Unrelated remote edits do not block the push.
- Incomplete, failed, capped, or diverged comparisons are treated conservatively, not as proof of no changes. An incomplete repository tree stops the push.
- The confirmation lists affected paths (the first eight plus the remaining count). Cancel leaves the remote content untouched. Binary uploads and new branch creation wait until approval.
- **Push by itself after edits** never opens an overwrite dialog: a conflicting auto-push stops and shows an error. Use **Check**, inspect GitHub, and choose **Pull**, React import, a separate branch, or a deliberate manual push.
- Existing branches are updated without force-pushing. If another commit wins the race after review, GitHub can reject the push; check the branch and retry.

This is an overwrite guard, not a code merge tool. Pull restores `wren.project.json`; arbitrary source edits must be brought in through React import or a local Git workflow. Starting a truly empty repository still creates the initial setup commit before the generated export can be committed.

## Validation

Focused regression suite:

```sh
node --test tests/project-storage.test.ts tests/project-recovery.test.ts tests/project-backup.test.ts tests/studio-project-save.test.ts tests/git-push-safety.test.ts tests/git-publish.test.ts tests/git-paths.test.ts
npm run typecheck
npm run build
```

The root typecheck covers the core packages, not all Studio TSX. The regression suite exercises the actual Studio persistence and push entry points with isolated storage / network boundaries. No real GitHub repository is modified by these tests.

For manual browser failure testing after building:

```sh
node tests/fixtures/studio-recovery.mjs 4178
```

Open `http://127.0.0.1:4178/` for simulated localStorage failure or `http://127.0.0.1:4178/?failure=all` to also fail recovery writes. Use the fixture's **Allow local saves** control, then the application's **Retry save** button, to test recovery. The fixture binds to localhost only and never changes the production build. Use an isolated test origin / profile, not real project data.

Some older integration tests assume Linux paths such as `/opt/sd-artifact/node_modules` and `/home/user/work/builder`, or construct invalid Windows file URLs. Those platform failures are not evidence that this feature suite passed; run the complete integration suite in its configured environment before a production release.
