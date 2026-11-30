# CLAUDE.md — Werkbank

Werkbank is a terminal workspace for Windows: grouped terminals in a sidebar, split panes, Claude Code sessions that
resume. Tauri 2 (Rust) + plain JavaScript + xterm.js. Everything user-facing is in English (code, UI, docs, commits).

## Where things are

| Path | What |
|---|---|
| `ui/base.js` | Loaded first: shared state (`L` persisted layout, `profiles`, `rt` runtime per terminal), helpers, icons, `save`, undo. Undo restores groups and terminals in place, so a held session object stays live |
| `ui/menus.js` | Every right-click menu, and the clipboard (`copySelection`, `pasteInto`) |
| `ui/links.js` | Ctrl+click file links (`path:line`) in terminal output, opened by `open_file` (main.rs, editor.rs) |
| `ui/terminal.js` | One terminal: xterm + pane, start/stop its program (a sleeping one resumes once its old program has ended; a Claude resumes `convOf(s)`, the conversation it is in, which memory.js follows from Claude's `sessions\<pid>.json`), new / remove terminals (each removal logged), warm sessions, file drop |
| `ui/memory.js` | Memory: measures every 10 s (memory.rs), the footer readout and Settings > Memory, and sleep: which waiting terminals stop to free memory (timer and budget), saved in the layout so they stay asleep at startup |
| `ui/active.js` | `activeOrder`: which terminals the Active section lists and in what order; tested by `ui/active.test.js` |
| `ui/budget.js` | `pickSleepers`: which waiting terminals sleep, the longest waiting first; tested by `ui/budget.test.js` |
| `ui/panes.js` | The window: split tree, show / hide / place, maximize, focus, Alt+arrows |
| `ui/sidebar.js` | Groups and terminals in the sidebar: rows, selection, rename, dragging (also panes by their title), and the Active section (below or above them, or in `#rightbar` at the right; Ctrl+Shift+Space) |
| `ui/attention.js` | Chime, blinking, Windows notification, taskbar count, and the away command (Settings > Notifications) |
| `ui/settings.js` | Settings (a panel at the right over the terminals): a menu of pages (`PAGES`), one page shown at a time, and a find box that shows the matching rows of every page (`showSettingsPage`); themes, fonts, sizes, profiles, groups, startup |
| `ui/window.js` | Frameless window: title bar, full screen, sidebar width |
| `ui/keys.js` | Keyboard shortcuts, go-to-terminal box (by name, label, group, and what was said in the Claude conversations) |
| `ui/api.js` | Answers the `werkbank` command (list / open / send / close, and wait / read / search / label). `send` leaves a job on the terminal that `wait` goes by |
| `ui/handoff.js` | `waitVerdict` (is a terminal done, and the exit code of `werkbank wait`), `cleanTag` (a terminal's label), `awayDue` (the away command); tested by `ui/handoff.test.js` |
| `ui/main.js` | Loaded last: startup, saving on quit |
| `ui/selftest.js` | The checks of `werkbank --selftest`; only loaded in that mode |
| `ui/style.css` | All styling; theme colors are CSS variables set by `applySettings()` |
| `ui/tree.js` | Split tree helpers (`leaves`, `without`, `splitAt`, `grid`, `spotOf`, `swap`), tested by `ui/tree.test.js` |
| `ui/groups.js` | Groups inside groups: `L.groups` stays one flat list with an optional `parent`; `groupTree` (sidebar order), `subtree`, `groupPath`, `isLocked` (a lock covers the subgroups), `moveGroup`; tested by `ui/groups.test.js` |
| `ui/schemes.js`, `ui/themes.js` | Terminal color schemes and app themes |
| `src-tauri/src/main.rs` | Wiring: plugins, window, single instance, global hotkey, small commands (icons, links, quit) |
| `src-tauri/src/pty.rs` | The programs in the terminals: spawn / write / resize / kill (ConPTY). `write` only queues: one writer thread per terminal keeps the keystrokes in order and blocks nothing else |
| `src-tauri/src/store.rs` | Files in %APPDATA%: profiles.json, layout.json, screens, the log |
| `src-tauri/src/api.rs` | Local control API + the `werkbank` command line client (`COMMANDS`; `request` turns a command line into the arguments for the UI; `wait` polls and owns the exit codes) |
| `src-tauri/src/transcript.rs` | Reads Claude Code's conversation files: topic, last answer (`werkbank read`), text search. Only serde_json, tested natively through `src-tauri/native-tests` |
| `src-tauri/src/away.rs` | The away command: seconds without keyboard or mouse input, and starting the command (argv, the terminal in environment variables) |
| `src-tauri/src/notify.rs` | Windows notifications and the link a click on one opens |
| `src-tauri/src/memory.rs` | Memory of Werkbank and of each terminal's program with everything it started (private working set, like Task Manager), whether that program runs something it started later (a background command: it does not sleep), and the computer's memory |
| `src-tauri/src/update.rs` | Updates: the latest release on GitHub, downloaded with Windows' `curl.exe`, its minisign signature checked against the release key in the file, then staged over the running exe for the next start (it never restarts Werkbank). The UI side is `checkUpdate` in settings.js. Only std, serde_json and minisign-verify: tested natively through `src-tauri/native-tests` too |
| `src-tauri/src/icon.rs`, `expand.rs` | Program icons from .exe files; `%VAR%` expansion |
| `ui/types.d.ts` | The shared types for `tsc`: layout.json (`Layout`, `Group`, `Session`, `TreeNode`), `Profile`, `Runtime`, and every Rust command (`Commands`) and event (`Events`) with its arguments and result, so `invoke` and `listen` are checked |
| `build.sh` | Runs inside the `werkbank-build` image: vendor files, fonts, tests, cross-compile to Windows |

Config lives in `%APPDATA%\nl.dlabs.werkbank\`: `profiles.json` (user-editable, also via Settings > Profiles; re-read on focus, Settings and `werkbank open`),
`layout.json` (owned by the UI, written atomically), `screens\` (saved shell screens), `logs\werkbank.log` (errors,
terminals that stopped, `werkbank` commands; `log()` in the UI, `store::write_log` in Rust; Settings > About opens it).

## Build and test

```sh
docker build -t werkbank-build -f build/Dockerfile build
docker run --rm -v "$PWD":/src -v werkbank-cargo:/usr/local/cargo/registry -v werkbank-xwin:/root/.cache werkbank-build ./build.sh
```

- `build.sh` stops at the first failure of:
  - `node ui/*.test.js` (tree.js, groups.js, links.js, budget.js, active.js, handoff.js)
  - `tsc` in strict mode over every `ui/*.js` (types as JSDoc, shared ones in `ui/types.d.ts`)
  - ESLint (`eslint.config.mjs`) with `no-undef` on: the names the scripts share are read from the scripts themselves
    (espree, in index.html order), so a misspelled global fails the build instead of the startup
  - `cargo fmt --check` (the official Rust style guide), clippy on all targets with warnings as errors
  - the native tests of `expand.rs`, `editor.rs`, `transcript.rs` and `update.rs` (the last two need serde_json and
    minisign-verify: `cargo test` on the package in `src-tauri/native-tests`, whose only sources are those files)
- It also builds `werkbank-tests.exe` (the Rust tests that need Windows, e.g. api.rs): run it on Windows next to the
  selftest; exit 0 = all passed. Run `cargo fmt` before committing.
- After every build, before installing it: run `werkbank.exe --selftest` on Windows (next to a running Werkbank is
  fine: its window opens off screen, without focus, taskbar button, Alt+Tab entry or notifications). It runs `ui/selftest.js` against that exe in a throwaway folder with two cmd profiles and its own WebView2
  data, prints one PASS/FAIL line per check and exits 0 only when all passed. A new feature or a fixed bug gets a
  check there.
- UI changes: also look at them in the running app, not just by reading.

## Installing a build over a running Werkbank

- Werkbank is the user's working environment all day: **never close, stop or start it** for them, not even "cleanly".
  They restart it when they want to.
- After `--selftest` exits 0: rename the running `%LOCALAPPDATA%\Programs\Werkbank\werkbank.exe` to `werkbank.old.exe`
  (Windows allows renaming a running exe; delete an older `werkbank.old.exe` first, it is not running), copy the new
  exe in its place and say that it is ready for the next restart.
- Never start a second instance next to a running one: both would write the same `layout.json`.

## Releasing

- A release `vX.Y.Z` of `dlabsnl/werkbank` has `werkbank-X.Y.Z-windows-x64.exe` (the tested exe) and its signature
  `werkbank-X.Y.Z-windows-x64.exe.minisig`, made by `build/sign.sh <exe> X.Y.Z` with the secret key on stdin: it signs
  with the trusted comment `werkbank X.Y.Z` and checks the result against the key in update.rs. Without the signature,
  Werkbanks do not update to it (and log why).
- The secret key is only in the vault, never in a repo or on a build machine: `sign.sh` keeps it in a throwaway
  container's memory. A new key goes out first in a release still signed with the old one.

## UI rules: the same thing looks and works the same everywhere

### One icon per meaning

| Meaning | Icon | Used for |
|---|---|---|
| Add / new | `plus` | new terminal, add profile |
| New group | `folderPlus` | sidebar header |
| Close, hide, dismiss — nothing is lost | `x` | hide a pane (keeps running), close Settings / find box, clear selection, window close, no color |
| Stop, remove, delete — something ends | `trash` | stop a terminal, close a group's terminals, delete a group, delete a profile, stop the selection |
| Show side by side | `grid` | show a group, show the selection |
| Split | `splitRight` / `splitDown` | pane bar, terminal menu |
| Lock | `lock` / `unlock` | group lock |
| Undo / back to default | `undo` | undo, reset the accent color |
| Default | `star` | make a profile the default |
| Choose a folder | `folder` | browse buttons |
| Try / preview | `play` | test the notification |
| Find | `search` · `up` / `down` | find box |
| Copy / paste | `copy` / `paste` | terminal menu |
| Rename | `pencil` | group menu |
| Fold open / closed | `chevron` (rotated when open) | groups, profile rows |
| Maximize / restore | `max` / `restore` | window, a pane (Ctrl+Shift+Enter) |
| Done: not working, waiting for you | `check` | status mark of a Claude terminal (sidebar, go-to box); working is a turning ring |
| Asleep: stopped to free memory, resumes when shown | `moon` | status mark (sidebar, go-to box), Sleep now (menus, Settings > Memory) |
| Keep awake: never sleeps | `sun` | terminal menu |
| Memory | `chip` | sidebar footer: opens Settings > Memory |
| Notify | `bell` | Bring to front when done (menu, sidebar mark, the note), Settings > Notifications |
| Settings pages | `sliders` General, `palette` Appearance, `terminal` Terminal, `app` Profiles, `groups` Groups (plus `bell`, `chip`, `keyboard`, `info` as above) | the menu of Settings |

- A new meaning gets a new icon in `ICONS` (16px grid, stroke 1.4, round caps and joins); never reuse an icon for a
  different meaning, and never give one meaning two icons.
- Program icons come from `progIcon()` (the .exe's icon, or a letter badge); they never stand for an action.

### Buttons, menus, text

- Buttons are **icon-only** with a `title` tooltip that names the action and its shortcut, e.g.
  `Split right (Alt+Shift+=)`. The only text button is the call to action on the empty screen.
- Menus (right click) list **icon + text**.
- Destructive actions (`trash`) either ask for a second click within 3 s (`confirmed(key)`, the button turns red)
  or act at once and are undoable (`checkpoint()` + Ctrl+Z); the Delete key acts at once because Ctrl+Z exists.
  A lock keeps groups, not terminals: you remove terminals in a locked group like anywhere (menu, trash, Delete, close
  all); only a program ending itself and `werkbank close <name>` leave them (one closing itself, `werkbank close`
  without a name, still goes).
- Text: short, sentence case, plain words; explain a setting in its row's hint, not in a dialog.

### Look

- Colors only through the theme variables (`--side --bg --fg --mut --acc --tbg --tfg`, plus `--hover --edge`).
  Fixed colors only for status: running `#3fb950`, danger `#e5484d`, attention `#f59e0b`.
- The chrome scales with the interface size (`zoom: var(--ui)`); terminals never do (xterm measures its own font).
- Settings: one page per subject in the menu at its left (`PAGES`), each with blocks of compact rows (like Settings > Profiles);
  details open in place, one at a time. A new setting goes into the block it belongs to, so the find box finds it by
  its label and hint; a link into Settings names the page or the row (`openSettings('#group-<id>')`). Block titles
  are sentence case, no capitals.
- Paths, commands and options are shown in the code font (Cascadia Mono).
- The app icon is a full square in the accent blue to the very edge (no rounded, transparent corners) with a white W.

## Code rules

- Plain browser JS, no framework or bundler; third-party files are copied into `ui/vendor` by `build.sh`. Kept on
  purpose (architecture review 2026-10-21): the one-step build and the strict CSP are worth more than modules at this
  size. When the UI is about twice as big or gets a second window, the step up is `<script type="module">` with the
  same files and explicit imports, not a bundler.
- The `ui/*.js` files are classic scripts that share one global scope, loaded in the order of `index.html`. Code
  that runs while a file loads may only use what earlier files define; functions called later can use anything.
  A new file goes into `index.html` in the right place; a name is declared in one file only.
- Reuse the helpers instead of writing the pattern again: `checkpoint` (undo step), `drop` (stop + forget a
  terminal), `confirmed` (click twice), `showMenu`, `drag`, `changed` (apply + save + redraw settings),
  `place` / `show` / `hide` / `showGrid`, `newSession` / `takeSession`, `groupProfile`, `saveProfiles`.
- Anything that changes which terminals are in the window leaves the settings page (`place`, `show`, `showGrid` do).
- Drawing is split from what follows it. `renderView()` = `buildView()` (the split layout as DOM, nothing else) +
  `renderSide()` + `save()` + `settleView()` in the next frame (fit the panes, start what should run, give the keyboard
  back to the active terminal unless it was in something that still exists, like a Settings field). Put a new side
  effect in `settleView` or in the caller that means it, never in `buildView` or `renderSide`. A change that only
  shows in the sidebar calls `renderSide()` + `save()`.
- Undo is a JSON snapshot (`checkpoint` / `undo` in base.js). What it takes back is exactly the `Snapshot` fields
  (groups with their terminals, split tree, active terminal, pane spots, profiles); settings, the maximized pane,
  the selection, the sidebar width and a terminal's label (`Session.tag`, set by programs) are not undoable on purpose. A new `Layout` field goes into one of these two
  lists (the comment above `Snapshot`).
- Every change to groups, terminals or the split tree starts with `checkpoint('what')`.
- State: `L` is persisted (`save()`), `profiles` via `saveProfiles()`, `rt` is runtime only.
- Types: every function gets JSDoc types (`@param`, `@returns`); a field added to a saved or runtime object goes into
  `ui/types.d.ts` first, a new Rust command into `Commands`. No `any`, no `@ts-ignore`, no `eslint-disable`; a cast
  (`/** @type {T} */ (x)`) only where it is guaranteed true, e.g. an element from the file's own template. A value that
  can really be missing (a terminal closed meanwhile: `findSession`, `rt.get`) is checked, not cast.
- Never name a global after a browser one (`history`, `find`, `name`, `status`, ...): it shadows `window.*`.
- Comments explain why, in one line where possible. Keep a change as small as the task allows.
- Something that fails without the user seeing why goes into the log (`log(...)`; `console.error` lands there too).
- Rust: each subject in its own module (`pty`, `store`, `api`, `notify`, `icon`, `editor`); `main.rs` only wires
  them up. Every `unsafe` block is as small as the call it wraps and has a `// SAFETY:` comment on why it is sound
  (clippy denies it otherwise). Pure logic without Tauri goes where it can be tested natively (like `expand.rs`).

## Security

- Text from programs (titles, output) and from files (names, paths) goes into HTML only through `esc()`. The CSP in
  `tauri.conf.json` (scripts only from the app itself) is the second line of defense: an injected script could
  start programs through `spawn`. Keep inline scripts and `eval` out, so the CSP can stay strict.
- Anything that opens or runs something validates its input (`open_url` only takes http/https; screen ids only hex).
- File links: any program can print a path, so `open_file` never runs the file: no ShellExecute "open", Notepad by
  its full path as the fallback, `{file}` is never filled into the program, and network paths (`\\server\...`, also via
  the terminal's folder) are refused, because only checking one makes Windows connect and send the login.
- The control API listens on 127.0.0.1 only, needs the token (compared in constant time) and reads at most one line
  of 1 MB. Every program inside a Werkbank terminal has the token; that is by design (`werkbank send` included, a
  deliberate choice). It is not passed on over ssh, so remote hosts cannot use it.
- The same goes for reading: `werkbank read` and `search` give any program with the token the screen of every
  terminal and the Claude conversations of all of them. By design (same user, same token as `send`); it is in the
  README so the user knows. What they give back goes through `printable` (handoff.js): no control characters reach
  the asking program's terminal.
- Each option of the command line counts for its own command only (`request` in api.rs); in the text of `send`,
  `label` and `search` every other word is text, and after `--` all of them are. A new option gets its command in
  its match arm, and a line in `command_lines_become_requests`.
- Files are written atomically (`write_atomic`); config stays in %APPDATA%, never next to the exe.
- The programs in the terminals are in a Windows job that ends them with Werkbank (also after a crash), so none keeps
  running unseen; what they start themselves breaks away. The log holds no typed or sent text, only names; the
  same for what `werkbank read` and `search` give back and for search queries (`UNLOGGED` in api.js).
- Claude's conversation files are read, never written, and only for the ids of Werkbank's own terminals
  (`valid_id`). Their format is not documented: everything that depends on it is in `transcript.rs`.
- The away command is an argv from the user's own settings, started without a shell, for Claude terminals only.
  Names of terminals and groups reach it only as environment variables, cut down by `safe_name` (away.rs), and its
  minutes and command line are checked when layout.json is loaded (main.js).
- Searching conversations runs on a blocking thread, one search at a time; a newer search of the go-to box ends
  the older one between two files (`search_conversations` in pty.rs, `transcript::search`).
- Updates (update.rs) only come from `https://github.com/dlabsnl/werkbank/releases/download/`, over https only (also
  after a redirect), and only an exe whose minisign signature matches the release key in update.rs with the trusted
  comment `werkbank <version>`, so an older signed exe cannot pass for a newer one. Only a strictly newer version
  counts. The new exe is put in place, never started; the selftest refuses `update_check`.
- Commits: English, `type: summary`, a body with the why.
