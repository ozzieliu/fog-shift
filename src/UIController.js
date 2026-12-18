/**
 * UIController.js
 * The HTML HUD: currency pills, lens badge, fog meter, compass, the tabbed
 * drawer (upgrades + Logbook), notices, townsfolk lines and the offline card.
 * All dynamic text is set with textContent; markup is only built from our own
 * static config.
 */
import { UPGRADES, VESSELS, LENS_TIERS, TOWNSFOLK, TOWNSFOLK_BIO, BIO_AT, UI, BUILD, PARCEL_LETTERS, WEATHER } from './config.js';
import { portrait } from './Portraits.js';

const $ = (id) => document.getElementById(id);
const fmt = (n) => (n >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : n >= 1e4 ? (n / 1e3).toFixed(1) + 'k' : String(Math.floor(n)));

// Craft silhouettes for the Journal of Vessels column heads (40x24, ink fill)
const CRAFT_SVG = {
  raft: '<rect x="4" y="15" width="32" height="3.2" rx="1.4"/><rect x="5" y="18.4" width="30" height="3" rx="1.4"/><rect x="22" y="3" width="1.4" height="12"/><circle cx="14" cy="10" r="2"/><rect x="12.6" y="11.5" width="3" height="4"/>',
  canoe: '<path d="M2 16 Q20 24 38 15 Q36 18 30 19 L10 19 Q5 18.5 2 16Z"/><circle cx="17" cy="11" r="2"/><rect x="15.7" y="12.5" width="2.8" height="4"/><path d="M19 9 L25 21 L26 20.5 L20 8.5Z"/>',
  dory: '<path d="M1 12 L39 12 L33 19 L8 19Z"/><circle cx="14" cy="7.5" r="1.9"/><rect x="12.7" y="9" width="2.7" height="3.2"/><circle cx="25" cy="7.5" r="1.9"/><rect x="23.7" y="9" width="2.7" height="3.2"/><rect x="6" y="11" width="30" height="1" transform="rotate(10 20 11)"/>',
  punt: '<path d="M3 14 L37 14 L34 20 L6 20Z"/><circle cx="15" cy="9" r="2"/><rect x="13.7" y="10.5" width="2.8" height="3.6"/><circle cx="24" cy="9.5" r="1.8"/><rect x="22.8" y="11" width="2.6" height="3.2"/><rect x="4" y="12.4" width="34" height="1.1" transform="rotate(-8 20 13)"/>',
  spritpunt: '<path d="M4 17 L36 17 L33 21.5 L7 21.5Z"/><rect x="24" y="3" width="1.3" height="14"/><path d="M23.4 15.5 L23.4 6 L10 1.5 L12.5 15.5Z"/><circle cx="29" cy="13" r="1.7"/><rect x="27.8" y="14.2" width="2.5" height="2.8"/>',
  gig: '<path d="M0.5 15 L39.5 15 L35 19 L4 19Z"/><circle cx="8" cy="10.5" r="1.7"/><rect x="6.9" y="11.8" width="2.3" height="3.2"/><circle cx="15" cy="11" r="1.6"/><circle cx="21" cy="11" r="1.6"/><circle cx="27" cy="11" r="1.6"/><circle cx="33" cy="11" r="1.6"/><rect x="13.8" y="12.3" width="20.5" height="2.7"/>',
  skiff: '<path d="M4 17 L37 17 L33 21 L8 21Z"/><rect x="21" y="2" width="1.3" height="15"/><path d="M20.6 3 L20.6 16 L9 16Z"/>',
  sailboat: '<path d="M3 17 L38 17 L34 21.5 L7 21.5Z"/><rect x="24" y="2" width="1.3" height="15"/><rect x="13" y="4" width="1.3" height="13"/><path d="M23.6 3 L23.6 16 L15 16Z"/><path d="M12.6 5 L12.6 16 L5 16Z"/>',
  schooner: '<path d="M2 17 L36 17 L39 15 L34 22 L6 22Z"/><rect x="15" y="1" width="1.2" height="16"/><rect x="25" y="2" width="1.2" height="15"/><path d="M14.7 2 L14.7 16 L6 16Z"/><path d="M24.7 3 L24.7 16 L17 16Z"/><path d="M26 4 L36 16 L26 16Z"/>',
  handliner: '<path d="M3 16 L37 16 L33 21 L7 21Z"/><rect x="22" y="4" width="1.2" height="12"/><circle cx="13" cy="11" r="1.9"/><rect x="11.8" y="12.6" width="2.6" height="3.4"/><path d="M8 17 L4 23" stroke="currentColor" stroke-width="0.7" fill="none"/>',
  lobster: '<path d="M2 13 L38 13 L32 19 L9 19Z"/><circle cx="20" cy="8.5" r="1.9"/><rect x="18.7" y="10" width="2.7" height="3.2"/><rect x="27" y="9.5" width="6" height="3.5"/><rect x="2" y="19" width="2.2" height="4" rx="1"/>',
  diver: '<path d="M3 15 L37 15 L34 20 L6 20Z"/><rect x="17" y="9.5" width="6" height="5.5"/><circle cx="12" cy="10" r="1.8"/><circle cx="28" cy="10" r="1.8"/><circle cx="34" cy="22.5" r="1.6"/>',
  oyster: '<rect x="4" y="15" width="32" height="5"/><circle cx="22" cy="10" r="1.9"/><rect x="20.7" y="11.5" width="2.7" height="3.5"/><path d="M24 12 L37 4" stroke="currentColor" stroke-width="1" fill="none"/>',
  packet: '<path d="M2 16 L38 16 L35 22 L5 22Z"/><rect x="12" y="11" width="16" height="5"/><rect x="18" y="4" width="3.4" height="7.5"/><rect x="31" y="3" width="1" height="13"/><rect x="7" y="6" width="1" height="10"/><circle cx="20" cy="2.6" r="1.6" opacity=".5"/>',
};
for (const k in CRAFT_SVG) CRAFT_SVG[k] = `<svg viewBox="0 0 40 24" aria-hidden="true">${CRAFT_SVG[k]}</svg>`;

export class UIController {
  constructor(state, handlers) {
    this.s = state;
    this.h = handlers; // { buy(id), windClock(), toggleMute(), tabOpened(tab) }
    this.tab = null;
    this.talkQueue = [];
    this.talkT = 0;
    this.noticeT = 0;
    this.dirty = true;
    this.refreshT = 0;
    this.logSeenCount = 0;

    $('mute').addEventListener('click', () => this.h.toggleMute());
    $('lens-pill').addEventListener('click', () => this.h.switchLens?.());
    $('clock-btn').addEventListener('click', () => this.h.windClock());
    for (const b of document.querySelectorAll('#tabs button')) {
      b.addEventListener('click', () => this.openTab(this.tab === b.dataset.tab ? null : b.dataset.tab));
    }
    $('panel').addEventListener('click', (e) => {
      const btn = e.target.closest('button.buy');
      if (btn && !btn.disabled) this.h.buy(btn.dataset.id);
      const tf = e.target.closest('[data-tf]');
      if (tf) { this.tfOpen = this.tfOpen === tf.dataset.tf ? null : tf.dataset.tf; this.dirty = true; return; }
      const craft = e.target.closest('[data-craft]');
      if (craft) { this.lgOpen = this.lgOpen === craft.dataset.craft ? null : craft.dataset.craft; this.dirty = true; return; }
      const said = e.target.closest('[data-say]');
      if (said) {
        const [r, i] = said.dataset.say.split(':').map(Number);
        const l = this.s.journal[r]?.r[i]?.l;
        if (l) this.say(l);
      }
    });
    $('talk').addEventListener('click', (e) => { e.stopPropagation(); this.hideTalk(); });
    state.on((type) => { if (type !== 'log' || this.tab === 'log') this.dirty = true; if (type === 'log' || type === 'discover') this.markBadge('log'); });
  }

  // ----- drawer ---------------------------------------------------------------
  openTab(tab) {
    this.tab = tab;
    document.body.classList.toggle('drawer-open', !!tab);
    for (const b of document.querySelectorAll('#tabs button')) {
      const on = b.dataset.tab === tab;
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      if (on) b.querySelector('.badge').classList.remove('on');
    }
    this.dirty = true;
    this.renderPanel();
    if (tab) $('panel').scrollTop = 0;
    this.h.tabOpened?.(tab);
  }

  markBadge(tab) {
    if (this.tab === tab) return;
    document.querySelector(`#tabs button[data-tab=${tab}] .badge`)?.classList.add('on');
  }

  renderPanel() {
    const p = $('panel');
    if (!this.tab) return;
    if (this.tab === 'log') { p.innerHTML = this.logHTML(); return; }
    const ups = UPGRADES.filter((u) => u.tab === this.tab && this.s.isVisible(u.id));
    const heads = {
      light: '<h3>The light</h3><p class="sub">Paid in coin. A boat pays by her size and cargo, more if the lamp is on her the whole way in, and more again for a quick passage.</p>',
      town: '<h3>The town</h3><p class="sub">Berths bring more boats. Buildings pay their way, and want curiosities as well as coin: the strange things you have entered in red.</p>',
      lens: '<h3>The lens</h3><p class="sub">Each glass shows what the last one cannot. Grinding wants coin, and curiosities: the strange things you have entered in red.</p>',
    };
    let html = heads[this.tab] || '';
    if (!ups.length) html += '<p class="sub">Nothing here yet. Keep the lamp on the water.</p>';
    for (const u of ups) {
      const l = this.s.levels[u.id];
      const cost = this.s.nextCost(u.id);
      const max = !cost;
      const can = !max && this.s.canAfford(u.id);
      const pips = u.max <= 12 ? `${'●'.repeat(l)}${'○'.repeat(u.max - l)}` : `Level ${l}`;
      html += `<div class="up${max ? ' maxed' : ''}">
        <div><div class="t">${u.title(l)}</div><div class="d">${u.desc(l)}</div><div class="lv">${pips}</div></div>
        <button class="buy ${max ? '' : 'brass'}" data-id="${u.id}" ${can ? '' : 'disabled'}>
          ${max ? 'Done' : `${cost.coins ? `<span class="c"><i class="coin-ico"></i>${fmt(cost.coins)}</span>` : ''}${cost.curios ? `<span class="c"><i class="curio-ico"></i>${cost.curios}</span>` : ''}`}
        </button></div>`;
    }
    if (this.tab === 'lens' && this.s.levels.lens >= 2) html += '<p class="sub">Aurora glass is spoken of. Not this season.</p>';
    p.innerHTML = html;
  }

  logHTML() {
    const s = this.s;
    const esc = (t) => escapeHTML(String(t).replace(/'/g, '’'));
    // Columns: only ordinary craft that have been entered, in registry order
    const cols = Object.entries(VESSELS).filter(([id, v]) => (v.kind === 'ordinary' || v.kind === 'worker') && s.seen[id]);
    let html = '<div class="ledger">';
    html += '<div class="lg-title"><b>Journal of Vessels</b> which passed by or in the vicinity of the Light-Station at <span class="hand">Haar Head</span></div>';
    const rows = s.journal.slice(-12);
    if (!rows.length || !cols.length) html += '<p class="lg-empty">Nothing entered yet.</p>';
    else {
      const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
      const dateOf = (day) => new Date(1893, 10, day);
      const head = '<tr><th>Day</th>' + cols.map(([id, v]) => `<th class="craft${this.lgOpen === id ? ' open' : ''}" data-craft="${id}" title="${v.name}">${CRAFT_SVG[id] || ''}${v.plural || v.name}</th>`).join('')
        + '<th>Total</th><th>Wind &amp; weather</th><th>Remarks</th></tr>';
      let month = -1;
      let body = '';
      rows.forEach((w, ri) => {
        const d = dateOf(w.day);
        if (d.getMonth() !== month) {
          month = d.getMonth();
          body += `<tr class="lg-month"><td colspan="${cols.length + 4}">${MONTHS[month]}, ${d.getFullYear()}</td></tr>`;
        }
        let tot = 0;
        const cells = cols.map(([id]) => { const n = w.c[id] || 0; tot += n; return n ? `<td>${n}</td>` : '<td class="dim">..</td>'; }).join('');
        const rIdx = s.journal.length - rows.length + ri;
        const rem = w.r.map((x, i) => {
          const cls = (x.o ? 'odd' : '') + (x.l ? ' said' : '');
          return `<span class="${cls.trim()}"${x.l ? ` data-say="${rIdx}:${i}"` : ''}>${esc(x.t)}</span>`;
        }).join(' ');
        body += `<tr><td class="day">${d.getDate()}</td>${cells}<td class="tot">${tot || '<span class="dim">..</span>'}</td><td class="wx">${esc(w.wind)}. ${esc(w.wx.join(', then '))}</td><td class="rem">${rem}</td></tr>`;
      });
      html += `<div class="lg-wrap"><table>${head}${body}</table></div>`;
    }
    // Strange sightings have no column; they are named once, in red, under the table
    const odd = Object.entries(VESSELS).filter(([id, v]) => v.kind !== 'ordinary' && s.seen[id]);
    if (odd.length) html += '<div class="lg-odd">Also noted: ' + odd.map(([id, v]) => `<span data-craft="${id}">${v.name}</span>`).join(', ') + '</div>';
    // Tap a craft's figure (or a strange name) to read its entry
    const open = this.lgOpen && s.seen[this.lgOpen] ? VESSELS[this.lgOpen] : null;
    if (open) {
      const n = s.seen[this.lgOpen];
      html += `<div class="lg-entry">${CRAFT_SVG[this.lgOpen] || ''}<div><b>${open.name}</b><span>${open.kind === 'ordinary' || open.kind === 'worker' ? `${n} entered` : `seen ${n === 1 ? 'once' : n + ' times'}`}</span><p>${esc(open.entry.replace(/^[A-Z\u2019'’ ,]+\.\s*/, ''))}</p></div></div>`;
    }
    html += `<div class="lg-foot">One line for each watch, dusk to ten. Strange sightings in red.${cols.length ? ' Touch a craft to read its entry.' : ''}</div></div>`;
    html += this.townsfolkHTML();
    html += `<p class="sub" style="margin-top:14px;text-align:center">The Fog Shift, build ${BUILD.name} (${BUILD.stage} ${BUILD.number})</p>`;
    return html;
  }

  /** Townsfolk: a portrait for each one met. Touch one for what you know of them, their letters and what they said. */
  townsfolkHTML() {
    const s = this.s;
    const got = (l) => !!s.flags['letter_' + l.id];
    const q = (t) => escapeHTML('\u201C' + String(t).replace(/'/g, '\u2019') + '\u201D');
    const people = [];
    for (const who of ['maud', 'ezra', 'kit', 'hollis']) {
      const letters = PARCEL_LETTERS.filter((l) => l.who === who && got(l));
      const lt = new Set(letters.map((l) => l.text));
      const said = (s.heard[who] || []).filter((t) => !lt.has(t));
      if (!letters.length && !said.length) continue;
      people.push({ who, letters, said, known: this.bioKnown(who, letters.length + said.length) });
    }
    if (!people.length) return '';
    if (this.tfOpen && !people.some((p) => p.who === this.tfOpen)) this.tfOpen = null;
    let html = '<h3>Townsfolk</h3><p class="sub">Who has called at the light. Touch a portrait to read what you know of them.</p><div class="tf-row">';
    for (const p of people) {
      const t = TOWNSFOLK[p.who];
      html += `<button class="tf-face${this.tfOpen === p.who ? ' open' : ''}" data-tf="${p.who}">${portrait(p.who)}<b>${t.name.split(' ')[0]}</b></button>`;
    }
    html += '</div>';
    const p = people.find((x) => x.who === this.tfOpen);
    if (p) {
      const t = TOWNSFOLK[p.who];
      const bio = TOWNSFOLK_BIO[p.who] || [];
      const total = PARCEL_LETTERS.filter((l) => l.who === p.who).length;
      html += `<div class="tf-card"><div class="tf-head">${portrait(p.who)}<div><div class="tf-name">${t.name}</div><div class="tf-role">${t.role}</div></div></div>`;
      html += '<div class="tf-bio">' + bio.slice(0, p.known).map((b) => `<p>${escapeHTML(b.replace(/'/g, '\u2019'))}</p>`).join('') + '</div>';
      if (p.known < bio.length) html += '<p class="tf-more">More to learn, as they call and write.</p>';
      if (p.letters.length) html += `<div class="tf-sec">Letters, ${p.letters.length} of ${total}</div>` + p.letters.map((l) => `<div class="letter">${q(l.text)}</div>`).join('');
      if (p.said.length) html += '<div class="tf-sec">Heard at the light</div>' + p.said.slice().reverse().map((x) => `<div class="said-line">${q(x)}</div>`).join('');
      html += '</div>';
    }
    return html;
  }

  /** How many bio entries the keeper has: more with each thing heard or read, sooner with a schoolroom. */
  bioKnown(who, n) {
    const ease = 2 * (this.s.levels.school || 0);
    return BIO_AT.filter((at) => n >= Math.max(1, at - ease)).length;
  }

  setWeather(kind, pulse = false) {
    const pill = $('wx-pill');
    pill.dataset.kind = kind;
    $('wx-name').textContent = WEATHER.kinds[kind].name;
    if (pulse) { pill.classList.remove('changed'); void pill.offsetWidth; pill.classList.add('changed'); }
  }

  // ----- per-frame ------------------------------------------------------------
  update(dt, beamAngle) {
    const s = this.s;
    $('coins').textContent = fmt(s.coins);
    $('curios').textContent = fmt(s.curios);
    // compass: world -Z is north; beam angle is atan2(dz, dx)
    $('needle').style.transform = `rotate(${(beamAngle + Math.PI / 2).toFixed(3)}rad)`;

    this.refreshT -= dt;
    if (this.refreshT <= 0) {
      this.refreshT = 0.3;
      // The notice sits just under whatever pills the HUD is showing
      let hb = 0; for (const el of document.querySelectorAll('#hud .pill, #hud button')) { if (el.offsetParent) hb = Math.max(hb, el.getBoundingClientRect().bottom); }
      if (hb && Math.abs(hb - (this.hudB || 0)) > 1) { this.hudB = hb; document.documentElement.style.setProperty('--hud-b', `${Math.round(hb)}px`); }
      document.body.classList.toggle('lens-on', s.isVisible('lens'));
      document.body.classList.toggle('switch-on', s.levels.lens > 0);
      document.body.classList.toggle('eerie-on', s.totals.curios > 0 || !!s.flags.prism || !!s.flags.legacyLens || s.levels.lens > 0);
      const lens = LENS_TIERS[s.lensTier];
      $('lens-name').textContent = lens.name;
      document.querySelector('#lens-pill .dot').style.background = lens.css;
      $('fog-bar').style.width = `${Math.round((this.fogNow ?? s.fogThickness()) * 100)}%`;
      const cb = $('clock-btn');
      cb.classList.toggle('show', s.hasClockwork);
      cb.setAttribute('aria-pressed', s.clockRunning ? 'true' : 'false');
      cb.classList.toggle('rundown', s.hasClockwork && !s.clockRunning && !s.clockStopped);
      cb.classList.toggle('stopped', s.hasClockwork && s.clockStopped && s.clockLeft > 0);
      cb.classList.toggle('low', s.clockRunning && s.clockLeft < 120);
      const m = Math.ceil(s.clockLeft / 60);
      const left = m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`;
      $('clock-state').textContent = s.clockRunning ? `running, ${left}` : s.clockLeft > 0 ? `stopped, ${left} left` : 'run down. Tap to wind';
      // badge tabs where something is affordable
      for (const tab of ['light', 'town', 'lens']) {
        if (UPGRADES.some((u) => u.tab === tab && s.isVisible(u.id) && s.canAfford(u.id))) this.markBadge(tab);
      }
      if (this.tab && this.tab !== 'log') this.dirty = true;
    }
    if (this.dirty && this.tab) { this.dirty = false; this.renderPanel(); }

    // notices
    if (this.noticeT > 0) { this.noticeT -= dt; if (this.noticeT <= 0) $('notice').classList.remove('on'); }
    // townsfolk speak in a bubble from where they are (main sets talkAnchor)
    if (this.talkT > 0 && this.talkWho) this.placeTalk();
    if (this.talkT > 0) {
      this.talkT -= dt;
      if (this.talkT <= 0) this.hideTalk();
    } else if (this.talkQueue.length && this.noticeT <= 0) {
      const line = this.talkQueue.shift();
      this.showTalk(line);
    }
  }

  notice(text, seconds = 6) {
    const n = $('notice');
    n.textContent = text;
    n.classList.add('on');
    this.noticeT = seconds;
  }

  /** Close the bubble now (tap or X); the next queued line waits a moment. */
  hideTalk() { this.talkT = 0; this.talkWho = null; $('talk').classList.remove('on'); }

  say(line) { if (line && line.who && line.text) this.s.hear(line.who, line.text); this.talkQueue.push(line); }
  /** Pin the speech bubble over the speaker, kept on screen and clear of the HUD and tabs. */
  placeTalk() {
    const t = $('talk');
    const a = this.talkAnchor?.(this.talkWho);
    const W = window.innerWidth, H = window.innerHeight;
    let x = a ? a.x : W / 2, y = a ? a.y : H * 0.6;
    const bw = t.offsetWidth || 220, bh = t.offsetHeight || 80;
    const dockTop = document.getElementById('tabs').getBoundingClientRect().top - 60;
    y = Math.min(Math.max(y, bh + 120), dockTop);
    const cx = Math.min(Math.max(x, bw / 2 + 8), W - bw / 2 - 8);
    t.style.setProperty('--bx', `${cx.toFixed(1)}px`);
    t.style.setProperty('--by', `${y.toFixed(1)}px`);
    t.style.setProperty('--tail', `${Math.min(bw - 14, Math.max(14, bw / 2 + (x - cx))).toFixed(0)}px`);
  }
  showTalk(line) {
    const who = TOWNSFOLK[line.who];
    const t = $('talk');
    const w = t.querySelector('.who');
    w.textContent = who.name;
    const role = document.createElement('span'); role.textContent = who.role; w.appendChild(role);
    t.querySelector('.line').textContent = `\u201C${line.text.replace(/'/g, '\u2019')}\u201D`;
    this.talkWho = line.who;
    this.placeTalk();
    t.classList.add('on');
    this.talkT = Math.min(14, Math.max(6, line.text.split(' ').length * 0.42));
  }

  setMuted(m) {
    $('mute').setAttribute('aria-pressed', m ? 'true' : 'false');
    $('mute').setAttribute('aria-label', m ? 'Sound off' : 'Sound on');
    document.getElementById('wave').style.display = m ? 'none' : '';
    document.getElementById('cross').style.display = m ? '' : 'none';
  }

  showOffline(r, onOk) {
    const hrs = r.seconds / 3600;
    const time = hrs >= 1 ? `${Math.floor(hrs)} hour${Math.floor(hrs) === 1 ? '' : 's'}` : `${Math.max(1, Math.round(r.seconds / 60))} minutes`;
    const clk = r.ranDown ? ` The clockwork ran down after ${Math.max(1, Math.round(r.runSecs / 60))} minutes.` : r.unwound ? ' The clockwork was not wound.' : r.stopped ? ' The clockwork was stopped.' : '';
    $('offline-text').textContent = `Lamp burned ${time}. ${r.boats} boat${r.boats === 1 ? '' : 's'} in.${clk} Mrs. Pardy kept the tally.`;
    $('off-coins').textContent = fmt(r.coins);
    $('off-curios').textContent = String(r.curios);
    $('off-curio-wrap').style.display = r.curios ? '' : 'none';
    $('offline').classList.add('on');
    const ok = $('offline-ok');
    const done = () => { $('offline').classList.remove('on'); ok.removeEventListener('click', done); onOk(); };
    ok.addEventListener('click', done);
  }
}

function escapeHTML(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
export { UI };
