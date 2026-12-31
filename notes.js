import { el, shortDate } from "./ui.js?v=1";

// 체크와 코멘트를 따로 저장해 다른 탭에서 한쪽을 고쳐도 나머지가 덮이지 않게 한다.
const PREFIX = "ai-briefing.personal.v1.";
const namespace = (kind) => PREFIX + kind + ".";
const dailyPath = (date) => `#past/${date}/article/`;
const articleHref = ({ date, field, title }) =>
  (field ? `#fields/${date}/${encodeURIComponent(field)}/` : dailyPath(date)) + encodeURIComponent(title);
const articleKey = (kind, article) => namespace(kind) + articleHref(article);
let articleFilter = "all";
let noticeTimer;

function showNotice(text) {
  const notice = document.getElementById("personal-notice");
  notice.textContent = text;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { notice.textContent = ""; }, 6500);
}

function read(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}

function parse(raw) {
  try { return JSON.parse(raw); } catch { return null; }
}

function store(key, value, original) {
  try {
    if (original !== undefined && localStorage.getItem(key) !== original) {
      showNotice("다른 탭에서 먼저 수정했다. 현재 입력은 그대로 두었다.");
      return false;
    }
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    showNotice("이 브라우저에 저장하지 못했다. 입력한 내용이 있다면 복사해 둘 수 있다.");
    return false;
  }
}

function entries(kind) {
  try {
    return Object.keys(localStorage).filter((key) => key.startsWith(namespace(kind))).flatMap((key) => {
      const raw = localStorage.getItem(key);
      const value = parse(raw);
      return value && Number.isFinite(value.updated) ? [{ key, raw, value }] : [];
    });
  } catch { return []; }
}

function checkbox(article, redraw) {
  const key = articleKey("check", article);
  const button = el("button", "", "article-check");
  button.type = "button";
  button.title = "다시 볼 기사로 체크";
  button.setAttribute("aria-label", "다시 볼 기사로 체크: " + article.title);
  button.setAttribute("aria-pressed", String(Boolean(parse(read(key)))));
  const icon = el("span", "✓", "check-icon");
  icon.setAttribute("aria-hidden", "true");
  button.append(icon);
  button.addEventListener("click", () => {
    const checked = button.getAttribute("aria-pressed") === "true";
    if (!store(key, checked ? null : { article, updated: Date.now() })) return;
    button.setAttribute("aria-pressed", String(!checked));
    redraw?.(articleHref(article));
  });
  return button;
}

function button(label, action, style = "") {
  const control = el("button", label, "note-control" + (style ? " " + style : ""));
  control.type = "button";
  control.addEventListener("click", action);
  return control;
}

function field(label, input) {
  const wrapper = el("label", "", "note-field");
  input.required = true;
  wrapper.append(el("span", label), input);
  return wrapper;
}

function formActions(cancel, remove, removeLabel) {
  const actions = el("div", "", "note-actions");
  const save = el("button", "저장", "note-control primary");
  save.type = "submit";
  actions.append(save, button("취소", cancel));
  if (remove) actions.append(button(removeLabel, remove, "quiet-action"));
  return actions;
}

function commentPane(article, marker) {
  const key = articleKey("comment", article);
  const section = el("section", "", "comment-pane");
  const content = el("div");
  const status = el("p", "", "note-status");
  status.setAttribute("role", "status");
  section.append(el("h3", "내 코멘트"), content, status);

  function show() {
    const raw = read(key);
    const text = parse(raw)?.text;
    marker.hidden = !text;
    if (marker.parentElement.childElementCount === 1) marker.parentElement.hidden = marker.hidden;
    const action = button(text ? "코멘트 수정" : "코멘트 쓰기", () => edit(raw, text));
    content.replaceChildren();
    if (text) content.append(el("p", text, "personal-text"));
    content.append(action);
    return action;
  }

  function edit(raw, text) {
    const form = el("form", "", "note-form");
    const input = el("textarea");
    input.rows = 3;
    input.maxLength = 1500;
    input.value = text || "";
    const close = () => show().focus();
    const remove = text ? () => {
      if (!store(key, null, raw)) return;
      close();
      status.textContent = "코멘트를 지웠다.";
    } : null;
    form.append(field("기사에 남길 생각", input), formActions(close, remove, "코멘트 지우기"));
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const updatedText = input.value.trim();
      if (!updatedText) {
        status.textContent = "코멘트 내용을 입력해야 한다.";
        input.focus();
        return;
      }
      if (!store(key, { article, text: updatedText, updated: Date.now() }, raw)) return;
      close();
      status.textContent = "코멘트를 저장했다.";
    });
    status.textContent = "";
    content.replaceChildren(form);
    input.focus();
  }

  show();
  return section;
}

export function annotate(box, row, body, title, edition, head) {
  const article = { ...edition, title };
  box.classList.add("has-personal");
  const marker = el("span", "코멘트 있음", "tag comment-marker");
  let tags = row.querySelector(".tags");
  if (!tags) {
    tags = el("span", "", "tags");
    row.insertBefore(tags, row.querySelector(".mark"));
  }
  tags.append(marker);
  const check = checkbox(article);
  if (head) head.append(check);
  else {
    box.classList.add("daily-personal");
    box.insertBefore(check, box.querySelector(".fold"));
  }
  body.append(commentPane(article, marker));
}

function savedArticles() {
  const articles = new Map();
  for (const kind of ["check", "comment"]) {
    for (const { value } of entries(kind)) {
      const { article, text, updated } = value;
      if (!article || typeof article.title !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(article.date)) continue;
      if (article.field !== undefined && !/^[a-z][a-z0-9_-]*$/.test(article.field)) continue;
      if (kind === "comment" && typeof text !== "string") continue;
      const href = articleHref(article);
      const record = articles.get(href) || { article, updated: 0 };
      if (kind === "check") record.checked = true;
      else record.comment = text;
      record.updated = Math.max(record.updated, updated);
      articles.set(href, record);
    }
  }
  return [...articles.values()].sort((a, b) => b.updated - a.updated);
}

function heading(label, action) {
  const header = el("header", "", "notes-heading");
  header.append(el("h2", label));
  if (action) header.append(action);
  return header;
}

function articlesSection() {
  const section = el("section", "", "personal-section");
  const list = el("div", "", "saved-list");
  const filters = el("div", "", "note-filters");
  filters.setAttribute("role", "group");
  filters.setAttribute("aria-label", "모아 둔 기사 보기");
  const choices = [["all", "전체"], ["checked", "체크한 기사"], ["comments", "코멘트한 기사"]];
  const controls = choices.map(([key, label]) => button(label, () => {
    articleFilter = key;
    draw();
  }));
  filters.append(...controls);

  function draw(focusHref) {
    controls.forEach((control, index) => control.setAttribute("aria-pressed", String(articleFilter === choices[index][0])));
    const records = savedArticles().filter((record) => {
      if (articleFilter === "checked") return record.checked;
      if (articleFilter === "comments") return record.comment;
      return true;
    });
    list.replaceChildren();
    let focusTarget;
    for (const { article, comment } of records) {
      const box = el("article", "", "saved-article");
      const href = articleHref(article);
      const link = el("a", article.title, "saved-title");
      link.href = href;
      const meta = `${article.field ? "위클리 뉴스" : "데일리 뉴스"} · ${article.date.slice(0, 4)}년 ${shortDate(article.date)}`;
      const check = checkbox(article, draw);
      box.append(el("p", meta, "saved-meta"), link, check);
      if (comment) {
        const text = el("p", "", "saved-comment personal-text");
        text.append(el("strong", "내 코멘트"), document.createTextNode(comment));
        box.append(text);
      }
      list.append(box);
      if (href === focusHref) focusTarget = check;
    }
    if (!records.length) {
      const message = articleFilter === "all" ? "기사에 체크하거나 코멘트를 남기면 여기에 모인다." : "이 조건에 맞는 기사가 없다.";
      list.append(el("p", message, "quiet"));
    }
    if (focusHref) (focusTarget || filters.querySelector('[aria-pressed="true"]')).focus({ preventScroll: true });
  }

  section.append(heading("모아 둔 기사"), filters, list);
  draw();
  return section;
}

function standaloneSection() {
  const section = el("section", "", "personal-section");
  const list = el("div", "", "saved-list");
  const fresh = button("새 노트", () => edit(null, list));
  const status = el("p", "", "note-status");
  status.setAttribute("role", "status");

  function draw(focusKey) {
    fresh.disabled = false;
    const notes = entries("note")
      .filter(({ value }) => typeof value.title === "string" && typeof value.text === "string")
      .sort((a, b) => b.value.updated - a.value.updated);
    list.replaceChildren();
    if (!notes.length) list.append(el("p", "아직 작성한 노트가 없다.", "quiet"));
    for (const record of notes) {
      const card = el("article", "", "saved-note");
      const change = button("수정", () => edit(record, card));
      change.setAttribute("aria-label", "노트 수정: " + record.value.title);
      card.append(el("h3", record.value.title), change, el("p", record.value.text, "personal-text"));
      list.append(card);
      if (record.key === focusKey) change.focus({ preventScroll: true });
    }
  }

  function edit(record, place) {
    fresh.disabled = true;
    for (const control of list.querySelectorAll(".saved-note > button")) control.disabled = true;
    status.textContent = "";
    const form = el("form", "", "note-form");
    const title = el("input");
    title.maxLength = 100;
    title.value = record?.value.title || "";
    const text = el("textarea");
    text.rows = 4;
    text.maxLength = 3000;
    text.value = record?.value.text || "";
    const cancel = () => {
      draw(record?.key);
      if (!record) fresh.focus();
    };
    const remove = record ? () => {
      if (!store(record.key, null, record.raw)) return;
      draw();
      fresh.focus();
      status.textContent = "노트를 지웠다.";
    } : null;
    form.append(field("노트 제목", title), field("노트 내용", text), formActions(cancel, remove, "노트 지우기"));
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const note = { title: title.value.trim(), text: text.value.trim(), updated: Date.now() };
      if (!note.title || !note.text) {
        status.textContent = "노트 제목과 내용을 입력해야 한다.";
        (note.title ? text : title).focus();
        return;
      }
      const key = record?.key || namespace("note") + crypto.randomUUID();
      if (!store(key, note, record?.raw)) return;
      draw(key);
      status.textContent = "노트를 저장했다.";
    });
    if (record) place.replaceChildren(form);
    else list.prepend(form);
    title.focus();
  }

  section.append(heading("직접 쓴 노트", fresh), list, status);
  draw();
  return section;
}

export function notesPage() {
  return [
    el("h1", "내 노트"),
    el("p", "개인 기록은 이 기기에서 지금 쓰는 브라우저에만 저장한다.", "meta"),
    articlesSection(),
    standaloneSection(),
  ];
}
