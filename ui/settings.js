// Settings (a panel at the right over the terminals, one page per subject and a find box over all of them) and what it
// changes: themes, fonts, sizes, profiles, groups, startup.

// The five most popular coding fonts: Windows ships Cascadia Code and Consolas, the rest are bundled (see build.sh).
const FONTS = ['Cascadia Code', 'JetBrains Mono', 'Fira Code', 'Source Code Pro', 'Consolas'];
const CURSORS = [['block', 'Block'], ['bar', 'Bar'], ['underline', 'Underline']];
const termOptions = () => ({
  fontFamily: `"${L.fontFamily}", Consolas, monospace`, fontSize: L.fontSize,
  cursorStyle: L.cursorStyle, cursorBlink: L.cursorBlink, theme: THEMES[L.theme].term,
});

const uiTheme = () => /** @type {Record<string, { side: string, bg: string, fg: string, mut: string, acc: string, light?: boolean }>} */ (UI_THEMES)[L.uiTheme] ?? UI_THEMES.Graphite;
// Interface size scales the chrome only (CSS zoom via --ui); the terminals keep their own font size.
const ZOOMS = [90, 100, 110, 125, 150];
// Sidebar: always shown, collapsed, or auto-hide (slides in over the terminals at the left edge).
const SIDE_MODES = [['open', 'Always'], ['collapsed', 'Mini'], ['auto', 'Auto-hide']];
// Where the Active section is (sidebar.js).
/** @type {[NonNullable<Layout['activePlace']>, string][]} */
const ACTIVE_PLACES = [['top', 'Left, top'], ['bottom', 'Left, bottom'], ['right', 'Right']];
// Which terminals start when Werkbank starts.
const STARTUPS = [['shown', 'Terminals in the window'], ['all', 'All terminals']];
/** @type {[number, string][]} minutes (0 = never), see memory.js */
const SLEEPS = [[0, 'Never'], [30, '30 min'], [60, '1 hour'], [240, '4 hours']];
/** @type {[number, string][]} percent of the computer's memory (0 = no budget), see memory.js */
const BUDGETS = [[0, 'Off'], [15, '15%'], [25, '25%'], [40, '40%']];
// One row of the settings page: label with its hint, and the control.
const settingRow = (/** @type {string} */ label, /** @type {string} */ hint, /** @type {string} */ ctl) => `<div class="srow"><div class="lbl">${label}${hint ? `<small>${hint}</small>` : ''}</div><div class="ctl">${ctl}</div></div>`;
// After a setting changed: apply it, save it, and redraw the settings page when it is open (keeping its scroll).
function changed() {
  applySettings();
  save();
  if (pageEl.hidden) return;
  const top = bodyEl.scrollTop;
  renderSettings();
  bodyEl.scrollTop = top;
}
/** @param {Layout['sideMode']} m */
function setSideMode(m) {
  L.sideMode = m;
  changed();
}

const toggleSide = () => setSideMode((L.sideMode ?? 'open') === 'open' ? 'collapsed' : 'open');
/** @param {number} z */
function setZoom(z) {
  L.uiZoom = ZOOMS.includes(z) ? z : 100;
  changed();
}

// xterm measures the font once, so a bundled font must be loaded before it is applied.
async function applySettings() {
  await Promise.all([400, 700].map((w) => document.fonts.load(`${w} 14px "${L.fontFamily}"`))).catch(() => {});
  const t = THEMES[L.theme], root = document.documentElement, u = uiTheme();
  const vars = { '--side': u.side, '--bg': u.bg, '--fg': u.fg, '--mut': u.mut, '--acc': L.accent || u.acc,
    '--tbg': t.term.background, '--tfg': t.term.foreground, '--ui': (L.uiZoom ?? 100) / 100 };
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, String(v));
  root.classList.toggle('light', !!u.light);
  root.classList.toggle('side-collapsed', L.sideMode === 'collapsed');
  root.classList.toggle('side-auto', L.sideMode === 'auto');
  for (const r of rt.values()) {
    Object.assign(r.term.options, termOptions());
    try { if (r.pane.isConnected) r.fit.fit(); } catch {}
  }
}

/** @param {number} size */
function setFont(size) {
  L.fontSize = Math.min(28, Math.max(9, size));
  changed();
}

const pageEl = $('#settings-page'), navEl = $('#sp-nav'), bodyEl = $('#sp-body');
const findEl = /** @type {HTMLInputElement} */ ($('#sp-find'));

// The pages of Settings in the order of its menu: id (the page is `#<id>-section`), title, icon, what it is about.
const PAGES = [
  ['general', 'General', 'sliders', 'How Werkbank starts and where its sidebar and Active section are'],
  ['appearance', 'Appearance', 'palette', 'Colors of the app and the terminals, and the size of everything around them'],
  ['terminal', 'Terminal', 'terminal', 'Font, cursor, copying and file links, in every terminal'],
  ['profiles', 'Profiles', 'app', 'The programs a new terminal can run'],
  ['groups', 'Groups', 'groups', 'The profile and folder new terminals in a group start with'],
  ['notifications', 'Notifications', 'bell', 'How a terminal that is done or rings its bell gets your attention'],
  ['memory', 'Memory', 'chip', 'What every terminal uses, and when a waiting one sleeps to free it'],
  ['keys', 'Shortcuts', 'keyboard', 'Keyboard and mouse'],
  ['about', 'About', 'info', 'Version, log, and the parts Werkbank is built from'],
];
let settingsPage = 'general'; // the page shown; stays while Werkbank runs
// What a row is found by in the find box: a theme or font by its name, a group by its path, anything else by all its text.
const FIND_ITEMS = '.srow, .pf, .gf, .card, .font';
const findText = (/** @type {Element} */ it) => (it.querySelector(':scope > .cname, :scope > .fname, :scope > b') ?? it).textContent?.toLocaleLowerCase() ?? '';

function renderSettings() {
  const card = (/** @type {[string, (typeof THEMES)[string]]} */ [n, t]) => {
    // compact card (name + colors); the terminal preview pops out on hover without moving the grid
    const c = t.term, ansi = /** @type {const} */ (['foreground', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan'])
      .map((k) => `<i style="background:${c[k]}"></i>`).join('');
    return `<button class="card${n === L.theme ? ' on' : ''}" data-theme="${esc(n)}" style="background:${c.background};color:${c.foreground}">
      <div class="cname">${esc(n)}</div><div class="cansi">${ansi}</div>
      <div class="cprev"><span style="color:${c.green}">➜</span> <span style="color:${c.blue}">werkbank</span>
        <span style="color:${c.yellow}">git:(main)</span> ls<br><span style="color:${c.cyan}">src</span>
        <span style="color:${c.magenta}">ui</span> README.md<br><span style="color:${c.red}">error</span>: 1 file changed</div></button>`;
  };
  const row = settingRow;
  const seg = (/** @type {(string | number)[][]} */ opts, /** @type {string} */ key, /** @type {string | number} */ cur) =>
    `<div class="seg">${opts.map(([v, l]) => `<button data-${key}="${v}" class="${v === cur ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  const k = (/** @type {string[]} */ ...keys) => keys.map((x) => `<kbd>${x}</kbd>`).join('');
  /** @type {[string, [string, string, string?][]][]} what, keys, and a hint when the keys need one */
  const KEYS = [
    ['Terminals', [
      ['Go to a terminal', k('Ctrl', 'Shift', 'P'), 'By name, label, group, or what was said in its Claude conversation'],
      ['Switch to terminal 1–9', k('Ctrl', '1…9')],
      ['Next terminal waiting for you', k('Ctrl', 'Shift', 'Space'), 'Finished and not seen yet; the longest waiting first'],
      ['Previous terminal, like Alt+Tab', k('Ctrl', 'Tab'), 'Hold Ctrl to go further back, add Shift to go forward'],
      ['New terminal like this one', k('Ctrl', 'Shift', 'D'), 'Same profile and folder'],
      ['Rename the terminal', k('F2'), 'Or double-click its name, also for a group'],
      ['Find in a terminal', k('Ctrl', 'Shift', 'F')],
      ['Copy / paste', `${k('Ctrl', 'C')} / ${k('V')}`, 'Or right-click: pastes, or copies a selection. A program that reads the mouse, like Claude, handles it itself'],
      ['Terminal menu', `${k('Shift')} + right-click`, 'Find, split, hide'],
      ['Open a link', `${k('Ctrl')} + click`],
      ['Paste a file path', 'Drop a file', 'From Explorer onto the terminal'],
      ['Close a terminal from inside', '/exit · exit', '/exit in Claude, exit in a shell; Ctrl+Z brings it back'],
    ]],
    ['Panes', [
      ['Split right / down', `${k('Alt', 'Shift', '=')} / ${k('-')}`],
      ['Pane to the left, right, above, below', `${k('Alt')} + arrow keys`],
      ['Maximize the pane, or back to the split', k('Ctrl', 'Shift', 'Enter')],
      ['Split with an existing terminal', 'Drag', 'Drag it from the sidebar onto a pane edge'],
      ['Move a pane', 'Drag its title', 'Onto the edge of another pane, or onto its middle to swap the two'],
      ['Resize in steps', `${k('Shift')} + drag`, 'A divider snaps to 25, 33, 50, 67 or 75%'],
      ['Show all terminals at once', 'Grid button', 'At the top of the sidebar'],
    ]],
    ['Window and sizes', [
      ['Werkbank to the front from anywhere', k('Win', 'Ctrl', 'W'), 'Again: minimize'],
      ['Full screen', k('F11')],
      ['Show / hide the sidebar', k('Ctrl', 'Shift', 'B')],
      ['Terminal font size', `${k('Ctrl', '=')} / ${k('-')} / ${k('0')}`],
      ['Interface size', `${k('Ctrl', 'Shift', '=')} / ${k('-')} / ${k('0')}`, 'Everything except the terminals'],
      ['Undo the last change', k('Ctrl', 'Z'), 'Outside a terminal'],
    ]],
    ['Sidebar', [
      ['Select terminals', `${k('Ctrl')} / ${k('Shift')} + click`, 'Like Explorer: Ctrl toggles, Shift selects a range, Ctrl+Shift adds a range, Ctrl+A selects all'],
      ['With a selection', `${k('Delete')} · ${k('Esc')}`, 'The bar shows them side by side or stops them; Delete stops them (Ctrl+Z undoes), Esc clears'],
      ['Reorder groups and terminals', 'Drag', 'Up or down in the sidebar'],
      ['Bring a terminal to the front when it is done', 'Right-click', 'On the terminal in the sidebar'],
      ['Profile and folder of a group', 'Right-click', 'On the group, or Settings > Groups'],
    ]],
  ];
  const uiCard = (/** @type {[string, ReturnType<typeof uiTheme>]} */ [n, u]) => `<button class="card${n === (L.uiTheme ?? 'Graphite') ? ' on' : ''}" data-ui="${esc(n)}"
      style="background:${u.side};color:${u.fg}"><div class="cname">${esc(n)}</div>
      <div class="cansi">${[u.bg, u.fg, u.mut, u.acc].map((c) => `<i style="background:${c}"></i>`).join('')}</div></button>`;
  const field = (/** @type {string} */ l, /** @type {string} */ ctl) => `<label class="pf-field"><span>${l}</span>${ctl}</label>`;
  const browse = `<button class="btn" data-browse title="Choose a folder">${icon('folder')}</button>`;
  const inUse = (/** @type {string} */ name) => allSessions().filter((s) => s.profile === name).length;
  // one line per profile (what it runs, in a code font); click it to edit just that one
  const profileRow = (/** @type {Profile} */ p, /** @type {number} */ i) => {
    const n = inUse(p.name), locked = n || profiles.length < 2, dflt = p === defaultProfile(), open = openProfile === p.name;
    const runs = [p.command?.[0]?.split(/[\\/]/).pop(), joinArgs(p.command?.slice(1) ?? [])].filter(Boolean).join(' ');
    return `<div class="pf${open ? ' open' : ''}" data-i="${i}">
      <button class="pf-row" data-pf-open>${progIcon(p.name, 18)}<b>${esc(p.name)}</b>${dflt ? '<span class="tag">Default</span>' : ''}
        <code>${esc(runs)}${p.cwd ? ` · ${esc(p.cwd)}` : ''}</code>${icon('chevron', 14)}</button>
      ${open ? `<div class="pf-edit">
        ${field('Name', `<input data-pf="name" value="${esc(p.name)}" spellcheck="false">`)}
        ${field('Program', `<input data-pf="program" value="${esc(p.command?.[0] ?? '')}" spellcheck="false">`)}
        ${field('Options', `<input data-pf="options" value="${esc(joinArgs(p.command?.slice(1) ?? []))}" placeholder="none" spellcheck="false">`)}
        ${field('Start folder', `<input data-pf="cwd" value="${esc(p.cwd ?? '')}" placeholder="Werkbank's own folder" spellcheck="false">${browse}`)}
        <div class="pf-acts"><button class="btn${dflt ? ' on' : ''}" data-pf-default${dflt ? ' disabled' : ''} title="${dflt ? 'This is the default profile' : 'Make default: the + buttons and groups without their own profile use it'}">${icon('star')}</button>
          <button class="btn" data-pf-del${locked ? ' disabled' : ''} title="${n ? `Used by ${n} terminal${n > 1 ? 's' : ''}: remove those first` : locked ? 'The last profile stays' : 'Delete this profile'}">${icon('trash')}</button></div>
      </div>` : ''}</div>`;
  };
  const groupRow = (/** @type {Group} */ g) => `<div class="gf" id="group-${g.id}" data-g="${g.id}"><b title="${esc(groupPath(L.groups, g))}">${esc(groupPath(L.groups, g))}</b>
    <select data-gf="profile" aria-label="Profile of ${esc(g.name)}"><option value="">Default (${esc(defaultProfile().name)})</option>${profiles.map((p) => `<option${p.name === g.profile ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select>
    <input data-gf="cwd" aria-label="Folder of ${esc(g.name)}" value="${esc(g.cwd ?? '')}" placeholder="${esc(groupProfile(g).cwd ?? "Werkbank's own folder")} (the profile's folder)" spellcheck="false">${browse}</div>`;
  // a block of a page: an optional title and hint above its rows; the find box hides a block without a match
  const block = (/** @type {string} */ title, /** @type {string} */ body, /** @type {string} */ hint = '') =>
    `<div class="sp-block">${title ? `<h3>${title}</h3>` : ''}${hint ? `<p class="hint">${hint}</p>` : ''}${body}</div>`;
  const panel = (/** @type {string[]} */ ...rows) => `<div class="panel">${rows.join('')}</div>`;
  /** @type {Record<string, string>} */
  const content = {
    general: block('Startup', panel(
      row('When Werkbank starts', L.startup === 'all' ? 'Every terminal starts in the background, one after another; Claude continues its conversation. Asleep ones stay asleep'
        : 'The terminals in the window start; the others when you open them', seg(STARTUPS, 'startup', L.startup ?? 'shown'))))
      + block('Sidebar and Active section', panel(
        row('Sidebar', 'Ctrl+Shift+B or the button next to New group shows and hides it; auto-hide slides it in at the left edge', seg(SIDE_MODES, 'side', L.sideMode ?? 'open')),
        row('Active section', 'Who waits for you, who is working, what you used last. Drag its title to move it and its edge to resize it', seg(ACTIVE_PLACES, 'active-place', L.activePlace ?? 'bottom')),
        row('How many in Active', 'The ones waiting for you come first, so a short list still shows them', seg(ACTIVE_COUNTS, 'active-max', L.activeMax ?? ACTIVE_MAX)))),
    appearance: block('App theme', `<div class="cards">${Object.entries(UI_THEMES).map(uiCard).join('')}</div>${panel(
      row('Accent color', 'Buttons, focus and highlights',
        `<button class="btn" data-reset-accent${L.accent ? '' : ' disabled'} title="Back to the theme's accent color">${icon('undo')}</button>
         <input type="color" data-k="accent" value="${L.accent || uiTheme().acc}" aria-label="Accent color">`),
      row('Interface size', 'Sidebar, title bar, menus and settings; the terminals keep their own size. Ctrl+Shift+= / - / 0',
        seg(ZOOMS.map((z) => [z, `${z}%`]), 'zoom', L.uiZoom ?? 100)))}`)
      + block('Terminal colors', [['dark', 'Dark'], ['medium', 'Medium'], ['light', 'Light']].map(([tone, title]) => `<div class="sp-sub"><h4>${title}</h4>
        <div class="cards">${Object.entries(THEMES).filter(([, t]) => t.tone === tone).map(card).join('')}</div></div>`).join(''), 'Hover a theme to see a terminal in it'),
    terminal: block('Font', `<div class="fonts">${FONTS.map((f) => `<button class="font${f === L.fontFamily ? ' on' : ''}" data-font="${esc(f)}">
      <span class="fsample" style="font-family:'${esc(f)}'">ls -la =&gt; 0O il1 {}</span><span class="fname">${esc(f)}</span></button>`).join('')}</div>${panel(
      row('Font size', 'The number shows the size the terminals get. Ctrl+= / - / 0', `<input type="range" data-k="fontSize" min="9" max="28" value="${L.fontSize}" aria-label="Font size"><b class="val fsize" style="font-family:'${esc(L.fontFamily)}';--fs:${L.fontSize}px">${L.fontSize}</b>`),
      row('Cursor', '', seg(CURSORS, 'cursor', L.cursorStyle)),
      row('Blinking cursor', '', `<input type="checkbox" class="switch" data-k="cursorBlink" aria-label="Blinking cursor"${L.cursorBlink ? ' checked' : ''}>`))}`)
      + block('Mouse and links', panel(
        row('Copy on select', 'Selecting text with the mouse copies it. Claude Code has its own (/config > Copy on select): turn that off if you only want this one', `<input type="checkbox" class="switch" data-k="copySelect" aria-label="Copy on select"${L.copySelect ? ' checked' : ''}>`),
        row('Open file links with', `Ctrl+click on file:line opens it at that line. Empty: VS Code or Notepad++ when installed, else Notepad. <code>{file}</code>, <code>{line}</code> and <code>{col}</code> are filled in`,
          `<input data-k="editor" value="${esc(L.editor ?? '')}" placeholder="automatic" spellcheck="false" aria-label="Open file links with">`))),
    profiles: block('', `<div class="panel">${profiles.map(profileRow).join('')}
      <div class="pf-foot"><button class="btn" data-pf-add title="Add a profile">${icon('plus')}</button>
        <small>Changes apply to new terminals and restarts; Ctrl+Z undoes them. Resume, warm start and icon: <button class="link" data-pf-json>profiles.json</button></small></div></div>`),
    groups: block('', panel(groupTree(L.groups).map(({ g }) => groupRow(g)).join('')), 'A terminal keeps its own folder, so Claude finds its conversation again'),
    notifications: block('When a terminal is done', panel(
      row('Sound', 'When Werkbank is not in front and a terminal rings its bell, or Claude finishes',
        `<button class="btn" data-test-attn title="Try it">${icon('play')}</button><input type="checkbox" class="switch" data-k="notifySound" aria-label="Sound"${L.notifySound ? ' checked' : ''}>`),
      row('Volume', 'Release the slider to hear it',
        `<input type="range" data-k="notifyVolume" min="0" max="100" step="5" value="${L.notifyVolume ?? 50}" aria-label="Volume"><b class="val">${L.notifyVolume ?? 50}</b>`),
      row('Windows notification', 'When you are in another program: names the terminal, and clicking it opens that terminal',
        `<input type="checkbox" class="switch" data-k="notifyToast" aria-label="Windows notification"${L.notifyToast !== false ? ' checked' : ''}>`),
      row('Flash', 'The terminal blinks in the sidebar, Werkbank flashes in the taskbar and its button counts the terminals waiting for you',
        `<input type="checkbox" class="switch" data-k="notifyFlash" aria-label="Flash"${L.notifyFlash !== false ? ' checked' : ''}>`)))
      + block('When you are away', panel(
        row('Command', 'A program with its arguments, started without a shell. Empty: off',
          `<input data-k="awayCommand" value="${esc(L.awayCommand ?? '')}" placeholder="off" spellcheck="false" aria-label="Command when you are away">`),
        row('Minutes away', 'How long the terminal waits unseen and the PC is left alone before the command runs',
          `<input type="range" data-k="awayAfter" min="1" max="60" step="1" value="${L.awayAfter ?? AWAY_AFTER}" aria-label="Minutes away"><b class="val">${L.awayAfter ?? AWAY_AFTER}</b>`)),
      'Runs once when a Claude terminal has finished, you have not looked at it (it blinks amber, so Flash must be on) and the PC had no keyboard or mouse input for the minutes below. '
        + 'It gets <code>WERKBANK_AWAY_TERMINAL</code>, <code>_GROUP</code>, <code>_ID</code> and <code>_MINUTES</code> in its environment. Those names come from the programs in the terminals, '
        + 'so a script must never put them into a command line (<code>cmd /c</code>, <code>Invoke-Expression</code>)'),
    memory: block('', panel(
      row('In use', 'Werkbank with every program in its terminals (Task Manager lists those separately)', `<b class="val">${bytes(memNow.total)} of ${bytes(memNow.ram)}</b>`),
      row('Sleep when waiting', 'A Claude terminal out of view that has waited for you this long stops, to free its memory; showing it continues the conversation. Text typed but not sent, a command still running in it, or Keep awake (right-click) keep it awake',
        seg(SLEEPS, 'sleep', L.sleepAfter ?? SLEEP_AFTER)),
      row('Budget', `Share of the computer's memory (${bytes(budgetBytes())}). Above it, the terminals that waited longest sleep first, each after at least ${MIN_WAIT / 60000} minutes of waiting`,
        seg(BUDGETS, 'budget', L.memBudget ?? BUDGET))))
      + block('Per terminal', `<div class="panel" id="mem-list">${memoryList()}</div>`),
    keys: KEYS.map(([title, rows]) => block(title, panel(...rows.map(([what, keys, hint]) => row(what, hint ?? '', keys))))).join(''),
    about: block('', `<div class="panel">
      <div class="about-head"><span class="logo big">W</span>
        <div><b>Werkbank</b> <span class="mut">${esc(APP.version)}</span>
          <small>Terminal workspace for Windows · MIT License · © 2026 dlabsnl</small></div></div>
      ${row('Updates', updateHint(), `<input type="checkbox" class="switch" data-k="autoUpdate" aria-label="Updates"${L.autoUpdate !== false ? ' checked' : ''}>`)}
      ${row('Log', 'Errors, terminals that stopped, and werkbank commands', '<button class="link" data-open-log>werkbank.log</button>')}
      ${row('WebView2 runtime', 'Microsoft Edge WebView2', esc(APP.webview))}
      ${APP.components.map((c) => row(esc(c.name), esc(c.license), esc(c.version))).join('')}</div>`),
  };
  navEl.innerHTML = PAGES.map(([id, title, ic]) => `<button data-nav="${id}" title="${title}">${icon(ic)}<span>${title}</span></button>`).join('');
  bodyEl.innerHTML = PAGES.map(([id, title, , intro]) => `<section class="sp-page" id="${id}-section" data-page="${id}">
    <header class="sp-ptitle"><h2>${title}</h2><p>${intro}</p></header>${content[id]}</section>`).join('')
    + '<p class="sp-none" hidden></p>';
  showSettingsPage();
}

// Shows the page picked in the menu; with text in the find box instead every row on any page that matches it, under
// its page's title. A match on a page or block title shows all of it.
function showSettingsPage() {
  const q = findEl.value.trim().toLocaleLowerCase(), has = (/** @type {Element | null | undefined} */ h) => !!h?.textContent?.toLocaleLowerCase().includes(q);
  pageEl.classList.toggle('searching', !!q);
  for (const b of navEl.querySelectorAll('button')) {
    if (b.dataset.nav === settingsPage && !q) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  }
  let hits = 0;
  for (const p of bodyEl.querySelectorAll('.sp-page')) {
    if (!(p instanceof HTMLElement)) continue;
    for (const it of p.querySelectorAll(FIND_ITEMS)) {
      const show = !q || has(p.querySelector('h2')) || has(it.closest('.sp-block')?.querySelector('h3')) || has(it.closest('.sp-sub')?.querySelector('h4')) || findText(it).includes(q);
      it.classList.toggle('miss', !show);
    }
    for (const c of p.querySelectorAll('.sp-sub, .sp-block')) c.classList.toggle('miss', !!q && !c.querySelector(`:is(${FIND_ITEMS}):not(.miss)`));
    const n = p.querySelectorAll(`:is(${FIND_ITEMS}):not(.miss)`).length;
    p.hidden = q ? !n : p.dataset.page !== settingsPage;
    hits += n;
  }
  const none = /** @type {HTMLElement} */ (bodyEl.querySelector('.sp-none'));
  none.hidden = !q || hits > 0;
  none.textContent = `No setting matches “${findEl.value.trim()}”. Try another word, or Esc to clear it.`;
}
/** Empties the find box; true when there was something in it. */
function clearFind() {
  if (!findEl.value) return false;
  findEl.value = '';
  showSettingsPage();
  return true;
}
findEl.addEventListener('input', () => { bodyEl.scrollTop = 0; showSettingsPage(); });

// Version info for Settings > About: the app's own, the WebView2 runtime, and the bundled components.
/** @type {{ version: string, webview: string, components: { name: string, license: string, version: string }[] }} */
const APP = { version: '', webview: navigator.userAgent.match(/Edg\/([\d.]+)/)?.[1] ?? 'unknown', components: [] };
window.__TAURI__.app.getVersion().then((v) => { APP.version = `v${v}`; }).catch(() => {});
// Updates (update.rs): at the start and every 6 hours (main.js) a newer release is looked for and put in place of the
// exe for the next start; `ready` is the version waiting there
/** @type {{ ready: string | null, error: string, checked: number }} */
const UPDATE = { ready: null, error: '', checked: 0 };
/** @returns {Promise<void>} */
async function checkUpdate() {
  if (await invoke('selftest_exe')) return; // the throwaway selftest never replaces its exe
  if (L.autoUpdate !== false) {
    try {
      UPDATE.ready = await invoke('update_check');
      UPDATE.error = '';
    } catch (e) {
      UPDATE.error = String(e);
    }
    UPDATE.checked = Date.now();
  }
  if (!pageEl.hidden && settingsPage === 'about') changed();
}
/** @returns {string} the hint of the Updates row: what it does, and how the last check went */
function updateHint() {
  if (L.autoUpdate === false) return 'Off. New versions are on <code>github.com/dlabsnl/werkbank/releases</code>';
  const state = UPDATE.ready ? `<b>v${esc(UPDATE.ready)} is ready</b>: it starts the next time you open Werkbank`
    : UPDATE.error ? `Could not check: ${esc(UPDATE.error)}`
      : UPDATE.checked ? `Up to date, checked at ${new Date(UPDATE.checked).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
        : 'Not checked yet';
  return `Looks on GitHub at the start and every 6 hours. A new version, checked by its signature, takes the place of this one and starts the next time you open Werkbank; it never restarts by itself. ${state}`;
}
fetch('vendor/about.json').then((r) => r.json()).then((c) => { APP.components = c; }).catch(() => {});
/** @param {string} [section] a page (`#memory-section`) or something on one (`#group-<id>`), shown and flashed */
async function openSettings(section) {
  await syncProfiles();
  findEl.value = '';
  renderSettings();
  pageEl.hidden = false;
  const el = section ? pageEl.querySelector(section) : null, page = el?.closest('.sp-page');
  if (page instanceof HTMLElement && page.dataset.page) settingsPage = page.dataset.page;
  showSettingsPage();
  bodyEl.scrollTop = 0;
  if (el && el !== page) { el.scrollIntoView({ block: 'center' }); el.classList.add('flash'); }
  findEl.focus({ preventScroll: true });
}

// Options of a profile as one line of text, and back; arguments with spaces are quoted.
const joinArgs = (/** @type {string[]} */ a) => a.map((x) => (!x || /\s/.test(x) ? `"${x}"` : x)).join(' ');
const splitArgs = (/** @type {string} */ t) => [...t.matchAll(/"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2]);
/** @type {string | null} */
let openProfile = null; // the profile opened for editing in Settings (by name)
// Saves profiles.json; warm sessions started with the old settings are replaced.
async function saveProfiles() {
  await invoke('save_profiles', { profiles }).catch(console.error);
  await profilesChanged();
}
// profiles.json may have been edited by hand or by a program in a terminal: read again when Werkbank gets the focus,
// when Settings opens and before `werkbank open`, so a new profile works without a restart.
async function syncProfiles() {
  const before = JSON.stringify(profiles), disk = (await invoke('load').catch(() => null))?.profiles;
  if (!disk || JSON.stringify(disk) === before || JSON.stringify(profiles) !== before) return;
  profiles = disk;
  log('profiles.json changed on disk:', profiles.map((p) => p.name).join(', '));
  await profilesChanged();
}
addEventListener('focus', () => syncProfiles());
async function profilesChanged() {
  for (const [k, s] of Object.entries(spares)) { drop(s.id); delete spares[k]; }
  setTimeout(() => profiles.forEach(prestart), 1500);
  for (const k of Object.keys(programIcons)) { URL.revokeObjectURL(programIcons[k]); delete programIcons[k]; }
  await loadProgramIcons();
  renderView();
  changed();
}
/**
 * @param {Profile} p
 * @param {string} field
 * @param {string} v
 */
function editProfile(p, field, v) {
  v = v.trim();
  // an empty or taken name, or no program: refused, the field shows the old value again
  if ((field === 'name' && (!v || profiles.some((x) => x !== p && x.name === v))) || (field === 'program' && !v)) return changed();
  checkpoint(`${field === 'default' ? 'default profile' : field === 'cwd' ? 'start folder' : field} of ${p.name}`);
  if (field === 'default') { for (const x of profiles) delete x.default; p.default = true; }
  else if (field === 'name') {
    for (const s of allSessions()) if (s.profile === p.name) s.profile = v;
    for (const g of L.groups) if (g.profile === p.name) g.profile = v;
    if (openProfile === p.name) openProfile = v;
    p.name = v;
  } else if (field === 'program') p.command = [v, ...(p.command?.slice(1) ?? [])];
  else if (field === 'options') p.command = [p.command?.[0] ?? '', ...splitArgs(v)];
  else if (v) p.cwd = v;
  else delete p.cwd;
  saveProfiles();
}
pageEl.addEventListener('change', (e) => {
  const t = /** @type {HTMLInputElement | HTMLSelectElement} */ (e.target), { pf, gf } = t.dataset;
  if (t.dataset.k === 'notifyVolume') chime(); // preview the alert at the new volume once the slider is released
  if (pf) editProfile(profiles[Number(/** @type {HTMLElement} */ (t.closest('.pf')).dataset.i)], pf, t.value);
  if (gf) {
    const g = L.groups.find((x) => x.id === /** @type {HTMLElement} */ (t.closest('.gf')).dataset.g);
    if (!g) return; // removed while the page was open
    checkpoint(`${gf === 'cwd' ? 'folder' : 'profile'} of ${g.name}`);
    g[/** @type {'profile' | 'cwd'} */ (gf)] = t.value.trim() || undefined;
    renderView();
    changed();
  }
});
pageEl.addEventListener('click', async (e) => {
  const b = /** @type {Element} */ (e.target).closest('[data-pf-add], [data-pf-del], [data-pf-open], [data-pf-default], [data-browse], [data-pf-json], [data-open-log]');
  if (!(b instanceof HTMLElement)) return;
  if ('openLog' in b.dataset) return invoke('open_log').catch(console.error);
  const p = profiles[Number(/** @type {HTMLElement | null} */ (b.closest('.pf'))?.dataset.i)];
  if ('pfJson' in b.dataset) return invoke('open_profiles').catch(console.error);
  if ('pfOpen' in b.dataset) { openProfile = openProfile === p.name ? null : p.name; return changed(); }
  if ('pfDefault' in b.dataset) return editProfile(p, 'default', '');
  if ('browse' in b.dataset) {
    const inp = /** @type {HTMLInputElement} */ (b.previousElementSibling), dir = await window.__TAURI__.dialog.open({ directory: true }).catch(() => null);
    if (dir) { inp.value = dir; inp.dispatchEvent(new Event('change', { bubbles: true })); }
    return;
  }
  if ('pfAdd' in b.dataset) {
    let name = 'New profile', i = 2;
    while (profiles.some((p) => p.name === name)) name = `New profile ${i++}`;
    checkpoint('add profile');
    profiles.push({ name, command: ['cmd.exe'] });
    openProfile = name;
  } else {
    checkpoint(`delete profile ${p.name}`); // Ctrl+Z brings it back
    profiles.splice(profiles.indexOf(p), 1);
    for (const g of L.groups) if (g.profile === p.name) delete g.profile;
  }
  saveProfiles();
});
function closeSettings() { pageEl.hidden = true; if (L.active) rt.get(L.active)?.term.focus(); }
// A click next to the panel (a terminal, the sidebar) closes it, like Esc. Its own menus and the buttons that open it
// do not, nor the title bar (moving the window).
document.addEventListener('mousedown', (e) => {
  if (pageEl.hidden || !(e.target instanceof Element) || e.target.closest('#settings-page, #menu, #titlebar, #settings, #shortcuts, #about, #memory')) return;
  closeSettings();
}, true);
$('#settings').onclick = () => (pageEl.hidden ? openSettings() : closeSettings());
$('#shortcuts').onclick = () => openSettings('#keys-section');
$('#about').onclick = () => openSettings('#about-section');
$('#memory').onclick = () => openSettings('#memory-section');
pageEl.addEventListener('click', (e) => {
  const b = /** @type {Element} */ (e.target).closest('button');
  if (!b) return;
  if (b.dataset.nav) { settingsPage = b.dataset.nav; findEl.value = ''; showSettingsPage(); bodyEl.scrollTop = 0; return; }
  if (b.dataset.theme) L.theme = b.dataset.theme;
  else if (b.dataset.ui) { L.uiTheme = b.dataset.ui; L.accent = null; }
  else if (b.dataset.zoom) return setZoom(Number(b.dataset.zoom));
  else if (b.dataset.side) return setSideMode(/** @type {Layout['sideMode']} */ (b.dataset.side));
  else if (b.dataset.activeMax) { L.activeMax = Number(b.dataset.activeMax); renderActive(); }
  else if (b.dataset.activePlace) { L.activePlace = /** @type {Layout['activePlace']} */ (b.dataset.activePlace); renderActive(); }
  else if (b.dataset.startup) L.startup = /** @type {Layout['startup']} */ (b.dataset.startup);
  else if (b.dataset.sleep) L.sleepAfter = Number(b.dataset.sleep);
  else if (b.dataset.budget) L.memBudget = Number(b.dataset.budget);
  else if (b.dataset.sleepNow) {
    const f = findSession(b.dataset.sleepNow);
    if (f && canSleep(f.s)) sleep(f.s, 'by hand');
    return showMemory();
  }
  else if ('testAttn' in b.dataset) return attention(null, true);
  else if (b.dataset.cursor) L.cursorStyle = /** @type {Layout['cursorStyle']} */ (b.dataset.cursor);
  else if (b.dataset.font) L.fontFamily = b.dataset.font;
  else if ('resetAccent' in b.dataset) L.accent = null;
  else if ('close' in b.dataset) return closeSettings();
  else return;
  changed();
});
pageEl.addEventListener('input', (e) => {
  const t = e.target, k = t instanceof HTMLInputElement && t.dataset.k;
  if (!k) return;
  const v = t.type === 'checkbox' ? t.checked : t.type === 'range' ? Number(t.value) : t.value;
  Object.assign(L, { [k]: v });
  applySettings();
  save();
  if (k === 'autoUpdate') checkUpdate().catch(console.error); // turned on: look now
  if (t.type === 'range') /** @type {HTMLElement} */ (t.nextElementSibling).textContent = String(v);
  if (k === 'fontSize') /** @type {HTMLElement} */ (t.nextElementSibling).style.setProperty('--fs', `${v}px`);
  if (k === 'accent') /** @type {HTMLButtonElement} */ (pageEl.querySelector('[data-reset-accent]')).disabled = false;
});
