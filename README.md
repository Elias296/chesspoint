# ChessPoint

Schach im Browser – sofort spielbar, ohne Anmeldung, komplett auf Deutsch.

**Spielen:** https://elias296.github.io/chesspoint/

## Was geht

- **Gegen den Computer** – drei Stufen (Leicht, Mittel, Schwer), Farbe wählbar: Weiß, Schwarz oder Zufall.
- **Zu zweit an einem Gerät** – abwechselnd ziehen, auf Wunsch dreht sich das Brett nach jedem Zug.
- **Mit Freund per Link** – „Mit Freund“ → „Einladungslink erstellen“ → Link verschicken. Der Freund öffnet ihn und ihr spielt direkt gegeneinander. Kein Konto nötig.
- Ziehen per Klick, Antippen oder Ziehen mit Maus/Finger; legale Zielfelder werden angezeigt.
- Alle Regeln: Rochade, En passant, Bauernumwandlung, Schach, Matt, Patt und Remis
  (Stellungswiederholung, 50-Züge-Regel, zu wenig Material, Einigung).
- Letzter Zug und Schach sind hervorgehoben, Zugliste in algebraischer Notation (deutsche Figurenbuchstaben),
  Zugliste durchblättern (Pfeiltasten), Zug zurücknehmen, Brett drehen (Taste `F`), Aufgeben, Remis vereinbaren,
  Partie als PGN kopieren.
- Auf dem Handy steht das Brett oben und passt komplett auf den Bildschirm; am Desktop stehen Brett und Zugliste nebeneinander.

## Online spielen – so funktioniert es

Das Online-Spiel läuft direkt zwischen den beiden Browsern (WebRTC über [PeerJS](https://peerjs.com)).
Es gibt keinen eigenen Server und keine Konten; PeerJS' öffentlicher Vermittlungsserver stellt nur die Verbindung her.

- Die Seite des Einladenden muss geöffnet bleiben, bis der Freund beitritt.
- Lädt der Freund die Seite neu, kommt er zurück in dieselbe Partie. Ein Dritter kann einen besetzten Link nicht übernehmen.
- Manche Firmen-/Schul-Netzwerke blockieren direkte Verbindungen. Dann erscheint eine entsprechende Meldung.
- Eine Freundesliste gibt es nicht – dafür bräuchte es Konten und einen Server. Einladungslinks ersetzen sie.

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
| `app.js` | Oberfläche, Eingabe, Spielablauf |
| `engine.js` | Computergegner (Web Worker): Alpha-Beta-Suche, Transpositionstabelle, Ruhesuche |
| `online.js` | Einladungslink und Verbindung zwischen zwei Spielern |
| `vendor/` | chess.js (Regeln) und PeerJS |

Die Schachregeln stammen vollständig aus [chess.js](https://github.com/jhlywa/chess.js).
Lizenzen und Quellen: siehe [LICENSES.md](LICENSES.md).
