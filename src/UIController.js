/**
 * UIController.js
 * The HTML HUD: currency pills, lens badge, fog meter, compass, the tabbed
 * drawer (upgrades + Logbook), notices, townsfolk lines and the offline card.
 * All dynamic text is set with textContent; markup is only built from our own
 * static config.
 */
import { UPGRADES, VESSELS, LENS_TIERS, TOWNSFOLK, UI, BUILD, PARCEL_LETTERS, WEATHER } from './config.js';

const $ = (id) => document.getElementById(id);
const fmt = (n) => (n >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : n >= 1e4 ? (n / 1e3).toFixed(1) + 'k' : String(Math.floor(n)));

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
    $('clock-btn').addEventListener('click', () => this.h.windClock());
    for (const b of document.querySelectorAll('#tabs button')) {
      b.addEventListener('click', () => this.openTab(this.tab === b.dataset.tab ? null : b.dataset.tab));
    }
    $('panel').addEventListener('click', (e) => {
      const btn = e.target.closest('button.buy');
      if (btn && !btn.disabled) this.h.buy(btn.dataset.id);
    });
    $('talk').addEventListener('click', () => { this.talkT = 0; });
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
    let html = this.tab === 'light'
      ? '<h3>The light and the harbour</h3><p class="sub">Paid in coin, from boats brought in.</p>'
      : '<h3>The lens</h3><p class="sub">Paid partly in curiosities, from things seen in the fog.</p>';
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
    let html = '';
    html += '<h3>Registry</h3><p class="sub">Vessels entered at Haar Harbour.</p>';
    for (const [id, v] of Object.entries(VESSELS)) {
      if (v.phase > s.phase && !s.seen[id]) continue;
      const n = s.seen[id] || 0;
      if (n) html += `<div class="reg"><div class="n">${v.name}<span>${v.kind === 'ordinary' ? `${n} in` : `${n} seen`}</span></div><p>${v.entry}</p></div>`;
      else html += `<div class="reg unknown"><div class="n">Not yet entered<span>${v.kind === 'ordinary' ? '' : 'in thick fog'}</span></div><p>${v.kind === 'ordinary' ? 'Expected.' : 'Not expected.'}</p></div>`;
    }
    html += this.lettersHTML();
    html += '<h3>Keeper\'s log</h3>';
    if (!s.log.length) html += '<p class="sub">Nothing written yet.</p>';
    for (const e of s.log.slice(0, 40)) html += `<div class="log">${escapeHTML(e.text)}</div>`;
    html += `<p class="sub" style="margin-top:14px;text-align:center">The Fog Shift, build ${BUILD.name} (${BUILD.stage} ${BUILD.number})</p>`;
    return html;
  }

  lettersHTML() {
    const s = this.s;
    const got = (l) => !!s.flags['letter_' + l.id];
    if (!PARCEL_LETTERS.some(got)) return '';
    const pool = PARCEL_LETTERS.filter((l) => (l.phase || 1) <= s.phase || got(l));
    const n = pool.filter(got).length;
    let html = `<h3>Letters</h3><p class="sub">${n} of ${pool.length} kept. Four from one hand brings them to the square.</p>`;
    for (const who of ['maud', 'ezra', 'kit', 'hollis']) {
      const mine = pool.filter((l) => l.who === who);
      if (!mine.length) continue;
      html += `<div class="letters-who">${TOWNSFOLK[who].name}<span>${mine.filter(got).length} of ${mine.length}</span></div>`;
      for (const l of mine) {
        html += got(l) ? `<div class="letter">${escapeHTML('\u201C' + l.text.replace(/'/g, '\u2019') + '\u201D')}</div>` : '<div class="letter missing">Not yet come.</div>';
      }
    }
    return html;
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
      document.body.classList.toggle('eerie-on', s.totals.curios > 0 || s.levels.lens > 0);
      const lens = LENS_TIERS[s.lensTier];
      $('lens-name').textContent = lens.name;
      document.querySelector('#lens-pill .dot').style.background = lens.css;
      $('fog-bar').style.width = `${Math.round((this.fogNow ?? s.fogThickness()) * 100)}%`;
      const cb = $('clock-btn');
      cb.classList.toggle('show', s.hasClockwork);
      cb.setAttribute('aria-pressed', s.clockRunning ? 'true' : 'false');
      cb.classList.toggle('rundown', s.hasClockwork && !s.clockRunning);
      cb.classList.toggle('low', s.clockRunning && s.clockLeft < 120);
      const m = Math.ceil(s.clockLeft / 60);
      $('clock-state').textContent = s.clockRunning ? `wound, ${m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`}` : 'run down. Tap to wind';
      // badge tabs where something is affordable
      for (const tab of ['light', 'lens']) {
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
      if (this.talkT <= 0) $('talk').classList.remove('on');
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

  say(line) { this.talkQueue.push(line); }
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
    this.talkT = Math.max(6, line.text.split(' ').length * 0.42);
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
    const clk = r.ranDown ? ` The clockwork ran down after ${Math.max(1, Math.round(r.runSecs / 60))} minutes.` : r.unwound ? ' The clockwork was not wound.' : '';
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
