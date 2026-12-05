// ChessPoint – lokale Konten, Elo-Zahl und Partienverlauf.
//
// Alles liegt im localStorage dieses Browsers; es gibt keinen Server. Ein Passwort
// (optional) sperrt das Profil nur lokal (PBKDF2-Hash) – es ist keine Sicherheit
// gegen jemanden, der die Browserdaten selbst öffnen kann.
import { START_ELO, MIN_ELO, MAX_ELO, berechne } from "./elo.js";

const KEY = "chesspoint.konten.v1";
const ENTSPERRT = "chesspoint.entsperrt";
const MAX_VERLAUF = 150;
const MAX_KONTEN = 12;
const RUNDEN = 150000;
const SAN_MUSTER = /^[A-Za-z0-9=+#-]{2,10}$/;

const hoerer = new Set();
let speicherbar = true;

/* ------------------------------------------------------------ Hilfsfunktionen */
const zahl = (v, min, max, std) => (Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : std);
const text = (v, max) => String(v ?? "").replace(/[\u0000-\u001f\u007f<>]/g, "").trim().slice(0, max);
const neueId = () => {
  const b = new Uint8Array(8);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => (x % 36).toString(36)).join("");
};
const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
const bytes = (h) => Uint8Array.from(h.match(/../g) || [], (x) => parseInt(x, 16));

function saubererName(name) {
  const n = text(name, 20).replace(/\s+/g, " ");
  return n.length >= 2 ? n : "";
}

function bereinigeEintrag(e) {
  if (!e || typeof e !== "object") return null;
  const san = Array.isArray(e.san) ? e.san.slice(0, 600).filter((s) => typeof s === "string" && SAN_MUSTER.test(s)) : [];
  return {
    t: zahl(e.t, 0, 4e12, 0),
    modus: e.modus === "online" ? "online" : "computer",
    gegner: text(e.gegner, 40) || "Gegner",
    gegnerElo: zahl(e.gegnerElo, MIN_ELO, MAX_ELO, START_ELO),
    farbe: e.farbe === "b" ? "b" : "w",
    punkte: e.punkte === 1 ? 1 : e.punkte === 0.5 ? 0.5 : 0,
    gewertet: !!e.gewertet,
    grund: text(e.grund, 120),
    typ: text(e.typ, 20),
    stufe: ["leicht", "mittel", "schwer"].includes(e.stufe) ? e.stufe : "",
    delta: zahl(e.delta, -400, 400, 0),
    elo: zahl(e.elo, MIN_ELO, MAX_ELO, START_ELO),
    san,
  };
}

/** Prüft und säubert ein Konto (aus dem Speicher oder aus einer importierten Datei). */
function bereinige(k) {
  if (!k || typeof k !== "object") return null;
  const name = saubererName(k.name);
  if (!name) return null;
  const pw = k.pw && typeof k.pw.salt === "string" && typeof k.pw.hash === "string" && /^[0-9a-f]{32,128}$/.test(k.pw.hash) && /^[0-9a-f]{16,64}$/.test(k.pw.salt)
    ? { salt: k.pw.salt, hash: k.pw.hash, runden: zahl(k.pw.runden, 1000, 1000000, RUNDEN) }
    : null;
  const elo = zahl(k.elo, MIN_ELO, MAX_ELO, START_ELO);
  return {
    id: typeof k.id === "string" && /^[a-z0-9]{6,32}$/.test(k.id) ? k.id : neueId(),
    name,
    hue: zahl(k.hue, 0, 359, 200),
    pw,
    erstellt: zahl(k.erstellt, 0, 4e12, Date.now()),
    elo,
    spitze: Math.max(elo, zahl(k.spitze, MIN_ELO, MAX_ELO, elo)),
    partien: zahl(k.partien, 0, 1e6, 0),
    siege: zahl(k.siege, 0, 1e6, 0),
    remis: zahl(k.remis, 0, 1e6, 0),
    niederlagen: zahl(k.niederlagen, 0, 1e6, 0),
    verlauf: (Array.isArray(k.verlauf) ? k.verlauf : []).slice(-MAX_VERLAUF).map(bereinigeEintrag).filter(Boolean),
  };
}

/* ---------------------------------------------------------------- Speicher */
function laden() {
  try {
    const roh = JSON.parse(localStorage.getItem(KEY));
    if (roh && typeof roh === "object" && roh.konten && typeof roh.konten === "object") {
      const konten = {};
      for (const k of Object.values(roh.konten)) {
        const b = bereinige(k);
        if (b) konten[b.id] = b;
      }
      return { konten, aktiv: konten[roh.aktiv] ? roh.aktiv : null };
    }
  } catch (_) { /* leer oder defekt */ }
  return { konten: {}, aktiv: null };
}

let daten = laden();
try {
  localStorage.setItem("chesspoint.test", "1");
  localStorage.removeItem("chesspoint.test");
} catch (_) {
  speicherbar = false;
}

function melden() {
  for (const cb of hoerer) {
    try { cb(); } catch (e) { console.warn(e); }
  }
}
function speichern() {
  try {
    localStorage.setItem(KEY, JSON.stringify(daten));
  } catch (_) {
    speicherbar = false;
  }
  melden();
}

/* ----------------------------------------------------------------- Passwort */
async function hashe(passwort, salt, runden) {
  const rohschluessel = await crypto.subtle.importKey("raw", new TextEncoder().encode(passwort), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: bytes(salt), iterations: runden }, rohschluessel, 256);
  return hex(new Uint8Array(bits));
}

function entsperren(id) {
  try { sessionStorage.setItem(ENTSPERRT, id); } catch (_) { /* egal */ }
}
const istEntsperrt = (id) => {
  try { return sessionStorage.getItem(ENTSPERRT) === id; } catch (_) { return false; }
};

/* --------------------------------------------------------------------- API */
export const Konten = {
  get speicherbar() { return speicherbar; },
  get passwortMoeglich() { return !!(globalThis.crypto && crypto.subtle); },

  bei(cb) {
    hoerer.add(cb);
    return () => hoerer.delete(cb);
  },

  liste() {
    return Object.values(daten.konten).sort((a, b) => a.name.localeCompare(b.name, "de"));
  },
  rangliste() {
    return Object.values(daten.konten).sort((a, b) => b.elo - a.elo || a.name.localeCompare(b.name, "de"));
  },
  get(id) {
    return daten.konten[id] || null;
  },

  /** Angemeldetes Konto (null = Gast oder gesperrt). */
  aktuell() {
    const k = daten.konten[daten.aktiv];
    if (!k) return null;
    if (k.pw && !istEntsperrt(k.id)) return null;
    return k;
  },
  /** Gemerktes, aber noch nicht entsperrtes Konto. */
  gesperrt() {
    const k = daten.konten[daten.aktiv];
    return k && k.pw && !istEntsperrt(k.id) ? k : null;
  },

  async erstellen(name, passwort) {
    const n = saubererName(name);
    if (!n) throw new Error("Bitte gib einen Namen mit mindestens 2 Zeichen ein.");
    if (Object.keys(daten.konten).length >= MAX_KONTEN) throw new Error(`Mehr als ${MAX_KONTEN} Konten passen nicht in diesen Browser.`);
    if (Object.values(daten.konten).some((k) => k.name.toLowerCase() === n.toLowerCase())) {
      throw new Error("Diesen Namen gibt es hier schon. Wähle einen anderen.");
    }
    let pw = null;
    if (passwort) {
      if (passwort.length < 4) throw new Error("Das Passwort sollte mindestens 4 Zeichen lang sein.");
      if (!this.passwortMoeglich) throw new Error("Passwortschutz ist in diesem Browser nicht verfügbar.");
      const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
      pw = { salt, hash: await hashe(passwort, salt, RUNDEN), runden: RUNDEN };
    }
    const k = bereinige({ id: neueId(), name: n, hue: Math.floor(Math.random() * 360), pw, erstellt: Date.now() });
    daten.konten[k.id] = k;
    daten.aktiv = k.id;
    entsperren(k.id);
    speichern();
    return k;
  },

  async anmelden(id, passwort) {
    const k = daten.konten[id];
    if (!k) throw new Error("Dieses Konto gibt es nicht mehr.");
    if (k.pw) {
      if (!passwort) throw new Error("Bitte gib das Passwort ein.");
      const h = await hashe(passwort, k.pw.salt, k.pw.runden);
      if (h !== k.pw.hash) throw new Error("Falsches Passwort.");
    }
    daten.aktiv = id;
    entsperren(id);
    speichern();
    return k;
  },

  abmelden() {
    daten.aktiv = null;
    try { sessionStorage.removeItem(ENTSPERRT); } catch (_) { /* egal */ }
    speichern();
  },

  loeschen(id) {
    delete daten.konten[id];
    if (daten.aktiv === id) daten.aktiv = null;
    speichern();
  },

  /** Konto samt Partien als Text für eine Sicherungsdatei. */
  exportieren(id) {
    const k = daten.konten[id];
    if (!k) return "";
    return JSON.stringify({ format: "chesspoint-profil", version: 1, konto: k }, null, 1);
  },

  importieren(inhalt) {
    let roh;
    try { roh = JSON.parse(inhalt); } catch (_) { throw new Error("Die Datei ist keine gültige ChessPoint-Sicherung."); }
    if (!roh || roh.format !== "chesspoint-profil" || !roh.konto) throw new Error("Die Datei ist keine ChessPoint-Sicherung.");
    const k = bereinige(roh.konto);
    if (!k) throw new Error("Die Sicherung enthält kein gültiges Konto.");
    if (Object.keys(daten.konten).length >= MAX_KONTEN) throw new Error(`Mehr als ${MAX_KONTEN} Konten passen nicht in diesen Browser.`);
    if (daten.konten[k.id]) k.id = neueId();
    let name = k.name;
    for (let i = 2; Object.values(daten.konten).some((x) => x.name.toLowerCase() === name.toLowerCase()); i++) {
      name = `${k.name.slice(0, 16)} (${i})`;
    }
    k.name = name;
    daten.konten[k.id] = k;
    speichern();
    return k;
  },

  /**
   * Trägt eine beendete Partie ein. e: { modus, gegner, gegnerElo, farbe, punkte, gewertet, grund, typ, stufe, san }.
   * Bei gewerteten Partien ändert sich die Elo-Zahl. Liefert den Verlaufseintrag (mit delta und elo).
   */
  partieEintragen(id, e) {
    const k = daten.konten[id];
    if (!k) return null;
    const eintrag = bereinigeEintrag({ ...e, t: Date.now(), delta: 0, elo: k.elo });
    if (e.gewertet) {
      const r = berechne(k.elo, k.partien, eintrag.gegnerElo, eintrag.punkte);
      eintrag.delta = r.delta;
      eintrag.elo = r.neu;
      k.elo = r.neu;
      k.spitze = Math.max(k.spitze, k.elo);
      k.partien++;
      if (eintrag.punkte === 1) k.siege++;
      else if (eintrag.punkte === 0.5) k.remis++;
      else k.niederlagen++;
    }
    k.verlauf.push(eintrag);
    if (k.verlauf.length > MAX_VERLAUF) k.verlauf.splice(0, k.verlauf.length - MAX_VERLAUF);
    speichern();
    return eintrag;
  },
};
