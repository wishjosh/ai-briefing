"use strict";
const view = document.getElementById("view");

// 글자 크기는 기기마다 따로 기억한다. %로 바꾸므로 브라우저에서 정한 글자 크기에 곱해진다.
const SIZES = Array.from({ length: 19 }, (_, i) => 85 + i * 5); // 85~175%, 5%씩
let size = 100;
function resize(next) {
  size = SIZES.includes(next) ? next : 100;
  document.documentElement.style.fontSize = size === 100 ? "" : size + "%";
  document.getElementById("scale").textContent = size + "%";
  document.getElementById("smaller").disabled = size === SIZES[0];
  document.getElementById("larger").disabled = size === SIZES.at(-1);
}
for (const [id, step] of [["smaller", -1], ["larger", 1]]) {
  document.getElementById(id).addEventListener("click", () => {
    resize(SIZES[SIZES.indexOf(size) + step]);
    try { localStorage.setItem("size", size); } catch { /* 저장을 막아 둔 기기에서는 이번에만 적용한다. */ }
  });
}
try { resize(Number(localStorage.getItem("size"))); } catch { resize(100); }

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function el(tag, text, cls) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}

// 휴대폰의 시간대와 관계없이 한국 시간으로 판단한다.
function now() {
  const k = new Date(Date.now() + 9 * 3600 * 1000);
  return { date: k.toISOString().slice(0, 10), day: k.getUTCDay() };
}

function longDate(date) {
  const d = new Date(date + "T00:00:00Z");
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${"일월화수목금토"[d.getUTCDay()]}요일`;
}

async function load(name) {
  const res = await fetch(`data/${name}.json?t=${Date.now()}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`${name}: ${res.status}`);
  return res.json();
}

function sources(list) {
  const ul = el("ul", "", "src");
  for (const s of list || []) {
    if (!/^https:\/\//.test(s.url)) continue;
    const li = el("li");
    const a = el("a", s.name);
    a.href = s.url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    li.append(a);
    if (s.date) li.append(" ", el("span", s.date));
    ul.append(li);
  }
  return ul;
}

// 다른 AI와 이어서 논의할 수 있게 글과 원문 주소를 한 번에 복사한다. 요약의 실수가 사실로 굳지 않도록 확인을 부탁하는 말을 앞에 둔다.
function copyText(item) {
  const points = (item.points || []).map((p) => (p.label ? p.label + ": " : "") + p.text);
  const links = (item.sources || []).filter((s) => /^https:\/\//.test(s.url)).map((s) => `- ${s.name}${s.date ? `, ${s.date}` : ""}\n  ${s.url}`);
  return [
    "아래는 AI가 요약한 글이다. 가능하면 원문을 열어 요약이 맞는지 먼저 확인하고, 열지 못했다면 그 사실을 밝힌다. 그다음 맨 아래 질문에 답한다.",
    "제목: " + item.title,
    ["요약과 본문:", item.brief, ...points].filter(Boolean).join("\n"),
    ...(links.length ? ["원문:\n" + links.join("\n")] : []),
    "질문: ",
  ].join("\n\n");
}

async function toClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // 새 방식을 막아 둔 앱 안의 브라우저에서는 옛 방식으로 복사한다.
    const area = el("textarea", "", "offscreen");
    area.value = text;
    area.readOnly = true;
    document.body.append(area);
    area.select();
    let done = false;
    try { done = document.execCommand("copy"); } catch { /* 아래에서 실패로 알린다. */ }
    area.remove();
    return done;
  }
}

function copyButton(item) {
  const label = "글과 원문 링크 복사";
  const button = el("button", "", "copy");
  const words = el("span", label);
  words.setAttribute("aria-live", "polite");
  button.type = "button";
  button.append(words);
  let timer;
  button.addEventListener("click", async () => {
    const done = await toClipboard(copyText(item));
    button.focus({ preventScroll: true });
    words.textContent = done ? "복사 완료" : "복사 실패";
    clearTimeout(timer);
    timer = setTimeout(() => { words.textContent = label; }, 2500);
  });
  return button;
}

let serial = 0;
// button으로 여닫는 접힌 칸을 만들고, 칸과 여닫는 함수를 돌려준다.
function folded(button, content) {
  const fold = el("div", "", "fold");
  const clip = el("div");
  clip.append(content);
  fold.append(clip);
  fold.id = "fold" + ++serial;
  button.setAttribute("aria-controls", fold.id);
  const set = (open) => {
    fold.classList.toggle("on", open);
    fold.inert = !open;
    button.setAttribute("aria-expanded", String(open));
  };
  set(false);
  return [fold, set];
}

// row를 누르면 바로 아래에서 content가 펼쳐지게 묶고, 여닫는 함수를 돌려준다.
function foldable(box, row, content) {
  const [fold, set] = folded(row, content);
  box.append(row, fold);
  return () => set(box.classList.toggle("open"));
}

function details(item) {
  const body = el("div", "", "body");
  for (const p of item.points || []) {
    const para = el("p");
    if (p.label) para.append(el("strong", p.label + " "));
    para.append(p.text);
    body.append(para);
  }
  body.append(sources(item.sources), copyButton(item));
  return body;
}

function entry(item, label) {
  const box = el("div", "", "entry");
  const row = el("button", "", "row");
  row.type = "button";
  if (label) row.append(el("span", label, "label"));
  row.append(el("span", item.title, "title"), el("span", item.brief, "brief"), el("span", "", "mark"));
  row.addEventListener("click", foldable(box, row, details(item)));
  return box;
}

// 분야별 글은 제목만 보인다. '요약'을 누르면 간략한 설명만, 제목을 누르면 전체 설명이 펼쳐진다.
function briefEntry(item, label) {
  const box = el("div", "", "entry");
  const head = el("div", "", "head");
  const row = el("button", "", "row");
  row.type = "button";
  if (label) row.append(el("span", label, "label"));
  row.append(el("span", item.title, "title"));
  const peek = el("button", "", "peek");
  peek.type = "button";
  peek.setAttribute("aria-label", `요약: ${item.title}`);
  peek.append(el("span", "요약"), el("span", "", "mark"));
  head.append(row, peek);
  const [brief, setBrief] = folded(peek, el("p", item.brief, "gist"));
  const [full, setFull] = folded(row, details(item));
  box.append(head, brief, full);
  const show = (some, all) => {
    box.classList.toggle("open", some);
    setBrief(some);
    setFull(all);
  };
  row.addEventListener("click", () => {
    const all = !full.classList.contains("on");
    show(all, all);
  });
  peek.addEventListener("click", () => show(!box.classList.contains("open"), false));
  box.reveal = () => show(true, true);
  return box;
}

function linkRow(href, title, brief) {
  const box = el("div", "", "entry");
  const a = el("a", "", "row");
  a.href = href;
  a.append(el("span", title, "title"), el("span", brief, "brief"), el("span", "", "mark"));
  box.append(a);
  return box;
}

function group(rows) {
  const box = el("div", "", "group");
  box.append(...rows);
  return box;
}

async function briefing(date) {
  const [b, { topics }] = await Promise.all([load(date), load("index")]);
  const out = [el("h1", longDate(b.date)), el("p", `${b.updated} 갱신 · ${b.covers}`, "meta"), el("p", b.summary, "lead")];
  const extra = b.items.map((i) => i.topic).filter((t) => !topics.includes(t));
  for (const topic of new Set([...topics, ...extra])) {
    const items = b.items.filter((i) => i.topic === topic);
    if (items.length) out.push(el("h2", topic), group(items.map((i) => entry(i))));
  }
  if (!b.items.length) out.push(el("p", "이 기간에는 전할 만한 소식이 없었다.", "notice"));
  if (b.alert) {
    const box = el("section", "", "alert");
    box.append(el("strong", b.alert.title), el("p", b.alert.text), sources(b.alert.sources),
      copyButton({ title: b.alert.title, brief: b.alert.text, sources: b.alert.sources }));
    out.push(box);
  }
  if (b.note) out.push(el("p", b.note, "quiet"));
  return out;
}

async function today() {
  const { days } = await load("index");
  const t = now();
  const latest = days[0].date;
  const out = await briefing(latest);
  if (latest !== t.date) {
    let msg = "오늘 브리핑은 아직 올라오지 않았다.";
    if (t.day === 0 || t.day === 6) msg = "주말에는 브리핑을 쉬고, 주말에 나온 소식은 월요일에 함께 전한다.";
    out.unshift(el("p", `${msg} 아래 내용은 ${longDate(latest)} 브리핑이다.`, "notice"));
  }
  return out;
}

async function past(date) {
  if (date) {
    const back = el("a", "‹ 지난 브리핑", "back");
    back.href = "#past";
    return [back, ...(await briefing(date))];
  }
  const { days } = await load("index");
  return [el("h1", "지난 브리핑"), el("br"), group(days.map((d) => linkRow("#past/" + d.date, longDate(d.date), d.summary)))];
}

// 한 주가 상자 하나다. 접힌 상자에는 그 주의 헤드라인이 보인다. 주소에 날짜가 있으면 그 주를 펼쳐 둔다.
async function weekly(date) {
  const { weeks } = await load("weekly");
  if (!weeks.length) return [el("h1", "주간"), el("p", "첫 주간 정리는 토요일 아침에 올라온다.", "notice")];
  const mixed = weeks.some((w) => w.note !== weeks[0].note); // 글을 쓴 AI가 다르면 알림도 다르므로 주마다 보인다.
  const out = [el("h1", "주간"), el("p", "한 주의 소식을 흐름으로 묶어 토요일 아침에 올린다. 주를 누르면 내용이 펼쳐진다.", "meta"), el("br"),
    group(weeks.map((w) => weekEntry(w, w.date === date, mixed)))];
  if (!mixed) out.push(el("p", weeks[0].note, "quiet"));
  return out;
}

function weekEntry(w, open, noted) {
  const inner = el("div", "", "inner");
  inner.append(el("p", w.summary, "sum"), el("h3", "한 주의 흐름"), ...w.flows.map((i) => entry(i)));
  if (w.next.length) {
    const ul = el("ul", "", "next");
    ul.append(...w.next.map((t) => el("li", t)));
    inner.append(el("h3", "다음 주에 볼 것"), ul);
  }
  if (noted) inner.append(el("p", w.note, "quiet"));
  const box = section(w.label, `${w.covers} · ${w.updated} 갱신`, w.summary, inner);
  if (open) box.firstChild.click();
  return box;
}

// 누르면 아래로 펼쳐지는 큰 상자. 글이 길어서 제목은 화면 위에 붙어 있고, 끝에도 접기 버튼을 둔다.
function section(name, label, brief, inner) {
  const box = el("div", "", "entry field");
  const row = el("button", "", "row");
  row.type = "button";
  row.append(el("span", name, "title"));
  if (label) row.append(el("span", label, "label"));
  if (brief) row.append(el("span", brief, "brief"));
  row.append(el("span", "", "mark"));
  const close = el("button", `${name} 접기`, "close");
  close.type = "button";
  inner.append(close);
  const toggle = foldable(box, row, inner);
  // 읽던 자리에서 접으면 그 상자의 제목으로 돌아가 바로 아래 상자가 보이게 한다.
  const shut = () => {
    const above = box.getBoundingClientRect().top < 0;
    box.classList.toggle("still", above);
    toggle();
    if (above) box.scrollIntoView();
  };
  row.addEventListener("click", () => {
    if (box.classList.contains("open")) return shut();
    box.classList.remove("still");
    toggle();
  });
  close.addEventListener("click", () => {
    shut();
    row.focus({ preventScroll: true });
  });
  // 펼치면서 바로 그 안의 글로 옮겨 가야 할 때 쓴다. 움직임 없이 한 번에 펼친다.
  box.reveal = () => {
    box.classList.add("still");
    if (!box.classList.contains("open")) toggle();
  };
  return box;
}

// '함께 나타난 흐름'에서 근거가 된 글로 바로 갈 수 있게, 화면에 있는 글마다 여는 방법을 적어 둔다.
let posts = new Map();
const postKey = (week, field, title) => [week, field, title].join("|");

function openPost(key) {
  const { box, post } = posts.get(key) || {};
  if (!box) return;
  box.reveal();
  post.reveal();
  post.style.scrollMarginTop = box.firstChild.offsetHeight + 8 + "px"; // 화면 위에 붙어 있는 상자 제목에 가리지 않게 한다.
  post.scrollIntoView();
  post.querySelector(".row").focus({ preventScroll: true });
}

// 글 여러 편을 큰 상자 하나에 담는다. list는 [{ f: 분야, item: 글, label: 제목 위의 말, head: 소제목 }].
function postSection(week, name, label, brief, list) {
  const inner = el("div", "", "inner");
  inner.append(el("p", brief, "sum"));
  let head = "";
  const made = list.map(({ f, item, label: over, head: next }) => {
    if (next && next !== head) inner.append(el("h3", head = next));
    const post = briefEntry(item, over);
    inner.append(post);
    return [postKey(week, f.id, item.title), post];
  });
  const box = section(name, label, brief, inner);
  for (const [key, post] of made) posts.set(key, { box, post });
  return box;
}

const DEEP = "깊이 읽기";

function byField(g, d) {
  const rank = (i) => g.kinds.findIndex((k) => k.name === i.kind);
  return g.open.map((f) => {
    const p = d.fields[f.id];
    if (!p) return postSection(g.week, f.name, f.brief, "이번 정리에는 이 분야의 글이 없다.", []);
    // 융복합은 두 갈래로 나누어 싣는다. 나머지 분야의 topic은 모두 '소식과 연구'다.
    const parts = [...new Set(p.items.map((i) => i.topic))];
    const split = parts.some((t) => t !== "소식과 연구");
    const list = parts.flatMap((t) => p.items.filter((i) => i.topic === t).sort((a, b) => rank(a) - rank(b)))
      .map((item) => ({ f, item, label: item.kind, head: split ? item.topic : "" }));
    if (p.reading) list.push({ f, item: p.reading, label: [p.reading.kind, split ? "" : DEEP].filter(Boolean).join(" · "), head: split ? DEEP : "" });
    return postSection(g.week, f.name, f.brief, p.summary, list);
  });
}

function byKind(g, d) {
  const all = g.open.flatMap((f) => {
    const p = d.fields[f.id];
    return !p ? [] : [...p.items.map((item) => ({ f, item, label: f.name })), ...(p.reading ? [{ f, item: p.reading, label: `${f.name} · ${DEEP}` }] : [])];
  });
  return g.kinds.map((k) => [k, all.filter((x) => x.item.kind === k.name)]).filter(([, list]) => list.length)
    .map(([k, list]) => postSection(g.week, k.name, "", k.brief, list));
}

// 둘 이상의 분야에 함께 나타난 흐름. 누르면 설명과 근거가 된 글이 펼쳐진다.
function flowGroup(g, flows) {
  const names = Object.fromEntries(g.fields.map((f) => [f.id, f.name]));
  const box = group(flows.map((w) => {
    const body = el("div", "", "body");
    body.append(el("p", w.text));
    for (const r of w.refs) {
      const go = el("button", "", "go");
      go.type = "button";
      go.append(el("span", names[r.field], "label"), el("span", r.title));
      go.addEventListener("click", () => openPost(postKey(g.week, r.field, r.title)));
      body.append(go);
    }
    const flow = el("div", "", "entry");
    // 분야 이름의 가운뎃점에서 줄이 바뀌지 않게 붙여 둔다.
    const row = el("button", "", "row");
    row.type = "button";
    row.append(el("span", w.title, "title"), el("span", [...new Set(w.refs.map((r) => names[r.field]))].join(" / ").replaceAll("·", "\u2060·\u2060"), "brief"), el("span", "", "mark"));
    row.addEventListener("click", foldable(flow, row, body));
    return flow;
  }));
  box.classList.add("flows");
  box.prepend(el("h3", "여러 분야에 함께 나타난 흐름"));
  return box;
}

const VIEWS = [["field", "분야로 보기"], ["kind", "종류로 보기"]];
let fieldView = "field";
try { if (localStorage.getItem("fields") === "kind") fieldView = "kind"; } catch { /* 기본 보기로 시작한다. */ }

function viewSwitch(draw) {
  const box = el("div", "", "switch");
  box.setAttribute("role", "group");
  box.setAttribute("aria-label", "보는 방법");
  const buttons = VIEWS.map(([id, name]) => {
    const b = el("button", name);
    b.type = "button";
    b.addEventListener("click", () => {
      if (fieldView === id) return;
      fieldView = id;
      try { localStorage.setItem("fields", id); } catch { /* 저장을 막아 둔 기기에서는 이번에만 적용한다. */ }
      update();
    });
    return b;
  });
  const update = () => {
    buttons.forEach((b, i) => b.setAttribute("aria-pressed", String(VIEWS[i][0] === fieldView)));
    draw();
  };
  box.append(...buttons);
  update();
  return box;
}

const HOW = "상자를 누르면 글 제목이 펼쳐진다. 제목을 누르면 전체 설명, '요약'을 누르면 간략한 설명이 나온다.";

// 정책 분야와 학문 분야는 올라오는 요일이 다르다. 날짜를 고르지 않으면 묶음마다 가장 최근 정리를 보인다.
async function fields(sub) {
  const { groups, fieldWeeks, hiddenWeeks = [] } = await load("index");
  const past = fieldWeeks.includes(sub) ? sub : "";
  const shown = groups.map((g) => ({ ...g, week: past ? g.weeks.find((w) => w === past) : g.weeks[0], open: g.fields.filter((f) => f.open), list: group([]) }))
    .filter((g) => g.week && g.open.length);
  const weeks = [...new Set(shown.map((g) => g.week))];
  const data = Object.fromEntries(await Promise.all(weeks.map(async (w) => [w, await load("fields-" + w)])));
  const sorted = weeks.some((w) => Object.values(data[w].fields).some((f) => f.items.some((i) => i.kind))); // 22일 시범판에는 종류가 없다.
  const draw = () => {
    posts = new Map();
    for (const g of shown) g.list.replaceChildren(...(sorted && fieldView === "kind" ? byKind : byField)(g, data[g.week]));
  };
  const out = [el("h1", "분야별"), el("p", past ? `${data[past].label} · ${HOW}`
    : "최근 한 달의 소식과 최근 석 달의 자료 가운데 깊이 읽을 글을 정리했다. 정책 분야는 수요일, 학문 분야는 토요일 아침에 새로 올라온다. " + HOW, "meta")];
  if (sorted) out.push(viewSwitch(draw));
  else draw();
  const mixed = weeks.some((w) => data[w].note !== data[weeks[0]].note);
  for (const g of shown) {
    out.push(el("h2", `${g.name} · ${longDate(g.week)}까지`));
    const flows = data[g.week].flows || [];
    if (flows.length) out.push(flowGroup(g, flows));
    out.push(g.list);
    if (mixed) out.push(el("p", data[g.week].note, "quiet"));
  }
  if (weeks.length && !mixed) out.push(el("p", data[weeks[0]].note, "quiet"));
  const others = fieldWeeks.filter((w) => !weeks.includes(w) && !hiddenWeeks.includes(w)); // 숨긴 정리도 주소로는 열린다.
  const names = (w) => groups.filter((g) => g.weeks.includes(w)).map((g) => g.name).join(", ");
  if (others.length) out.push(el("h2", "다른 날짜의 정리"), group(others.map((w) => linkRow("#fields/" + w, `${longDate(w)}까지`, names(w)))));
  return out;
}

async function concepts() {
  const c = await load("concepts");
  return [el("h1", "개념"), el("p", c.intro, "meta"), el("br"), group(c.items.map((i) => entry(i, i.topic)))];
}

const routes = { today, past, weekly, fields, concepts };
const places = {}; // 화면마다 읽던 위치를 기억한다.
let current = "";
let turn = 0;

async function render() {
  const mine = ++turn;
  const hash = location.hash.slice(1) || "today";
  let [tab, sub] = hash.split("/");
  if (DATE.test(tab)) [tab, sub] = ["past", tab];
  if (!routes[tab]) tab = "today";
  if (sub && !DATE.test(sub)) sub = undefined;
  if (current && current !== hash) places[current] = scrollY;
  for (const a of document.querySelectorAll("nav a")) {
    if (a.hash === "#" + tab) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
  let nodes;
  try {
    nodes = await routes[tab](sub);
  } catch (e) {
    console.error(e);
    nodes = [el("p", "브리핑을 불러오지 못했다. 인터넷 연결을 확인하고 다시 열어야 한다.", "notice")];
  }
  if (mine !== turn) return;
  view.replaceChildren(...nodes);
  view.dataset.ready = hash;
  if (current !== hash) scrollTo(0, hash === "past" ? places[hash] || 0 : 0);
  current = hash;
}

// 손가락이 닿는 순간 눌린 모양을 보이고, 밀거나 떼면 푼다.
let held = null;
function release() {
  if (held) held.classList.remove("pressed");
  held = null;
}
document.addEventListener("pointerdown", (e) => {
  release();
  held = e.button === 0 ? e.target.closest(".row, .peek, .close, .copy, .go, .size button, .switch button, nav a") : null;
  if (held) held.classList.add("pressed");
});
for (const type of ["pointerup", "pointercancel", "blur"]) addEventListener(type, release);
document.addEventListener("pointermove", (e) => {
  if (held && !held.contains(document.elementFromPoint(e.clientX, e.clientY))) release();
});

// 지금 보는 탭을 다시 누르면 맨 위로 간다.
document.querySelector("nav").addEventListener("click", (e) => {
  const a = e.target.closest("a");
  if (a && a.hash === (location.hash || "#today")) {
    e.preventDefault();
    scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }
});

addEventListener("hashchange", render);
let seen = now().date;
let hiddenAt = 0;
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { hiddenAt = Date.now(); return; }
  // 분야별과 주간은 주마다 바뀌므로, 출처를 읽고 돌아왔을 때 펼친 글을 그대로 둔다.
  const stale = Date.now() - hiddenAt > 10 * 60 * 1000 && !/^(fields|weekly)/.test(current);
  if (now().date !== seen || stale) { seen = now().date; render(); }
});
render();
