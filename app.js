import { el, shortDate } from "./ui.js?v=1";
import { annotate, notesPage } from "./notes.js?v=1";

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

// 휴대폰의 시간대와 관계없이 한국 시간으로 판단한다.
function now() {
  const k = new Date(Date.now() + 9 * 3600 * 1000);
  return { date: k.toISOString().slice(0, 10), day: k.getUTCDay() };
}

function longDate(date) {
  const d = new Date(date + "T00:00:00Z");
  return `${shortDate(date)} ${"일월화수목금토"[d.getUTCDay()]}요일`;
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

function details(item, withBrief = false) {
  const body = el("div", "", "body");
  if (withBrief && item.brief) body.append(el("p", item.brief, "article-brief"));
  for (const p of item.points || []) {
    const para = el("p");
    if (p.label) para.append(el("strong", p.label + " "));
    para.append(p.text);
    body.append(para);
  }
  body.append(sources(item.sources), copyButton(item));
  return body;
}

function tags(row, labels) {
  const line = el("span", "", "tags");
  for (const label of new Set(labels.filter(Boolean))) line.append(el("span", label, "tag"));
  if (line.childElementCount) row.append(line);
}

function entry(item, labels = [], edition) {
  const box = el("div", "", "entry");
  const row = el("button", "", "row");
  row.type = "button";
  row.append(el("span", item.title, "title"));
  tags(row, labels);
  row.append(el("span", "", "mark"));
  const body = details(item, true);
  row.addEventListener("click", foldable(box, row, body));
  if (edition) annotate(box, row, body, item.title, edition);
  return box;
}

// 분야별 글은 제목만 보인다. '요약'을 누르면 간략한 설명만, 제목을 누르면 전체 설명이 펼쳐진다.
function briefEntry(item, label, edition) {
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
  const body = details(item);
  const [full, setFull] = folded(row, body);
  box.append(head, brief, full);
  annotate(box, row, body, item.title, edition, head);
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

function group(rows, style = "") {
  const box = el("div", "", style ? `group ${style}` : "group");
  box.append(...rows);
  return box;
}

function datePicker(days, date) {
  const picker = el("select", "", "date-picker");
  picker.setAttribute("aria-label", "브리핑 날짜");
  for (const day of days) {
    const option = el("option", day.date.slice(0, 4) === days[0].date.slice(0, 4) ? shortDate(day.date) : `${day.date.slice(0, 4)}년 ${shortDate(day.date)}`);
    option.value = day.date;
    option.selected = day.date === date;
    picker.append(option);
  }
  picker.addEventListener("change", () => {
    location.hash = picker.value === days[0].date ? "today" : "past/" + picker.value;
  });
  return picker;
}

async function briefing(date) {
  const { days } = await load("index");
  const latest = days[0]?.date;
  if (!latest) return [el("h1", "주요 뉴스"), el("p", "아직 올라온 브리핑이 없다.", "notice")];
  const b = await load(date || latest);
  const header = el("header", "", "page-heading");
  const intro = el("div");
  const heading = el("h1", "주요 뉴스");
  heading.tabIndex = -1;
  intro.append(heading, el("p", `${b.items.length}건 · ${b.updated.split(" ").at(-1)} 갱신`, "meta"));
  header.append(intro, datePicker(days, b.date));
  const out = [header];
  const today = now();
  if (!date && latest !== today.date) {
    const weekend = [0, 6].includes(today.day);
    const msg = weekend ? "주말 소식은 월요일에 함께 전한다." : "오늘 브리핑은 아직 올라오지 않았다.";
    out.push(el("p", `${msg} 아래 내용은 ${shortDate(latest)} 브리핑이다.`, "notice"));
  }
  const items = b.items.map((item) => {
    const keywords = Array.isArray(item.keywords) ? item.keywords : [];
    return entry(item, [item.topic, ...keywords], { date: b.date });
  });
  if (items.length) out.push(group(items, "headline-list"));
  else out.push(el("p", "이 기간에는 전할 만한 소식이 없었다.", "notice"));
  if (b.alert) {
    const box = el("section", "", "alert");
    box.append(el("strong", b.alert.title), el("p", b.alert.text), sources(b.alert.sources),
      copyButton({ title: b.alert.title, brief: b.alert.text, sources: b.alert.sources }));
    out.push(box);
  }
  const recap = el("details", "", "daily-recap");
  recap.append(el("summary", "이날의 흐름과 수집 기간"), el("p", b.summary), el("p", b.covers, "meta"));
  out.push(recap);
  if (b.note) out.push(el("p", b.note, "quiet"));
  return out;
}

async function past(date) {
  if (date) return briefing(date);
  const { days } = await load("index");
  return [el("h1", "지난 브리핑"), el("br"), group(days.map((d) => linkRow("#past/" + d.date, longDate(d.date), d.summary)))];
}

// 한 주가 상자 하나다. 접힌 상자에는 그 주의 헤드라인이 보인다. 주소에 날짜가 있으면 그 주를 펼쳐 둔다.
async function weekly(date) {
  const { weeks } = await load("weekly");
  const back = el("a", "‹ 분야별 주요 뉴스", "back");
  back.href = "#fields";
  if (!weeks.length) return [back, el("h1", "공통 주간 정리"), el("p", "첫 주간 정리는 토요일 아침에 올라온다.", "notice")];
  const mixed = weeks.some((w) => w.note !== weeks[0].note); // 글을 쓴 AI가 다르면 알림도 다르므로 주마다 보인다.
  const out = [back, el("h1", "공통 주간 정리"), el("p", "한 주의 소식을 흐름으로 묶어 토요일 아침에 올린다.", "meta"), el("br"),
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
function section(name, label, brief, inner, headline = false) {
  const box = el("div", "", "entry field");
  const row = el("button", "", "row");
  row.type = "button";
  row.append(el("span", headline && brief ? brief : name, "title"));
  if (headline) tags(row, [brief ? name : "", label]);
  else {
    if (label) row.append(el("span", label, "label"));
    if (brief) row.append(el("span", brief, "brief"));
  }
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
const postKey = (week, field, title) => JSON.stringify([week, field, title]);

function openPost(week, field, title) {
  const key = postKey(week, field, title);
  const post = [...view.querySelectorAll("[data-post]")].find((item) => item.dataset.post === key);
  if (!post) return;
  const box = post.closest(".field");
  box.reveal();
  post.reveal();
  const top = box.firstElementChild;
  if (getComputedStyle(top).position === "sticky") post.style.scrollMarginTop = top.offsetHeight + 8 + "px";
  post.scrollIntoView();
  post.querySelector(".row").focus({ preventScroll: true });
}

// 글 여러 편을 큰 상자 하나에 담는다. list는 [{ f: 분야, item: 글, label: 제목 위의 말, head: 소제목 }].
function postSection(week, name, label, brief, list, headline = false) {
  const inner = el("div", "", "inner");
  if (brief && !headline) inner.append(el("p", brief, "sum"));
  let head = "";
  for (const { f, item, label: over, head: next } of list) {
    if (next && next !== head) inner.append(el("h3", head = next));
    const post = briefEntry(item, over, { date: week, field: f.id });
    post.dataset.post = postKey(week, f.id, item.title);
    inner.append(post);
  }
  return section(name, label, brief, inner, headline);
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
    return postSection(g.week, f.name, f.brief, p.summary, list, true);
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
function flowEntries(g, flows) {
  const names = new Map(g.open.map((f) => [f.id, f.name]));
  return flows.map((w) => {
    const body = el("div", "", "body");
    body.append(el("p", w.text));
    for (const r of w.refs) {
      if (!names.has(r.field)) continue;
      const go = el("a", "", "go");
      go.href = `#fields/${g.week}/${r.field}/${encodeURIComponent(r.title)}`;
      go.append(el("span", names.get(r.field), "label"), el("span", r.title));
      body.append(go);
    }
    const flow = el("div", "", "entry");
    const row = el("button", "", "row");
    row.type = "button";
    row.append(el("span", w.title, "title"), el("span", "", "mark"));
    row.addEventListener("click", foldable(flow, row, body));
    return flow;
  });
}

let fieldView = "field";
try { if (localStorage.getItem("fields") === "kind") fieldView = "kind"; } catch { /* 기본 보기로 시작한다. */ }

function viewSwitch(draw) {
  const button = el("button", "", "view-switch");
  button.type = "button";
  const update = () => {
    button.textContent = fieldView === "kind" ? "분야로 보기" : "종류로 보기";
    draw();
  };
  button.addEventListener("click", () => {
    fieldView = fieldView === "kind" ? "field" : "kind";
    try { localStorage.setItem("fields", fieldView); } catch { /* 저장을 막아 둔 기기에서는 이번에만 적용한다. */ }
    update();
  });
  update();
  return button;
}

// 정책 분야와 학문 분야는 올라오는 요일이 다르다. 날짜를 고르지 않으면 묶음마다 가장 최근 정리를 보인다.
async function editions(sub, keepLatest = false) {
  const { groups, fieldWeeks, hiddenWeeks = [] } = await load("index");
  const selected = fieldWeeks.includes(sub) ? sub : "";
  const shown = groups.map((g) => ({
    ...g,
    week: g.weeks.includes(selected) ? selected : (!selected || keepLatest ? g.weeks[0] : ""),
    open: g.fields.filter((f) => f.open),
    list: group([], "headline-list"),
  }))
    .filter((g) => g.week && g.open.length);
  const weeks = [...new Set(shown.map((g) => g.week))];
  const data = Object.fromEntries(await Promise.all(weeks.map(async (week) => [week, await load("fields-" + week)])));
  return { groups, shown, weeks, data, fieldWeeks, hiddenWeeks };
}

function editionDates(group, fields) {
  const cutoff = shortDate(group.week);
  const cutoffMonth = Number(group.week.slice(5, 7));
  let latest;
  let latestOrder = 0;
  for (const field of group.open) {
    const date = /^(\d{1,2})월 (\d{1,2})일/.exec(fields[field.id]?.updated);
    if (!date) continue;
    const month = Number(date[1]);
    const day = Number(date[2]);
    // updated에는 연도가 없어, 12월 기준 글의 1월 갱신은 다음 해로 본다.
    const order = (month + (month < cutoffMonth ? 12 : 0)) * 32 + day;
    if (order > latestOrder) {
      latestOrder = order;
      latest = `${month}월 ${day}일`;
    }
  }
  if (!latest) return cutoff + " 기준";
  return latest === cutoff ? latest + " 갱신" : `${latest} 갱신 · ${cutoff} 기준`;
}

function editionSections(title, { shown, weeks, data }, controls, overview) {
  const out = [el("h1", title)];
  if (!shown.length) {
    if (overview) out.push(overview);
    return [...out, el("p", "아직 올라온 정리가 없다.", "notice")];
  }
  const shortcuts = el("div", "", "edition-links");
  shortcuts.setAttribute("role", "group");
  shortcuts.setAttribute("aria-label", "분야로 이동");
  const toolbar = el("div", "", "edition-tools");
  toolbar.append(shortcuts);
  if (overview) toolbar.append(overview);
  if (controls) toolbar.append(controls);
  out.push(toolbar);
  const mixed = weeks.some((week) => data[week].note !== data[weeks[0]].note);
  for (const g of shown) {
    const box = el("section", "", "edition-group");
    const header = el("header", "", "edition-heading");
    const name = el("h2", g.name);
    name.tabIndex = -1;
    header.append(name, el("span", editionDates(g, data[g.week].fields)));
    box.append(header, g.list);
    if (mixed) box.append(el("p", data[g.week].note, "quiet"));
    out.push(box);

    const jump = el("button", g.name + " ↓");
    jump.type = "button";
    jump.addEventListener("click", () => {
      name.focus({ preventScroll: true });
      name.scrollIntoView();
    });
    shortcuts.append(jump);
  }
  if (!mixed) out.push(el("p", data[weeks[0]].note, "quiet"));
  return out;
}

async function fields(sub, evidence) {
  const editionsData = await editions(sub, Boolean(evidence));
  const { groups, shown, weeks, data, fieldWeeks, hiddenWeeks } = editionsData;
  const hasKinds = (g) => g.open.some((f) => {
    const record = data[g.week].fields[f.id];
    return record?.reading?.kind || record?.items.some((item) => item.kind);
  });
  const draw = () => {
    for (const g of shown) {
      const by = fieldView === "kind" && hasKinds(g) ? byKind : byField;
      g.list.replaceChildren(...by(g, data[g.week]));
    }
  };
  const controls = shown.some(hasKinds) ? viewSwitch(draw) : null;
  if (!controls) draw();
  const overview = el("a", "공통 주간 정리 →", "edition-overview");
  overview.href = "#weekly";
  const out = editionSections("분야별 주요 뉴스", editionsData, controls, overview);
  const others = fieldWeeks.filter((w) => !weeks.includes(w) && !hiddenWeeks.includes(w)); // 숨긴 정리도 주소로는 열린다.
  const names = (w) => groups.filter((g) => g.weeks.includes(w)).map((g) => g.name).join(", ");
  if (others.length) out.push(el("h2", "다른 날짜의 정리"), group(others.map((w) => linkRow("#fields/" + w, `${longDate(w)}까지`, names(w)))));
  return out;
}

async function insights(sub) {
  const editionsData = await editions(sub);
  for (const g of editionsData.shown) {
    const flows = (editionsData.data[g.week].flows || [])
      .filter((flow) => flow.refs.some((r) => g.open.some((f) => f.id === r.field)));
    if (flows.length) g.list.append(...flowEntries(g, flows));
    else g.list.append(el("p", "이번 판에는 여러 분야에 걸친 흐름이 없다.", "quiet"));
  }
  return editionSections("여러 분야에 함께 나타난 흐름", editionsData);
}

async function concepts() {
  const c = await load("concepts");
  return [el("h1", "뉴스에 나온 용어"), el("p", c.intro, "meta"), el("br"), group(c.items.map((i) => entry(i, [i.topic])), "headline-list")];
}

const routes = { today: () => briefing(), past, weekly, fields, insights, concepts, notes: notesPage };
const activeTabs = { past: "today", weekly: "fields" };
const tabs = document.querySelector(".tabs");
const notesLink = document.querySelector(".notes-link");
const places = {}; // 화면마다 읽던 위치를 기억한다.
let current = "";
let turn = 0;

async function render() {
  const mine = ++turn;
  const hash = location.hash.slice(1) || "today";
  let [tab, sub, field, encodedTitle] = hash.split("/");
  if (DATE.test(tab)) [tab, sub] = ["past", tab];
  if (!Object.hasOwn(routes, tab)) tab = "today";
  if (sub && !DATE.test(sub)) sub = undefined;
  let title;
  const dailyArticle = tab === "past" && field === "article";
  if ((tab === "fields" || dailyArticle) && sub && field && encodedTitle) {
    try { title = decodeURIComponent(encodedTitle); } catch { /* 날짜의 목록은 열어 둔다. */ }
  }
  if (current && current !== hash) places[current] = scrollY;
  for (const a of tabs.querySelectorAll("a")) {
    if (a.hash === "#" + (activeTabs[tab] || tab)) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
  if (tab === "notes") notesLink.setAttribute("aria-current", "page");
  else notesLink.removeAttribute("aria-current");
  let nodes;
  try {
    nodes = await routes[tab](sub, title);
  } catch (e) {
    console.error(e);
    nodes = [el("p", "브리핑을 불러오지 못했다. 인터넷 연결을 확인하고 다시 열어야 한다.", "notice")];
  }
  if (mine !== turn) return;
  const pickingDate = document.activeElement?.matches(".date-picker");
  view.replaceChildren(...nodes);
  view.dataset.ready = hash;
  if (current !== hash) scrollTo(0, hash === "past" ? places[hash] || 0 : 0);
  // 새 날짜 선택기에 초점을 주면 휴대폰에서 날짜 목록이 다시 열릴 수 있다.
  if (pickingDate) view.querySelector(".page-heading h1")?.focus({ preventScroll: true });
  if (title && tab === "fields") openPost(sub, field, title);
  if (title && dailyArticle) openDailyArticle(title);
  current = hash;
}

function openDailyArticle(title) {
  const row = [...view.querySelectorAll(".has-personal > .row")].find((button) => button.querySelector(".title").textContent === title);
  if (!row) return;
  if (row.getAttribute("aria-expanded") === "false") row.click();
  row.scrollIntoView();
  row.focus({ preventScroll: true });
}

// 손가락이 닿는 순간 눌린 모양을 보이고, 밀거나 떼면 푼다.
let held = null;
function release() {
  if (held) held.classList.remove("pressed");
  held = null;
}
document.addEventListener("pointerdown", (e) => {
  release();
  held = e.button === 0 ? e.target.closest(".row, .peek, .close, .copy, .go, .size button, .view-switch, .tabs a, .edition-links button, .article-check, .note-control") : null;
  if (held) held.classList.add("pressed");
});
for (const type of ["pointerup", "pointercancel", "blur"]) addEventListener(type, release);
document.addEventListener("pointermove", (e) => {
  if (held && !held.contains(document.elementFromPoint(e.clientX, e.clientY))) release();
});

// 지금 보는 탭을 다시 누르면 맨 위로 간다.
tabs.addEventListener("click", (e) => {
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
  if (current === "notes" || view.querySelector(".note-form")) return;
  // 분야별과 주간은 주마다 바뀌므로, 출처를 읽고 돌아왔을 때 펼친 글을 그대로 둔다.
  const stale = Date.now() - hiddenAt > 10 * 60 * 1000 && !/^(fields|weekly|insights)/.test(current);
  if (now().date !== seen || stale) { seen = now().date; render(); }
});
render();
