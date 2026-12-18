/* CastTrail – TVmaze demo
 * Flow: /search/shows -> /shows/{id}/cast -> /people/{id}/castcredits?embed=show
 */
"use strict";
const API = "https://api.tvmaze.com";

const state = { show: null, cast: [], person: null, credits: [], genre: "all", sort: "new", req: { search: 0, cast: 0, credits: 0 } };

const $ = (id) => document.getElementById(id);
const els = {
  form: $("search-form"), input: $("search-input"), searchStatus: $("search-status"), results: $("results"),
  castSection: $("cast-section"), castStatus: $("cast-status"), castList: $("cast-list"),
  credSection: $("credits-section"), credStatus: $("credits-status"), credBody: $("credits-body"),
  summary: $("summary-text"), genre: $("genre-select"), sort: $("sort-select"),
  canvas: $("genre-chart"), tableBody: document.querySelector("#genre-table tbody"), credList: $("credit-list")
};

const PLACEHOLDER = "data:image/svg+xml;utf8," + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><rect width="100%" height="100%" fill="#d3deee"/>' +
  '<text x="50%" y="50%" text-anchor="middle" fill="#4a5a78" font-family="sans-serif" font-size="14">No image</text></svg>');

// ---------- helpers ----------
const showMeta = (s) =>
  `${s.premiered ? s.premiered.slice(0, 4) : "Year unknown"} • ${s.language || "Language unknown"} • ${s.genres && s.genres.length ? s.genres.join(", ") : "No genre listed"}`;
const errMsg = (err) => err instanceof TypeError ? "Could not reach TVmaze. Check your connection." : err.message;

function setStatus(el, message, { loading = false, error = false, retry = null } = {}) {
  el.textContent = "";
  el.classList.toggle("error", error);
  if (!message) return;
  if (loading) { const sp = document.createElement("span"); sp.className = "spinner-inline"; sp.setAttribute("aria-hidden", "true"); el.appendChild(sp); }
  el.appendChild(document.createTextNode(message));
  if (retry) {
    const b = document.createElement("button");
    b.type = "button"; b.className = "btn btn-sm btn-outline-danger ms-3"; b.textContent = "Retry";
    b.addEventListener("click", retry); el.appendChild(b);
  }
}
async function getJson(path) {
  const res = await fetch(API + path);
  if (res.status === 429) throw new Error("TVmaze is rate limiting requests. Wait a few seconds and retry.");
  if (!res.ok) throw new Error(`TVmaze returned an error (status ${res.status}).`);
  return res.json();
}
function img(src, alt = "") {
  const i = document.createElement("img");
  i.alt = alt; i.loading = "lazy";
  i.addEventListener("error", () => { i.src = PLACEHOLDER; }, { once: true });
  i.src = src || PLACEHOLDER;
  return i;
}
function textSpan(cls, txt) { const s = document.createElement("span"); s.className = cls; s.textContent = txt; return s; }

// ---------- 1. search ----------
async function runSearch(q) {
  const id = ++state.req.search;
  setStatus(els.searchStatus, `Searching for “${q}”…`, { loading: true });
  els.results.textContent = "";
  try {
    const data = await getJson(`/search/shows?q=${encodeURIComponent(q)}`);
    if (id !== state.req.search) return;
    const shows = data.map((d) => d.show);
    if (!shows.length) { setStatus(els.searchStatus, `No shows found for “${q}”. Check the spelling or try a shorter title.`); return; }
    setStatus(els.searchStatus, `${shows.length} result${shows.length === 1 ? "" : "s"} for “${q}”. Choose one.`);
    shows.forEach((show) => {
      const li = document.createElement("li");
      const btn = document.createElement("button");
      btn.type = "button"; btn.className = "pick-btn"; btn.dataset.id = show.id;
      btn.setAttribute("aria-pressed", "false");
      const txt = document.createElement("span");
      txt.append(textSpan("t", show.name), textSpan("m", showMeta(show)));
      btn.append(img(show.image && show.image.medium), txt);
      btn.addEventListener("click", () => selectShow(show));
      li.appendChild(btn); els.results.appendChild(li);
    });
  } catch (err) {
    if (id !== state.req.search) return;
    setStatus(els.searchStatus, errMsg(err), { error: true, retry: () => runSearch(q) });
  }
}

// ---------- 2. cast of selected show ----------
async function selectShow(show) {
  const id = ++state.req.cast;
  state.req.credits++; // cancel any pending credits request
  Object.assign(state, { show, cast: [], person: null, credits: [] });
  els.results.querySelectorAll(".pick-btn").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.id) === show.id)));
  els.castSection.hidden = false; els.credSection.hidden = true; els.castList.textContent = "";
  setStatus(els.castStatus, `Loading cast of ${show.name}…`, { loading: true });
  els.castSection.scrollIntoView({ behavior: "smooth", block: "start" });
  try {
    const cast = await getJson(`/shows/${show.id}/cast`);
    if (id !== state.req.cast) return;
    // de-duplicate people (some appear for several roles)
    const seen = new Set();
    state.cast = cast.filter((c) => !seen.has(c.person.id) && seen.add(c.person.id));
    if (!state.cast.length) { setStatus(els.castStatus, `TVmaze has no cast listed for ${show.name}.`); return; }
    setStatus(els.castStatus, `${state.cast.length} cast members in ${show.name}. Choose one to see their other shows.`);
    state.cast.forEach((c) => {
      const li = document.createElement("li");
      const btn = document.createElement("button");
      btn.type = "button"; btn.className = "pick-btn cast-btn"; btn.dataset.id = c.person.id;
      btn.setAttribute("aria-pressed", "false");
      btn.append(img(c.person.image && c.person.image.medium), textSpan("t", c.person.name),
        textSpan("m", c.character && c.character.name ? `as ${c.character.name}` : "Character unknown"));
      btn.addEventListener("click", () => selectPerson(c.person));
      li.appendChild(btn); els.castList.appendChild(li);
    });
  } catch (err) {
    if (id !== state.req.cast) return;
    setStatus(els.castStatus, `Could not load the cast of ${show.name}. ${errMsg(err)}`, { error: true, retry: () => selectShow(show) });
  }
}

// ---------- 3. other shows for the chosen person ----------
async function selectPerson(person) {
  const id = ++state.req.credits;
  Object.assign(state, { person, credits: [], genre: "all" });
  els.castList.querySelectorAll(".pick-btn").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.id) === person.id)));
  els.credSection.hidden = false; els.credBody.hidden = true;
  setStatus(els.credStatus, `Finding other shows with ${person.name}…`, { loading: true });
  els.credSection.scrollIntoView({ behavior: "smooth", block: "start" });
  try {
    const data = await getJson(`/people/${person.id}/castcredits?embed=show`);
    if (id !== state.req.credits) return;
    const seen = new Set();
    state.credits = data.map((d) => d._embedded && d._embedded.show).filter(Boolean)
      .filter((s) => s.id !== state.show.id && !seen.has(s.id) && seen.add(s.id)); // exclude the selected show, de-dupe
    if (!state.credits.length) { setStatus(els.credStatus, `${person.name} has no other shows listed on TVmaze.`); return; }
    setStatus(els.credStatus, "");
    renderGenreSelect();
    update();
    els.credBody.hidden = false;
  } catch (err) {
    if (id !== state.req.credits) return;
    setStatus(els.credStatus, `Could not load shows for ${person.name}. ${errMsg(err)}`, { error: true, retry: () => selectPerson(person) });
  }
}

// ---------- data processing ----------
function genreCounts() {
  const map = new Map();
  state.credits.forEach((s) => {
    const gs = s.genres && s.genres.length ? s.genres : ["Uncategorised"];
    gs.forEach((g) => map.set(g, (map.get(g) || 0) + 1));
  });
  return [...map.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}
function visibleShows() {
  let list = state.credits.filter((s) => state.genre === "all" ||
    (s.genres && s.genres.length ? s.genres : ["Uncategorised"]).includes(state.genre));
  const year = (s) => (s.premiered ? Number(s.premiered.slice(0, 4)) : 0);
  const sorters = { new: (a, b) => year(b) - year(a), old: (a, b) => (year(a) || 9999) - (year(b) || 9999), az: (a, b) => a.name.localeCompare(b.name) };
  return list.sort(sorters[state.sort]);
}

// ---------- render ----------
function renderGenreSelect() {
  els.genre.textContent = "";
  els.genre.add(new Option(`All genres (${state.credits.length} shows)`, "all"));
  genreCounts().forEach(([g, n]) => els.genre.add(new Option(`${g} (${n})`, g)));
  els.genre.value = state.genre;
}
function update() {
  const counts = genreCounts(), shows = visibleShows();
  const label = state.genre === "all" ? "all genres" : state.genre;
  els.summary.textContent = `${state.person.name} appears in ${state.credits.length} other show${state.credits.length === 1 ? "" : "s"} across ${counts.length} genre${counts.length === 1 ? "" : "s"}. Showing ${shows.length} for ${label}.`;

  els.tableBody.textContent = "";
  counts.forEach(([g, n]) => {
    const tr = document.createElement("tr"); if (state.genre === g) tr.className = "table-warning";
    const th = document.createElement("th"); th.scope = "row"; th.textContent = g;
    const td = document.createElement("td"); td.className = "text-end"; td.textContent = n;
    tr.append(th, td); els.tableBody.appendChild(tr);
  });

  els.credList.textContent = "";
  shows.forEach((s) => {
    const li = document.createElement("li"); const card = document.createElement("article"); card.className = "credit-card";
    const txt = document.createElement("div");
    txt.append(textSpan("t", s.name), textSpan("m", showMeta(s)));
    card.append(img(s.image && s.image.medium), txt); li.appendChild(card); els.credList.appendChild(li);
  });

  drawChart(counts);
  els.canvas.setAttribute("aria-label", `Bar chart of ${state.person.name}'s other shows by genre: ` + counts.map(([g, n]) => `${g}, ${n}`).join("; ") + ".");
}
function drawChart(counts) {
  const cv = els.canvas, W = cv.parentElement.clientWidth || 600, H = 240, dpr = window.devicePixelRatio || 1;
  cv.width = W * dpr; cv.height = H * dpr; cv.style.height = H + "px";
  const ctx = cv.getContext("2d"); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
  const css = getComputedStyle(document.documentElement);
  const ink = css.getPropertyValue("--ink").trim(), muted = css.getPropertyValue("--muted-bar").trim(), hi = css.getPropertyValue("--highlight").trim();
  const data = counts.slice(0, 8); // top 8 genres keeps labels readable
  const pad = { l: 30, r: 10, t: 16, b: 52 }, pw = W - pad.l - pad.r, ph = H - pad.t - pad.b;
  const max = Math.max(...data.map((d) => d[1]), 1), slot = pw / data.length, bw = Math.min(46, slot * 0.7);
  ctx.font = "12px sans-serif"; ctx.strokeStyle = "#d3deee"; ctx.textAlign = "right"; ctx.fillStyle = ink;
  for (let i = 0; i <= 4; i++) { const v = Math.round(max / 4 * i), y = pad.t + ph - v / max * ph;
    ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(W - pad.r, y); ctx.stroke(); ctx.fillText(v, pad.l - 6, y + 4); }
  ctx.textAlign = "center";
  data.forEach(([g, n], i) => {
    const h = n / max * ph, x = pad.l + slot * i + (slot - bw) / 2, y = pad.t + ph - h;
    ctx.fillStyle = state.genre === g ? hi : (state.genre === "all" ? ink : muted);
    ctx.fillRect(x, y, bw, h);
    ctx.fillStyle = ink; ctx.fillText(n, x + bw / 2, y - 4);
    ctx.save(); ctx.translate(x + bw / 2, pad.t + ph + 12); ctx.rotate(Math.PI / 6); ctx.textAlign = "left";
    ctx.fillText(g.length > 11 ? g.slice(0, 10) + "…" : g, 0, 0); ctx.restore();
  });
}

// ---------- events ----------
els.form.addEventListener("submit", (e) => {
  e.preventDefault();
  const q = els.input.value.trim();
  if (!q) { setStatus(els.searchStatus, "Enter a show title to search.", { error: true }); els.results.textContent = ""; els.input.focus(); return; }
  runSearch(q);
});
els.genre.addEventListener("change", () => { state.genre = els.genre.value; update(); });
els.sort.addEventListener("change", () => { state.sort = els.sort.value; update(); });
window.addEventListener("resize", () => { if (state.credits.length && !els.credBody.hidden) drawChart(genreCounts()); });

// ================= Homepage: schedule carousels =================
const railEls = {};
document.querySelectorAll(".rail").forEach((r) => {
  railEls[r.dataset.rail] = { status: r.querySelector(".rail-status"), track: r.querySelector(".rail-track"), heading: r.querySelector("h3") };
  r.querySelectorAll("[data-dir]").forEach((b) => b.addEventListener("click", () => {
    const t = railEls[r.dataset.rail].track, smooth = !matchMedia("(prefers-reduced-motion: reduce)").matches;
    t.scrollBy({ left: Number(b.dataset.dir) * t.clientWidth * 0.8, behavior: smooth ? "smooth" : "auto" });
  }));
});
const home = { date: "", country: "US", genre: "all", items: { tv: [], web: [] }, req: { tv: 0, web: 0 } };
const dateEl = $("date-input"), countryEl = $("country-select"), chipsEl = $("genre-chips");

const isoDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const prettyDate = (iso) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" }); };
function shiftDay(n) { const [y, m, d] = home.date.split("-").map(Number); setDate(isoDate(new Date(y, m - 1, d + n))); }
function setDate(iso) { home.date = iso; dateEl.value = iso; loadRails(); }
function time12(t) { if (!t) return ""; const [h, m] = t.split(":").map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`; }

async function loadRail(key) {
  const id = ++home.req[key], r = railEls[key];
  const path = key === "tv" ? `/schedule?country=${home.country}&date=${home.date}` : `/schedule/web?date=${home.date}&country=${home.country}`;
  r.track.textContent = "";
  setStatus(r.status, "Loading schedule…", { loading: true });
  try {
    const data = await getJson(path);
    if (id !== home.req[key]) return;
    const seen = new Set(), items = [];
    data.forEach((ep) => {
      const show = ep.show || (ep._embedded && ep._embedded.show);
      if (!show || seen.has(show.id)) return; // one card per show
      seen.add(show.id); items.push({ show, ep });
    });
    items.sort((a, b) => (a.ep.airtime || "99").localeCompare(b.ep.airtime || "99"));
    home.items[key] = items;
    renderRail(key);
    buildChips();
  } catch (err) {
    if (id !== home.req[key]) return;
    home.items[key] = [];
    setStatus(r.status, `Could not load the schedule. ${errMsg(err)}`, { error: true, retry: () => loadRail(key) });
  }
}
function renderRail(key) {
  const r = railEls[key], all = home.items[key];
  const list = all.filter(({ show }) => home.genre === "all" || (show.genres || []).includes(home.genre));
  r.track.textContent = "";
  const nice = prettyDate(home.date);
  r.heading.textContent = `${key === "tv" ? "On TV" : "Streaming"} · ${nice}`;
  if (!all.length) { setStatus(r.status, `No ${key === "tv" ? "TV" : "streaming"} listings found for ${nice}.`); return; }
  if (!list.length) { setStatus(r.status, `No ${home.genre} shows on this day. Choose another genre or date.`); return; }
  setStatus(r.status, `${list.length} show${list.length === 1 ? "" : "s"}.`);
  list.forEach(({ show, ep }) => {
    const li = document.createElement("li"), b = document.createElement("button");
    b.type = "button"; b.className = "rail-card";
    const body = document.createElement("span"); body.className = "body d-block";
    const net = (show.network && show.network.name) || (show.webChannel && show.webChannel.name) || "";
    const bits = [ep.season ? `S${ep.season}E${ep.number || "?"}` : "", time12(ep.airtime), net].filter(Boolean).join(" • ");
    body.append(textSpan("t", show.name), textSpan("m", bits || "Details unavailable"));
    b.append(img(show.image && show.image.medium, ""), body);
    b.setAttribute("aria-label", `${show.name}. ${bits}. Open cast.`);
    b.addEventListener("click", () => selectShow(show));
    li.appendChild(b); r.track.appendChild(li);
  });
}
function buildChips() {
  const counts = new Map();
  [...home.items.tv, ...home.items.web].forEach(({ show }) => (show.genres || []).forEach((g) => counts.set(g, (counts.get(g) || 0) + 1)));
  const genres = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map((e) => e[0]);
  if (home.genre !== "all" && !genres.includes(home.genre)) home.genre = "all";
  chipsEl.textContent = "";
  ["all", ...genres].forEach((g) => {
    const c = document.createElement("button");
    c.type = "button"; c.className = "chip"; c.textContent = g === "all" ? "All" : g;
    c.setAttribute("aria-pressed", String(home.genre === g));
    c.addEventListener("click", () => { home.genre = g; buildChips(); renderRail("tv"); renderRail("web"); });
    chipsEl.appendChild(c);
  });
}
function loadRails() { loadRail("tv"); loadRail("web"); }

dateEl.addEventListener("change", () => { if (dateEl.value) setDate(dateEl.value); });
countryEl.addEventListener("change", () => { home.country = countryEl.value; loadRails(); });
$("day-prev").addEventListener("click", () => shiftDay(-1));
$("day-next").addEventListener("click", () => shiftDay(1));
$("day-today").addEventListener("click", () => setDate(isoDate(new Date())));
setDate(isoDate(new Date()));