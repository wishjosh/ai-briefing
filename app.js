"use strict";
const view = document.getElementById("view");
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

let serial = 0;
function entry(item, label) {
  const box = el("div", "", "entry");
  const row = el("button", "", "row");
  row.type = "button";
  if (label) row.append(el("span", label, "label"));
  row.append(el("span", item.title, "title"), el("span", item.brief, "brief"), el("span", "", "mark"));
  const fold = el("div", "", "fold");
  const clip = el("div");
  const body = el("div", "", "body");
  for (const p of item.points || []) {
    const para = el("p");
    if (p.label) para.append(el("strong", p.label + " "));
    para.append(p.text);
    body.append(para);
  }
  body.append(sources(item.sources));
  clip.append(body);
  fold.append(clip);
  fold.id = "fold" + ++serial;
  fold.inert = true;
  row.setAttribute("aria-controls", fold.id);
  row.setAttribute("aria-expanded", "false");
  row.addEventListener("click", () => {
    const open = box.classList.toggle("open");
    row.setAttribute("aria-expanded", String(open));
    fold.inert = !open;
  });
  box.append(row, fold);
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
  if (!b.items.length) out.push(el("p", "이 기간에는 실을 만한 소식이 없었습니다.", "notice"));
  if (b.alert) {
    const box = el("section", "", "alert");
    box.append(el("strong", b.alert.title), el("p", b.alert.text), sources(b.alert.sources));
    out.push(box);
  }
  if (b.note) out.push(el("p", b.note, "quiet"));
  return out;
}

async function today() {
  const { days, groups } = await load("index");
  const t = now();
  const latest = days[0].date;
  const out = await briefing(latest);
  if (latest !== t.date) {
    let msg = "오늘 브리핑이 아직 없습니다.";
    if (t.day === 0 || t.day === 6) msg = "주말에는 쉬고, 주말 소식은 월요일에 함께 전합니다.";
    out.unshift(el("p", `${msg} 아래는 ${longDate(latest)} 브리핑입니다.`, "notice"));
  }
  if (!picked(groups).length) {
    out.push(el("h2", "내 분야"), group([linkRow("#fields/pick", "분야 고르기", "고른 분야의 소식과 연구를 매주 모아 보여 줍니다.")]));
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

async function weekly(date) {
  const { weeks } = await load("weekly");
  const w = weeks.find((x) => x.date === date) || weeks[0];
  if (!w) {
    return [el("h1", "주간"), el("p", "첫 주간 정리는 금요일 오후에 올라옵니다.", "notice")];
  }
  const out = [el("h1", w.label), el("p", `${w.covers} · ${w.updated} 갱신`, "meta"), el("p", w.summary, "lead"),
    el("h2", "이번 주 흐름"), group(w.flows.map((i) => entry(i)))];
  if (w.next.length) {
    const ul = el("ul", "", "next");
    ul.append(...w.next.map((t) => el("li", t)));
    out.push(el("h2", "다음 주에 볼 것"), group([ul]));
  }
  out.push(el("p", w.note, "quiet"));
  const others = weeks.filter((x) => x !== w);
  if (others.length) out.push(el("h2", "다른 주"), group(others.map((x) => linkRow("#weekly/" + x.date, x.label, x.summary))));
  return out;
}

// 고른 분야는 이 기기에만 저장한다. 저장이 막힌 브라우저에서는 창을 닫을 때까지만 기억한다.
const PICKED = "ai-briefing-fields";
let memory = [];
try {
  memory = JSON.parse(localStorage.getItem(PICKED)) || [];
} catch (e) { /* 처음 열었거나 저장이 막힘 */ }
if (!Array.isArray(memory)) memory = [];

function picked(groups) {
  return groups.flatMap((g) => g.fields).filter((f) => f.open && memory.includes(f.id));
}

function save(ids) {
  memory = ids;
  try {
    localStorage.setItem(PICKED, JSON.stringify(ids));
  } catch (e) { /* 저장이 막힘 */ }
}

function picker(groups, limit) {
  const out = [el("h1", "분야 고르기"), el("p", `정책과 학문에서 각각 ${limit}개까지 고를 수 있습니다. 고른 값은 이 기기에만 저장됩니다.`, "meta")];
  const status = el("p", "", "quiet");
  status.setAttribute("role", "status");
  for (const g of groups) {
    const rows = [...g.fields].sort((a, b) => b.open - a.open).map((f) => {
      const box = el("div", "", "entry");
      const row = el("button", "", "row pick");
      row.type = "button";
      row.disabled = !f.open;
      row.append(el("span", f.name, "title"), el("span", f.desc, "brief"), f.open ? el("span", "", "check") : el("span", "준비 중", "soon"));
      if (f.open) row.setAttribute("aria-pressed", String(memory.includes(f.id)));
      row.addEventListener("click", () => {
        const on = !memory.includes(f.id);
        if (on && picked([g]).length >= limit) {
          status.textContent = `${g.name}는 ${limit}개까지 고를 수 있습니다. 다른 분야를 먼저 해제해 주세요.`;
          return;
        }
        save(on ? [...memory, f.id] : memory.filter((id) => id !== f.id));
        row.setAttribute("aria-pressed", String(on));
        status.textContent = `${f.name}: ${on ? "골랐습니다." : "해제했습니다."}`;
      });
      box.append(row);
      return box;
    });
    out.push(el("h2", g.name), el("p", g.question, "ask"), group(rows));
  }
  const done = el("a", "내 분야 보기", "done");
  done.href = "#fields";
  out.push(status, done, el("p", "'준비 중'인 분야는 볼 사람이 있으면 엽니다. 이 페이지를 알려 준 사람에게 말씀해 주세요.", "quiet"));
  return out;
}

async function fields(sub) {
  const { groups, pickLimit, fieldWeeks } = await load("index");
  const mine = picked(groups);
  if (sub === "pick" || !mine.length) return picker(groups, pickLimit);
  const change = group([linkRow("#fields/pick", "분야 바꾸기", mine.map((f) => f.name).join(" · "))]);
  const week = fieldWeeks.includes(sub) ? sub : fieldWeeks[0];
  if (!week) return [el("h1", "내 분야"), el("p", "첫 분야별 정리는 금요일 오후에 올라옵니다.", "notice"), el("br"), change];
  const data = await load("fields-" + week);
  const out = [el("h1", "내 분야"), el("p", `${data.label} · 소식은 최근 한 달, 깊이 읽기는 최근 석 달 자료`, "meta")];
  for (const f of mine) {
    const d = data.fields[f.id];
    out.push(el("h2", f.name, "field"));
    if (!d) {
      out.push(el("p", "이 주에는 이 분야의 정리가 없습니다.", "notice"));
      continue;
    }
    out.push(el("p", d.summary, "sum"));
    const rows = d.items.map((i) => entry(i));
    if (d.reading) rows.push(entry(d.reading, "깊이 읽기"));
    if (rows.length) out.push(group(rows));
  }
  out.push(el("p", data.note, "quiet"), el("h2", "설정"), change);
  const others = fieldWeeks.filter((w) => w !== week);
  if (others.length) out.push(el("h2", "다른 주"), group(others.map((w) => linkRow("#fields/" + w, `${longDate(w)}까지`, "고른 분야의 지난 정리"))));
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
  if (sub && !DATE.test(sub) && sub !== "pick") sub = undefined;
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
    nodes = [el("p", "브리핑을 불러오지 못했습니다. 인터넷 연결을 확인하고 다시 열어 주세요.", "notice")];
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
  held = e.button === 0 ? e.target.closest(".row, nav a") : null;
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
  if (now().date !== seen || Date.now() - hiddenAt > 10 * 60 * 1000) { seen = now().date; render(); }
});
render();
