// Material-Hinweise (Plan 3.7). Dichten sind Richtwerte aus Datenblättern; die Hinweise sind Erfahrungswerte, kein Versprechen.
export interface Material { id: string; name: string; density: number; short: string; tips: string[] }

export const MATERIALS: Material[] = [
  { id: 'pla', name: 'PLA', density: 1.24, short: 'Nur als Übertopf, sonst innen abdichten.', tips: [
    'Nicht dauerhaft wasserdicht: Zwischen den Schichten bleiben feine Poren, und PLA quillt mit der Zeit.',
    'Entweder als Übertopf nutzen (Pflanze im Einsatztopf, kein Wasser in der Vase) …',
    '… oder innen abdichten: dünn mit 2-Komponenten-Epoxidharz oder wasserfestem Dichtlack ausstreichen, laut Packung aushärten lassen.',
    'Nicht für warmes Wasser oder Plätze in der Sonne, PLA wird ab etwa 55 °C weich.'] },
  { id: 'pla-matt', name: 'PLA matt', density: 1.24, short: 'Nur als Übertopf, sonst innen abdichten.', tips: [
    'Matte PLA-Sorten sind oft rauer und poröser als normales PLA: eher nur als Übertopf nutzen.',
    'Soll Wasser hinein: innen mit 2-Komponenten-Epoxidharz oder wasserfestem Dichtlack abdichten und vor dem Befüllen 24 Stunden mit Wasser testen.',
    'Nicht für warmes Wasser oder Plätze in der Sonne.'] },
  { id: 'petg', name: 'PETG', density: 1.27, short: 'Oft dicht, trotzdem testen oder abdichten.', tips: [
    'PETG verbindet die Schichten besser und wird mit 3 Wänden meist dicht. Garantie gibt es nicht.',
    'Vor dem Einsatz 24 Stunden mit Wasser testen, am besten auf einem Teller.',
    'Für Sicherheit innen mit Epoxidharz oder wasserfestem Dichtlack ausstreichen. Als Übertopf geht es ohne Behandlung.'] },
  { id: 'abs', name: 'ABS', density: 1.04, short: 'Gut dicht bei geschlossenem Druckraum.', tips: [
    'ABS wird mit 3 Wänden gut dicht, wenn es in einer geschlossenen Kammer ohne Zugluft gedruckt wird.',
    'Vor dem Einsatz 24 Stunden mit Wasser testen. Undichte Stellen innen mit Epoxidharz nachbessern.',
    'Acetondampf glättet und verschließt die Oberfläche, ist aber brennbar und giftig: nur im Freien oder gut belüftet und mit Erfahrung.'] },
  { id: 'asa', name: 'ASA', density: 1.07, short: 'Gut dicht, auch für draußen.', tips: [
    'ASA verhält sich wie ABS, verträgt aber Sonne und Wetter besser. Geschlossene Kammer, 3 Wände.',
    'Vor dem Einsatz 24 Stunden mit Wasser testen; undichte Stellen innen mit Epoxidharz nachbessern.'] },
];
export const filamentMeters = (grams: number, density: number, dia = 1.75) => grams / density / (Math.PI * (dia / 20) ** 2) / 100; // g → cm³ → cm Länge (Durchmesser mm → cm) → m

/** Vasenfarbe nur für die Ansicht. Gedruckt wird in der Farbe des eingelegten Filaments. */
export const COLORS = [
  { id: 'ton', name: 'Ton', hex: '#d6c4a6' },
  { id: 'weiss', name: 'Weiß', hex: '#ece7de' },
  { id: 'schwarz', name: 'Schwarz', hex: '#3a3633' },
  { id: 'terrakotta', name: 'Terrakotta', hex: '#b9603f' },
  { id: 'salbei', name: 'Salbei', hex: '#8fa58a' },
  { id: 'blau', name: 'Blau', hex: '#5f86a8' },
  { id: 'grau', name: 'Grau', hex: '#8c8a86' },
  { id: 'silber', name: 'Silber', hex: '#bfc1c2' },
  { id: 'rot', name: 'Rot', hex: '#b3261e' },
  { id: 'orange', name: 'Orange', hex: '#e0741c' },
  { id: 'gelb', name: 'Gelb', hex: '#e6bb1f' },
  { id: 'gruen', name: 'Grün', hex: '#3f7a3a' },
] as const;
