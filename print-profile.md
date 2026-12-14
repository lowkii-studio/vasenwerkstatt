# Druckprofil Vasenwerkstatt (Standard & Oberflächenmuster)

Angelegt 06.12.2026, aktualisiert 14.12.2026 (Revision 5: 0,20-mm-/0,16-mm-Prozessprofile und Filamentprofile).

## Rückfragen und Antworten
| Frage | Antwort |
|---|---|
| Zweck | Dekovase, auch mit Blumenwasser (Wasser nur nach 24-h-Dichtheitstest und ggf. Innenversiegelung; siehe Materialtipps der App) |
| Stufe | fertiges Produkt (Optik + auf Dichtheit ausgelegt) |
| Last / Umgebung | nur Eigengewicht und Wasser, innen, unter 50 °C (PLA) bzw. bis ca. 65 °C (PETG) |
| Filament | **Anycubic PLA** (Erstwahl) und **PETG** (Alternative mit besserer Schichthaftung) |
| Schichthöhe | **0,20 mm** (effizient für glatte Vasen, weniger Schichtfugen) und **0,16 mm** (feine Oberflächenmuster & Überhänge) |
| Volumenstrom / Dichtheit | `print_flow_ratio: 1` im Prozess; Flusssteuerung ausschließlich im Filamentprofil; moderates Außenwand-Tempo (`60–65 mm/s`), Innenwand `110 mm/s` (`Q ≈ 9,9 mm³/s ≈ 66 % Q_max` bei PLA `15 mm³/s`), geschäftete Naht (`seam_slope_type: contour`), konzentrischer Boden |
| Hardware / Software | Bambu Lab A1, Düse 0,4 mm, offen, Textured PEI; Bambu Studio 2.9.2.62 |

## Anforderungsprofil
**P4 Optik + Dichtheitsauslegung** (Wände `3–6 × 0,42 mm` und Boden `5–8 × 0,20 mm` direkt als geschlossener Hohlkörper im 3MF-Netz; kein Spiralmodus).

## Material
- **Aktuelles Filament des Nutzers: ELEGOO PLA Matte** (`print/vasenwerkstatt-elegoo-pla-matte.filament.json`). Startwerte aus eigenem Profil, nach erstem F10-Probedruck (Härchen innen) auf **205 °C** Düse, Bett 60/65 °C, Fluss 0,98 angepasst. Die App wählt es bei Material „PLA matt“. Matte PLA-Sorten sind oft poröser: für Wasser innen abdichten oder als Übertopf nutzen.
- **Alternative PLA:** **Anycubic PLA** (`vasenwerkstatt-anycubic-pla.filament.json`).
  - **Hypothese bis F10:** `220 °C`, Bett `65 °C`, Fluss `1.01`, Lüfter `70/90 %`, `overhang_fan_speed 100 %`. Weicht bewusst vom Standard (`205–215 °C / 60 °C`) ab. In **F10** auf Fäden und Überhangqualität prüfen.
- **Alternative PETG** (`vasenwerkstatt-petg.filament.json`): `250 °C`, Bett `75 °C`, Fluss `0.98`, Lüfter `20–40 %` (`80 %` bei Überhängen), `12 mm³/s`. Vor dem Befüllen 24 h testen.
- **Alle Filamentprofile sind vollständige Kopien** (`inherits: ""`, Vorlage `print/vorlagen/elegoo-pla-matte-a1-04.filament.json`). Gekürzte Profile mit `inherits` lehnt Bambu Studio beim Import vermutlich ab (wie bei Prozessprofilen); das ist noch nicht am echten Slicer bestätigt (F9).
- **Ausschluss:** **ABS / ASA / PC / PA** (offener Bauraum des A1 → Verzug, Delamination, Dämpfe). Die App bietet für ABS/ASA bewusst **kein** A1-Filamentprofil zum Download an und verweist auf PETG als Alternative.
- **Haftung:** Nicht für Getränke oder Lebensmittel. Nie als „garantiert wasserdicht“ zusichern.

## Prozessprofile (Referenz in `print/`, von der App dynamisch angepasst)
- **0,20 mm effizient (Standard bei glatter Vase):** [print/vasenwerkstatt-effizient-020mm.process.json](print/vasenwerkstatt-effizient-020mm.process.json) (`Vasenwerkstatt effizient 0.20mm @A1`)
- **0,16 mm feine Muster (Standard bei aktivem Oberflächenmuster):** [print/vasenwerkstatt-feine-muster-016mm.process.json](print/vasenwerkstatt-feine-muster-016mm.process.json) (`Vasenwerkstatt feine Muster 0.16mm @A1`)
- Import in Bambu Studio: *Datei → Importieren → Konfigurationen*.

| Parameter | 0,20 mm | 0,16 mm | Grund |
|---|---|---|---|
| Schichthöhe / erste Schicht | `0.2` / `0.2` mm | `0.16` / `0.2` mm | ~20 % weniger Fugen vs. feine Relief-Details |
| Wandgenerator | `arachne` | `arachne` | füllt die modellierte `3–6`-Bahnen-Wand ohne Lücken |
| Wandlinien (`wall_loops`) | dynamisch `p.walls` (`6` bei Muster) | `6` (Obergrenze für Arachne) | vermeidet Lückenfüllung in den Musterkuppen |
| Bodenschichten (`bottom_shell_layers`) | dynamisch `p.bottomLayers` | dynamisch `ceil(p.bottomLayers · 0.2 / 0.16)` | deckt den geschlossenen Modellboden exakt ab |
| Bodenmuster (`bottom_surface_pattern`) | `concentric` | `concentric` | reduziert Ecken-Mikroporen am Boden |
| Deckschichten (`top_shell_layers`) | `4` | `4` | schließt Innenboden und flache Schultern ab |
| Außenwand / Innenwand / Lückenfüllung | `65` / `110` / `100` mm/s | `48` / `110` / `100` mm/s | ruhige Außenhaut an Reliefs, weniger Flussabriss |
| Wandkreuzung vermeiden (`reduce_crossing_wall`) | `1` | `1` | verhindert Leerfahrten/Härchen im Innenraum |
| Fluss im Prozess (`print_flow_ratio`) | `1` | `1` | keine Doppel-Skalierung mit Filament-Fluss |
| Naht (`seam_position` / `seam_slope_type`) | `aligned` / `contour` | `aligned` / `contour` | aktiviert `apply_scarf_seam_on_circles: 1` |
| Stützen (`enable_support` / Winkel) | dynamisch (`0`/`1`, `tree_hybrid`, `35°`) | dynamisch (`0`/`1`, `tree_hybrid`, `35°`) | `35°` zur Horizontalen = `55°` Überhang zur Vertikalen |
| Brim (`brim_type` / `brim_width`) | dynamisch (`no_brim` / `outer_only` 5 mm) | dynamisch (`no_brim` / `outer_only` 5 mm) | automatisch 5 mm Außen-Brim bei Standfläche < 25 mm |
| Elefantenfuß / Bogenanpassung | `0.15` mm / `1` (`0.012`) | `0.15` mm / `1` (`0.012`) | saubere Bodenkante und runde Kurven |

## Probedruck & Importprüfung
- **F9 (offen, Mensch):** Alle 4 Referenzdateien in Bambu Studio importieren (inkl. Filamentprofile gegen `Generic PLA @BBL A1` / `Generic PETG @BBL A1`), Scarf-Seam und Support-Schwelle (`35°`) in der Schichtansicht prüfen.
- **F10 (offen, Mensch):** Probedruck mit Oberflächenmuster (z. B. Kawung oder Zellnetz/Voronoi) auf dem Bambu Lab A1: Stützenfreiheit, Stringing/Überhänge bei `220 °C / 65 °C` (Anycubic PLA), 24-h-Wassertest und Druckzeit in `docs/test-log.md` festhalten.
