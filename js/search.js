/* Suche über Einträge, Markierungen und Wochennotizen; ein Treffer führt zum Tag. */
"use strict";

const KIND = { entry: "", mark: "Markierung", note: "Wochennotiz" };

function renderHits() {
  const query = $("#searchText").value;
  const hits = searchPlanner(state, query, dayKey(new Date()));
  $("#searchNone").textContent = query.trim() && !hits.length ? "Nichts gefunden" : "";
  $("#searchList").replaceChildren(...hits.map((h) => {
    const when = `${WEEKDAYS_SHORT[weekdayIndex(h.day)]} ${shortDate(h.day)}${h.day.slice(0, 4)}`;
    const b = el("button", { type: "button" }, el("small", { text: [when, KIND[h.kind]].filter(Boolean).join(", ") }), el("span", { text: h.title }));
    b.addEventListener("click", () => {
      $("#searchDlg").close();
      book.show(mondayOf(h.day));
      if (h.kind === "note") openNote(weekId(h.day));
      else openDay(h.day);
    });
    return el("li", {}, b);
  }));
}

function initSearch() {
  $("#btnSearch").addEventListener("click", () => {
    $("#searchText").value = "";
    renderHits();
    $("#searchDlg").showModal();
    $("#searchText").focus();
  });
  $("#searchText").addEventListener("input", renderHits);
}
