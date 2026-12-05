// ChessPoint – Computergegner (läuft in einem Web Worker, damit die Seite flüssig bleibt)
//
// Alpha-Beta-Suche (Negamax) mit iterativer Vertiefung, Transpositionstabelle,
// Zugsortierung (Hash-Zug, Schlagzüge nach MVV-LVA, Killer- und History-Heuristik),
// Schach-Verlängerung, Ruhesuche und Figuren-Feld-Tabellen.
// Die Regeln und die Zugerzeugung stammen aus chess.js. Aus Geschwindigkeitsgründen
// nutzt die Engine dessen interne, schnelle Funktionen (_moves, _makeMove, _undoMove);
// die Bibliothek liegt deshalb festgeschrieben im Ordner vendor/.
import { Chess } from "./vendor/chess.js";

const DATEIEN = "abcdefgh";
const WERT = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
const MATT = 100000;
const UNENDLICH = 1e9;

// Figuren-Feld-Tabellen aus Sicht von Weiß (Index 0 = a8 … 63 = h1)
const PST = {
  p: [0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5,
    0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0],
  n: [-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30,
    -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50],
  b: [-20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10,
    -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20],
  r: [0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0],
  q: [-20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5,
    0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20],
  k: [-30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30,
    -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20],
  kEnde: [-50, -40, -30, -20, -20, -30, -40, -50, -30, -20, -10, 0, 0, -10, -20, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30,
    -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -30, 0, 0, 0, 0, -30, -30, -50, -30, -30, -30, -30, -30, -30, -50],
};

// Stärke-Stufen: Suchtiefe, Zeitlimit (ms), Ruhesuche, Zufall (Hundertstel-Bauern), Fehlerquote
const STUFEN = {
  leicht: { tiefe: 1, zeit: 300, ruhe: 0, rauschen: 90, fehler: 0.2 },
  mittel: { tiefe: 4, zeit: 700, ruhe: 4, rauschen: 14, fehler: 0 },
  schwer: { tiefe: 14, zeit: 2000, ruhe: 8, rauschen: 0, fehler: 0 },
};

let chess;
let ende = 0;
let knoten = 0;
let abgebrochen = false;
let ruheTiefe = 4;
let pfad = []; // Hashes aller Stellungen von Partiebeginn bis zur aktuellen Suchstellung
let tt = new Map();
let killer = [];
let verlaufTabelle = new Int32Array(128 * 128);

const feldName = (i) => DATEIEN[i & 15] + (8 - (i >> 4));

/* ------------------------------------------------------------ Bewertung */
function bewerte(c) {
  // Bewertung in Hundertstel-Bauern aus Sicht der Seite, die am Zug ist
  const brett = c._board;
  let summe = 0;
  let material = 0;
  let kW = 0;
  let kS = 0;
  let laeuferW = 0;
  let laeuferS = 0;
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const s = brett[r * 16 + f];
      if (!s) continue;
      const i = r * 8 + f;
      const t = s.type;
      if (t === "k") {
        if (s.color === "w") kW = i; else kS = i;
        continue;
      }
      const wert = WERT[t];
      material += wert;
      if (s.color === "w") {
        summe += wert + PST[t][i];
        if (t === "b") laeuferW++;
      } else {
        summe -= wert + PST[t][(7 - r) * 8 + f];
        if (t === "b") laeuferS++;
      }
    }
  }
  if (laeuferW >= 2) summe += 30;
  if (laeuferS >= 2) summe -= 30;
  const kt = material < 2600 ? PST.kEnde : PST.k;
  summe += kt[kW] - kt[(7 - (kS >> 3)) * 8 + (kS & 7)];
  return c._turn === "w" ? summe : -summe;
}

/* ------------------------------------------------------------- Sortierung */
function ordne(zuege, ply, ttZug) {
  const k = killer[ply] || [0, 0];
  for (const z of zuege) {
    let p = 0;
    if (ttZug && z.from === ttZug.from && z.to === ttZug.to && z.promotion === ttZug.promotion) p = 1e7;
    else if (z.captured) p = 1e5 + 10 * WERT[z.captured] - WERT[z.piece] / 10;
    else if (z.promotion) p = 9e4 + WERT[z.promotion];
    else {
      const schluessel = z.from * 128 + z.to;
      if (schluessel === k[0]) p = 8e4;
      else if (schluessel === k[1]) p = 7e4;
      else p = verlaufTabelle[schluessel];
    }
    z.prio = p;
  }
  return zuege.sort((a, b) => b.prio - a.prio);
}

function wiederholung(c) {
  // Stellung kam im bisherigen Verlauf schon einmal vor (gleicher Spieler am Zug)?
  const h = c._hash;
  const n = pfad.length;
  const grenze = Math.max(0, n - 1 - c._halfMoves);
  for (let i = n - 3; i >= grenze; i -= 2) if (pfad[i] === h) return true;
  return false;
}

function zeitPruefen() {
  if ((++knoten & 1023) === 0 && Date.now() > ende) abgebrochen = true;
  return abgebrochen;
}

/* -------------------------------------------------------------- Ruhesuche */
function ruhesuche(alpha, beta, rest) {
  if (zeitPruefen()) return 0;
  const stand = bewerte(chess);
  if (rest <= 0) return stand;
  if (stand >= beta) return stand;
  if (stand > alpha) alpha = stand;

  const wir = chess._turn;
  const zuege = chess._moves({ legal: false }).filter((z) => z.captured || z.promotion);
  ordne(zuege, 63, null);
  for (const z of zuege) {
    if (z.captured && !z.promotion && stand + WERT[z.captured] + 200 < alpha) continue; // Delta-Beschneidung
    chess._makeMove(z);
    if (chess._isKingAttacked(wir)) {
      chess._undoMove();
      continue;
    }
    const w = -ruhesuche(-beta, -alpha, rest - 1);
    chess._undoMove();
    if (abgebrochen) return 0;
    if (w >= beta) return w;
    if (w > alpha) alpha = w;
  }
  return alpha;
}

/* ----------------------------------------------------------------- Suche */
function suche(tiefe, alpha, beta, ply) {
  if (zeitPruefen()) return 0;
  const c = chess;
  if (c._halfMoves >= 100 || wiederholung(c)) return 0;

  const wir = c._turn;
  const imSchach = c._isKingAttacked(wir);
  if (imSchach && ply < 40) tiefe++; // Schach-Verlängerung
  if (tiefe <= 0) return ruhesuche(alpha, beta, ruheTiefe);

  const hash = c._hash;
  const eintrag = tt.get(hash);
  if (eintrag && eintrag.t >= tiefe) {
    if (eintrag.f === 0) return eintrag.s;
    if (eintrag.f === 1 && eintrag.s >= beta) return eintrag.s;
    if (eintrag.f === 2 && eintrag.s <= alpha) return eintrag.s;
  }

  const zuege = ordne(c._moves({ legal: false }), ply, eintrag ? eintrag.z : null);
  const alpha0 = alpha;
  let beste = -UNENDLICH;
  let besterZug = null;
  let legale = 0;

  for (const z of zuege) {
    c._makeMove(z);
    if (c._isKingAttacked(wir)) {
      c._undoMove();
      continue;
    }
    legale++;
    pfad.push(c._hash);
    const w = -suche(tiefe - 1, -beta, -alpha, ply + 1);
    pfad.pop();
    c._undoMove();
    if (abgebrochen) return 0;
    if (w > beste) {
      beste = w;
      besterZug = z;
    }
    if (w > alpha) {
      alpha = w;
      if (alpha >= beta) {
        if (!z.captured && !z.promotion) {
          const schluessel = z.from * 128 + z.to;
          const k = killer[ply] || (killer[ply] = [0, 0]);
          if (k[0] !== schluessel) {
            k[1] = k[0];
            k[0] = schluessel;
          }
          verlaufTabelle[schluessel] += tiefe * tiefe;
        }
        break;
      }
    }
  }

  if (legale === 0) return imSchach ? -MATT + ply : 0;

  if (Math.abs(beste) < MATT - 1000) {
    if (tt.size > 250000) tt.clear();
    tt.set(hash, {
      t: tiefe,
      s: beste,
      f: beste <= alpha0 ? 2 : beste >= beta ? 1 : 0,
      z: besterZug ? { from: besterZug.from, to: besterZug.to, promotion: besterZug.promotion } : null,
    });
  }
  return beste;
}

/* ------------------------------------------------------------------ Wurzel */
function besterZug(fen, stufe, verlauf) {
  const cfg = STUFEN[stufe] || STUFEN.mittel;
  chess = new Chess(fen);
  const wurzel = chess._moves({ legal: true });
  if (wurzel.length === 0) return null;
  if (wurzel.length === 1) return wurzel[0];

  // Leichte Stufe: manchmal einfach ein zufälliger Zug
  if (cfg.fehler && Math.random() < cfg.fehler) {
    return wurzel[Math.floor(Math.random() * wurzel.length)];
  }

  // Bisheriger Partieverlauf für die Erkennung von Stellungswiederholungen
  pfad = [];
  for (const f of verlauf || []) {
    try { pfad.push(new Chess(f)._hash); } catch (_) { /* ungültige FEN ignorieren */ }
  }
  pfad.push(chess._hash);

  tt = new Map();
  killer = [];
  verlaufTabelle = new Int32Array(128 * 128);
  ruheTiefe = cfg.ruhe;
  knoten = 0;
  abgebrochen = false;
  ende = Date.now() + cfg.zeit;

  ordne(wurzel, 0, null);
  let beste = wurzel[0];
  let bestWert = -UNENDLICH;
  let erreicht = 0;

  for (let tiefe = 1; tiefe <= cfg.tiefe; tiefe++) {
    let alpha = -UNENDLICH;
    let hier = null;
    for (const z of wurzel) {
      chess._makeMove(z);
      pfad.push(chess._hash);
      const w = -suche(tiefe - 1, -UNENDLICH, -alpha, 1);
      pfad.pop();
      chess._undoMove();
      if (abgebrochen) break;
      z.wert = w;
      if (w > alpha) {
        alpha = w;
        hier = z;
      }
    }
    if (abgebrochen) break;
    beste = hier || beste;
    bestWert = alpha;
    erreicht = tiefe;
    // beste Züge zuerst, damit die nächste Tiefe schneller wird
    wurzel.sort((a, b) => (b === hier) - (a === hier) || (b.wert ?? -UNENDLICH) - (a.wert ?? -UNENDLICH));
    if (Math.abs(alpha) > MATT - 100) break; // Matt gefunden
  }

  // Zufall: Zug mit etwas Rauschen wählen (Variation in der Eröffnung / schwächere Stufen)
  let rauschen = cfg.rauschen;
  if (stufe === "schwer" && chess._moveNumber <= 6) rauschen = 14;
  if (rauschen > 0 && erreicht > 0 && Math.abs(bestWert) < MATT - 100) {
    abgebrochen = false;
    ende = Math.max(ende, Date.now() + 250);
    const tiefeRauschen = stufe === "leicht" ? cfg.tiefe : Math.max(1, erreicht - 1);
    let bestes = -UNENDLICH;
    let kandidat = null;
    const untergrenze = bestWert - 2 * rauschen - 1;
    for (const z of wurzel) {
      chess._makeMove(z);
      pfad.push(chess._hash);
      // Fenster ab „bester Wert − 2·Rauschen“: schlechtere Züge können nie gewinnen
      const w = -suche(tiefeRauschen - 1, -UNENDLICH, -untergrenze, 1);
      pfad.pop();
      chess._undoMove();
      if (abgebrochen) { kandidat = null; break; }
      if (w <= untergrenze) continue;
      const gewuerfelt = w + (Math.random() - 0.5) * 2 * rauschen;
      if (gewuerfelt > bestes) {
        bestes = gewuerfelt;
        kandidat = z;
      }
    }
    if (kandidat) beste = kandidat;
  }
  return beste;
}

self.onmessage = (e) => {
  const { id, fen, stufe, verlauf } = e.data;
  const t0 = Date.now();
  let zug = null;
  try {
    zug = besterZug(fen, stufe, verlauf);
  } catch (err) {
    // Notlösung: irgendein legaler Zug
    console.warn("Engine-Fehler, wähle irgendeinen legalen Zug", err);
    const alle = new Chess(fen).moves({ verbose: true });
    const z = alle[Math.floor(Math.random() * alle.length)];
    self.postMessage({ id, ms: Date.now() - t0, zug: z ? { from: z.from, to: z.to, promotion: z.promotion || null } : null });
    return;
  }
  self.postMessage({
    id,
    ms: Date.now() - t0,
    knoten,
    zug: zug ? { from: feldName(zug.from), to: feldName(zug.to), promotion: zug.promotion || null } : null,
  });
};
