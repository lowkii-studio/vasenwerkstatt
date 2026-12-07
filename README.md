# Vasenwerkstatt

Zeichne deine Vase, drucke sie. Eine Web-App, mit der du Vasen für den 3D-Drucker gestaltest, ohne CAD-Wissen.

**Im Browser öffnen:** https://lowkii-studio.github.io/vasenwerkstatt/

## Was sie kann
- Profillinie freihändig zeichnen oder an Punkten ziehen, Vorlagen als Start
- Wandmuster und Drehung, 3D-Vorschau
- Prüfungen für Standsicherheit, Wandstärke und Stützen
- Export als 3MF in Millimetern
- Läuft vollständig im Browser: keine Konten, keine Cookies, keine Analyse

## Wichtig vor dem Drucken
- Alle Prüfungen sind Berechnungen. Kontrolliere die Datei im Slicer.
- Teste die Dichtheit, bevor Wasser an eine empfindliche Stelle kommt.
- Nicht für Getränke oder Lebensmittel.
- Ein Druckprofil für den Bambu Lab A1 liegt in [print-profile.md](print-profile.md). Es ist noch nicht durch Probedrucke bestätigt.

## Lokal starten
```bash
npm install
npm run dev
```
Tests: `npm test` (Berechnungen) und `npm run e2e` (Browser, braucht Google Chrome).

## Lizenzen
Code: [GPL-3.0-or-later](LICENSE) · Texte: [CC BY 4.0](LICENSE-CONTENT.md) · [Drittanbieter](THIRD_PARTY_LICENSES.md)

Ein Werkzeug von lowkii studio. [Impressum](https://lowkii-studio.github.io/vasenwerkstatt/impressum.html) · [Datenschutz](https://lowkii-studio.github.io/vasenwerkstatt/datenschutz.html)
Code und Texte sind mit Unterstützung von KI-Werkzeugen entstanden.
