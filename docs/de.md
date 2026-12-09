# M-Bus filaire — Kabelgebundene M-Bus-Zähler

Liest kabelgebundene M-Bus-Zähler (Strom, Wasser, Gas, Wärme) über ein TCP-Gateway, lokal und ohne Cloud.

## Voraussetzungen

- Ein M-Bus-Master (Pegelwandler), der mit Ihren Zählern verdrahtet ist.
- Ein Seriell-Ethernet-Gateway (oder `ser2net` / `socat` auf einem Rechner), das den seriellen M-Bus-Port als TCP-Socket bereitstellt. Die Integration läuft in einem abgeschotteten Container ohne seriellen Zugriff und spricht daher nur TCP.

## Installation

1. Öffnen Sie in Gladys **Integrationen** und dann den Store für externe Integrationen.
2. Suchen Sie **M-Bus filaire** und klicken Sie auf **Installieren**.
3. Warten Sie, bis der Container gestartet ist.

## Konfiguration

Öffnen Sie den Tab **Konfiguration**:

- **Adresse des Gateways** und **Port des Gateways**: wo das M-Bus-TCP-Gateway lauscht.
- **Zähleradressen**: die Primäradressen (0 bis 250) Ihrer Zähler, durch Kommas getrennt, Bereiche erlaubt (`1, 2, 5-8`).
- **Leseintervall**: wie oft Zähler gelesen werden (mindestens eine Minute, standardmäßig 15 Minuten: M-Bus ist langsam, nicht zu oft lesen).
- **Antwort-Timeout**: wie lange auf einen Zähler gewartet wird.

Mit **Gateway und Zähler testen** prüfen Sie die Verdrahtung. Fügen Sie Ihre Zähler anschließend im Tab Erkennung der Integration hinzu.

## Verwendung

Jeder Zähler wird ein Gerät, benannt nach Typ, Hersteller und Seriennummer. Die Seriennummer identifiziert den Zähler: Eine geänderte Busadresse erzeugt kein neues Gerät. Je nach Zähler erhalten Sie Energie (kWh), Leistung (W), Spannung (V), Strom (A), Volumen (m³), Durchfluss (m³/h) und Temperaturen. Die Werte werden im Verlauf gespeichert.

## Szenen und Dashboards

- Auslöser **Zähler offline**: ein Zähler hat dreimal hintereinander nicht geantwortet. Variablen: `meter`, `address`.
- Auslöser **Zähler wieder online**: ein Zähler, der offline war, antwortet wieder.
- Aktion **Zähler jetzt lesen**: liest einen Zähler oder alle; Ausgaben `refreshed` und `failed`.
- Widget **M-Bus-Zähler**: Hauptwert jedes Zählers live, Verbindungsstatus und Schaltfläche zum erneuten Lesen.

## Fehlerbehebung

Prüfen Sie, ob Adresse und Port des Gateways von Gladys aus erreichbar sind, ob die Zähler am Bus versorgt werden und ob die Primäradressen stimmen. Zähler antworten langsam: Erhöhen Sie bei Fehlern den Antwort-Timeout.
