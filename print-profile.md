# Druckprofil Vasenwerkstatt (wasserdichte Standardvase)

Angelegt 06.12.2026.

## Rückfragen und Antworten
| Frage | Antwort |
|---|---|
| Zweck | Dekovase, auch mit Blumenwasser (Wasser nur nach Dichtheitstest und mit Behandlung, siehe Materialtipps der App) |
| Stufe | fertiges Produkt (Optik + Dichtheit) |
| Last / Umgebung | nur Eigengewicht und Wasser, innen, unter 50 °C |
| Filament | Anycubic PLA (vorhanden). PETG nur als Hinweis, nicht getestet |
| Schichthöhe | 0,16 mm (gewählt) |
| Dichtheit | konservativ: Außenwand 60 mm/s, Fluss 0,98; Werte im Wassertest prüfen |
| Hardware / Software | Bambu Lab A1, Düse 0,4 mm, offen, Textured PEI; Bambu Studio 2.9.2.62 (Standard bestätigt) |

## Anforderungsprofil
**P4 Optik + Dichtheit** (Schichthöhe fein, Wände nach Modell). Kein Spiralmodus, geschlossene Vase mit Boden.

## Material
- Erstwahl: **Anycubic PLA** (A1 offen ideal). Alternative: PETG (zäher, bis ca. 65 °C). Ausschluss: ABS/ASA/PC (A1 offen).
- Nicht für Getränke oder Lebensmittel. Nicht zusichern: Wasserdichtheit und Lebensmitteleignung.

## Prozess (Abweichungen zum Systemprofil)
Datei: [print/bambu-a1-vase-watertight-016.process.json](print/bambu-a1-vase-watertight-016.process.json) (Name „Vasenwerkstatt wasserdicht 0.16mm @A1“, in Bambu Studio über Datei → Importieren → Konfigurationen laden).

| Parameter | Wert | Grund |
|---|---|---|
| Schichthöhe / erste Schicht | 0,16 / 0,20 mm | Optik, Haftung |
| Wandlinien | 6 (Obergrenze) | Modellwand hat n = 3 bis 6 Bahnen. Arachne füllt nur, was passt. Wer will, stellt genau n ein (Export-Zusammenfassung) |
| Wandgenerator | Arachne | lückenlose Wand ohne Füllung in der Wand |
| Bodenschichten | 10 | deckt Modellboden bis 8 Schichten bei 0,20 mm (1,6 mm) ab. Die App rechnet auf 0,16 mm um |
| Deckschichten | 4 (Mindestdicke 0) | flache Schulterstellen und Innenboden gelten als Deckflächen |
| Füllung | 15 % Gyroid | wirkt in der vollen Wand nicht, nur Standard |
| Außenwand | 60 mm/s | gleichmäßige, dichte Außenhaut |
| Fluss | 0,98 | etwas weniger Wulst, im Wassertest prüfen und anpassen |
| Elefantenfuß | 0,15 mm | saubere Bodenkante |
| Naht | ausgerichtet | eine Naht, nicht über die Wand verstreut |
| Stützen | aus | je nach Vase im Slicer einschalten (Baumstützen), Menge zeigt der Slicer |
| Brim | keiner | Vase steht breit; bei Abheben Brim 4 mm |

## Filament (Anycubic PLA)
Düse 210 °C (205 bis 215), Bett 60 °C, Bauteilkühlung 100 % ab Schicht 2. Trocken lagern.

## Probedruck
Noch nicht probegedruckt: Maße, Dichtheit (24 Stunden), Überhang und Kippen sind offen. Die Werte sind ein Startpunkt, keine Zusicherung.
