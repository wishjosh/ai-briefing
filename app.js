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

function card(item, showTopic = true) {
  const d = el("details");
  const s = el("summary");
  if (showTopic) s.append(el("span", item.topic, "topic"));
  s.append(el("span", item.title, "title"), el("span", item.brief, "brief"));
  const body = el("div", "", "body");
  for (const p of item.points || []) {
    const para = el("p");
    if (p.label) para.append(el("strong", p.label + " "));
    para.append(p.text);
    body.append(para);
  }
  body.append(sources(item.sources));
  d.append(s, body);
  return d;
}

async function briefing(date) {
  const [b, { topics }] = await Promise.all([load(date), load("index")]);
  const out = [el("h1", longDate(b.date)), el("p", `${b.updated} 갱신 · ${b.covers}`, "meta"), el("p", b.summary, "lead")];
  // 정해진 주제 순서로 묶고, 소식이 없는 주제는 건너뛴다.
  const extra = b.items.map((i) => i.topic).filter((t) => !topics.includes(t));
  for (const topic of new Set([...topics, ...extra])) {
    const items = b.items.filter((i) => i.topic === topic);
    if (items.length) out.push(el("h2", topic), ...items.map((i) => card(i, false)));
  }
  if (!b.items.length) out.push(el("p", "이 기간에는 실을 만한 소식이 없었습니다.", "notice"));
  if (b.alert) {
    const box = el("section", "", "alert");
    box.append(el("strong", b.alert.title), el("p", b.alert.text), sources(b.alert.sources));
    out.push(box);
  }
  if (b.note) out.push(el("p", b.note, "note"));
  return out;
}

async function today() {
  const { days } = await load("index");
  const t = now();
  const latest = days[0].date;
  const out = [];
  if (latest !== t.date) {
    let msg = "오늘 브리핑이 아직 없습니다.";
    if (t.day === 0 || t.day === 6) msg = "주말에는 쉬고, 주말 소식은 월요일에 함께 전합니다.";
    out.push(el("p", `${msg} 아래는 ${longDate(latest)} 브리핑입니다.`, "notice"));
  }
  return out.concat(await briefing(latest));
}

async function past() {
  const { days } = await load("index");
  const list = el("div", "", "list");
  for (const d of days) {
    const a = el("a");
    a.href = "#" + d.date;
    a.append(el("strong", longDate(d.date)), el("span", d.summary));
    list.append(a);
  }
  return [el("h1", "지난 브리핑"), el("p", "날짜를 누르면 그날 브리핑이 열립니다.", "meta"), el("br"), list];
}

async function collection(name, title) {
  const c = await load(name);
  const out = [el("h1", title), el("p", c.intro, "lead")];
  out.push(...c.items.map((i) => card(i)));
  return out;
}

async function weekly(date) {
  const { weeks, candidates } = await load("weekly");
  const w = weeks.find((x) => x.date === date) || weeks[0];
  if (!w) {
    return [el("h1", "주간"), el("p", "첫 주간 정리는 금요일 오후에 올라옵니다.", "notice"),
      el("h2", "읽을 후보"), ...candidates.map((i) => card(i, false))];
  }
  const out = [el("h1", w.label), el("p", `${w.covers} · ${w.updated} 갱신`, "meta"), el("p", w.summary, "lead"),
    el("h2", "이번 주 흐름"), ...w.flows.map((i) => card(i, false))];
  if (w.reading) out.push(el("h2", "깊이 읽기"), card(w.reading, false));
  if (w.next.length) {
    const ul = el("ul", "", "next");
    ul.append(...w.next.map((t) => el("li", t)));
    out.push(el("h2", "다음 주에 볼 것"), ul);
  }
  out.push(el("p", w.note, "note"));
  const others = weeks.filter((x) => x !== w);
  if (others.length) {
    const list = el("div", "", "list");
    for (const x of others) {
      const a = el("a");
      a.href = "#weekly/" + x.date;
      a.append(el("strong", x.label), el("span", x.summary));
      list.append(a);
    }
    out.push(el("h2", "다른 주"), list);
  }
  return out;
}

const routes = {
  today, past,
  weekly,
  concepts: () => collection("concepts", "개념"),
};

let turn = 0;
async function render() {
  const mine = ++turn;
  const [key, sub] = (location.hash.slice(1) || "today").split("/");
  const isDate = DATE.test(key);
  const tab = isDate ? "past" : routes[key] ? key : "today";
  for (const a of document.querySelectorAll("nav a")) {
    if (a.hash === "#" + tab) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
  let nodes;
  try {
    nodes = isDate ? await briefing(key) : await routes[tab](sub);
  } catch (e) {
    console.error(e);
    nodes = [el("p", "브리핑을 불러오지 못했습니다. 인터넷 연결을 확인하고 다시 열어 주세요.", "notice")];
  }
  if (mine !== turn) return;
  view.replaceChildren(...nodes);
  view.dataset.ready = tab;
  scrollTo(0, 0);
}

addEventListener("hashchange", render);
// 홈 화면 앱을 켜 둔 채 날이 바뀌면 다시 불러온다.
let seen = now().date;
let hiddenAt = 0;
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { hiddenAt = Date.now(); return; }
  if (now().date !== seen || Date.now() - hiddenAt > 10 * 60 * 1000) { seen = now().date; render(); }
});
render();
