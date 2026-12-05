// ChessPoint – Oberfläche und Spielablauf.
// Die Schachregeln stammen komplett aus der Bibliothek chess.js (vendor/chess.js).
import { Chess } from "./vendor/chess.js";
import { Online, onlineVerfuegbar, fehlerText } from "./online.js";
import { toast, frage, schliesseDialog, dialogOffen } from "./dialog.js";
import { Konten } from "./konten.js";
import { COMPUTER_ELO, START_ELO } from "./elo.js";
import { initHome, zeichneHome, zeichneKopf, heroStart, heroStopp } from "./home.js";

/* ------------------------------------------------------------------ Helfer */
const $ = (sel, wurzel = document) => wurzel.querySelector(sel);
const $$ = (sel, wurzel = document) => [...wurzel.querySelectorAll(sel)];

const DATEIEN = "abcdefgh";
const NAMEN = { w: "Weiß", b: "Schwarz" };
const STUFEN = { leicht: "Leicht", mittel: "Mittel", schwer: "Schwer" };
const FIGUR_NAMEN = { p: "Bauer", n: "Springer", b: "Läufer", r: "Turm", q: "Dame", k: "König" };
const WERT = { p: 1, n: 3, b: 3, r: 5, q: 9 };
const SAN_DE = { K: "K", Q: "D", R: "T", B: "L", N: "S" };
const START_FEN = new Chess().fen();
const SPEICHER = "chesspoint.einstellungen.v1";

const anders = (farbe) => (farbe === "w" ? "b" : "w");
const sanDe = (san) => san.replace(/[KQRBN]/g, (m) => SAN_DE[m]);
const zufallsFarbe = () => (Math.random() < 0.5 ? "w" : "b");
const begrenze = (x, a, b) => Math.min(Math.max(x, a), b);

/* ------------------------------------------------------------------ Zustand */
const S = {
  modus: "computer", // laufende Partie: computer | zwei | online
  game: new Chess(),
  ich: "w", // meine Farbe (Computer / Online)
  stufe: "mittel",
  wahlFarbe: "w", // was im Formular gewählt wurde (w | b | z)
  drehung: "w", // Farbe, die unten steht
  autoDrehen: false,
  wahl: null, // gewähltes Feld
  ziele: [], // legale Züge der gewählten Figur
  ansicht: null, // null = aktuelle Stellung, sonst Anzahl Halbzüge
  fens: [START_FEN],
  zuege: [],
  ende: null,
  denkt: false,
  engineId: 0,
  workerDefekt: false,
  animation: null,
  online: { zustand: "aus", rolle: null, link: null, fehler: "" },
  kontoId: null, // Konto, mit dem die Partie gestartet wurde (null = Gast)
  gegner: null, // Online: { name, elo, konto } des Freundes
  registriert: false, // Ergebnis dieser Partie wurde schon verbucht
  zurueckGenutzt: false, // in dieser Partie wurde ein Zug zurückgenommen
  ergebnisElo: null, // Verlaufseintrag der beendeten Partie (für Anzeige)
  archiv: null, // { eintrag, name } beim Ansehen gespeicherter Partien
};

// Formular-Einstellungen (werden im Browser gemerkt)
const F = { modus: "computer", stufe: "mittel", farbe: "w", onlineFarbe: "z", autoDrehen: false };
try {
  Object.assign(F, JSON.parse(localStorage.getItem(SPEICHER) || "{}"));
} catch (_) { /* ohne Speicher weiterarbeiten */ }
if (!["computer", "zwei", "online"].includes(F.modus)) F.modus = "computer";
const speichereF = () => {
  try { localStorage.setItem(SPEICHER, JSON.stringify(F)); } catch (_) { /* egal */ }
};

/* ------------------------------------------------------------ Stellung */
function aktuellerIndex() {
  return S.ansicht === null ? S.zuege.length : S.ansicht;
}
function istLive() {
  return aktuellerIndex() === S.zuege.length;
}
function stellung() {
  const idx = aktuellerIndex();
  const live = idx === S.zuege.length;
  return { idx, live, chess: live ? S.game : new Chess(S.fens[idx]) };
}

/** Welche Farbe darf der Mensch an diesem Gerät gerade ziehen? (null = niemand) */
function darfZiehen() {
  if (S.modus === "archiv" || !istLive() || S.ende || S.denkt) return null;
  if (S.modus === "online") {
    if (S.online.zustand !== "verbunden") return null;
    return S.game.turn() === S.ich ? S.ich : null;
  }
  if (S.modus === "computer") return S.game.turn() === S.ich ? S.ich : null;
  return S.game.turn();
}

/* ---------------------------------------------------------- Spielende */
function pruefeEnde() {
  const g = S.game;
  S.ende = null;
  if (g.isCheckmate()) S.ende = { typ: "matt", gewinner: anders(g.turn()) };
  else if (g.isStalemate()) S.ende = { typ: "patt" };
  else if (g.isInsufficientMaterial()) S.ende = { typ: "material" };
  else if (g.isThreefoldRepetition()) S.ende = { typ: "wiederholung" };
  else if (g.isDrawByFiftyMoves()) S.ende = { typ: "fuenfzig" };
}

function siegerText(farbe) {
  if (S.modus === "zwei") return `${NAMEN[farbe]} gewinnt.`;
  if (farbe === S.ich) return "Du hast gewonnen!";
  return S.modus === "computer" ? "Der Computer gewinnt." : "Dein Freund gewinnt.";
}

function ergebnisInfo(e) {
  const punkte = e.gewinner === "w" ? "1–0" : e.gewinner === "b" ? "0–1" : "½–½";
  switch (e.typ) {
    case "matt":
      return { titel: "Schachmatt", text: siegerText(e.gewinner), punkte };
    case "aufgabe": {
      const verlierer = anders(e.gewinner);
      let wer;
      if (S.modus === "zwei") wer = `${NAMEN[verlierer]} gibt auf.`;
      else if (verlierer === S.ich) wer = "Du hast aufgegeben.";
      else wer = S.modus === "computer" ? "Der Computer gibt auf." : "Dein Freund hat aufgegeben.";
      return { titel: "Aufgabe", text: `${wer} ${siegerText(e.gewinner)}`, punkte };
    }
    case "patt":
      return {
        titel: "Patt – Remis",
        text: "Der Spieler am Zug hat keinen legalen Zug, steht aber nicht im Schach. Die Partie endet unentschieden.",
        punkte,
      };
    case "material":
      return { titel: "Remis", text: "Beide Seiten haben zu wenig Material, um noch Matt zu setzen.", punkte };
    case "wiederholung":
      return { titel: "Remis", text: "Dreifache Stellungswiederholung.", punkte };
    case "fuenfzig":
      return { titel: "Remis", text: "50-Züge-Regel: 50 Züge ohne Bauernzug und ohne Schlagfall.", punkte };
    default:
      return { titel: "Remis", text: "Die Spieler haben sich auf Remis geeinigt.", punkte };
  }
}

const vorzeichen = (n) => (n > 0 ? `+${n}` : String(n));
const datumText = (t) => new Date(t).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });

/** Wird die laufende Partie für Elo gewertet? */
function wertung() {
  if (S.modus === "zwei" || S.modus === "archiv") return { aktiv: false, grund: "Partien zu zweit an einem Gerät zählen nicht." };
  const konto = S.kontoId ? Konten.get(S.kontoId) : null;
  if (!konto) return { aktiv: false, gast: true, grund: "Du spielst als Gast." };
  if (S.modus === "computer") {
    return S.zurueckGenutzt ? { aktiv: false, grund: "Du hast einen Zug zurückgenommen." } : { aktiv: true };
  }
  if (!S.gegner) return { aktiv: false, grund: "Das Profil deines Freundes ist unbekannt." };
  if (!S.gegner.konto) return { aktiv: false, grund: "Dein Freund spielt ohne Konto." };
  return { aktiv: true };
}

/** Elo-Zeile für Ergebnisdialog und Status. */
function eloText() {
  if (S.modus === "zwei" || S.modus === "archiv") return "";
  if (!S.kontoId) return "Melde dich an, um Elo-Punkte zu sammeln.";
  const e = S.ergebnisElo;
  if (!e) return "";
  return e.gewertet ? `Elo ${e.elo} (${vorzeichen(e.delta)})` : `Nicht gewertet: ${e.grund}`;
}

/**
 * Online meldet der Gegner seine Elo-Zahl selbst; ChessPoint kann sie nicht überprüfen.
 * Damit eine erfundene Zahl nicht beliebig viele Punkte bringt, zählt der Unterschied höchstens mit 400.
 */
const begrenzeGegnerElo = (eigene, gegner) => Math.min(eigene + 400, Math.max(eigene - 400, gegner));

/** Verbucht das Ergebnis der beendeten Partie im Profil (einmal pro Partie). */
function registriereErgebnis() {
  if (S.registriert || !S.ende) return;
  S.registriert = true;
  if (S.modus !== "computer" && S.modus !== "online") return;
  const konto = S.kontoId ? Konten.get(S.kontoId) : null;
  if (!konto) return;
  const w = wertung();
  const computer = S.modus === "computer";
  S.ergebnisElo = Konten.partieEintragen(konto.id, {
    modus: S.modus,
    gegner: computer ? `Computer (${STUFEN[S.stufe]})` : S.gegner ? S.gegner.name : "Freund",
    gegnerElo: computer ? COMPUTER_ELO[S.stufe] : begrenzeGegnerElo(konto.elo, S.gegner ? S.gegner.elo : START_ELO),
    farbe: S.ich,
    punkte: !S.ende.gewinner ? 0.5 : S.ende.gewinner === S.ich ? 1 : 0,
    gewertet: w.aktiv,
    grund: w.aktiv ? "" : w.grund,
    typ: S.ende.typ,
    stufe: computer ? S.stufe : "",
    san: S.zuege.map((z) => z.san),
  });
  if (S.modus === "online") sendeProfil();
}

function setzeEnde(ende) {
  if (S.ende) return;
  abbrechenComputer();
  schliesseUmwandlung(null);
  S.ende = ende;
  S.wahl = null;
  S.ziele = [];
  registriereErgebnis();
  alles();
  zeigeEndeDialog();
}

async function zeigeEndeDialog() {
  const ende = S.ende;
  if (!ende) return;
  await new Promise((r) => setTimeout(r, 650)); // kurz die Schlussstellung zeigen
  if (S.ende !== ende) return;
  const info = ergebnisInfo(ende);
  const online = S.modus === "online";
  const wahl = await frage({
    titel: info.titel,
    text: info.text,
    ergebnis: info.punkte,
    zusatz: eloText(),
    knoepfe: [
      { text: online ? "Revanche anfragen" : "Neue Partie", primaer: true, wert: "neu" },
      { text: "Brett ansehen", wert: "zu" },
    ],
  });
  if (wahl === "neu" && S.ende === ende) neueRunde();
}

/* -------------------------------------------------------- Neue Partie */
function neuePartie(cfg) {
  abbrechenComputer();
  schliesseDialog(null);
  schliesseUmwandlung(null);
  if (cfg.modus !== "online") beendeOnline();
  S.modus = cfg.modus;
  S.game = new Chess();
  S.fens = [START_FEN];
  S.zuege = [];
  S.ende = null;
  S.wahl = null;
  S.ziele = [];
  S.ansicht = null;
  S.animation = null;
  S.ich = cfg.ich || "w";
  if (cfg.stufe) S.stufe = cfg.stufe;
  S.autoDrehen = !!cfg.autoDrehen;
  S.drehung = cfg.modus === "zwei" ? "w" : S.ich;
  S.kontoId = Konten.aktuell()?.id ?? null;
  S.registriert = false;
  S.zurueckGenutzt = false;
  S.ergebnisElo = null;
  S.archiv = null;
  alles();
  if (cfg.zeigen !== false) zeigeAnsicht("spiel");
  if (S.modus === "computer") starteComputer();
}

async function bestaetigeLaufende() {
  const laeuft = S.modus !== "archiv" && S.zuege.length > 0 && !S.ende;
  if (!laeuft) return true;
  // Eine gewertete Partie, in der beide schon gezogen haben, gilt beim Abbrechen als verloren.
  const verliert = wertung().aktiv && S.zuege.length >= 2;
  const antwort = await frage({
    titel: "Laufende Partie beenden?",
    text: verliert
      ? "Die aktuelle Partie gilt dann als verloren und kostet Elo-Punkte."
      : "Die aktuelle Partie geht dabei verloren.",
    knoepfe: [
      { text: verliert ? "Aufgeben und neue Partie" : "Neue Partie", primaer: true, wert: true },
      { text: "Abbrechen", wert: false },
    ],
  });
  if (antwort !== true) return false;
  if (verliert && !S.ende) {
    if (S.modus === "online" && S.online.zustand === "verbunden") net.senden({ t: "aufgabe" });
    S.ende = { typ: "aufgabe", gewinner: anders(S.ich) };
    registriereErgebnis();
    if (S.ergebnisElo && S.ergebnisElo.gewertet) toast(`Partie als Niederlage gewertet (${vorzeichen(S.ergebnisElo.delta)} Elo).`);
  }
  return true;
}

async function startAusFormular() {
  if (F.modus === "online") return erstelleEinladung();
  if (!(await bestaetigeLaufende())) return;
  if (F.modus === "computer") {
    S.wahlFarbe = F.farbe;
    neuePartie({
      modus: "computer",
      ich: F.farbe === "z" ? zufallsFarbe() : F.farbe,
      stufe: F.stufe,
    });
  } else {
    neuePartie({ modus: "zwei", autoDrehen: F.autoDrehen });
  }
}

/** „Neue Partie“ aus dem Ergebnis heraus: gleiche Einstellungen noch einmal. */
function neueRunde() {
  if (S.modus === "computer") {
    neuePartie({
      modus: "computer",
      ich: S.wahlFarbe === "z" ? zufallsFarbe() : S.wahlFarbe,
      stufe: S.stufe,
    });
  } else if (S.modus === "zwei") {
    neuePartie({ modus: "zwei", autoDrehen: S.autoDrehen });
  } else if (S.online.zustand === "verbunden") {
    net.senden({ t: "revanche" });
    toast("Revanche angefragt – warte auf die Antwort deines Freundes …");
  } else {
    springeZuNeuePartie();
  }
}

function springeZuNeuePartie() {
  zeigeAnsicht("spiel");
  $("#neuKarte").scrollIntoView({ behavior: "smooth", block: "start" });
}

/* -------------------------------------------------------------- Züge */
function animationFuer(z) {
  const paare = [[z.from, z.to]];
  if (z.flags.includes("k") || z.flags.includes("q")) {
    const rang = z.color === "w" ? "1" : "8";
    paare.push(z.flags.includes("k") ? ["h" + rang, "f" + rang] : ["a" + rang, "d" + rang]);
  }
  return paare;
}

function ziehe(von, nach, umwandlung, opt = {}) {
  let z;
  try {
    z = S.game.move({ from: von, to: nach, promotion: umwandlung });
  } catch (_) {
    return false;
  }
  S.zuege.push(z);
  S.fens.push(S.game.fen());
  S.ansicht = null;
  S.wahl = null;
  S.ziele = [];
  S.animation = opt.animieren === false ? null : animationFuer(z);
  pruefeEnde();
  if (S.autoDrehen && S.modus === "zwei") S.drehung = S.game.turn();
  // Erst den Zug senden, dann das Ergebnis verbuchen: Die danach gesendete Profil-Nachricht mit der
  // neuen Elo-Zahl darf beim Gegner nicht vor dem letzten Zug ankommen, sonst rechnet er mit falschen Werten.
  if (S.modus === "online" && opt.senden !== false) {
    net.senden({ t: "zug", von, nach, umw: umwandlung || null });
  }
  if (S.ende) registriereErgebnis();
  alles();
  if (S.ende) zeigeEndeDialog();
  else if (S.modus === "computer") starteComputer();
  return true;
}

function kannZurueck() {
  if (S.modus === "online" || S.modus === "archiv" || S.zuege.length === 0) return false;
  if (S.ergebnisElo) return false; // Ergebnis steht schon im Profil
  if (S.ende && wertung().aktiv) return false;
  if (S.modus === "computer") return S.zuege.length > (S.ich === "b" ? 1 : 0);
  return true;
}

function zurueck() {
  if (!kannZurueck()) return;
  const warEnde = !!S.ende;
  abbrechenComputer();
  schliesseDialog(null);
  schliesseUmwandlung(null);
  let n = 1;
  if (S.modus === "computer") {
    n = S.game.turn() === S.ich ? 2 : 1;
    n = Math.min(n, S.zuege.length);
    if (S.ich === "b" && S.zuege.length - n < 1) n = S.zuege.length - 1;
    // Wurde die Partie beendet, nimmt „Zurück“ nur den eigenen Zug samt Antwort zurück
    if (warEnde && S.game.turn() !== S.ich) n = Math.min(1, S.zuege.length);
  }
  for (let i = 0; i < n; i++) {
    S.game.undo();
    S.zuege.pop();
    S.fens.pop();
  }
  S.ende = null;
  S.registriert = false;
  S.wahl = null;
  S.ziele = [];
  S.ansicht = null;
  S.animation = null;
  if (S.modus === "computer" && !S.zurueckGenutzt && S.kontoId) {
    toast("Du hast einen Zug zurückgenommen – diese Partie wird nicht mehr für Elo gewertet.", 5000);
  }
  if (S.modus === "computer") S.zurueckGenutzt = true;
  if (S.autoDrehen && S.modus === "zwei") S.drehung = S.game.turn();
  alles();
  if (S.modus === "computer") starteComputer();
}

async function aufgeben() {
  if (S.modus === "archiv" || S.ende || S.zuege.length === 0) return;
  if (S.modus === "zwei") {
    const wer = await frage({
      titel: "Wer gibt auf?",
      text: "Die Partie endet sofort mit einem Sieg für die andere Seite.",
      knoepfe: [
        { text: "Weiß gibt auf", wert: "w" },
        { text: "Schwarz gibt auf", wert: "b" },
        { text: "Abbrechen", wert: null },
      ],
    });
    if (wer) setzeEnde({ typ: "aufgabe", gewinner: anders(wer) });
    return;
  }
  const ja = await frage({
    titel: "Wirklich aufgeben?",
    text: "Die Partie ist dann verloren.",
    knoepfe: [
      { text: "Aufgeben", primaer: true, wert: true },
      { text: "Weiterspielen", wert: false },
    ],
  });
  if (ja !== true || S.ende) return;
  if (S.modus === "online") net.senden({ t: "aufgabe" });
  setzeEnde({ typ: "aufgabe", gewinner: anders(S.ich) });
}

async function remisAnbieten() {
  if (S.modus === "archiv" || S.ende || S.zuege.length === 0) return;
  if (S.modus === "zwei") {
    const ja = await frage({
      titel: "Remis vereinbaren?",
      text: "Sind beide Spieler mit einem Unentschieden einverstanden?",
      knoepfe: [
        { text: "Ja, Remis", primaer: true, wert: true },
        { text: "Nein", wert: false },
      ],
    });
    if (ja === true) setzeEnde({ typ: "einigung" });
  } else if (S.modus === "online" && S.online.zustand === "verbunden") {
    net.senden({ t: "remis" });
    toast("Remis angeboten – warte auf die Antwort deines Freundes …");
  }
}

function kopiereText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    return navigator.clipboard.writeText(text).then(() => true, () => false);
  }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.append(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand("copy"); } catch (_) { /* egal */ }
  ta.remove();
  return Promise.resolve(ok);
}

async function pgnKopieren() {
  if (!S.zuege.length) return;
  const g = new Chess();
  for (const z of S.zuege) g.move(z.san);
  const heute = new Date().toISOString().slice(0, 10).replaceAll("-", ".");
  const name = (farbe) => (S.modus === "zwei" ? NAMEN[farbe] : S.modus === "archiv" ? spielerName(farbe) : farbe === S.ich ? "Ich" : S.modus === "computer" ? "Computer" : "Freund");
  let ergebnis = S.ende ? ergebnisInfo(S.ende).punkte.replace("–", "-") : "*";
  if (S.archiv) {
    const p = S.archiv.eintrag.punkte;
    ergebnis = p === 0.5 ? "1/2-1/2" : (p === 1) === (S.ich === "w") ? "1-0" : "0-1";
  }
  g.setHeader("Event", "ChessPoint");
  g.setHeader("Site", "ChessPoint");
  g.setHeader("Date", heute);
  g.setHeader("White", name("w"));
  g.setHeader("Black", name("b"));
  g.setHeader("Result", ergebnis);
  const ok = await kopiereText(g.pgn() + " " + ergebnis);
  toast(ok ? "PGN in die Zwischenablage kopiert." : "Kopieren nicht möglich.");
}

/* ------------------------------------------------------------ Computer */
let worker = null;

function holeWorker() {
  if (worker) return worker;
  try {
    worker = new Worker("engine.js", { type: "module" });
    worker.onmessage = (e) => {
      const { id, zug, ms } = e.data;
      // Mindestens ~0,5 s „Bedenkzeit“, damit Züge nicht hektisch wirken
      setTimeout(() => antwortComputer(id, zug), Math.max(0, 500 - ms));
    };
    worker.onerror = (err) => {
      console.warn("Engine-Worker fehlgeschlagen, nutze Notlösung", err);
      S.workerDefekt = true;
      if (worker) worker.terminate();
      worker = null;
      if (S.denkt) {
        const id = S.engineId;
        setTimeout(() => antwortComputer(id, notfallZug()), 400);
      }
    };
  } catch (_) {
    worker = null;
    S.workerDefekt = true;
  }
  return worker;
}

function notfallZug() {
  const alle = S.game.moves({ verbose: true });
  if (!alle.length) return null;
  const schlaege = alle.filter((z) => z.captured);
  const pool = schlaege.length && Math.random() < 0.7 ? schlaege : alle;
  const z = pool[Math.floor(Math.random() * pool.length)];
  return { from: z.from, to: z.to, promotion: z.promotion || null };
}

function starteComputer() {
  if (S.ende || S.modus !== "computer" || S.game.turn() === S.ich || S.denkt) return;
  S.denkt = true;
  const id = ++S.engineId;
  alles();
  const w = S.workerDefekt ? null : holeWorker();
  if (w) w.postMessage({ id, fen: S.game.fen(), stufe: S.stufe, verlauf: S.fens.slice(-121, -1) });
  else setTimeout(() => antwortComputer(id, notfallZug()), 450);
}

function antwortComputer(id, zug) {
  if (id !== S.engineId || !S.denkt) return;
  S.denkt = false;
  if (!zug) return alles();
  ziehe(zug.from, zug.to, zug.promotion || undefined);
}

function abbrechenComputer() {
  S.engineId++;
  if (S.denkt) {
    S.denkt = false;
    if (worker) {
      worker.terminate(); // laufende Berechnung wirklich stoppen
      worker = null;
    }
  }
}

/* -------------------------------------------------------------- Zeichnen */
const brettEl = $("#brett");

function figurBeschreibung(f) {
  return `${f.color === "w" ? "weißer" : "schwarzer"} ${FIGUR_NAMEN[f.type]}`;
}

function koordinate(klasse, text) {
  const s = document.createElement("span");
  s.className = `koord ${klasse}`;
  s.textContent = text;
  return s;
}

function zeichneBrett() {
  beendeZiehen();
  const { live, idx, chess } = stellung();
  const letzter = idx > 0 ? S.zuege[idx - 1] : null;
  const matrix = chess.board();
  let koenig = null;
  if (chess.inCheck()) {
    for (const reihe of matrix) for (const f of reihe) if (f && f.type === "k" && f.color === chess.turn()) koenig = f.square;
  }
  const ziele = new Map(live ? S.ziele.map((z) => [z.to, z]) : []);
  const frag = document.createDocumentFragment();

  for (let zeile = 0; zeile < 8; zeile++) {
    for (let spalte = 0; spalte < 8; spalte++) {
      const datei = S.drehung === "w" ? spalte : 7 - spalte;
      const rang = S.drehung === "w" ? 7 - zeile : zeile; // 0 = Rang 1
      const sq = DATEIEN[datei] + (rang + 1);
      const el = document.createElement("div");
      el.className = "feld " + ((datei + rang) % 2 === 0 ? "dunkel" : "hell");
      el.dataset.sq = sq;
      el.setAttribute("role", "gridcell");
      if (letzter && (sq === letzter.from || sq === letzter.to)) el.classList.add("letzter");
      if (live && sq === S.wahl) el.classList.add("gewaehlt");
      if (sq === koenig) el.classList.add("schach");
      const ziel = ziele.get(sq);
      const figur = matrix[7 - rang][datei];
      if (ziel) {
        el.classList.add("ziel");
        if (figur || ziel.flags.includes("e")) el.classList.add("schlag");
      }
      if (spalte === 0) el.append(koordinate("koord-r", String(rang + 1)));
      if (zeile === 7) el.append(koordinate("koord-d", DATEIEN[datei]));
      if (figur) {
        const fe = document.createElement("div");
        fe.className = `figur f-${figur.color}${figur.type}`;
        el.append(fe);
        el.setAttribute("aria-label", `${sq}, ${figurBeschreibung(figur)}`);
      } else {
        el.setAttribute("aria-label", sq);
      }
      frag.append(el);
    }
  }
  brettEl.replaceChildren(frag);
  brettEl.classList.toggle("gesperrt", !darfZiehen());

  if (live && S.animation) {
    const richtung = S.drehung === "w" ? 1 : -1;
    for (const [von, nach] of S.animation) {
      const fe = brettEl.querySelector(`[data-sq="${nach}"] .figur`);
      if (!fe) continue;
      const dx = (DATEIEN.indexOf(von[0]) - DATEIEN.indexOf(nach[0])) * richtung * 100;
      const dy = (Number(nach[1]) - Number(von[1])) * richtung * 100;
      fe.style.zIndex = 4;
      fe.animate(
        [{ transform: `translate(${dx}%, ${dy}%)` }, { transform: "translate(0, 0)" }],
        { duration: 170, easing: "ease-out" },
      ).onfinish = () => (fe.style.zIndex = "");
    }
  }
  S.animation = null;
}

function geschlageneBis(idx) {
  const von = { w: [], b: [] }; // von[farbe] = Figuren, die diese Farbe geschlagen hat
  for (let i = 0; i < idx; i++) {
    const z = S.zuege[i];
    if (z.captured) von[z.color].push(z.captured);
  }
  return von;
}

function aktiv(farbe) {
  if (S.modus === "archiv" || S.ende || !istLive()) return false;
  if (S.modus === "online" && S.online.zustand !== "verbunden") return false;
  return S.game.turn() === farbe;
}

function spielerName(farbe) {
  if (S.modus === "zwei") return NAMEN[farbe];
  if (S.modus === "archiv") return farbe === S.ich ? S.archiv.name : S.archiv.eintrag.gegner;
  const konto = S.kontoId ? Konten.get(S.kontoId) : null;
  if (farbe === S.ich) return konto ? `${konto.name} · ${konto.elo}` : "Du";
  if (S.modus === "computer") return `Computer · ${STUFEN[S.stufe]} · ${COMPUTER_ELO[S.stufe]}`;
  return S.gegner ? `${S.gegner.name}${S.gegner.konto ? ` · ${S.gegner.elo}` : ""}` : "Dein Freund";
}

function zeichneLeiste(el, farbe, geschlagen) {
  $("[data-chip]", el).className = "chip " + farbe;
  $("[data-name]", el).textContent = spielerName(farbe);
  el.classList.toggle("aktiv", aktiv(farbe));
  const eigene = geschlagen[farbe];
  const fremde = geschlagen[anders(farbe)];
  const summe = (liste) => liste.reduce((s, t) => s + WERT[t], 0);
  const vorsprung = summe(eigene) - summe(fremde);
  const box = $("[data-geschlagen]", el);
  box.replaceChildren();
  const reihenfolge = "qrbnp";
  const sortiert = [...eigene].sort((a, b) => reihenfolge.indexOf(a) - reihenfolge.indexOf(b));
  for (const typ of reihenfolge) {
    const gruppe = sortiert.filter((t) => t === typ);
    if (!gruppe.length) continue;
    const g = document.createElement("span");
    g.className = "gruppe-fig";
    for (const t of gruppe) {
      const m = document.createElement("span");
      m.className = `mini f-${anders(farbe)}${t}`;
      g.append(m);
    }
    box.append(g);
  }
  if (vorsprung > 0) {
    const p = document.createElement("span");
    p.className = "plus";
    p.textContent = `+${vorsprung}`;
    box.append(p);
  }
}

function zeichneLeisten() {
  const geschlagen = geschlageneBis(aktuellerIndex());
  const unten = S.drehung;
  zeichneLeiste($("#leisteOben"), anders(unten), geschlagen);
  zeichneLeiste($("#leisteUnten"), unten, geschlagen);
}

function zeichneStatus() {
  const st = $("#status");
  const knopf = $("#statusKnopf");
  let klasse = "";
  let t1 = "";
  let t2 = "";
  let aktion = null;
  const o = S.online;
  const farbWort = (f) => (f === "w" ? "weiße" : "schwarze");

  if (S.ende) {
    const info = ergebnisInfo(S.ende);
    klasse = "ende";
    t1 = `${info.titel} · ${info.punkte}`;
    t2 = [info.text, eloText()].filter(Boolean).join(" ");
    aktion = { text: S.modus === "online" ? "Revanche" : "Neue Partie", art: "neu" };
  } else if (S.modus === "archiv") {
    const e = S.archiv.eintrag;
    klasse = "ansicht";
    t1 = `Partie ansehen: ${S.archiv.name} gegen ${e.gegner}`;
    const erg = e.punkte === 1 ? "gewonnen" : e.punkte === 0.5 ? "Remis" : "verloren";
    t2 = `${datumText(e.t)} · ${erg}${e.gewertet ? ` · Elo ${vorzeichen(e.delta)}` : " · nicht gewertet"} · mit ← → blätterst du durch die Züge.`;
    aktion = { text: "Neue Partie", art: "einstellen" };
  } else if (S.modus === "online" && o.zustand !== "verbunden") {
    if (o.zustand === "verbinde") {
      klasse = "warten";
      t1 = o.rolle === "host" ? "Einladung wird erstellt …" : "Verbinde mit deinem Freund …";
    } else if (o.zustand === "warte") {
      klasse = "warten";
      t1 = "Warte auf deinen Freund …";
      t2 = `Schick ihm den Einladungslink. Du spielst ${NAMEN[S.ich]}.`;
    } else if (o.zustand === "getrennt") {
      klasse = "fehler";
      t1 = "Verbindung unterbrochen";
      t2 = o.rolle === "host"
        ? "Dein Freund hat die Seite verlassen. Er kann über denselben Link wieder beitreten."
        : "Die Verbindung zu deinem Freund ist abgebrochen.";
      aktion = { text: "Neue Partie", art: "einstellen" };
    } else {
      klasse = "fehler";
      t1 = "Verbindung fehlgeschlagen";
      t2 = o.fehler;
      aktion = { text: "Neue Partie", art: "einstellen" };
    }
  } else if (!istLive()) {
    klasse = "ansicht";
    t1 = `Du siehst Stellung nach Zug ${aktuellerIndex()} von ${S.zuege.length}`;
    t2 = "Die Partie läuft weiter – tippe auf „Zur Partie“.";
    aktion = { text: "Zur Partie", art: "live" };
  } else {
    const turn = S.game.turn();
    const imSchach = S.game.inCheck();
    let wer;
    if (S.denkt) {
      klasse = "denkt";
      wer = "Computer denkt …";
    } else if (S.modus === "zwei") {
      wer = `${NAMEN[turn]} ist am Zug`;
    } else if (turn === S.ich) {
      wer = "Du bist am Zug";
    } else {
      wer = S.modus === "computer" ? "Computer ist am Zug" : "Dein Freund ist am Zug";
    }
    if (imSchach) {
      klasse = (klasse ? klasse + " " : "") + "schach";
      t1 = `Schach! ${wer}`;
      t2 = `Der ${farbWort(turn)} König steht im Schach.`;
    } else {
      t1 = wer;
      const w = wertung();
      const zusatz = S.modus === "zwei" || (S.modus === "online" && !S.gegner)
        ? ""
        : w.aktiv ? " Elo-gewertet." : w.gast ? " Als Gast ohne Elo." : " Nicht gewertet.";
      t2 = S.modus === "zwei" ? "" : `Du spielst ${NAMEN[S.ich]}.${zusatz}`;
      if (S.zuege.length === 0 && S.modus === "zwei") t2 = "Zu zweit an einem Gerät – Weiß beginnt.";
    }
  }

  st.className = "status " + klasse;
  $("#s1").textContent = t1;
  $("#s2").textContent = t2;
  $("#s2").hidden = !t2;
  knopf.hidden = !aktion;
  if (aktion) {
    knopf.textContent = aktion.text;
    knopf.dataset.aktion = aktion.art;
  }
}

function zeichneListe() {
  const ol = $("#zuege");
  ol.replaceChildren();
  $("#listeLeer").hidden = S.zuege.length > 0;
  const aktuell = aktuellerIndex();
  for (let i = 0; i < S.zuege.length; i += 2) {
    const li = document.createElement("li");
    const nr = document.createElement("span");
    nr.className = "nr";
    nr.textContent = `${i / 2 + 1}.`;
    li.append(nr);
    for (let j = 0; j < 2; j++) {
      const z = S.zuege[i + j];
      if (!z) break;
      const b = document.createElement("button");
      b.type = "button";
      b.className = "zug" + (aktuell === i + j + 1 ? " aktuell" : "");
      b.dataset.idx = i + j + 1;
      b.textContent = sanDe(z.san);
      li.append(b);
    }
    ol.append(li);
  }
  const box = $("#zugliste");
  const markiert = $(".zug.aktuell", ol);
  if (istLive()) box.scrollTop = box.scrollHeight;
  else if (markiert) markiert.scrollIntoView({ block: "nearest" });
}

function zeichneAktionen() {
  const idx = aktuellerIndex();
  const verbunden = S.modus !== "online" || S.online.zustand === "verbunden";
  const laeuft = S.modus !== "archiv" && !S.ende && S.zuege.length > 0 && verbunden;
  $("#btnZurueck").disabled = !kannZurueck();
  $("#btnRemis").disabled = !(laeuft && S.modus !== "computer");
  $("#btnRemis").hidden = S.modus === "computer" || S.modus === "archiv";
  $("#btnAufgeben").disabled = !laeuft;
  $("#navAnfang").disabled = idx === 0;
  $("#navZurueck").disabled = idx === 0;
  $("#navVor").disabled = idx === S.zuege.length;
  $("#navEnde").disabled = idx === S.zuege.length;
  $("#btnPgn").hidden = S.zuege.length === 0;
  $(".aktionen").style.gridTemplateColumns = `repeat(${S.modus === "computer" || S.modus === "archiv" ? 4 : 5}, minmax(0, 1fr))`;
}

function zeichneEinladung() {
  const o = S.online;
  const hat = S.modus === "online" && o.rolle === "host" && !!o.link;
  $("#einladung").hidden = !hat;
  if (hat && $("#einladungLink").value !== o.link) $("#einladungLink").value = o.link;
  $("#startKnopf").textContent = F.modus === "online"
    ? (hat ? "Neuen Link erstellen" : "Einladungslink erstellen")
    : "Partie starten";
}

function alles() {
  zeichneBrett();
  zeichneLeisten();
  zeichneStatus();
  zeichneListe();
  zeichneAktionen();
  zeichneEinladung();
}

/* ------------------------------------------------- Eingabe: Klick & Ziehen */
let zieh = null; // laufende Zeigerinteraktion

function feldAn(x, y) {
  const r = brettEl.getBoundingClientRect();
  const fx = Math.floor(((x - r.left) / r.width) * 8);
  const fy = Math.floor(((y - r.top) / r.height) * 8);
  if (fx < 0 || fx > 7 || fy < 0 || fy > 7) return null;
  const datei = S.drehung === "w" ? fx : 7 - fx;
  const rang = S.drehung === "w" ? 7 - fy : fy;
  return DATEIEN[datei] + (rang + 1);
}

function waehle(sq) {
  S.wahl = sq;
  S.ziele = S.game.moves({ square: sq, verbose: true });
  zeichneBrett();
}
function abwaehlen() {
  if (!S.wahl) return;
  S.wahl = null;
  S.ziele = [];
  zeichneBrett();
}

function beendeZiehen() {
  if (zieh && zieh.geist) zieh.geist.remove();
  zieh = null;
  $$(".drag-ziel", brettEl).forEach((e) => e.classList.remove("drag-ziel"));
  $$(".figur.zieht", brettEl).forEach((e) => e.classList.remove("zieht"));
}

brettEl.addEventListener("pointerdown", (e) => {
  if (e.pointerType === "mouse" && e.button !== 0) return;
  if (zieh || umwandlungResolve) return;
  const sq = feldAn(e.clientX, e.clientY);
  const erlaubt = darfZiehen();
  if (!sq || !erlaubt) return;
  e.preventDefault();

  if (S.wahl && S.ziele.some((z) => z.to === sq)) {
    versucheZug(S.wahl, sq, { drag: false });
    return;
  }
  const stein = S.game.get(sq);
  if (stein && stein.color === erlaubt) {
    const warGewaehlt = S.wahl === sq;
    waehle(sq);
    zieh = { von: sq, id: e.pointerId, x0: e.clientX, y0: e.clientY, aktiv: false, geist: null, warGewaehlt };
    try { brettEl.setPointerCapture(e.pointerId); } catch (_) { /* egal */ }
  } else {
    abwaehlen();
  }
});

window.addEventListener("pointermove", (e) => {
  if (!zieh || e.pointerId !== zieh.id) return;
  if (!zieh.aktiv) {
    if (Math.hypot(e.clientX - zieh.x0, e.clientY - zieh.y0) < 6) return;
    const quelle = brettEl.querySelector(`[data-sq="${zieh.von}"] .figur`);
    if (!quelle) return;
    zieh.aktiv = true;
    const seite = brettEl.getBoundingClientRect().width / 8;
    const geist = document.createElement("div");
    geist.className = "geist " + [...quelle.classList].find((c) => c.startsWith("f-"));
    geist.style.width = geist.style.height = `${seite * 1.15}px`;
    document.body.append(geist);
    zieh.geist = geist;
    quelle.classList.add("zieht");
  }
  zieh.geist.style.left = `${e.clientX}px`;
  zieh.geist.style.top = `${e.clientY}px`;
  const ueber = feldAn(e.clientX, e.clientY);
  $$(".drag-ziel", brettEl).forEach((x) => x.classList.remove("drag-ziel"));
  if (ueber && S.ziele.some((z) => z.to === ueber)) {
    brettEl.querySelector(`[data-sq="${ueber}"]`)?.classList.add("drag-ziel");
  }
});

window.addEventListener("pointerup", (e) => {
  if (!zieh || e.pointerId !== zieh.id) return;
  const z = zieh;
  const ziel = feldAn(e.clientX, e.clientY);
  beendeZiehen();
  if (z.aktiv) {
    if (ziel && ziel !== z.von && S.ziele.some((t) => t.to === ziel)) {
      versucheZug(z.von, ziel, { drag: true });
    } else {
      zeichneBrett(); // Figur springt zurück, Auswahl bleibt
    }
  } else if (z.warGewaehlt) {
    abwaehlen();
  }
});

window.addEventListener("pointercancel", (e) => {
  if (!zieh || e.pointerId !== zieh.id) return;
  beendeZiehen();
  zeichneBrett();
});

async function versucheZug(von, nach, opt) {
  const kandidaten = S.ziele.filter((z) => z.from === von && z.to === nach);
  if (!kandidaten.length) return;
  let umw;
  if (kandidaten[0].promotion) {
    umw = await frageUmwandlung(nach, kandidaten[0].color);
    if (!umw) return;
    if (!darfZiehen()) return;
  }
  ziehe(von, nach, umw, { animieren: !opt.drag && !S.autoDrehen });
}

/* ----------------------------------------------------------- Umwandlung */
let umwandlungResolve = null;

function frageUmwandlung(nach, farbe) {
  schliesseUmwandlung(null);
  const wrap = $("#umwandlung");
  const streifen = $("#umwandlungStreifen");
  streifen.replaceChildren();
  const datei = DATEIEN.indexOf(nach[0]);
  const spalte = S.drehung === "w" ? datei : 7 - datei;
  const oben = S.drehung === "w" ? nach[1] === "8" : nach[1] === "1";
  streifen.style.left = `${spalte * 12.5}%`;
  streifen.className = "umwandlung-streifen " + (oben ? "oben" : "unten");
  for (const [typ, name] of [["q", "Dame"], ["r", "Turm"], ["b", "Läufer"], ["n", "Springer"]]) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `f-${farbe}${typ}`;
    b.title = name;
    b.setAttribute("role", "menuitem");
    b.setAttribute("aria-label", name);
    b.dataset.typ = typ;
    streifen.append(b);
  }
  wrap.hidden = false;
  streifen.firstElementChild.focus({ preventScroll: true });
  return new Promise((aufloesen) => {
    umwandlungResolve = aufloesen;
  });
}

function schliesseUmwandlung(wert) {
  $("#umwandlung").hidden = true;
  const r = umwandlungResolve;
  umwandlungResolve = null;
  if (r) r(wert);
}

$("#umwandlung").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-typ]");
  if (b) schliesseUmwandlung(b.dataset.typ);
  else if (e.target.closest("[data-abbruch]")) schliesseUmwandlung(null);
});

/* ------------------------------------------------------ Zugliste & Tasten */
function geheZu(idx) {
  idx = begrenze(idx, 0, S.zuege.length);
  S.ansicht = idx === S.zuege.length ? null : idx;
  S.wahl = null;
  S.ziele = [];
  S.animation = null;
  alles();
}

$("#navAnfang").addEventListener("click", () => geheZu(0));
$("#navZurueck").addEventListener("click", () => geheZu(aktuellerIndex() - 1));
$("#navVor").addEventListener("click", () => geheZu(aktuellerIndex() + 1));
$("#navEnde").addEventListener("click", () => geheZu(S.zuege.length));
$("#zuege").addEventListener("click", (e) => {
  const b = e.target.closest(".zug");
  if (b) geheZu(Number(b.dataset.idx));
});

document.addEventListener("keydown", (e) => {
  if (dialogOffen() || e.ctrlKey || e.metaKey || e.altKey) return;
  if (document.documentElement.dataset.ansicht !== "spiel") return;
  const tag = (e.target.tagName || "").toLowerCase();
  if (tag === "input" || tag === "textarea") return;
  if (e.key === "Escape") {
    if (umwandlungResolve) schliesseUmwandlung(null);
    else abwaehlen();
  } else if (umwandlungResolve) {
    return;
  } else if (e.key === "ArrowLeft") { e.preventDefault(); geheZu(aktuellerIndex() - 1); }
  else if (e.key === "ArrowRight") { e.preventDefault(); geheZu(aktuellerIndex() + 1); }
  else if (e.key === "Home") { e.preventDefault(); geheZu(0); }
  else if (e.key === "End") { e.preventDefault(); geheZu(S.zuege.length); }
  else if (e.key === "f" || e.key === "F") { drehen(); }
});

function drehen() {
  S.drehung = anders(S.drehung);
  alles();
}

$("#btnDrehen").addEventListener("click", drehen);
$("#btnZurueck").addEventListener("click", zurueck);
$("#btnRemis").addEventListener("click", remisAnbieten);
$("#btnAufgeben").addEventListener("click", aufgeben);
$("#btnNeu").addEventListener("click", () => {
  springeZuNeuePartie();
  $(`.tabs [data-modus="${F.modus}"]`).focus({ preventScroll: true });
});
$("#btnPgn").addEventListener("click", pgnKopieren);
$("#statusKnopf").addEventListener("click", () => {
  const art = $("#statusKnopf").dataset.aktion;
  if (art === "neu") neueRunde();
  else if (art === "live") geheZu(S.zuege.length);
  else springeZuNeuePartie();
});

/* ------------------------------------------------------------ Formular */
function zeichneFormular() {
  for (const t of $$(".tabs [data-modus]")) t.setAttribute("aria-selected", String(t.dataset.modus === F.modus));
  for (const box of $$(".optionen")) box.hidden = box.dataset.fuer !== F.modus;
  for (const seg of $$(".segment")) {
    for (const b of $$("button", seg)) b.setAttribute("aria-checked", String(F[seg.dataset.name] === b.dataset.wert));
  }
  for (const sch of $$("[data-schalter]")) sch.checked = !!F[sch.dataset.schalter];
  zeichneEinladung();
  if (homeBereit) zeichneHome();
}

$(".tabs").addEventListener("click", (e) => {
  const b = e.target.closest("[data-modus]");
  if (!b) return;
  F.modus = b.dataset.modus;
  speichereF();
  zeichneFormular();
});
for (const seg of $$(".segment")) {
  seg.addEventListener("click", (e) => {
    const b = e.target.closest("[data-wert]");
    if (!b) return;
    F[seg.dataset.name] = b.dataset.wert;
    speichereF();
    zeichneFormular();
  });
}
for (const sch of $$("[data-schalter]")) {
  sch.addEventListener("change", () => {
    F[sch.dataset.schalter] = sch.checked;
    speichereF();
    zeichneFormular();
  });
}
$("#startKnopf").addEventListener("click", startAusFormular);

/* --------------------------------------------------------------- Online */
const net = new Online({
  onOffen: netOffen,
  onDaten: netDaten,
  onGetrennt: netGetrennt,
  onFehler: netFehler,
});

function linkFuer(id) {
  return `${location.href.split("#")[0]}#join=${id}`;
}

function beendeOnline() {
  net.schliessen();
  S.online = { zustand: "aus", rolle: null, link: null, fehler: "" };
  S.gegner = null;
}

function sendeProfil() {
  const k = S.kontoId ? Konten.get(S.kontoId) : null;
  net.senden({ t: "profil", name: k ? k.name : "Gast", elo: k ? k.elo : START_ELO, konto: !!k });
}

async function erstelleEinladung() {
  if (!onlineVerfuegbar()) {
    toast("Dieser Browser unterstützt kein Online-Spiel (WebRTC fehlt).");
    return;
  }
  if (!(await bestaetigeLaufende())) return;
  const farbe = F.onlineFarbe === "z" ? zufallsFarbe() : F.onlineFarbe;
  neuePartie({ modus: "online", ich: farbe });
  S.online = { zustand: "verbinde", rolle: "host", link: null, fehler: "" };
  alles();
  try {
    const id = await net.hosten();
    S.online.zustand = "warte";
    S.online.link = linkFuer(id);
  } catch (err) {
    S.online.zustand = "fehler";
    S.online.fehler = fehlerText(err);
  }
  alles();
  $("#einladung").scrollIntoView({ block: "nearest", behavior: "smooth" });
}

function beitreten(id) {
  neuePartie({ modus: "online", ich: "w" });
  S.online = { zustand: "verbinde", rolle: "gast", link: null, fehler: "" };
  alles();
  if (!onlineVerfuegbar()) {
    S.online.zustand = "fehler";
    S.online.fehler = fehlerText({ type: "browser-incompatible" });
    return alles();
  }
  net.beitreten(id);
}

function netOffen() {
  S.online.zustand = "verbunden";
  sendeProfil();
  if (net.rolle === "host") {
    // Gast bekommt seine Farbe und (bei Wiederverbindung) den bisherigen Partieverlauf
    net.senden({ t: "start", gast: anders(S.ich), san: S.zuege.map((z) => z.san) });
    toast("Dein Freund ist beigetreten – viel Spaß!");
  }
  alles();
}

function netGetrennt() {
  if (S.online.zustand === "verbinde") {
    S.online.zustand = "fehler";
    S.online.fehler = "Die Einladung wird bereits benutzt oder wurde beendet.";
  } else {
    S.online.zustand = "getrennt";
    toast("Die Verbindung zu deinem Freund wurde getrennt.");
  }
  S.denkt = false;
  alles();
}

function netFehler(err) {
  if (S.online.zustand === "verbunden" && !(err && err.type === "besetzt")) return netGetrennt();
  S.online.zustand = "fehler";
  S.online.fehler = fehlerText(err);
  net.schliessen();
  alles();
}

const gueltigesFeld = (s) => typeof s === "string" && /^[a-h][1-8]$/.test(s);

function starteRevanche() {
  const hostNeu = anders(S.ich);
  neuePartie({ modus: "online", ich: hostNeu });
  S.online.zustand = "verbunden";
  net.senden({ t: "start", gast: anders(hostNeu), san: [] });
  sendeProfil();
  alles();
}

async function netDaten(m) {
  switch (m.t) {
    case "start": {
      if (net.rolle !== "gast" || (m.gast !== "w" && m.gast !== "b")) return;
      const zustand = S.online;
      neuePartie({ modus: "online", ich: m.gast });
      S.online = { ...zustand, zustand: "verbunden" };
      if (Array.isArray(m.san)) {
        for (const san of m.san.slice(0, 600)) {
          try {
            const z = S.game.move(String(san));
            S.zuege.push(z);
            S.fens.push(S.game.fen());
          } catch (_) { break; }
        }
        pruefeEnde();
      }
      alles();
      if (S.zuege.length === 0) toast(`Verbunden! Du spielst ${NAMEN[S.ich]}.`);
      break;
    }
    case "profil": {
      // Das Profil des Gegners wird eingefroren, sobald die Partie läuft: Er kann seine gemeldete
      // Elo-Zahl nicht mitten in der Partie ändern. Neue Werte gelten erst für die nächste Partie.
      if (S.gegner && S.zuege.length > 0 && !S.ende) break;
      const name = String(m.name ?? "").replace(/[\u0000-\u001f\u007f<>]/g, "").trim().slice(0, 20) || "Freund";
      const elo = Number.isFinite(m.elo) ? Math.min(4000, Math.max(100, Math.round(m.elo))) : START_ELO;
      S.gegner = { name, elo, konto: m.konto === true };
      alles();
      break;
    }
    case "zug": {
      if (S.modus !== "online" || S.ende || S.game.turn() === S.ich) return;
      if (!gueltigesFeld(m.von) || !gueltigesFeld(m.nach)) return;
      const umw = typeof m.umw === "string" && /^[qrbn]$/.test(m.umw) ? m.umw : undefined;
      if (!ziehe(m.von, m.nach, umw, { senden: false })) toast("Ein ungültiger Zug deines Freundes wurde ignoriert.");
      break;
    }
    case "aufgabe":
      if (S.modus === "online" && !S.ende) setzeEnde({ typ: "aufgabe", gewinner: S.ich });
      break;
    case "remis": {
      if (S.modus !== "online" || S.ende || S.zuege.length === 0) return;
      const ja = await frage({
        titel: "Remis angeboten",
        text: "Dein Freund schlägt ein Unentschieden vor.",
        knoepfe: [
          { text: "Annehmen", primaer: true, wert: true },
          { text: "Ablehnen", wert: false },
        ],
      });
      net.senden({ t: "remis-antwort", ok: ja === true });
      if (ja === true && !S.ende) setzeEnde({ typ: "einigung" });
      break;
    }
    case "remis-antwort":
      if (m.ok === true && !S.ende && S.modus === "online") setzeEnde({ typ: "einigung" });
      else if (m.ok === false) toast("Dein Freund hat das Remis abgelehnt.");
      break;
    case "revanche": {
      if (S.modus !== "online") return;
      const ja = await frage({
        titel: "Revanche?",
        text: "Dein Freund möchte noch eine Partie spielen. Die Farben werden getauscht.",
        knoepfe: [
          { text: "Revanche spielen", primaer: true, wert: true },
          { text: "Nein danke", wert: false },
        ],
      });
      if (ja === true) {
        if (net.rolle === "host") starteRevanche();
        else net.senden({ t: "revanche-ja" });
      } else {
        net.senden({ t: "revanche-nein" });
      }
      break;
    }
    case "revanche-ja":
      if (net.rolle === "host") starteRevanche();
      break;
    case "revanche-nein":
      toast("Dein Freund möchte gerade keine Revanche.");
      break;
    default:
      break;
  }
}

$("#btnKopieren").addEventListener("click", async () => {
  const ok = await kopiereText($("#einladungLink").value);
  if (!ok) $("#einladungLink").select();
  toast(ok ? "Link kopiert – schick ihn deinem Freund!" : "Markiert – kopiere den Link mit Strg+C.");
});
$("#einladungLink").addEventListener("focus", (e) => e.target.select());
if (navigator.share) {
  $("#btnTeilen").hidden = false;
  $("#btnTeilen").addEventListener("click", () => {
    navigator.share({ title: "ChessPoint", text: "Spiel eine Partie Schach mit mir!", url: $("#einladungLink").value }).catch(() => {});
  });
}
window.addEventListener("pagehide", () => net.schliessen());

/* ---------------------------------------------------------------- Start */
function einladungAusAdresse() {
  const m = /[#&]join=([A-Za-z0-9_-]{6,40})/.exec(location.hash);
  return m ? m[1] : null;
}

/* ------------------------------------------------ Ansichten & Startseite */
let homeBereit = false;

function imSpielHash() {
  return location.hash === "#/spiel" || location.hash.startsWith("#join=");
}

function wendeAnsichtAn(name) {
  document.documentElement.dataset.ansicht = name;
  if (name === "home") {
    heroStart();
    zeichneHome();
  } else {
    heroStopp();
    zeichneKopf();
  }
  window.scrollTo(0, 0);
}

/** Wechselt zwischen Startseite und Spiel (der Browser-Zurück-Knopf funktioniert dabei). */
function zeigeAnsicht(name) {
  const aktuell = imSpielHash() ? "spiel" : "home";
  wendeAnsichtAn(name);
  if (name !== aktuell) location.hash = name === "spiel" ? "#/spiel" : "#/";
}
let beigetreten = null; // Kennung der Einladung, der diese Seite gerade beigetreten ist

// Ein Einladungslink kann auch in eine bereits offene ChessPoint-Seite eingefügt werden:
// dann ändert sich nur der Teil nach dem „#“ und die Seite lädt nicht neu.
window.addEventListener("hashchange", async () => {
  const join = einladungAusAdresse();
  if (!join) beigetreten = null;
  else if (join !== beigetreten) {
    if (await bestaetigeLaufende()) {
      beigetreten = join;
      F.modus = "online";
      zeichneFormular();
      beitreten(join);
    } else {
      history.replaceState(null, "", "#/spiel");
    }
  }
  wendeAnsichtAn(imSpielHash() ? "spiel" : "home");
});

function laufendeInfo() {
  if (S.modus === "archiv" || S.ende) return null;
  if (S.modus === "online" && ["verbinde", "warte"].includes(S.online.zustand)) {
    return "Deine Einladung wartet auf einen Freund.";
  }
  if (S.zuege.length === 0) return null;
  const gegner = S.modus === "computer" ? `Computer (${STUFEN[S.stufe]})`
    : S.modus === "zwei" ? "Zu zweit am Gerät"
      : S.gegner ? S.gegner.name : "Freund";
  return `Laufende Partie: ${gegner} · Zug ${Math.ceil(S.zuege.length / 2)}`;
}

/** Gespeicherte Partie im Brett ansehen (ohne Wertung, nur Blättern). */
async function ladeArchiv(eintrag, konto) {
  if (!(await bestaetigeLaufende())) return;
  abbrechenComputer();
  schliesseDialog(null);
  schliesseUmwandlung(null);
  beendeOnline();
  S.modus = "archiv";
  S.game = new Chess();
  S.fens = [START_FEN];
  S.zuege = [];
  for (const san of eintrag.san) {
    try {
      const z = S.game.move(san);
      S.zuege.push(z);
      S.fens.push(S.game.fen());
    } catch (_) { break; }
  }
  S.ende = null;
  S.wahl = null;
  S.ziele = [];
  S.animation = null;
  S.ich = eintrag.farbe;
  S.drehung = eintrag.farbe;
  S.ansicht = 0;
  S.kontoId = null;
  S.registriert = true;
  S.ergebnisElo = null;
  S.archiv = { eintrag, name: konto.name };
  alles();
  zeigeAnsicht("spiel");
}

const homeApi = {
  einstellungen: () => F,
  laufend: laufendeInfo,
  zuStart: () => zeigeAnsicht("home"),
  sofort: () => {
    F.modus = "computer";
    speichereF();
    zeichneFormular();
    return startAusFormular();
  },
  starte: (modus) => {
    F.modus = modus;
    speichereF();
    zeichneFormular();
    return startAusFormular();
  },
  fortsetzen: () => zeigeAnsicht("spiel"),
  ansehen: (eintrag, konto) => ladeArchiv(eintrag, konto),
};

/* ---------------------------------------------------------------- Start */
function init() {
  for (const farbe of ["w", "b"]) {
    for (const typ of "pnbrqk") new Image().src = `pieces/${farbe}${typ}.svg`;
  }
  const join = einladungAusAdresse();
  if (join) F.modus = "online";
  zeichneFormular();
  // Namen und Elo in Leisten und Status aktualisieren, wenn man sich an- oder abmeldet
  Konten.bei(() => {
    zeichneKopf();
    zeichneLeisten();
    zeichneStatus();
  });
  if (join) {
    beigetreten = join;
    beitreten(join);
  } else {
    neuePartie({ modus: "computer", ich: "w", stufe: F.stufe, zeigen: false });
    S.wahlFarbe = "w";
  }
  initHome(homeApi);
  homeBereit = true;
  wendeAnsichtAn(imSpielHash() ? "spiel" : "home");
}

init();

// Nur für automatische Tests: erlaubt, Netzwerknachrichten nachzustellen.
export { S as _zustand, netDaten as _netDaten };
