// ChessPoint – gemeinsamer Dialog und Hinweis-Einblendung.
const $ = (sel) => document.querySelector(sel);

const dlg = $("#dialog");
let aufloesen = null;
let toastTimer = null;

export function toast(text, ms = 3800) {
  const el = $("#toast");
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), ms);
}

export function schliesseDialog(wert = null) {
  const fertig = aufloesen;
  aufloesen = null;
  if (dlg.open) dlg.close();
  if (fertig) fertig(wert);
}

/** Irgendein Dialog (auch der Konto- oder Partien-Dialog) ist offen. */
export function dialogOffen() {
  return Array.from(document.querySelectorAll("dialog")).some((d) => d.open);
}

/** Zeigt einen Dialog und liefert den Wert des gedrückten Knopfs (oder null bei Abbruch). */
export function frage({ titel, text = "", ergebnis = "", zusatz = "", knoepfe }) {
  if (aufloesen) schliesseDialog(null);
  $("#dlgTitel").textContent = titel;
  $("#dlgText").textContent = text;
  $("#dlgText").hidden = !text;
  const erg = $("#dlgErgebnis");
  erg.textContent = ergebnis;
  erg.hidden = !ergebnis;
  const zus = $("#dlgZusatz");
  zus.textContent = zusatz;
  zus.hidden = !zusatz;
  const box = $("#dlgKnoepfe");
  box.replaceChildren();
  for (const k of knoepfe) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "knopf" + (k.primaer ? " primaer" : "");
    b.textContent = k.text;
    b.addEventListener("click", () => schliesseDialog(k.wert));
    box.append(b);
  }
  return new Promise((ok) => {
    aufloesen = ok;
    dlg.showModal();
  });
}

dlg.addEventListener("cancel", (e) => {
  e.preventDefault();
  schliesseDialog(null);
});
