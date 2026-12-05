// ChessPoint – Elo-Berechnung (reine Funktionen, ohne Oberfläche)
//
// Klassisches Elo-System:
//   Erwartung   E = 1 / (1 + 10^((Gegner − Ich) / 400))
//   Neue Zahl   R' = R + K · (Ergebnis − E)      (Sieg 1, Remis ½, Niederlage 0)
// Neue Spieler haben zunächst einen hohen K-Faktor, damit sich die Zahl schnell einpendelt.

export const START_ELO = 1000;
export const MIN_ELO = 100;
export const MAX_ELO = 4000;
export const VORLAEUFIG_BIS = 10; // so lange gilt die Zahl als „vorläufig“

// Geschätzte Spielstärke der Computerstufen. Gemessen wurden nur die Abstände im Selbstspiel
// (Mittel schlug Leicht 24:0, Schwer schlug Mittel 13:0 – jeweils mindestens ca. +600 Elo);
// der absolute Wert ist eine Schätzung.
export const COMPUTER_ELO = { leicht: 600, mittel: 1200, schwer: 1800 };

export function erwartung(ich, gegner) {
  return 1 / (1 + 10 ** ((gegner - ich) / 400));
}

export function kFaktor(partien, elo) {
  if (partien < 15) return 40;
  if (elo < 2100) return 24;
  return 16;
}

/** Liefert die neue Elo-Zahl und die Veränderung. punkte: 1 = Sieg, 0.5 = Remis, 0 = Niederlage. */
export function berechne(elo, partien, gegnerElo, punkte) {
  const k = kFaktor(partien, elo);
  const rohwert = elo + k * (punkte - erwartung(elo, gegnerElo));
  const neu = Math.min(MAX_ELO, Math.max(MIN_ELO, Math.round(rohwert)));
  return { neu, delta: neu - elo };
}

const TITEL = [
  [700, "Einsteiger"],
  [900, "Anfänger"],
  [1100, "Hobbyspieler"],
  [1300, "Fortgeschrittener"],
  [1500, "Clubspieler"],
  [1800, "Experte"],
  [2100, "Kandidat"],
  [Infinity, "Meister"],
];

export function eloTitel(elo) {
  return TITEL.find(([grenze]) => elo < grenze)[1];
}
