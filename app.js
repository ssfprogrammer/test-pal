// Test PAL — app estática. Progreso en localStorage.
const $app = document.getElementById("app");
const LS_KEY = "tpal-v1";
const LETRAS = "ABCDE";
const TEMAS_EXTRA = { politraumatizado: "Politraumatizado", "rodilla-traumatica": "Rodilla traumática", otros: "Otros", "psiq-otros": "Otros (urgencias, suicidio…)" };

let ALL = null;   // todas las asignaturas
let DATA = null;  // asignatura actual
let subjIds = new Set();
let byId = new Map();
let quiz = null; // sesión en curso
let tick = null;

// ---------- utilidades ----------
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const fmtTime = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const nota10 = (n) => (Math.round(n * 100) / 100).toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function load() {
  try { return Object.assign({ best: {}, hist: [], fallos: {}, cfg: { modo: "examen", penal: true, timer: true } }, JSON.parse(localStorage.getItem(LS_KEY) || "{}")); }
  catch { return { best: {}, hist: [], fallos: {}, cfg: { modo: "examen", penal: true, timer: true } }; }
}
let ST = load();
const save = () => { try { localStorage.setItem(LS_KEY, JSON.stringify(ST)); } catch { /* lleno o bloqueado */ } };

// Claves de notas: Trauma conserva las antiguas (compatibilidad)
const bestKey = (k) => (DATA.id === "trauma" ? k : `${DATA.id}:${k}`);
const histSubj = (x) => x.subj || "trauma";

function h(html) { $app.innerHTML = html; window.scrollTo(0, 0); }
function on(sel, ev, fn) { $app.querySelectorAll(sel).forEach((el) => el.addEventListener(ev, fn)); }
function stopTimer() { if (tick) { clearInterval(tick); tick = null; } }

function temaTitulo(slug) {
  const t = DATA.temas.find((x) => x.slug === slug);
  return t ? t.titulo : TEMAS_EXTRA[slug] || slug;
}

// ---------- portada ----------
function portada() {
  stopTimer(); quiz = null; DATA = null;
  if (location.hash) history.replaceState(null, "", location.pathname);
  document.title = "Tests de Medicina";
  h(`<h1>Elige asignatura</h1><div class="hero">${ALL.asignaturas.map((a) => {
    const n = a.temas.reduce((x, t) => x + t.preguntas.length, 0);
    return `<button class="card" data-subj="${esc(a.id)}"><span class="t">${esc(a.emoji)} ${esc(a.nombre)}</span><span class="m">${a.temas.length} temas · ${n} preguntas${a.banco.length ? ` · ${a.banco.length} de exámenes reales` : ""}</span></button>`;
  }).join("")}</div>`);
  on("[data-subj]", "click", (e) => abrir(e.currentTarget.dataset.subj));
}

function abrir(id) {
  const a = ALL.asignaturas.find((x) => x.id === id);
  if (!a) return portada();
  DATA = a;
  subjIds = new Set([...a.temas.flatMap((t) => t.preguntas.map((q) => q.id)), ...a.banco.map((q) => q.id)]);
  if (location.hash !== "#" + id) history.replaceState(null, "", "#" + id);
  document.title = `Test · ${a.nombre}`;
  home();
}

// ---------- inicio de asignatura ----------
function home() {
  stopTimer(); quiz = null;
  const total = DATA.temas.reduce((a, t) => a + t.preguntas.length, 0);
  const nFallos = Object.keys(ST.fallos).filter((id) => subjIds.has(id)).length;
  const grupos = {};
  for (const t of DATA.temas) (grupos[t.profesor === "Honrubia" ? "Otros" : t.profesor] ||= []).push(t);

  let html = `<p><button class="btn sec" id="back-subj">← Asignaturas</button></p><h1>${esc(DATA.emoji)} ${esc(DATA.nombre)}</h1>
  <p class="muted">${DATA.temas.length} temas · ${total} preguntas propias${DATA.banco.length ? ` · ${DATA.banco.length} preguntas de exámenes reales` : ""}</p>
  <div class="hero">
    <button class="card" data-go="simulacro"><span class="t">📝 Simulacro de examen final</span><span class="m">${DATA.simulacro.n} preguntas de todo el temario · ${DATA.simulacro.min} min · −0,33</span></button>
    ${DATA.banco.length ? `<button class="card" data-go="banco"><span class="t">📚 Exámenes reales</span><span class="m">Preguntas de años anteriores, por tema o al azar</span></button>` : ""}
    <button class="card" data-go="fallos" ${nFallos ? "" : "disabled"}><span class="t">🔁 Repasar mis fallos</span><span class="m">${nFallos ? `${nFallos} preguntas pendientes` : "Aún no tienes fallos guardados"}</span></button>
  </div>`;
  for (const [prof, temas] of Object.entries(grupos)) {
    html += `<h2>${esc(prof === "Otros" ? "Otros temas" : prof)}</h2><div class="grid">`;
    for (const t of temas) {
      const b = ST.best[bestKey(t.slug)];
      const badge = b == null ? "" : `<span class="badge ${b >= 5 ? "ok" : "bad"}">${nota10(b)}</span>`;
      html += `<button class="card" data-tema="${esc(t.slug)}"><span class="t">${esc(t.titulo)}${badge}</span><span class="m">${t.preguntas.length} preguntas</span></button>`;
    }
    html += `</div>`;
  }
  const hist = ST.hist.filter((x) => histSubj(x) === DATA.id);
  if (hist.length) {
    html += `<h2>Últimos intentos</h2><div class="panel">${hist.slice(-8).reverse().map((x) =>
      `<div class="row"><span class="badge ${x.nota >= 5 ? "ok" : "bad"}">${nota10(x.nota)}</span> ${esc(x.titulo)} <span class="muted">· ${x.n} preg. · ${new Date(x.f).toLocaleDateString("es-ES")}</span></div>`).join("")}
      <p><button class="btn sec" id="reset">Borrar mi progreso</button></p></div>`;
  }
  h(html);
  on("#back-subj", "click", portada);
  on("[data-tema]", "click", (e) => setup({ kind: "tema", slug: e.currentTarget.dataset.tema }));
  on("[data-go]", "click", (e) => {
    const g = e.currentTarget.dataset.go;
    if (g === "simulacro") setup({ kind: "simulacro" });
    if (g === "banco") setup({ kind: "banco" });
    if (g === "fallos") setup({ kind: "fallos" });
  });
  on("#reset", "click", () => {
    if (confirm("¿Seguro que quieres borrar todas tus notas y fallos guardados?")) { ST = load(); ST.best = {}; ST.hist = []; ST.fallos = {}; save(); home(); }
  });
}

// ---------- configuración ----------
function pool(src, bancoTema) {
  if (src.kind === "tema") return DATA.temas.find((t) => t.slug === src.slug).preguntas;
  if (src.kind === "simulacro") return DATA.temas.flatMap((t) => t.preguntas);
  if (src.kind === "banco") return bancoTema && bancoTema !== "todos" ? DATA.banco.filter((q) => q.tema === bancoTema) : DATA.banco;
  if (src.kind === "fallos") return Object.keys(ST.fallos).filter((id) => subjIds.has(id)).map((id) => byId.get(id)).filter(Boolean);
  return [];
}

function setup(src) {
  stopTimer();
  const cfg = ST.cfg;
  let titulo, desc;
  if (src.kind === "tema") { const t = DATA.temas.find((x) => x.slug === src.slug); titulo = t.titulo; desc = `${t.profesor !== "Otros" ? t.profesor + " · " : ""}${t.pdf}`; }
  if (src.kind === "simulacro") { titulo = "Simulacro de examen final"; desc = `Igual que el examen real: ${DATA.simulacro.n} preguntas, ${DATA.simulacro.min} minutos, una sola correcta y −0,33 por fallo.`; }
  if (src.kind === "banco") { titulo = "Exámenes reales"; desc = "Preguntas de exámenes de años anteriores. Las marcadas como «no oficial» las ha resuelto el asistente con el temario."; }
  if (src.kind === "fallos") { titulo = "Repasar mis fallos"; desc = "Cuando aciertes una pregunta aquí, sale de la lista."; }

  const bancoTemas = src.kind === "banco" ? [...new Set(DATA.banco.map((q) => q.tema))].sort((a, b) => temaTitulo(a).localeCompare(temaTitulo(b), "es")) : [];
  const fixed = src.kind === "simulacro";

  h(`<h1>${esc(titulo)}</h1><p class="muted">${esc(desc)}</p>
  <div class="panel">
    ${src.kind === "banco" ? `<p><label>Tema: <select id="btema"><option value="todos">Todos (${DATA.banco.length})</option>${bancoTemas.map((s) => `<option value="${esc(s)}">${esc(temaTitulo(s))} (${DATA.banco.filter((q) => q.tema === s).length})</option>`).join("")}</select></label></p>` : ""}
    ${fixed ? "" : `<p>Modo:&nbsp; <span class="seg" id="modo"><button data-v="examen" class="${cfg.modo === "examen" ? "on" : ""}">Examen</button><button data-v="estudio" class="${cfg.modo === "estudio" ? "on" : ""}">Estudio</button></span></p>
    <p class="muted" id="modo-desc"></p>
    <p>Nº de preguntas: <select id="num"></select></p>`}
    <div class="opts">
      <label><input type="checkbox" id="penal" ${cfg.penal || fixed ? "checked" : ""} ${fixed ? "disabled" : ""}> Penalizar fallos (−0,33 con 4 opciones)</label>
      <label id="timer-l"><input type="checkbox" id="timer" ${cfg.timer || fixed ? "checked" : ""} ${fixed ? "disabled" : ""}> Cronómetro (1,5 min por pregunta, como el examen real)</label>
    </div>
    <div class="row"><button class="btn" id="go">Empezar</button><button class="btn sec" id="back">Volver</button></div>
  </div>`);

  let modo = fixed ? "examen" : cfg.modo;
  const refresh = () => {
    const desc = $app.querySelector("#modo-desc");
    if (desc) desc.textContent = modo === "examen" ? "Contestas todo y ves la nota y las soluciones al final." : "Ves si aciertas y la explicación nada más contestar.";
    const tl = $app.querySelector("#timer-l"); if (tl) tl.hidden = modo === "estudio";
    const sel = $app.querySelector("#num");
    if (sel) {
      const n = pool(src, $app.querySelector("#btema")?.value).length;
      const ops = [10, 20, 30, 50].filter((x) => x < n);
      sel.innerHTML = ops.map((x) => `<option value="${x}">${x}</option>`).join("") + `<option value="${n}" selected>Todas (${n})</option>`;
      $app.querySelector("#go").disabled = n === 0;
    }
  };
  refresh();
  on("#modo button", "click", (e) => { modo = e.currentTarget.dataset.v; $app.querySelectorAll("#modo button").forEach((b) => b.classList.toggle("on", b.dataset.v === modo)); refresh(); });
  on("#btema", "change", refresh);
  on("#back", "click", home);
  on("#go", "click", () => {
    const penal = $app.querySelector("#penal").checked, timer = modo === "examen" && $app.querySelector("#timer").checked;
    if (!fixed) { ST.cfg = { modo, penal, timer }; save(); }
    const bt = $app.querySelector("#btema")?.value;
    let qs = shuffle(pool(src, bt));
    const n = fixed ? DATA.simulacro.n : Number($app.querySelector("#num").value);
    qs = qs.slice(0, n);
    start({ src, titulo: src.kind === "banco" && bt && bt !== "todos" ? `Exámenes reales · ${temaTitulo(bt)}` : titulo, qs, modo, penal, timer, segs: fixed ? DATA.simulacro.min * 60 : Math.round(qs.length * 90) });
  });
}

// ---------- examen ----------
function start({ src, titulo, qs, modo, penal, timer, segs }) {
  quiz = {
    src, titulo, modo, penal, i: 0, terminado: false,
    items: qs.map((q) => ({ q, orden: shuffle(q.o.map((_, k) => k)), resp: null, flag: false })),
    restante: timer ? segs : null,
  };
  if (timer) {
    tick = setInterval(() => {
      quiz.restante--;
      const el = document.getElementById("timer");
      if (el) { el.textContent = fmtTime(Math.max(0, quiz.restante)); el.classList.toggle("low", quiz.restante < 300); }
      if (quiz.restante <= 0) { stopTimer(); finish(); }
    }, 1000);
  }
  renderQ();
}

function renderQ() {
  const { items, i, modo } = quiz;
  const it = items[i], q = it.q;
  const reveal = modo === "estudio" && it.resp !== null;
  const answered = items.filter((x) => x.resp !== null).length;
  const meta = q.f ? `${q.f.join(" · ")}${q.of ? "" : " · respuesta no oficial"}` : q.s ? esc(q.s) : "";

  h(`<div class="qhead"><span>${esc(quiz.titulo)}</span>${quiz.restante != null ? `<span class="timer" id="timer">${fmtTime(quiz.restante)}</span>` : ""}</div>
  <div class="bar"><i id="bar"></i></div>
  <div class="panel">
    <div class="qhead"><span>Pregunta ${i + 1} de ${items.length}${meta ? ` · <span class="muted">${esc(meta)}</span>` : ""}</span>
    ${modo === "examen" ? `<button class="flagbtn ${it.flag ? "on" : ""}" id="flag">⚑ ${it.flag ? "Marcada" : "Marcar"}</button>` : ""}</div>
    <p class="enun">${esc(q.e)}</p>
    ${it.orden.map((k, pos) => {
      let cls = "";
      if (reveal) cls = k === q.c ? "ok" : k === it.resp ? "bad" : "";
      else if (it.resp === k) cls = "sel";
      return `<button class="choice ${cls}" data-k="${k}" ${reveal ? "disabled" : ""}><span class="l">${LETRAS[pos]}</span><span>${esc(q.o[k])}</span></button>`;
    }).join("")}
    ${reveal ? explHtml(q) : ""}
    <div class="nav">
      <button class="btn sec" id="prev" ${i === 0 ? "disabled" : ""}>← Anterior</button>
      ${modo === "examen" && it.resp !== null ? `<button class="btn sec" id="clear">Dejar en blanco</button>` : ""}
      ${i < items.length - 1 ? `<button class="btn" id="next">Siguiente →</button>` : `<button class="btn" id="end">Terminar</button>`}
    </div>
  </div>
  <div class="dots">${items.map((x, k) => {
    let c = k === i ? "cur " : "";
    if (modo === "estudio" && x.resp !== null) c += x.resp === x.q.c ? "ok" : "bad";
    else if (x.resp !== null) c += "ans";
    if (x.flag) c += " flag";
    return `<button class="${c}" data-go="${k}">${k + 1}</button>`;
  }).join("")}</div>
  <p class="row"><button class="btn sec" id="end2">Terminar ${modo === "examen" ? "y corregir" : ""}</button><span class="muted">${answered}/${items.length} contestadas</span></p>`);

  document.getElementById("bar").style.width = `${(answered / items.length) * 100}%`;
  on(".choice", "click", (e) => {
    if (reveal) return;
    const k = Number(e.currentTarget.dataset.k);
    it.resp = modo === "examen" && it.resp === k ? null : k;
    if (modo === "estudio") registrarFallo(q, k === q.c);
    renderQ();
  });
  on("#flag", "click", () => { it.flag = !it.flag; renderQ(); });
  on("#clear", "click", () => { it.resp = null; renderQ(); });
  on("#prev", "click", () => { quiz.i--; renderQ(); });
  on("#next", "click", () => { quiz.i++; renderQ(); });
  on("[data-go]", "click", (e) => { quiz.i = Number(e.currentTarget.dataset.go); renderQ(); });
  const end = () => {
    const blancos = items.filter((x) => x.resp === null).length;
    if (blancos && !confirm(`Te quedan ${blancos} preguntas en blanco. ¿Terminar igualmente?`)) return;
    finish();
  };
  on("#end", "click", end); on("#end2", "click", end);
}

function explHtml(q) {
  const src = q.p ? `PDF pág. ${q.p}` : q.f ? q.f.join(" · ") : "";
  return `<div class="expl">${esc(q.x || "Sin explicación.")}${src ? `<span class="src">${esc(src)}</span>` : ""}</div>`;
}

function registrarFallo(q, acierto) {
  if (acierto) delete ST.fallos[q.id]; else ST.fallos[q.id] = 1;
  save();
}

function finish() {
  stopTimer();
  const { items, penal, modo, src } = quiz;
  quiz.terminado = true;
  let ok = 0, bad = 0, blank = 0, neto = 0;
  for (const it of items) {
    if (it.resp === null) { blank++; continue; }
    if (it.resp === it.q.c) { ok++; neto += 1; } else { bad++; neto -= penal ? 1 / (it.q.o.length - 1) : 0; }
    if (modo === "examen") registrarFallo(it.q, it.resp === it.q.c);
  }
  const nota = Math.max(0, (neto / items.length) * 10);
  const key = bestKey(src.kind === "tema" ? src.slug : src.kind);
  if (ST.best[key] == null || nota > ST.best[key]) ST.best[key] = nota;
  ST.hist.push({ subj: DATA.id, titulo: quiz.titulo, nota, n: items.length, f: Date.now() });
  ST.hist = ST.hist.slice(-50);
  save();
  results({ ok, bad, blank, nota });
}

function results({ ok, bad, blank, nota }) {
  const { items } = quiz;
  let filtro = "todas";
  const draw = () => {
    const lista = items.map((it, n) => ({ it, n })).filter(({ it }) =>
      filtro === "todas" || (filtro === "fallos" && it.resp !== null && it.resp !== it.q.c) || (filtro === "blanco" && it.resp === null));
    h(`<h1>${nota >= 5 ? "✅" : "❌"} Nota: ${nota10(nota)} / 10</h1>
    <p class="muted">${esc(quiz.titulo)}${quiz.penal ? " · con penalización −0,33" : " · sin penalización"}</p>
    <div class="score"><div class="ok"><b>${ok}</b>Aciertos</div><div class="bad"><b>${bad}</b>Fallos</div><div><b>${blank}</b>En blanco</div><div><b>${items.length}</b>Total</div></div>
    <div class="row"><button class="btn" id="again">Repetir</button><button class="btn sec" id="home">Inicio</button>
      <span class="seg" id="filtro"><button data-v="todas">Todas</button><button data-v="fallos">Fallos</button><button data-v="blanco">En blanco</button></span></div>
    <div class="rev">${lista.map(({ it, n }) => `<div class="panel item">
      <p class="muted">Pregunta ${n + 1} · ${it.resp === null ? "en blanco" : it.resp === it.q.c ? "✅ acierto" : "❌ fallo"}</p>
      <p class="enun">${esc(it.q.e)}</p>
      ${it.orden.map((k, pos) => `<div class="choice ${k === it.q.c ? "ok" : k === it.resp ? "bad" : ""}"><span class="l">${LETRAS[pos]}</span><span>${esc(it.q.o[k])}</span></div>`).join("")}
      ${explHtml(it.q)}</div>`).join("") || `<p class="muted">Nada que mostrar.</p>`}</div>`);
    $app.querySelectorAll("#filtro button").forEach((b) => b.classList.toggle("on", b.dataset.v === filtro));
    on("#filtro button", "click", (e) => { filtro = e.currentTarget.dataset.v; draw(); });
    on("#again", "click", () => setup(quiz.src));
    on("#home", "click", home);
  };
  draw();
}

// ---------- arranque ----------
document.getElementById("home-btn").addEventListener("click", () => {
  if (quiz && !quiz.terminado && !confirm("¿Salir del test? Se perderán las respuestas de este intento.")) return;
  DATA ? home() : portada();
});
window.addEventListener("hashchange", () => {
  if (!ALL || (quiz && !quiz.terminado)) return;
  const id = location.hash.slice(1);
  if (!id) portada(); else if (!DATA || DATA.id !== id) abrir(id);
});
window.addEventListener("beforeunload", (e) => { if (quiz && !quiz.terminado) e.preventDefault(); });

fetch("data.json", { cache: "no-cache" })
  .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
  .then((d) => {
    ALL = d;
    for (const a of d.asignaturas) {
      for (const t of a.temas) for (const q of t.preguntas) byId.set(q.id, q);
      for (const q of a.banco) byId.set(q.id, q);
    }
    const h0 = location.hash.slice(1);
    if (d.asignaturas.some((a) => a.id === h0)) abrir(h0);
    else if (d.asignaturas.length === 1) abrir(d.asignaturas[0].id);
    else portada();
  })
  .catch(() => h(`<p>No se han podido cargar las preguntas. Recarga la página.</p>`));
