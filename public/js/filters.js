// Filter bar for the WoE/WoC boards and Members (copied from TUSU Finance Feedback's Organizations list):
// one button per field (Classes · Inheritance skills · Type), each a picker with Choose all / Clear all; a button in use
// turns orange with its count; one chip per choice (× removes it) and "Clear filters". One open at a time; Esc or a
// click outside closes it. The choice is shared by both boards and Members and kept on this device.
import { S, CLOSE, esc, icon, SKILLS } from './data.js';
import { memberMatch } from './logic.js';

const KEY = 'legends.filters';
const EMPTY = { classes: [], skills: [], types: [] };
let F = { ...EMPTY };
try { F = { ...F, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { /* private mode */ }
const img = (src) => `<img src="${src}" alt="" width="20" height="20">`;
const FIELDS = {
  classes: { label: 'Classes', opts: () => S.classes.map((c) => [c.name, c.name, img(icon(c.name))]) },
  skills: { label: 'Inheritance skills', opts: () => SKILLS.map((s) => [s.name, s.name, img(`icons/skills/${s.icon}.png`)]) },
  types: { label: 'Type', opts: () => [['DPS', 'DPS'], ['SUP', 'SUP'], ['Both', 'Both'], ['', 'Not set']] },
};

export const matches = (m, job) => memberMatch(F, m, job);
export const filtering = () => Object.keys(EMPTY).some((k) => F[k].length);

export const filterBar = () => `<div class="fbar" role="group" aria-label="Filters"><span class="fbar-k">Filter</span>
  ${Object.entries(FIELDS).map(([k, f]) => `<details class="msel" data-fk="${k}"><summary>${f.label}<small></small></summary><div class="msel-body">
    <div class="msel-acts"><button type="button" class="btn ghost sm" data-all="${k}">Choose all</button><button type="button" class="btn ghost sm" data-none="${k}">Clear all</button></div>
    ${f.opts().map(([v, t, pic = '']) => `<label class="msel-opt"><input type="checkbox" data-f="${k}" value="${esc(v)}">${pic}${esc(t)}</label>`).join('')}</div></details>`).join('')}
  </div><div class="fchips" aria-live="polite"></div>`;

/** Wire the bar inside `root`; `apply` re-runs the page's own filtering. Listeners sit on the bar itself, since the
 *  board redraws on every live update. shortcut: a live update closes an open picker; keep state outside if that annoys. */
export function wireFilters(root, apply) {
  const bar = root.querySelector('.fbar'); const chips = root.querySelector('.fchips');
  const paint = () => {
    bar.querySelectorAll('details.msel').forEach((d) => {
      const n = F[d.dataset.fk].length; d.classList.toggle('on', n > 0); d.querySelector('small').textContent = n ? ` · ${n}` : '';
    });
    bar.querySelectorAll('input[data-f]').forEach((i) => { i.checked = F[i.dataset.f].includes(i.value); });
    const list = Object.keys(EMPTY).flatMap((k) => F[k].map((v) => {
      const t = FIELDS[k].opts().find((o) => o[0] === v)?.[1] ?? v;
      return `<span class="fpill">${esc(t)}<button type="button" class="x" data-unf="${k}" value="${esc(v)}" aria-label="Remove filter: ${esc(t)}">${CLOSE}</button></span>`;
    }));
    chips.innerHTML = list.length ? `${list.join('')}<button type="button" class="btn ghost sm" data-clearf>Clear filters</button>` : '';
    apply();
  };
  const set = (k, vals) => { F[k] = vals; try { localStorage.setItem(KEY, JSON.stringify(F)); } catch { /* this visit only */ } paint(); };
  bar.onchange = (e) => { const k = e.target.dataset.f; if (k) set(k, [...bar.querySelectorAll(`input[data-f="${k}"]:checked`)].map((i) => i.value)); };
  bar.onclick = (e) => {
    const b = e.target.closest('[data-all], [data-none]'); if (!b) return;
    const k = b.dataset.all || b.dataset.none;
    set(k, b.dataset.all ? FIELDS[k].opts().map((o) => o[0]) : []);
  };
  chips.onclick = (e) => {
    const x = e.target.closest('[data-unf]');
    if (x) set(x.dataset.unf, F[x.dataset.unf].filter((v) => v !== x.value));
    else if (e.target.closest('[data-clearf]')) { Object.keys(EMPTY).forEach((k) => { F[k] = []; }); set('types', []); }
  };
  paint();
}

// Installed once: Esc or a click outside an open picker closes it (clicking another picker's button closes this one too).
document.addEventListener('click', (e) => document.querySelectorAll('.fbar details.msel[open]').forEach((d) => { if (!d.contains(e.target)) d.open = false; }));
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  document.querySelectorAll('.fbar details.msel[open]').forEach((d) => { d.open = false; d.querySelector('summary').focus(); });
});
