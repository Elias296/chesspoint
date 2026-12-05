# ChessPoint

Schach im Browser – sofort spielbar, ohne Anmeldung, komplett auf Deutsch.

**Spielen:** https://elias296.github.io/chesspoint/

## Was geht

- **Gegen den Computer** – drei Stufen (Leicht, Mittel, Schwer), Farbe wählbar: Weiß, Schwarz oder Zufall.
- **Zu zweit an einem Gerät** – abwechselnd ziehen, auf Wunsch dreht sich das Brett nach jedem Zug.
- **Mit Freund per Link** – „Mit Freund“ → „Einladungslink erstellen“ → Link verschicken. Der Freund öffnet ihn und ihr spielt direkt gegeneinander. Kein Konto nötig (mit Konto zählt es für Elo).
- Ziehen per Klick, Antippen oder Ziehen mit Maus/Finger; legale Zielfelder werden angezeigt.
- Alle Regeln: Rochade, En passant, Bauernumwandlung, Schach, Matt, Patt und Remis
  (Stellungswiederholung, 50-Züge-Regel, zu wenig Material, Einigung).
- Letzter Zug und Schach sind hervorgehoben, Zugliste in algebraischer Notation (deutsche Figurenbuchstaben),
  Zugliste durchblättern (Pfeiltasten), Zug zurücknehmen, Brett drehen (Taste `F`), Aufgeben, Remis vereinbaren,
  Partie als PGN kopieren.
- Auf dem Handy steht das Brett oben und passt komplett auf den Bildschirm; am Desktop stehen Brett und Zugliste nebeneinander.

## Startseite, Konten und Elo

- Die **Startseite** bietet „Sofort spielen“ und die drei Spielmodi mit ihren Einstellungen. Rechts steht dein Profil.
  Eine laufende Partie bleibt beim Wechsel zur Startseite erhalten („Partie fortsetzen“).
- **Konten** liegen nur im Browser (localStorage), es gibt keinen Server und keine E-Mail. Mehrere Konten pro Browser sind möglich,
  ein Passwort ist optional (PBKDF2-Hash) und sperrt das Profil nur auf diesem Gerät. Über „Profil sichern“ lässt sich ein Konto
  als Datei mitnehmen und über „Anmelden → Profil aus Sicherungsdatei wiederherstellen“ auf einem anderen Gerät laden.
- **Elo:** Start bei 1000, klassische Elo-Formel; K = 40 in den ersten 15 gewerteten Partien, danach 24 (ab 2100: 16).
  Gewertet werden Partien gegen den Computer und Online-Partien, wenn beide Spieler ein Konto haben. Nicht gewertet werden Partien zu zweit
  am Gerät, Partien mit zurückgenommenem Zug und Partien als Gast. Wer eine laufende gewertete Partie abbricht (neue Partie starten), verliert sie.
- Die Computerstufen zählen als **Leicht ≈ 600, Mittel ≈ 1200, Schwer ≈ 1800**. Gemessen wurden nur die Abstände im Selbstspiel
  (jede Stufe schlug die darunter liegende klar); der absolute Wert ist eine Schätzung.
- Zu jedem Konto werden Statistik, Elo-Verlauf und die letzten 150 Partien gespeichert; gespeicherte Partien lassen sich im Brett durchblättern.
- Online meldet jeder Spieler seine Elo-Zahl selbst und ChessPoint kann sie nicht prüfen. Darum wird das Gegnerprofil beim ersten Zug
  eingefroren und der Elo-Unterschied zählt höchstens mit 400 Punkten.
- Ehrlich gesagt: Weil alles lokal liegt, kann jeder seine eigene Zahl ändern. Die Elo-Zahl ist ein Spaß-Wert, kein beglaubigtes Ranking.
  Echte, geräteübergreifende Konten bräuchten einen Server (z. B. Supabase).

## Online spielen – so funktioniert es

Das Online-Spiel läuft direkt zwischen den beiden Browsern (WebRTC über [PeerJS](https://peerjs.com)).
Es gibt keinen eigenen Server; PeerJS' öffentlicher Vermittlungsserver stellt nur die Verbindung her.
Beide Seiten tauschen Name und Elo-Zahl aus und rechnen ihr Ergebnis jeweils selbst.

- Die Seite des Einladenden muss geöffnet bleiben, bis der Freund beitritt.
- Lädt der Freund die Seite neu, kommt er zurück in dieselbe Partie. Ein Dritter kann einen besetzten Link nicht übernehmen.
- Manche Firmen-/Schul-Netzwerke blockieren direkte Verbindungen. Dann erscheint eine entsprechende Meldung.
- Eine Freundesliste gibt es nicht – dafür bräuchte es Konten auf einem Server. Einladungslinks ersetzen sie.

## Lokal ausprobieren

Es ist eine reine statische Seite ohne Build-Schritt. Wegen der ES-Module muss sie über einen Webserver laufen:

```
python -m http.server 8000
```

Dann `http://localhost:8000` öffnen.

## Technik

| Datei | Aufgabe |
| --- | --- |
| `index.html`, `styles.css` | Seite und Design |
| `app.js` | Oberfläche, Eingabe, Spielablauf, Wertung |
| `home.js` | Startseite, Profilkarte, Konto-Dialoge |
| `konten.js`, `elo.js` | lokale Konten und Partienverlauf, Elo-Berechnung |
| `dialog.js` | gemeinsamer Dialog und Hinweise |
| `engine.js` | Computergegner (Web Worker): Alpha-Beta-Suche, Transpositionstabelle, Ruhesuche |
| `online.js` | Einladungslink und Verbindung zwischen zwei Spielern |
| `vendor/` | chess.js (Regeln) und PeerJS |

Die Schachregeln stammen vollständig aus [chess.js](https://github.com/jhlywa/chess.js).
Lizenzen und Quellen: siehe [LICENSES.md](LICENSES.md).
