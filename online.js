// ChessPoint – Online-Spiel per Einladungslink (Peer-to-Peer über WebRTC / PeerJS).
// Es gibt kein Konto und keinen eigenen Server: Der Einladende erzeugt eine zufällige
// Kennung, der Freund öffnet den Link und verbindet sich direkt mit ihm.

const ICE = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
    { urls: "stun:global.stun.twilio.com:3478" },
  ],
};
const ZEICHEN = "abcdefghjkmnpqrstuvwxyz23456789"; // ohne verwechselbare Zeichen
const PRAEFIX = "chesspoint-";
const VERBINDUNGS_TIMEOUT = 20000;

function zufallsId(n = 8) {
  const werte = new Uint32Array(n);
  crypto.getRandomValues(werte);
  return Array.from(werte, (v) => ZEICHEN[v % ZEICHEN.length]).join("");
}

function peerKlasse() {
  const g = globalThis;
  return (g.peerjs && g.peerjs.Peer) || g.Peer || null;
}

export function onlineVerfuegbar() {
  return !!peerKlasse() && typeof RTCPeerConnection !== "undefined";
}

export function fehlerText(err) {
  switch (err && err.type) {
    case "peer-unavailable":
      return "Die Einladung wurde nicht gefunden. Dein Freund muss die Seite geöffnet lassen – oder der Link ist abgelaufen.";
    case "network":
    case "server-error":
    case "socket-error":
    case "socket-closed":
      return "Der Vermittlungsserver ist nicht erreichbar. Prüfe deine Internetverbindung und versuche es erneut.";
    case "browser-incompatible":
      return "Dein Browser unterstützt keine direkten Verbindungen (WebRTC).";
    case "besetzt":
      return "Dein Freund spielt über diese Einladung bereits mit jemand anderem.";
    case "timeout":
      return "Die Verbindung konnte nicht aufgebaut werden. Manche Netzwerke (z. B. Firmen- oder Schul-WLAN) blockieren direkte Verbindungen.";
    default:
      return "Verbindungsfehler. Bitte versuche es erneut.";
  }
}

export class Online {
  /**
   * handler: { onOffen(), onDaten(obj), onGetrennt(), onFehler(err) }
   */
  constructor(handler) {
    this.h = handler;
    this.peer = null;
    this.conn = null;
    this.rolle = null; // "host" | "gast"
    this.zaehler = 0; // erkennt veraltete Ereignisse nach schliessen()
    this.gastToken = null; // Host: Kennung des Gastes, damit er nach einem Neuladen seinen Platz zurückbekommt
  }

  get verbunden() {
    return !!(this.conn && this.conn.open);
  }

  /** Erstellt eine Einladung und liefert die Kennung, die in den Link kommt. */
  hosten() {
    this.schliessen();
    const token = this.zaehler;
    this.rolle = "host";
    const Peer = peerKlasse();
    return new Promise((resolve, reject) => {
      if (!Peer) return reject({ type: "browser-incompatible" });
      let versuche = 0;
      const starte = () => {
        const id = PRAEFIX + zufallsId(8);
        const peer = new Peer(id, { config: ICE, debug: 0 });
        this.peer = peer;
        let offen = false;
        peer.on("open", () => {
          if (token !== this.zaehler) return;
          offen = true;
          resolve(id);
        });
        peer.on("connection", (conn) => {
          if (token !== this.zaehler) return conn.close();
          this._eingehend(conn, token);
        });
        peer.on("disconnected", () => {
          // Verbindung zum Vermittlungsserver verloren: Einladung am Leben halten
          if (token === this.zaehler && !peer.destroyed) peer.reconnect();
        });
        peer.on("error", (err) => {
          if (token !== this.zaehler) return;
          if (err.type === "unavailable-id" && !offen && versuche++ < 3) {
            peer.destroy();
            return starte();
          }
          if (!offen) reject(err);
          else this.h.onFehler(err);
        });
      };
      starte();
    });
  }

  /** Tritt der Einladung eines Freundes bei. */
  beitreten(hostId) {
    this.schliessen();
    const token = this.zaehler;
    this.rolle = "gast";
    const Peer = peerKlasse();
    if (!Peer) return this.h.onFehler({ type: "browser-incompatible" });
    const peer = new Peer({ config: ICE, debug: 0 });
    this.peer = peer;
    const timer = setTimeout(() => {
      if (token === this.zaehler && !this.verbunden) {
        this.h.onFehler({ type: "timeout" });
      }
    }, VERBINDUNGS_TIMEOUT);
    peer.on("open", () => {
      if (token !== this.zaehler) return;
      const conn = peer.connect(hostId, { reliable: true });
      this._verbindung(conn, token, timer);
    });
    peer.on("error", (err) => {
      if (token !== this.zaehler) return;
      clearTimeout(timer);
      this.h.onFehler(err);
    });
  }

  /** Gast: eigene, pro Browser-Tab gleichbleibende Kennung (überlebt ein Neuladen). */
  _meinToken() {
    try {
      let t = sessionStorage.getItem("chesspoint.token");
      if (!t) {
        t = zufallsId(16);
        sessionStorage.setItem("chesspoint.token", t);
      }
      return t;
    } catch (_) {
      this._notToken = this._notToken || zufallsId(16);
      return this._notToken;
    }
  }

  /** Gast: ausgehende Verbindung zum Host. */
  _verbindung(conn, token, timer) {
    this.conn = conn;
    conn.on("open", () => {
      if (token !== this.zaehler) return;
      clearTimeout(timer);
      conn.send({ t: "hallo", token: this._meinToken() });
      this.h.onOffen();
    });
    conn.on("data", (daten) => {
      if (token !== this.zaehler || !daten || typeof daten !== "object") return;
      if (daten.t === "besetzt") {
        this.h.onFehler({ type: "besetzt" });
        return;
      }
      this.h.onDaten(daten);
    });
    conn.on("close", () => {
      if (token !== this.zaehler || this.conn !== conn) return;
      this.h.onGetrennt();
    });
    conn.on("error", (err) => {
      if (token !== this.zaehler) return;
      this.h.onFehler(err);
    });
  }

  /**
   * Host: eingehende Verbindung. Sie wird erst angenommen, wenn der Gast sich mit
   * „hallo“ meldet. Ein zweiter, fremder Gast wird abgewiesen; derselbe Gast
   * (gleiche Kennung, z. B. nach Neuladen) ersetzt die alte Verbindung.
   */
  _eingehend(conn, token) {
    let angenommen = false;
    const frist = setTimeout(() => {
      if (!angenommen) try { conn.close(); } catch (_) { /* egal */ }
    }, 8000);
    conn.on("data", (daten) => {
      if (token !== this.zaehler || !daten || typeof daten !== "object") return;
      if (angenommen) return this.h.onDaten(daten);
      if (daten.t !== "hallo" || typeof daten.token !== "string") return;
      const gleicherGast = !!this.gastToken && daten.token === this.gastToken;
      if (this.verbunden && !gleicherGast) {
        try { conn.send({ t: "besetzt" }); } catch (_) { /* egal */ }
        setTimeout(() => { try { conn.close(); } catch (_) { /* egal */ } }, 400);
        return;
      }
      angenommen = true;
      clearTimeout(frist);
      const alt = this.conn;
      this.conn = conn;
      this.gastToken = daten.token;
      if (alt && alt !== conn) try { alt.close(); } catch (_) { /* egal */ }
      this.h.onOffen();
    });
    conn.on("close", () => {
      clearTimeout(frist);
      if (token !== this.zaehler || this.conn !== conn) return;
      this.h.onGetrennt();
    });
    conn.on("error", (err) => {
      if (token !== this.zaehler || !angenommen || this.conn !== conn) return;
      this.h.onFehler(err);
    });
  }

  senden(objekt) {
    if (this.verbunden) this.conn.send(objekt);
  }

  schliessen() {
    this.zaehler++;
    const { conn, peer } = this;
    this.conn = null;
    this.peer = null;
    this.rolle = null;
    this.gastToken = null;
    try { if (conn) conn.close(); } catch (_) { /* egal */ }
    try { if (peer) peer.destroy(); } catch (_) { /* egal */ }
  }
}
