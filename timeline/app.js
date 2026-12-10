/* =====================================================================
   Timeline perso — JavaScript pur (« Vanilla JS »), aucune dépendance.
   Les données sont enregistrées automatiquement dans le navigateur
   (localStorage) et peuvent être exportées / importées en JSON.
   ===================================================================== */
"use strict";

const STORAGE_KEY = "timeline-perso-v1";
const DAY = 864e5;
const LABEL_W = 170;
const PALETTE = ["#2b6a94", "#e8792b", "#2e8b3a", "#8e44ad", "#c0392b", "#16a085", "#b8860b", "#5d6d7e"];
const MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const SCALES = { fit: null, day: 24, week: 8, month: 3, year: 0.5 }; // pixels par jour
const MS_COLOR = "#e8792b"; // couleur par défaut des jalons
const hexOrNull = c => (typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c) ? c : null);

/* Icônes de jalon. Repère : x = 0 correspond à la date (viewBox -8 0 20 18). */
const MS_ICONS = {
  "flag":       { label: "Drapeau",               shape: '<polygon points="0,1 11,7.5 0,14"/>' },
  "tri-down":   { label: "Triangle vers le bas",  shape: '<polygon points="-7,2 7,2 0,15"/>' },
  "arrow-down": { label: "Flèche vers le bas",    shape: '<rect x="-1.5" y="0" width="3" height="10"/><polygon points="-6,9 6,9 0,17"/>' },
  "tri-up":     { label: "Triangle vers le haut", shape: '<polygon points="0,2 7,15 -7,15"/>' },
  "arrow-up":   { label: "Flèche vers le haut",   shape: '<polygon points="-6,8 6,8 0,0"/><rect x="-1.5" y="6" width="3" height="11"/>' },
  "star":       { label: "Étoile",                shape: '<polygon points="0,1.5 1.76,6.57 7.13,6.68 2.85,9.93 4.41,15.07 0,12 -4.41,15.07 -2.85,9.93 -7.13,6.68 -1.76,6.57"/>' },
};
const DEFAULT_ICON = "flag";
/** SVG d'une icône de jalon ; color = couleur hex validée ou "currentColor". */
function msIconSVG(icon, color) {
  const def = MS_ICONS[icon] || MS_ICONS[DEFAULT_ICON];
  const span = document.createElement("span");
  span.className = "ms-icon";
  span.innerHTML = `<svg viewBox="-8 0 20 18" width="20" height="18" aria-hidden="true"><g fill="${color}">${def.shape}</g></svg>`;
  return span;
}

const DEFAULT_DATA = {
  title: "Ma timeline perso",
  scale: "fit",
  milestones: [
    { id: "m1", name: "Entretien annuel", date: "2026-01-20" },
    { id: "m2", name: "Départ en vacances", date: "2026-07-20" },
    { id: "m3", name: "Examen certification", date: "2026-11-27" },
    { id: "m4", name: "Marathon", date: "2027-03-21" },
  ],
  phases: [
    { id: "p1", name: "Pro", color: "#2b6a94", tasks: [
      { id: "t1", name: "Projet A", start: "2026-01-12", end: "2026-04-30" },
      { id: "t2", name: "Formation interne", start: "2026-05-04", end: "2026-05-15" },
      { id: "t3", name: "Projet B", start: "2026-06-01", end: "2026-12-18" },
    ]},
    { id: "p2", name: "Formation", color: "#e8792b", tasks: [
      { id: "t4", name: "Cours d'anglais", start: "2026-02-02", end: "2026-06-26" },
      { id: "t5", name: "Certification", start: "2026-09-07", end: "2026-11-27" },
    ]},
    { id: "p3", name: "Perso", color: "#2e8b3a", tasks: [
      { id: "t6", name: "Rénovation cuisine", start: "2026-03-02", end: "2026-04-17" },
      { id: "t7", name: "Vacances d'été", start: "2026-07-20", end: "2026-08-14" },
      { id: "t8", name: "Préparation marathon", start: "2026-09-01", end: "2027-03-21" },
    ]},
  ],
};

/* ---------------------------- Utilitaires ---------------------------- */
const $ = sel => document.querySelector(sel);
const uid = () => Math.random().toString(36).slice(2, 10);
const pad = n => String(n).padStart(2, "0");

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function validDate(s) {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s)) ? s : null;
}
const dayNum = iso => Math.round(Date.parse(iso) / DAY);            // jours depuis 1970 (UTC)
const isoFromDay = n => new Date(n * DAY).toISOString().slice(0, 10);
function fmt(iso) {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y.slice(2)}`;
}
/* --- Jours ouvrés : du lundi au vendredi (10 jours = 2 semaines) --- */
const isWorkday = n => { const wd = new Date(n * DAY).getUTCDay(); return wd !== 0 && wd !== 6; };
const MAX_WORKDAYS = 5000;

/** Nombre de jours ouvrés entre deux dates ISO, bornes incluses (0 si fin avant début). */
function workdays(startISO, endISO) {
  const a = dayNum(startISO), b = dayNum(endISO);
  let n = 0;
  for (let d = a; d <= b; d++) if (isWorkday(d)) n++;
  return n;
}
/** Date de fin telle que la tâche dure n jours ouvrés à partir de startISO (inclus). */
function addWorkdays(startISO, n) {
  let d = dayNum(startISO), count = 0;
  for (;;) {
    if (isWorkday(d)) count++;
    if (count >= n) return isoFromDay(d);
    d++;
  }
}
const DAY_LETTERS = ["D", "L", "M", "M", "J", "V", "S"];
/** Numéro de semaine ISO 8601 (celle qui contient le jeudi) pour un dayNum. */
function isoWeek(n) {
  const wd = new Date(n * DAY).getUTCDay() || 7;   // lundi = 1 … dimanche = 7
  const thursday = n + 4 - wd;
  const y = new Date(thursday * DAY).getUTCFullYear();
  return Math.floor((thursday - Date.UTC(y, 0, 1) / DAY) / 7) + 1;
}

/** Premier jour ouvré à partir de dayNum d (inclus). */
function nextWorkday(d) { while (!isWorkday(d)) d++; return d; }

/** Petit créateur d'éléments DOM : h("div", {class:"x", onclick:fn}, enfants...) */
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "style") Object.assign(el.style, v);
    else if (k === "vars") for (const [n, val] of Object.entries(v)) el.style.setProperty(n, val);
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k in el) el[k] = v;
    else el.setAttribute(k, v);
  }
  for (const c of kids.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : String(c));
  }
  return el;
}

/** Répartit des éléments sur plusieurs lignes pour éviter les chevauchements. */
function pack(items, x0, x1, gap = 12) {
  const ends = [];
  items.forEach(it => {
    const a = x0(it);
    let r = ends.findIndex(e => e + gap <= a);
    if (r < 0) { r = ends.length; ends.push(-Infinity); }
    ends[r] = x1(it);
    it.row = r;
  });
  return ends.length;
}

/* ---------------------------- Données ---------------------------- */
function normMilestones(list) {
  return (Array.isArray(list) ? list : []).map(m => ({
    id: String(m.id || uid()), name: String(m.name ?? "Jalon"), date: validDate(m.date) || todayISO(),
    color: hexOrNull(m.color), // null = couleur par défaut (orange, ou couleur de la phase)
    icon: Object.prototype.hasOwnProperty.call(MS_ICONS, m.icon) ? m.icon : DEFAULT_ICON,
  }));
}

function normalize(d) {
  if (!d || typeof d !== "object" || !Array.isArray(d.phases)) throw new Error("Format de fichier non reconnu.");
  return {
    title: String(d.title ?? "Ma timeline perso"),
    scale: Object.prototype.hasOwnProperty.call(SCALES, d.scale) ? d.scale : "fit",
    phases: d.phases.map((p, i) => ({
      id: String(p.id || uid()),
      name: String(p.name ?? "Phase"),
      color: /^#[0-9a-f]{6}$/i.test(p.color) ? p.color : PALETTE[i % PALETTE.length],
      tasks: (Array.isArray(p.tasks) ? p.tasks : []).map(t => {
        const start = validDate(t.start) || todayISO();
        return { id: String(t.id || uid()), name: String(t.name ?? "Tâche"), start, end: validDate(t.end) || start,
                 color: hexOrNull(t.color) }; // null = couleur de la phase
      }),
      milestones: normMilestones(p.milestones), // jalons propres à la phase
    })),
    milestones: normMilestones(d.milestones),   // jalons généraux (au-dessus de la frise)
  };
}

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return normalize(JSON.parse(raw));
  } catch (e) { /* données illisibles : on repart de l'exemple */ }
  return normalize(JSON.parse(JSON.stringify(DEFAULT_DATA)));
}

let state = load();

function setStatus(text, err = false) {
  const s = $("#status");
  s.textContent = text;
  s.classList.toggle("err", err);
}

/** Onglet « planning seul » (index.html?view=planning) : lecture seule, suit l'onglet principal. */
const VIEW_ONLY = new URLSearchParams(location.search).get("view") === "planning";

function save() {
  if (VIEW_ONLY) return; // l'onglet de visualisation n'écrit jamais
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    setStatus("Enregistré automatiquement");
  } catch (e) {
    setStatus("Sauvegarde locale impossible — utilisez « Exporter »", true);
  }
}

/** Après une modification de contenu (texte, date, couleur). */
function changed() { renderChart(); save(); }
/** Après une modification de structure (ajout, suppression, ordre). */
function restructured() { renderAll(); save(); }

/* ---------------------------- Filtre « une seule phase » ---------------------------- */
// Un clic sur le nom d'une phase dans la frise n'affiche qu'elle (frise + partie basse).
// Recliquer revient à l'affichage complet. Ce filtre n'est pas enregistré.
let focusPhaseId = null;
const visiblePhases = () => (focusPhaseId ? state.phases.filter(p => p.id === focusPhaseId) : state.phases);
function togglePhaseFocus(id) {
  focusPhaseId = focusPhaseId === id ? null : id;
  renderAll();
}

/* ---------------------------- Frise (partie haute) ---------------------------- */
function computeRange() {
  const days = [];
  visiblePhases().forEach(p => {
    p.tasks.forEach(t => days.push(dayNum(t.start), dayNum(t.end)));
    p.milestones.forEach(m => days.push(dayNum(m.date)));
  });
  state.milestones.forEach(m => days.push(dayNum(m.date))); // jalons généraux toujours visibles
  if (!days.length) { const t = dayNum(todayISO()); days.push(t - 15, t + 45); }
  const min = new Date(Math.min(...days) * DAY), max = new Date(Math.max(...days) * DAY);
  return {
    start: Date.UTC(min.getUTCFullYear(), min.getUTCMonth(), 1) / DAY,
    end: Date.UTC(max.getUTCFullYear(), max.getUTCMonth() + 1, 1) / DAY, // exclu
  };
}

function renderChart() {
  const scroll = $("#chart-scroll");
  const chartEl = $("#chart");
  // Mesures AVANT toute modification du DOM, et construction hors de la page :
  // la frise n'est jamais vide à l'écran, donc la page ne « saute » pas pendant la saisie.
  const availWidth = scroll.clientWidth;
  const keepLeft = scroll.scrollLeft, keepTop = scroll.scrollTop;
  const planningBefore = $("#planning").offsetHeight;
  const chart = document.createDocumentFragment();

  if (!state.phases.length && !state.milestones.length) {
    chartEl.style.width = "";
    chartEl.replaceChildren(h("div", { class: "empty" }, "Aucune donnée. Ajoutez une phase ou un jalon dans la partie basse."));
    return;
  }

  const { start, end } = computeRange();
  const span = end - start;
  let ppd = SCALES[state.scale];
  const TAIL = 150; // marge à droite pour les libellés qui dépassent la fin de la frise
  if (ppd === null) ppd = Math.max(0.05, (availWidth - LABEL_W - TAIL - 4) / span);
  const SPAN_W = Math.round(span * ppd);
  const W = SPAN_W + TAIL;
  const X = d => (d - start) * ppd;
  const lines = []; // lignes verticales à dessiner par-dessus

  // --- Jalons généraux (au-dessus de la frise), affichés même quand une seule phase est sélectionnée ---
  const ms = state.milestones.map(m => ({ ...m, x: X(dayNum(m.date)) })).sort((a, b) => a.x - b.x);
  const msRows = pack(ms, m => m.x, m => m.x + Math.max(m.name.length * 7 + 22, 70));
  const msAreaH = Math.max(1, msRows) * 38 + 6;
  const msArea = h("div", { class: "area", style: { width: W + "px", height: msAreaH + "px" } });
  ms.forEach(m => {
    const top = 4 + m.row * 38;
    const color = m.color || MS_COLOR;
    msArea.append(h("div", {
      class: "ms", style: { left: m.x + "px", top: top + "px" },
      title: `${m.name} — ${fmt(m.date)}`, onclick: () => focusRow(m.id),
    }, msIconSVG(m.icon, color),
       h("div", { class: "ms-name" }, m.name), h("div", { class: "ms-date" }, fmt(m.date))));
    lines.push({ x: m.x, cls: "ms-line", top, color });
  });
  chart.append(h("div", { class: "row" }, h("div", { class: "side" }), msArea));

  // --- Axe du temps : années + bandeau des mois ---
  const yearsArea = h("div", { class: "area years", style: { width: W + "px" } });
  const monthsArea = h("div", { class: "area months", style: { width: SPAN_W + "px", marginRight: TAIL + "px" } });
  const showMonths = 30.4 * ppd >= 34;
  let lastYearX = -1e9;
  for (let s = start; s < end;) {
    const d = new Date(s * DAY);
    const y = d.getUTCFullYear(), mo = d.getUTCMonth();
    const yearStart = mo === 0 || s === start;
    const next = showMonths ? Date.UTC(y, mo + 1, 1) / DAY : Math.min(end, Date.UTC(y + 1, 0, 1) / DAY);
    const x = X(s), w = (next - s) * ppd;
    if (yearStart && x - lastYearX >= 44) {
      yearsArea.append(h("div", { class: "year", style: { left: x + "px" } }, String(y)));
      lastYearX = x;
    }
    monthsArea.append(h("div", { class: "month", style: { left: x + "px", width: w + "px" } },
      showMonths ? MONTHS[mo] : (w >= 40 ? String(y) : "")));
    if (s !== start) lines.push({ x, cls: (showMonths ? mo === 0 : true) ? "strong" : "" });
    s = next;
  }
  chart.append(h("div", { class: "row" }, h("div", { class: "side" }), yearsArea));
  chart.append(h("div", { class: "row" }, h("div", { class: "side" }), monthsArea));

  // --- N° de semaines (échelle Semaines ou Jours) et jours (échelle Jours) ---
  let extraAxisH = 0;
  const showWeeks = 7 * ppd >= 28, showDays = ppd >= 18;
  if (showWeeks) {
    const weeksArea = h("div", { class: "area weeks", style: { width: SPAN_W + "px", marginRight: TAIL + "px" } });
    // premier lundi <= début (1970-01-01 était un jeudi → jours depuis le lundi = (d + 3) % 7)
    for (let mon = start - ((start + 3) % 7); mon < end; mon += 7) {
      const s = Math.max(start, mon), e = Math.min(end, mon + 7);
      const w = (e - s) * ppd;
      weeksArea.append(h("div", { class: "week", style: { left: X(s) + "px", width: w + "px" },
        title: `Semaine ${isoWeek(mon)} — du ${fmt(isoFromDay(mon))} au ${fmt(isoFromDay(mon + 6))}` },
        w >= 24 ? `S${isoWeek(mon)}` : ""));
      if (!showDays && mon > start) lines.push({ x: X(mon), cls: "" });
    }
    chart.append(h("div", { class: "row" }, h("div", { class: "side" }), weeksArea));
    extraAxisH += 20;
  }
  if (showDays) {
    const daysArea = h("div", { class: "area days", style: { width: SPAN_W + "px", marginRight: TAIL + "px" } });
    for (let d = start; d < end; d++) {
      const date = new Date(d * DAY);
      daysArea.append(h("div", {
        class: "day" + (isWorkday(d) ? "" : " we"), style: { left: X(d) + "px", width: ppd + "px" },
        title: date.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }),
      }, h("small", {}, DAY_LETTERS[date.getUTCDay()]), String(date.getUTCDate())));
    }
    chart.append(h("div", { class: "row" }, h("div", { class: "side" }), daysArea));
    extraAxisH += 30;
  }

  // --- Phases : tâches + jalons de phase ---
  visiblePhases().forEach(p => {
    const tasks = p.tasks.map(t => {
      const a = dayNum(t.start), b = dayNum(t.end);
      const s = Math.min(a, b), e = Math.max(a, b) + 1;
      return { ...t, kind: "task", x: X(s), w: Math.max((e - s) * ppd, 4) };
    });
    const pms = p.milestones.map(m => ({ ...m, kind: "ms", x: X(dayNum(m.date)) }));
    const items = [...tasks, ...pms].sort((a, b) => a.x - b.x);
    const rows = pack(items, t => t.x, t => t.kind === "ms"
      ? t.x + Math.max(t.name.length * 7 + 22, 70)
      : t.x + Math.max(t.w, t.name.length * 6.5 + 8, 100));
    const area = h("div", { class: "area lane-area", style: { width: W + "px", height: (Math.max(1, rows) * 52 + 20) + "px" } });
    // Jalons de phase : ligne pointillée sur la hauteur du couloir + drapeau
    pms.forEach(m => {
      const color = m.color || p.color; // par défaut : couleur de la phase
      area.append(h("div", { class: "vline ms-line", style: { left: m.x + "px", borderLeftColor: color } }));
      area.append(h("div", {
        class: "ms", style: { left: m.x + "px", top: (10 + m.row * 52) + "px" },
        title: `${m.name} — ${fmt(m.date)}`, onclick: () => focusRow(m.id),
      }, msIconSVG(m.icon, color),
         h("div", { class: "ms-name" }, m.name), h("div", { class: "ms-date" }, fmt(m.date))));
    });
    tasks.forEach(t => {
      area.append(h("div", {
        class: "task", style: { left: t.x + "px", top: (10 + t.row * 52) + "px", width: t.w + "px" },
        title: `${t.name}\n${fmt(t.start)} → ${fmt(t.end)} (${workdays(t.start, t.end)} j)`,
        onclick: () => focusRow(t.id),
      }, h("div", { class: "task-name" }, t.name), h("div", { class: "task-bar", style: { background: t.color || p.color } }),
         h("div", { class: "task-dates" }, `${fmt(t.start)} – ${fmt(t.end)}`)));
    });
    chart.append(h("div", { class: "row lane" },
      h("div", {
        class: "side phase-label" + (focusPhaseId ? " focused" : ""), style: { background: p.color },
        title: focusPhaseId ? "Cliquer pour revenir à l'affichage complet" : "Cliquer pour n'afficher que cette phase",
        onclick: () => togglePhaseFocus(p.id),
      }, p.name), area));
  });

  // --- Lignes verticales : grille, jalons, aujourd'hui ---
  const overlay = h("div", { class: "overlay", style: { left: LABEL_W + "px", width: W + "px" } });
  lines.forEach(l => overlay.append(h("div", { class: "vline " + l.cls,
    style: { left: l.x + "px", top: (l.top || 0) + "px", ...(l.color ? { borderLeftColor: l.color } : {}) } })));
  const today = dayNum(todayISO());
  if (today >= start && today < end) {
    // Démarre juste sous le bandeau des mois (jalons + années 24px + mois 24px)
    const axisBottom = msAreaH + 24 + 24 + extraAxisH;
    overlay.append(h("div", { class: "vline today", title: "Aujourd'hui", style: { left: X(today) + "px", top: axisBottom + "px" } }));
  }
  chart.append(overlay);

  // Remplacement en une seule fois + position de défilement de la frise conservée
  chartEl.style.width = (LABEL_W + W) + "px";
  chartEl.replaceChildren(chart);
  scroll.scrollLeft = keepLeft;
  scroll.scrollTop = keepTop;
  // Si la frise change de hauteur (ex. une ligne de plus dans une phase), on compense
  // pour que la ligne en cours d'édition reste exactement au même endroit à l'écran.
  const delta = $("#planning").offsetHeight - planningBefore;
  if (delta && window.scrollY > 0) window.scrollBy(0, delta);
}

/* ---------------------------- Éditeur (partie basse) ---------------------------- */
function textInput(obj, cls, placeholder) {
  return h("input", {
    type: "text", class: "text-input " + cls, value: obj.name, placeholder,
    oninput: e => { obj.name = e.target.value; changed(); },
  });
}

function dateInput(obj, key, after) {
  return h("input", {
    type: "date", value: obj[key], required: true,
    oninput: e => {
      const v = validDate(e.target.value);
      e.target.classList.toggle("invalid", !v);
      if (!v) return;
      obj[key] = v;
      if (after) after();
      changed();
    },
  });
}

/**
 * Pastille de couleur personnalisée (entre le n° et le badge).
 * obj.color === null → couleur par défaut (getDefault) ; le bouton ↺ y revient.
 */
function colorPicker(obj, row, defaultVar, getDefault, resetTitle) {
  const input = h("input", {
    type: "color", class: "swatch", value: obj.color || getDefault(),
    title: "Choisir une couleur personnalisée",
    oninput: e => { obj.color = e.target.value; apply(); changed(); },
  });
  const reset = h("button", {
    class: "icon-btn reset-color", type: "button", title: resetTitle,
    onclick: () => { obj.color = null; input.value = getDefault(); apply(); changed(); },
  }, "↺");
  function apply() {
    row.style.setProperty("--rc", obj.color || defaultVar);
    input.classList.toggle("is-default", !obj.color);
    reset.style.visibility = obj.color ? "visible" : "hidden";
  }
  apply();
  return h("span", { class: "color-pick" }, input, reset);
}

/* ---------- Glisser-déposer des lignes (poignée ⋮⋮) ----------
   La ligne n'est « draggable » que pendant l'appui sur la poignée : les champs de saisie
   restent utilisables normalement. On ne peut déplacer une ligne que dans sa propre liste
   (jalons généraux, jalons d'une phase, tâches d'une phase). */
let dragRow = null;

function dragHandle(row, list, key) {
  row.dataset.list = key;
  row.addEventListener("dragstart", e => {
    if (!row.draggable) { e.preventDefault(); return; }
    dragRow = row;
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", ""); // requis par Firefox
    requestAnimationFrame(() => row.classList.add("dragging"));
  });
  row.addEventListener("dragover", e => {
    if (!dragRow || dragRow === row || dragRow.dataset.list !== key) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    const r = row.getBoundingClientRect();
    const after = e.clientY > r.top + r.height / 2;
    const ref = after ? row.nextSibling : row;
    if (ref !== dragRow && dragRow.nextSibling !== ref) row.parentNode.insertBefore(dragRow, ref);
  });
  row.addEventListener("drop", e => { if (dragRow && dragRow.dataset.list === key) e.preventDefault(); });
  row.addEventListener("dragend", () => {
    row.draggable = false;
    row.classList.remove("dragging");
    if (dragRow !== row) return;
    dragRow = null;
    // Nouvel ordre = ordre des lignes à l'écran ; le tableau est trié sur place
    const ids = [...row.parentNode.querySelectorAll(`.item-row[data-list="${CSS.escape(key)}"]`)].map(r => r.dataset.id);
    const before = list.map(x => x.id).join("|");
    list.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
    if (list.map(x => x.id).join("|") !== before) restructured();
  });
  return h("span", {
    class: "drag-handle", title: "Glisser pour déplacer la ligne",
    onmousedown: () => { row.draggable = true; },
    onmouseup: () => { row.draggable = false; },
  }, "⋮⋮");
}

/** Menu de choix de l'icône d'un jalon (l'icône prend la couleur de la ligne : var(--rc)). */
function iconPicker(m) {
  const btn = h("button", { class: "icon-pick", type: "button", title: "Choisir l'icône du jalon",
    onclick: e => { e.stopPropagation(); const open = menu.hidden; closeIconMenus(); menu.hidden = !open; } },
    msIconSVG(m.icon, "currentColor"), h("span", { class: "caret" }, "▾"));
  const menu = h("div", { class: "icon-menu", hidden: true },
    Object.entries(MS_ICONS).map(([key, def]) => h("button", {
      class: "icon-opt" + (key === m.icon ? " selected" : ""), type: "button", title: def.label,
      onclick: e => {
        e.stopPropagation();
        m.icon = key;
        btn.firstChild.replaceWith(msIconSVG(key, "currentColor"));
        menu.querySelectorAll(".icon-opt").forEach(o => o.classList.toggle("selected", o === e.currentTarget));
        menu.hidden = true;
        changed();
      },
    }, msIconSVG(key, "currentColor"), h("span", {}, def.label))));
  return h("span", { class: "icon-pick-wrap" }, btn, menu);
}
function closeIconMenus() { document.querySelectorAll(".icon-menu").forEach(m => { m.hidden = true; }); }
document.addEventListener("click", closeIconMenus);
document.addEventListener("keydown", e => { if (e.key === "Escape") closeIconMenus(); });

/**
 * Ligne d'un jalon ; list = tableau qui le contient.
 * phase fournie → jalon de phase (couleur par défaut = couleur de la phase), sinon jalon général (orange).
 */
function milestoneRow(m, i, list, phase) {
  const row = h("div", { class: "item-row", "data-id": m.id });
  row.append(
    dragHandle(row, list, phase ? "ms:" + phase.id : "ms:global"),
    phase
      ? colorPicker(m, row, "var(--c)", () => phase.color, "Revenir à la couleur de la phase")
      : colorPicker(m, row, "var(--accent)", () => MS_COLOR, "Revenir à la couleur par défaut (orange)"),
    iconPicker(m),
    textInput(m, "item-name", "Nom du jalon"),
    h("label", { class: "field" }, "Date", dateInput(m, "date")),
    h("button", { class: "icon-btn del", type: "button", title: "Supprimer ce jalon",
      onclick: () => { list.splice(list.indexOf(m), 1); restructured(); } }, "✕"));
  return row;
}

function taskRow(p, t, i) {
  // Durée en jours ouvrés : calculée depuis les dates, ou saisie pour recalculer la date de fin.
  const meta = h("span", { class: "meta" });
  const durInput = h("input", {
    type: "number", min: 1, max: MAX_WORKDAYS, step: 1, class: "dur-input",
    title: "Durée en jours (du lundi au vendredi). Modifier ce nombre recalcule la date de fin.",
    oninput: e => {
      const n = Number(e.target.value);
      const ok = Number.isInteger(n) && n >= 1 && n <= MAX_WORKDAYS;
      e.target.classList.toggle("invalid", !ok);
      if (!ok) return;
      t.end = addWorkdays(t.start, n);
      endInput.value = t.end;
      endInput.classList.remove("invalid");
      setMeta();
      changed();
    },
  });
  const setMeta = () => {
    const before = dayNum(t.end) < dayNum(t.start);
    meta.textContent = before ? "⚠ fin avant début" : "j";
    meta.classList.toggle("warn", before);
    durInput.classList.toggle("invalid", before);
  };
  const updateDur = () => {
    const before = dayNum(t.end) < dayNum(t.start);
    durInput.value = before ? "" : workdays(t.start, t.end);
    setMeta();
  };
  const endInput = dateInput(t, "end", updateDur);
  updateDur();
  const row = h("div", { class: "item-row task-row", "data-id": t.id });
  row.append(
    dragHandle(row, p.tasks, "task:" + p.id),
    colorPicker(t, row, "var(--c)", () => p.color, "Revenir à la couleur de la phase"),
    textInput(t, "item-name", "Nom de la tâche"),
    h("label", { class: "field" }, "Début", dateInput(t, "start", updateDur)),
    h("label", { class: "field" }, "Fin", endInput),
    h("label", { class: "field" }, "Durée", durInput, meta),
    h("button", { class: "icon-btn del", type: "button", title: "Supprimer cette tâche",
      onclick: () => { p.tasks = p.tasks.filter(x => x !== t); restructured(); } }, "✕"));
  return row;
}

function phaseCard(p, i) {
  const card = h("div", { class: "group", "data-id": p.id, vars: { "--c": p.color } });
  const n = state.phases.length;
  card.append(
    h("div", { class: "group-head" },
      h("input", { type: "color", class: "color", value: p.color, title: "Couleur de la phase",
        oninput: e => {
          p.color = e.target.value;
          card.style.setProperty("--c", p.color);
          // tâches et jalons sans couleur personnalisée suivent la couleur de la phase
          card.querySelectorAll(".swatch.is-default").forEach(s => { s.value = p.color; });
          changed();
        } }),
      textInput(p, "phase-name", "Nom de la phase"),
      h("button", { class: "btn small", type: "button", onclick: () => addTask(p) }, "+ Ajouter une tâche"),
      h("button", { class: "btn small", type: "button", onclick: () => addMilestone(p) }, "+ Ajouter un jalon"),
      h("button", { class: "icon-btn", type: "button", title: "Trier les jalons et les tâches par date",
        onclick: () => {
          p.milestones.sort((a, b) => a.date.localeCompare(b.date));
          p.tasks.sort((a, b) => a.start.localeCompare(b.start));
          restructured();
        } }, "⇅"),
      h("button", { class: "icon-btn", type: "button", title: "Monter la phase", disabled: i === 0,
        onclick: () => movePhase(i, -1) }, "▲"),
      h("button", { class: "icon-btn", type: "button", title: "Descendre la phase", disabled: i === n - 1,
        onclick: () => movePhase(i, 1) }, "▼"),
      h("button", { class: "icon-btn del", type: "button", title: "Supprimer la phase",
        onclick: () => deletePhase(p) }, "✕")),
    h("div", { class: "group-body" },
      p.milestones.map((m, j) => milestoneRow(m, j, p.milestones, p)),
      p.tasks.map((t, j) => taskRow(p, t, j)),
      p.tasks.length || p.milestones.length ? null
        : h("div", { class: "hint" }, "Vide — cliquez sur « + Ajouter une tâche » ou « + Ajouter un jalon ».")));
  return card;
}

function renderEditor() {
  const ed = $("#editor");
  if (focusPhaseId) { // une seule phase : uniquement sa carte de détail
    const i = state.phases.findIndex(p => p.id === focusPhaseId);
    ed.replaceChildren(phaseCard(state.phases[i], i));
    return;
  }
  ed.replaceChildren(
    h("div", { class: "group", vars: { "--c": "var(--accent)" } },
      h("div", { class: "group-head" },
        h("span", { class: "group-title" }, "Jalons"),
        h("span", { class: "count" }, String(state.milestones.length)),
        h("div", { class: "spacer" }),
        h("button", { class: "btn small", type: "button", onclick: () => addMilestone() }, "+ Ajouter un jalon"),
        h("button", { class: "icon-btn", type: "button", title: "Trier les jalons par date",
          onclick: () => { state.milestones.sort((a, b) => a.date.localeCompare(b.date)); restructured(); } }, "⇅")),
      h("div", { class: "group-body" },
        state.milestones.length ? state.milestones.map((m, j) => milestoneRow(m, j, state.milestones))
                                : h("div", { class: "hint" }, "Aucun jalon. Les jalons s'affichent au-dessus de la frise."))),
    ...(state.phases.length ? state.phases.map(phaseCard)
                            : [h("div", { class: "hint" }, "Aucune phase — cliquez sur « + Ajouter une phase ».")]));
}

function renderAll() {
  // phase filtrée supprimée entre-temps → retour à l'affichage complet
  const focused = focusPhaseId && state.phases.find(p => p.id === focusPhaseId);
  if (!focused) focusPhaseId = null;
  const pill = $("#focus-pill");
  pill.hidden = !focused;
  if (focused) pill.textContent = `Phase « ${focused.name} » seule  ✕`;
  $("#btn-add-phase").hidden = !!focused;
  $("#btn-add-ms").hidden = !!focused;
  $("#title").value = state.title;
  document.title = (state.title || "Timeline perso") + (VIEW_ONLY ? " — Planning" : "");
  $("#scale").value = state.scale;
  if (!VIEW_ONLY) renderEditor(); // l'éditeur d'abord : sa hauteur peut faire apparaître la barre de défilement
  renderChart();
}

/** Fait défiler l'éditeur jusqu'à la ligne d'un élément et la met en évidence. */
function focusRow(id, select = false) {
  const row = $("#editor").querySelector(`[data-id="${CSS.escape(id)}"]`);
  if (!row) return;
  // La section Planning est figée en haut : on place la ligne juste en dessous
  const hidden = $(".topbar").offsetHeight + 16 + $("#planning").offsetHeight + 24;
  const rect = row.getBoundingClientRect();
  if (rect.top < hidden || rect.bottom > window.innerHeight - 12) {
    window.scrollTo({ top: window.scrollY + rect.top - hidden, behavior: "smooth" });
  }
  const target = row.classList.contains("item-row") ? row : row.querySelector(".group-head");
  if (target) { target.classList.remove("flash"); void target.offsetWidth; target.classList.add("flash"); }
  const input = row.querySelector("input[type=text]");
  if (input) { input.focus({ preventScroll: true }); if (select) input.select(); }
}

/* ---------------------------- Actions ---------------------------- */
function addPhase() {
  const p = { id: uid(), name: `Phase ${state.phases.length + 1}`, color: PALETTE[state.phases.length % PALETTE.length], tasks: [], milestones: [] };
  state.phases.push(p);
  restructured();
  focusRow(p.id, true);
}

function addTask(p) {
  const last = p.tasks.reduce((mx, t) => (t.end > mx ? t.end : mx), "");
  const start = isoFromDay(nextWorkday(last ? dayNum(last) + 1 : dayNum(todayISO())));
  const t = { id: uid(), name: "Nouvelle tâche", start, end: addWorkdays(start, 10), color: null }; // 10 j ouvrés = 2 semaines
  p.tasks.push(t);
  restructured();
  focusRow(t.id, true);
}

/** Ajoute un jalon général (sans argument) ou un jalon dans la phase p. */
function addMilestone(p) {
  const m = { id: uid(), name: "Nouveau jalon", date: todayISO(), color: null, icon: DEFAULT_ICON };
  (p ? p.milestones : state.milestones).push(m);
  restructured();
  focusRow(m.id, true);
}

function movePhase(i, dir) {
  const j = i + dir;
  if (j < 0 || j >= state.phases.length) return;
  [state.phases[i], state.phases[j]] = [state.phases[j], state.phases[i]];
  restructured();
}

function deletePhase(p) {
  const parts = [];
  if (p.tasks.length) parts.push(`${p.tasks.length} tâche(s)`);
  if (p.milestones.length) parts.push(`${p.milestones.length} jalon(s)`);
  const msg = parts.length
    ? `Supprimer la phase « ${p.name} » et ses ${parts.join(" et ")} ?`
    : `Supprimer la phase « ${p.name} » ?`;
  if (!confirm(msg)) return;
  state.phases = state.phases.filter(x => x !== p);
  restructured();
}

function exportJSON() {
  const slug = (state.title || "timeline").normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "timeline";
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
  const a = h("a", { href: URL.createObjectURL(blob), download: `${slug}-${todayISO()}.json` });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function importJSON(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = normalize(JSON.parse(reader.result));
      if (!confirm("Remplacer la timeline actuelle par le contenu de ce fichier ?")) return;
      state = data;
      restructured();
      setStatus(`Importé depuis « ${file.name} »`);
    } catch (e) {
      alert("Impossible d'importer ce fichier : " + e.message);
    }
  };
  reader.readAsText(file);
}

/* ---------------------------- Démarrage ---------------------------- */
$("#title").addEventListener("input", e => { state.title = e.target.value; document.title = state.title || "Timeline perso"; save(); });
let viewScale = null; // échelle choisie dans l'onglet planning (propre à cet onglet)
$("#scale").addEventListener("change", e => {
  state.scale = e.target.value;
  if (VIEW_ONLY) viewScale = state.scale;
  changed();
});
$("#btn-open-view").addEventListener("click", () => {
  save(); // l'autre onglet part des données les plus récentes
  window.open(location.pathname + "?view=planning", "timeline-planning");
});
$("#btn-add-phase").addEventListener("click", addPhase);
$("#focus-pill").addEventListener("click", () => { focusPhaseId = null; renderAll(); });
$("#btn-add-ms").addEventListener("click", () => addMilestone());
$("#btn-export").addEventListener("click", exportJSON);
$("#btn-import").addEventListener("click", () => $("#file").click());
$("#file").addEventListener("change", e => { if (e.target.files[0]) importJSON(e.target.files[0]); e.target.value = ""; });
$("#btn-print").addEventListener("click", () => window.print());
$("#btn-clear").addEventListener("click", () => {
  if (!confirm("Tout effacer ? Pensez à « Exporter » avant si vous voulez garder une copie.")) return;
  state = { title: state.title, scale: state.scale, phases: [], milestones: [] };
  restructured();
});

/** Hauteur réelle de la barre du haut, pour figer la section Planning juste en dessous. */
function syncTopbarHeight() {
  document.documentElement.style.setProperty("--topbar-h", $(".topbar").offsetHeight + "px");
}
syncTopbarHeight();

let resizeFrame;
window.addEventListener("resize", () => {
  syncTopbarHeight();
  if (state.scale !== "fit") return;
  cancelAnimationFrame(resizeFrame);
  resizeFrame = requestAnimationFrame(renderChart);
});

if (VIEW_ONLY) {
  document.body.classList.add("view-planning");
  $("#title").readOnly = true;
}

renderAll();
save();

/* --- Onglet planning : mise à jour automatique dès que l'onglet principal enregistre --- */
if (VIEW_ONLY) {
  let lastRaw = localStorage.getItem(STORAGE_KEY);
  const syncFromStorage = () => {
    let raw;
    try { raw = localStorage.getItem(STORAGE_KEY); } catch (e) { return; }
    if (!raw || raw === lastRaw) return;
    lastRaw = raw;
    try {
      const next = normalize(JSON.parse(raw));
      if (viewScale) next.scale = viewScale;
      state = next;
      renderAll();
    } catch (e) { /* donnée en cours d'écriture : on réessaiera */ }
  };
  window.addEventListener("storage", e => { if (e.key === STORAGE_KEY) syncFromStorage(); }); // instantané
  setInterval(syncFromStorage, 1500); // filet de sécurité si l'événement n'arrive pas
  setStatus("Vue planning — mise à jour automatique");
}
