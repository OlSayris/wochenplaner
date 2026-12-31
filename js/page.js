/* Baut das Blatt einer Woche. Nutzertexte kommen nur über textContent ins Dokument. */
"use strict";

const ICON_PATHS = {
  bell: "M6 9a6 6 0 0 1 12 0c0 6 2 7 2 8H4c0-1 2-2 2-8M10 21h4",
  repeat: "M17 3l3 3-3 3M4 11V9a3 3 0 0 1 3-3h13M7 21l-3-3 3-3M20 13v2a3 3 0 0 1-3 3H4",
  trash: "M4 7h16M10 7V4h4v3M6 7l1 13h10l1-13M10 11v6M14 11v6",
};

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") node.className = v;
    else if (k === "text") node.textContent = v;
    else node.setAttribute(k, v);
  }
  node.append(...children.filter(Boolean));
  return node;
}

function icon(name, label) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg"), path = document.createElementNS(ns, "path");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", label);
  path.setAttribute("d", ICON_PATHS[name]);
  svg.append(path);
  return svg;
}

const ROW = 30;   // Zeilenhöhe in px, entspricht --row in app.css

const shortDate = (key) => `${Number(key.slice(8))}.${Number(key.slice(5, 7))}.`;

/** Papierkorb am Zeilenende, nur dort, wo die Ansicht Löschen anbietet (Tagesfenster) */
function deleteButton(label, run) {
  const b = el("button", { type: "button", class: "del", "aria-label": label }, icon("trash", ""));
  b.addEventListener("click", (e) => { e.stopPropagation(); run(); });
  return b;
}

function itemRow(entry, day, actions) {
  const done = !!entry.done[day];
  const check = el("button", { type: "button", class: "check", role: "checkbox", "aria-checked": done, "aria-label": `${entry.title} erledigt` }, el("i"));
  check.addEventListener("click", (e) => { e.stopPropagation(); actions.toggle(entry.id, day); });
  const open = el("button", { type: "button", class: "open" },
    entry.time && el("time", { text: entry.time }),
    sticker(entry.sticker),
    el("span", { text: entry.title }),
    entry.repeat !== "none" && icon("repeat", "Wiederholt sich"),
    entry.reminder !== null && icon("bell", "Mit Erinnerung"));
  open.addEventListener("click", (e) => { e.stopPropagation(); actions.edit(entry.id, day); });
  const row = el("li", { class: done ? "item done" : "item" }, check, open,
    actions.remove && deleteButton(`${entry.title} löschen`, () => actions.remove(entry, day)));
  row.style.setProperty("--c", CATEGORY_COLORS[entry.color]);
  return row;
}

// Aufkleber für die Grundereignisse; eigener Text bekommt keinen
const STICKERS = { Urlaub: "urlaub", Feiertag: "feiertag", Krank: "krank", Frei: "frei", Homeoffice: "homeoffice",
  Geburtstag: "geburtstag", Arzt: "arzt", Schule: "schule", Sport: "sport", Reise: "reise", Einkauf: "einkauf",
  Arbeit: "arbeit", Familie: "familie", Haustier: "haustier", Auto: "auto", Party: "party" };
const sticker = (text) => Object.hasOwn(STICKERS, text) && el("img", { class: "sticker", src: `img/${STICKERS[text]}.webp`, alt: "" });

function markRow(mark, actions) {
  const button = el("button", { type: "button", class: "tag" }, sticker(mark.text), el("span", { text: mark.text || "Markiert" }));
  button.addEventListener("click", (e) => { e.stopPropagation(); actions.mark(mark.id); });
  const row = el("li", { class: "markrow" }, button,
    actions.removeMark && deleteButton(`Markierung ${mark.text} löschen`, () => actions.removeMark(mark.id)));
  row.style.setProperty("--c", CATEGORY_COLORS[mark.color]);
  return row;
}

function dayCell(day, entries, actions, marks, half) {
  const index = weekdayIndex(day), today = day === dayKey(new Date());
  const add = el("button", { type: "button", class: "date", "aria-label": `${WEEKDAYS_LONG[index]}, ${shortDate(day)} öffnen` },
    el("small", { text: WEEKDAYS_SHORT[index] }), el("b", { text: String(Number(day.slice(8))) }));
  add.addEventListener("click", () => actions.day(day));
  const list = el("ul", { class: "items", "data-day": day },
    ...marks.map((m) => markRow(m, actions)), ...entries.map((e) => itemRow(e, day, actions)));
  list.addEventListener("click", () => actions.add(day));   // freie Zeile antippen
  const cell = el(half ? "div" : "li", { class: ["day", half && "half", today && "today"].filter(Boolean).join(" ") }, add, list);
  if (!half) cell.style.flexGrow = Math.max(2, (entries.length + marks.length * 0.8) * 1.3);   // volle Tage bekommen mehr Platz
  const rows = Math.min(2, entries.length + marks.length);
  if (!half) cell.style.minHeight = `${Math.max(40, rows * ROW + 2)}px`;
  if (marks.length) {   // Urlaub usw.: ganzer Tag in der Farbe
    cell.classList.add("marked");
    cell.style.setProperty("--m", CATEGORY_COLORS[marks[0].color]);
  }
  return cell;
}

/** Zeigt nur, was in den Tag passt; der Rest steckt hinter „+n weitere“. Erst im Dokument messbar. */
function fitDays(page, actions) {
  for (const list of page.querySelectorAll(".items")) {
    const old = list.querySelector(".more");
    if (old) old.parentElement.remove();   // samt Listenzeile, sonst zählt sie beim nächsten Mal mit
    const rows = [...list.children];
    for (const r of rows) r.hidden = false;
    if (!rows.length) continue;   // leerer Tag: nur das „+“ aus dem Stylesheet
    if (list.scrollHeight <= list.clientHeight + 1) continue;
    const button = el("button", { type: "button", class: "more" });
    button.addEventListener("click", (e) => { e.stopPropagation(); actions.day(list.dataset.day); });
    list.append(el("li", {}, button));
    let hidden = 0;
    do {
      rows[rows.length - 1 - hidden].hidden = true;
      hidden++;
      button.textContent = hidden === rows.length ? (hidden === 1 ? "1 Eintrag" : `${hidden} Einträge`) : `+${hidden} weitere`;
    } while (hidden < rows.length && list.scrollHeight > list.clientHeight + 1);
  }
}

function buildPage(state, monday, actions) {
  const agenda = weekAgenda(state, monday), week = weekId(monday), days = weekDays(monday);
  const text = state.notes[week] || "";
  const note = el("button", { type: "button", class: text ? "note" : "note empty", text: text || "Notizen zur Woche" });
  note.addEventListener("click", () => actions.openNote(week));
  const today = dayKey(new Date()), open = openTasks(state, monday, today).length;
  const soon = days.includes(today) && countdown(state, today);
  const carry = open > 0 &&
    el("button", { type: "button", class: "carry", "aria-label": `${open} offene Aufgaben auf heute verschieben`, text: `${open} offen → heute` });
  if (carry) carry.addEventListener("click", () => actions.carry(monday));
  const weekend = el("li", { class: "weekend" }, ...days.slice(5).map((d) => dayCell(d, agenda[d], actions, marksOn(state, d), true)));
  weekend.style.flexGrow = Math.max(2, agenda[days[5]].length + 1.5, agenda[days[6]].length + 1.5);
  const weekendRows = Math.min(2, Math.max(...days.slice(5).map((d) => agenda[d].length + marksOn(state, d).length)));
  weekend.style.minHeight = `${Math.max(44, 28 + weekendRows * ROW)}px`;
  return el("article", { class: "page", "data-week": monday, "aria-label": `Kalenderwoche ${isoWeek(monday).week}` },
    el("header", { class: "page-head" },
      el("h2", { text: `KW ${isoWeek(monday).week}` }),
      el("p", { text: `${shortDate(monday)} bis ${shortDate(addDays(monday, 6))}` }),
      soon && el("p", { class: "countdown", text: soon })),
    el("ol", { class: "days" }, ...days.slice(0, 5).map((d) => dayCell(d, agenda[d], actions, marksOn(state, d))), weekend),
    el("div", { class: "foot" }, note, carry));
}
