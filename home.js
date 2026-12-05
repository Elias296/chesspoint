// ChessPoint – Startseite, Profilkarte und Konto-Dialoge.
import { Chess } from "./vendor/chess.js";
import { Konten } from "./konten.js";
import { COMPUTER_ELO, VORLAEUFIG_BIS, START_ELO, eloTitel } from "./elo.js";
import { frage, toast } from "./dialog.js";

const $ = (sel, wurzel = document) => wurzel.querySelector(sel);
const SVG = "http://www.w3.org/2000/svg";
const STUFEN = { leicht: "Leicht", mittel: "Mittel", schwer: "Schwer" };
const FARBEN = { w: "Weiß", b: "Schwarz", z: "zufällig" };

let api = null;

function el(tag, klasse, text) {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (text !== undefined) e.textContent = text;
  return e;
}

function avatar(konto, klasse = "") {
  const a = el("span", "avatar " + klasse, konto ? konto.name.charAt(0).toUpperCase() : "?");
  if (konto) a.style.setProperty("--hue", konto.hue);
  else a.classList.add("gast");
  a.setAttribute("aria-hidden", "true");
  return a;
}

const datum = (t) => new Date(t).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
const vorzeichen = (n) => (n > 0 ? `+${n}` : String(n));

/* --------------------------------------------------------------- Kopfzeile */
export function zeichneKopf() {
  const k = Konten.aktuell();
  const gesperrt = Konten.gesperrt();
  const chip = $("#kontoChip");
  const av = $("#chipAvatar");
  av.className = "avatar";
  if (k) {
    av.textContent = k.name.charAt(0).toUpperCase();
    av.style.setProperty("--hue", k.hue);
    $("#chipName").textContent = k.name;
    $("#chipElo").textContent = `Elo ${k.elo}`;
    chip.setAttribute("aria-label", `Konto ${k.name}, Elo ${k.elo}. Kontomenü öffnen`);
  } else {
    av.textContent = gesperrt ? "🔒" : "?";
    av.classList.add("gast");
    $("#chipName").textContent = "Anmelden";
    $("#chipElo").textContent = gesperrt ? `als ${gesperrt.name}` : "oder Gast bleiben";
    chip.setAttribute("aria-label", "Anmelden oder Konto erstellen");
  }
}

$("#kontoChip").addEventListener("click", () => {
  const k = Konten.aktuell();
  if (!k) return oeffneKonto("anmelden");
  kontoMenue(k);
});

async function kontoMenue(k) {
  const wahl = await frage({
    titel: k.name,
    text: `Elo ${k.elo} · ${k.partien} gewertete ${k.partien === 1 ? "Partie" : "Partien"}`,
    knoepfe: [
      { text: "Mein Profil", primaer: true, wert: "profil" },
      { text: "Profil sichern", wert: "sichern" },
      { text: "Abmelden", wert: "aus" },
      { text: "Konto löschen", wert: "loeschen" },
    ],
  });
  if (wahl === "profil") api.zuStart();
  else if (wahl === "sichern") sichern(k);
  else if (wahl === "aus") {
    Konten.abmelden();
    toast("Abgemeldet. Du spielst jetzt als Gast.");
  } else if (wahl === "loeschen") {
    const ja = await frage({
      titel: `Konto „${k.name}“ löschen?`,
      text: "Elo-Zahl, Statistik und alle gespeicherten Partien gehen verloren. Tipp: Sichere das Profil vorher als Datei.",
      knoepfe: [
        { text: "Endgültig löschen", primaer: true, wert: true },
        { text: "Abbrechen", wert: false },
      ],
    });
    if (ja === true) {
      Konten.loeschen(k.id);
      toast("Konto gelöscht.");
    }
  }
}

function sichern(k) {
  const blob = new Blob([Konten.exportieren(k.id)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = el("a");
  a.href = url;
  a.download = `chesspoint-profil-${k.name.toLowerCase().replace(/[^a-z0-9äöüß]+/g, "-")}.json`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  toast("Sicherung heruntergeladen. Über „Anmelden“ kannst du sie wiederherstellen.");
}

/* ----------------------------------------------------------- Konto-Dialog */
const kontoDialog = $("#kontoDialog");
let kontoPane = "anmelden";
let gewaehlt = null;
let beschaeftigt = false;

export function oeffneKonto(pane = "anmelden") {
  const liste = Konten.liste();
  const gesperrt = Konten.gesperrt();
  gewaehlt = gesperrt ? gesperrt.id : liste[0]?.id ?? null;
  setzePane(liste.length === 0 ? "erstellen" : pane);
  $("#pwAnmelden").value = "";
  $("#neuName").value = "";
  $("#neuPw").value = "";
  zeigeFehler("");
  if (!kontoDialog.open) kontoDialog.showModal();
  if (kontoPane === "erstellen") $("#neuName").focus();
  else if (gewaehlt && Konten.get(gewaehlt)?.pw) $("#pwAnmelden").focus();
}

function setzePane(pane) {
  kontoPane = pane;
  for (const t of kontoDialog.querySelectorAll("[data-pane]")) t.setAttribute("aria-selected", String(t.dataset.pane === pane));
  for (const p of kontoDialog.querySelectorAll("[data-pane-inhalt]")) p.hidden = p.dataset.paneInhalt !== pane;
  $("#kontoOk").textContent = pane === "anmelden" ? "Anmelden" : "Konto erstellen";
  $("#neuPw").disabled = !Konten.passwortMoeglich;
  zeichneKontoListe();
  zeigeFehler("");
}

function zeichneKontoListe() {
  const liste = Konten.liste();
  const box = $("#kontoListe");
  box.replaceChildren();
  $("#kontoLeer").hidden = liste.length > 0;
  $("#kontoOk").hidden = kontoPane === "anmelden" && liste.length === 0;
  for (const k of liste) {
    const b = el("button", "konto-eintrag");
    b.type = "button";
    b.setAttribute("role", "radio");
    b.setAttribute("aria-checked", String(k.id === gewaehlt));
    b.dataset.id = k.id;
    b.append(avatar(k), el("span", "ke-name", k.name), el("span", "ke-elo", `Elo ${k.elo}${k.pw ? " 🔒" : ""}`));
    box.append(b);
  }
  const k = Konten.get(gewaehlt);
  $("#pwZeileA").hidden = !(k && k.pw);
}

$("#kontoListe").addEventListener("click", (e) => {
  const b = e.target.closest("[data-id]");
  if (!b) return;
  gewaehlt = b.dataset.id;
  zeichneKontoListe();
  zeigeFehler("");
  if (Konten.get(gewaehlt)?.pw) $("#pwAnmelden").focus();
});
kontoDialog.addEventListener("click", (e) => {
  const t = e.target.closest("[data-pane]");
  if (t) setzePane(t.dataset.pane);
});
$("#kontoAbbruch").addEventListener("click", () => kontoDialog.close());

function zeigeFehler(text) {
  const f = $("#kontoFehler");
  f.textContent = text;
  f.hidden = !text;
}

$("#kontoForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (beschaeftigt) return;
  beschaeftigt = true;
  $("#kontoOk").disabled = true;
  zeigeFehler("");
  try {
    if (kontoPane === "anmelden") {
      if (!gewaehlt) throw new Error("Bitte wähle ein Konto aus.");
      const k = await Konten.anmelden(gewaehlt, $("#pwAnmelden").value);
      toast(`Willkommen zurück, ${k.name}!`);
    } else {
      const k = await Konten.erstellen($("#neuName").value, $("#neuPw").value);
      toast(`Konto „${k.name}“ erstellt. Viel Erfolg bei der ersten gewerteten Partie!`);
    }
    kontoDialog.close();
  } catch (err) {
    zeigeFehler(err.message || "Das hat nicht geklappt.");
  } finally {
    beschaeftigt = false;
    $("#kontoOk").disabled = false;
  }
});

$("#importDatei").addEventListener("change", async (e) => {
  const datei = e.target.files && e.target.files[0];
  e.target.value = "";
  if (!datei) return;
  try {
    if (datei.size > 3e6) throw new Error("Die Datei ist zu groß.");
    const k = Konten.importieren(await datei.text());
    gewaehlt = k.id;
    zeichneKontoListe();
    zeigeFehler("");
    toast(`Profil „${k.name}“ wiederhergestellt. Wähle es aus und melde dich an.`);
  } catch (err) {
    zeigeFehler(err.message || "Die Datei konnte nicht gelesen werden.");
  }
});

/* -------------------------------------------------------------- Profilkarte */
function sparkline(werte) {
  const w = 300;
  const h = 64;
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
  svg.setAttribute("class", "spark");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", `Elo-Verlauf der letzten ${werte.length - 1} gewerteten Partien`);
  const min = Math.min(...werte) - 15;
  const max = Math.max(...werte) + 15;
  const pt = (v, i) => [(i / (werte.length - 1)) * (w - 12) + 6, h - 6 - ((v - min) / (max - min)) * (h - 12)];
  const punkte = werte.map(pt);
  const linie = punkte.map((p) => p.map((n) => n.toFixed(1)).join(",")).join(" ");
  const flaeche = document.createElementNS(SVG, "polygon");
  flaeche.setAttribute("points", `${punkte[0][0]},${h} ${linie} ${punkte[punkte.length - 1][0]},${h}`);
  flaeche.setAttribute("class", "spark-flaeche");
  const pl = document.createElementNS(SVG, "polyline");
  pl.setAttribute("points", linie);
  pl.setAttribute("class", "spark-linie");
  const [lx, ly] = punkte[punkte.length - 1];
  const punkt = document.createElementNS(SVG, "circle");
  punkt.setAttribute("cx", lx);
  punkt.setAttribute("cy", ly);
  punkt.setAttribute("r", 3.5);
  punkt.setAttribute("class", "spark-punkt");
  svg.append(flaeche, pl, punkt);
  return svg;
}

function partieZeile(e, konto) {
  const li = el("li", "partie");
  const erg = e.punkte === 1 ? "s" : e.punkte === 0.5 ? "r" : "n";
  li.append(el("span", `erg ${erg}`, erg === "s" ? "S" : erg === "r" ? "R" : "N"));
  const info = el("div", "pinfo");
  const gegner = e.modus === "computer" ? e.gegner : `${e.gegner}`;
  info.append(el("b", "", `${gegner} · ${e.gegnerElo}`));
  const zuege = Math.ceil(e.san.length / 2);
  info.append(el("small", "", `${datum(e.t)} · ${e.farbe === "w" ? "Weiß" : "Schwarz"} · ${zuege} Züge${e.gewertet ? "" : " · nicht gewertet"}`));
  li.append(info);
  const d = el("span", "delta " + (e.gewertet ? (e.delta > 0 ? "plus" : e.delta < 0 ? "minus" : "") : "keine"), e.gewertet ? vorzeichen(e.delta) : "–");
  if (!e.gewertet && e.grund) d.title = e.grund;
  li.append(d);
  if (e.san.length) {
    const b = el("button", "textknopf", "Ansehen");
    b.type = "button";
    b.setAttribute("aria-label", `Partie gegen ${e.gegner} vom ${datum(e.t)} ansehen`);
    b.addEventListener("click", () => {
      $("#partienDialog").close?.();
      api.ansehen(e, konto);
    });
    li.append(b);
  }
  return li;
}

function zeichneProfil() {
  const karte = $("#profilKarte");
  karte.replaceChildren();
  const k = Konten.aktuell();
  const gesperrt = Konten.gesperrt();

  if (!k) {
    karte.append(el("h2", "", "Dein Profil"));
    const gast = el("div", "profil-gast");
    gast.append(avatar(null, "gross"));
    const text = el("div");
    text.append(el("b", "", gesperrt ? `Willkommen zurück, ${gesperrt.name}?` : "Du spielst als Gast"));
    text.append(el("p", "", gesperrt
      ? "Dein Profil ist mit einem Passwort gesperrt. Melde dich an, um deine Elo-Zahl weiterzuführen."
      : "Mit einem Konto speichert ChessPoint deine Elo-Zahl, Statistik und die letzten Partien – direkt in diesem Browser. Ohne Passwort, ohne E-Mail."));
    gast.append(text);
    karte.append(gast);
    const reihe = el("div", "profil-knoepfe");
    const neu = el("button", "knopf primaer", "Konto erstellen");
    neu.type = "button";
    neu.addEventListener("click", () => oeffneKonto("erstellen"));
    const an = el("button", "knopf", gesperrt ? `Anmelden als ${gesperrt.name}` : "Anmelden");
    an.type = "button";
    an.addEventListener("click", () => oeffneKonto("anmelden"));
    reihe.append(neu, an);
    karte.append(reihe);
  } else {
    const kopf = el("div", "profil-kopf");
    kopf.append(avatar(k, "gross"));
    const name = el("div", "profil-name");
    name.append(el("h2", "", k.name), el("span", "titel", eloTitel(k.elo)));
    kopf.append(name);
    const menue = el("button", "ikon menue", "⋯");
    menue.type = "button";
    menue.setAttribute("aria-label", "Kontomenü");
    menue.addEventListener("click", () => kontoMenue(k));
    kopf.append(menue);
    karte.append(kopf);

    const elo = el("div", "elo-zeile");
    elo.append(el("span", "elo-zahl", String(k.elo)), el("span", "elo-label", "Elo"));
    if (k.partien < VORLAEUFIG_BIS) elo.append(el("span", "vorlaeufig", `vorläufig · noch ${VORLAEUFIG_BIS - k.partien} gewertete ${VORLAEUFIG_BIS - k.partien === 1 ? "Partie" : "Partien"}`));
    else elo.append(el("span", "vorlaeufig", `Höchstwert ${k.spitze}`));
    karte.append(elo);

    const gewertet = k.verlauf.filter((e) => e.gewertet);
    if (gewertet.length >= 2) {
      const reihe = [gewertet[0].elo - gewertet[0].delta, ...gewertet.map((e) => e.elo)].slice(-31);
      karte.append(sparkline(reihe));
    } else {
      karte.append(el("p", "hinweis spark-leer", "Spiele ein paar gewertete Partien, dann erscheint hier dein Elo-Verlauf."));
    }

    const stats = el("dl", "stats");
    for (const [label, wert] of [["Partien", k.partien], ["Siege", k.siege], ["Remis", k.remis], ["Niederlagen", k.niederlagen]]) {
      const z = el("div");
      z.append(el("dt", "", label), el("dd", "", String(wert)));
      stats.append(z);
    }
    karte.append(stats);

    karte.append(el("h3", "", "Letzte Partien"));
    if (k.verlauf.length === 0) {
      karte.append(el("p", "hinweis", "Noch keine Partien. Starte links ein Spiel gegen den Computer oder lade einen Freund ein."));
    } else {
      const ul = el("ul", "partien-liste");
      for (const e of k.verlauf.slice(-5).reverse()) ul.append(partieZeile(e, k));
      karte.append(ul);
      if (k.verlauf.length > 5) {
        const alle = el("button", "textknopf", `Alle ${k.verlauf.length} Partien anzeigen`);
        alle.type = "button";
        alle.addEventListener("click", () => zeigeAllePartien(k));
        karte.append(alle);
      }
    }
  }

  const info = el("button", "textknopf", "Was ist Elo?");
  info.type = "button";
  info.addEventListener("click", eloInfo);
  karte.append(info);
}

function zeigeAllePartien(k) {
  const dlg = $("#partienDialog");
  const ul = $("#partienListe");
  ul.replaceChildren();
  for (const e of k.verlauf.slice().reverse()) ul.append(partieZeile(e, k));
  dlg.showModal();
}
$("#partienZu").addEventListener("click", () => $("#partienDialog").close());

function eloInfo() {
  frage({
    titel: "Was ist Elo?",
    text:
      `Elo ist eine Zahl für deine Spielstärke. Du startest bei ${START_ELO}. ` +
      "Gewinnst du gegen einen stärkeren Gegner, bekommst du viele Punkte, gegen einen schwächeren nur wenige. " +
      "Verlierst du, sinkt die Zahl entsprechend.\n\n" +
      `Gewertet werden Partien gegen den Computer (Leicht ca. ${COMPUTER_ELO.leicht}, Mittel ca. ${COMPUTER_ELO.mittel}, Schwer ca. ${COMPUTER_ELO.schwer}) ` +
      "und Online-Partien gegen Freunde, die ebenfalls ein Konto haben. Online meldet jeder seine Zahl selbst; ChessPoint kann sie nicht " +
      "überprüfen, deshalb zählt der Unterschied höchstens mit 400 Punkten. Nicht gewertet werden Partien zu zweit am Gerät " +
      "und Partien, in denen du einen Zug zurückgenommen hast. Wer eine laufende gewertete Partie beendet, verliert sie.\n\n" +
      `Die ersten ${VORLAEUFIG_BIS} Partien gelten als vorläufig und bewegen die Zahl stärker. ` +
      "Konto und Werte liegen nur in diesem Browser – sichere dein Profil als Datei, wenn du es auf ein anderes Gerät mitnehmen willst.",
    knoepfe: [{ text: "Verstanden", primaer: true, wert: true }],
  });
}

function zeichneRangliste() {
  const karte = $("#ranglisteKarte");
  const liste = Konten.rangliste();
  karte.hidden = liste.length < 2;
  if (liste.length < 2) return;
  const aktuell = Konten.aktuell();
  karte.replaceChildren(el("h2", "", "Rangliste auf diesem Gerät"));
  const ol = el("ol", "rangliste");
  liste.slice(0, 8).forEach((k) => {
    const li = el("li", aktuell && aktuell.id === k.id ? "ich" : "");
    li.append(avatar(k, "klein"), el("span", "rl-name", k.name), el("span", "rl-elo", String(k.elo)));
    ol.append(li);
  });
  karte.append(ol);
}

/* ----------------------------------------------------------- Startseite */
function zeichneHeroHinweis() {
  const e = api.einstellungen();
  const laufend = api.laufend();
  $("#heroFortsetzen").hidden = !laufend;
  $("#heroHinweis").textContent = laufend
    ? laufend
    : `„Sofort spielen“ startet: Computer (${STUFEN[e.stufe]}), du spielst ${FARBEN[e.farbe]}.`;
}

export function zeichneHome() {
  zeichneKopf();
  zeichneProfil();
  zeichneRangliste();
  zeichneHeroHinweis();
}

/* -------------------------------------------------------------- Hero-Brett */
// Morphys „Opernpartie“ (1858) läuft als Vorschau in Endlosschleife.
const OPERNPARTIE = "e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Nf6 Qb3 Qe7 Nc3 c6 Bg5 b5 Nxb5 cxb5 Bxb5+ Nbd7 O-O-O Rd8 Rxd7 Rxd7 Rd1 Qe6 Bxd7+ Nxd7 Qb8+ Nxb8 Rd8#".split(" ");
let heroTimer = null;
let heroSchritt = 0;
const heroPositionen = (() => {
  const c = new Chess();
  const liste = [{ fen: c.fen(), zug: null }];
  for (const san of OPERNPARTIE) {
    const z = c.move(san);
    liste.push({ fen: c.fen(), zug: z });
  }
  return liste;
})();

function zeichneHeroBrett() {
  const { fen, zug } = heroPositionen[heroSchritt];
  const matrix = new Chess(fen).board();
  const box = $("#heroBrett");
  const brett = el("div", "hero-feld-gitter");
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const sq = "abcdefgh"[f] + (8 - r);
      const feld = el("div", "feld " + ((f + (7 - r)) % 2 === 0 ? "dunkel" : "hell"));
      if (zug && (sq === zug.from || sq === zug.to)) feld.classList.add("letzter");
      const p = matrix[r][f];
      if (p) feld.append(el("div", `figur f-${p.color}${p.type}`));
      brett.append(feld);
    }
  }
  box.replaceChildren(brett);
}

export function heroStart() {
  if (heroTimer) return;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    heroSchritt = 22;
    zeichneHeroBrett();
    return;
  }
  zeichneHeroBrett();
  heroTimer = setInterval(() => {
    const ende = heroSchritt >= heroPositionen.length - 1;
    if (ende) {
      if (++pauseZaehler < 5) return; // Schlussstellung kurz stehen lassen
      pauseZaehler = 0;
      heroSchritt = 0;
    } else {
      heroSchritt++;
    }
    zeichneHeroBrett();
  }, 1100);
}
let pauseZaehler = 0;

export function heroStopp() {
  clearInterval(heroTimer);
  heroTimer = null;
}

/* ---------------------------------------------------------------- Start */
export function initHome(schnittstelle) {
  api = schnittstelle;
  $("#heroStart").addEventListener("click", () => api.sofort());
  $("#heroFortsetzen").addEventListener("click", () => api.fortsetzen());
  for (const b of document.querySelectorAll("[data-start]")) {
    b.addEventListener("click", () => api.starte(b.dataset.start));
  }
  Konten.bei(zeichneHome);
  zeichneHome();
}
