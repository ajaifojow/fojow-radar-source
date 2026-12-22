import { describe, expect, it } from "vitest";
import { editorialScore, selectBrief, selectDay, validateDraft } from "../src/editorial";

const source = "Heineken built a WhatsApp bot. Forward a voice note longer than three minutes and it replies with a voucher for a free beer. Spending 150 hours a year on voice notes. LePub Milan.";
const good = {
  i: 0, skip: false, title_fr: "Heineken échange tes vocaux interminables contre une bière",
  brand: "Heineken", country: "Brésil", region: "Amérique latine", category: "social", platforms: ["WhatsApp", "Inventée"],
  sector: "Boissons", mechanic_type: "Hack de plateforme",
  summary_fr: "On passe près de 150 heures par an sur les messages vocaux. Heineken a créé un bot WhatsApp : on lui transfère un vocal de plus de trois minutes, il répond avec un bon pour une bière gratuite et propose de retrouver l'ami en question dans un bar proche. Une idée simple, ancrée dans un usage universel.",
  mechanic_fr: "Un irritant devient un déclencheur de rencontre.", why_fr: "Idée simple et transposable.",
  results_fr: "Les ventes ont progressé de 12 %", agency: "LePub Milan",
  scores: { originality: 5, mechanic: 5, relevance: 4, inspiration: 5, source_quality: 3 },
};

describe("validation des fiches", () => {
  it("garde une fiche correcte, retire les plateformes hors liste et les résultats non sourcés", () => {
    const d = validateDraft(good, source)!;
    expect(d.platforms).toEqual(["WhatsApp"]);
    expect(d.results_fr).toBeNull();
    expect(d.region).toBe("Amérique latine");
  });
  it("rejette une fiche marquée skip ou incomplète", () => {
    expect(validateDraft({ i: 0, skip: true }, source)).toBeNull();
    expect(validateDraft({ ...good, brand: "" }, source)).toBeNull();
  });
  it("rejette une fiche dont le résumé repose sur des chiffres inventés", () => {
    expect(validateDraft({ ...good, summary_fr: "Campagne vue 48 millions de fois. Ventes en hausse de 30 %. Record battu en 2 jours." }, source)).toBeNull();
  });
  it("calcule un score sur 5", () => {
    const s = editorialScore(validateDraft(good, source)!, 1.2);
    expect(s).toBeGreaterThan(4);
    expect(s).toBeLessThanOrEqual(5);
  });
});

describe("sélection éditoriale", () => {
  const mk = (id: string, brand: string, region: string, category: "influence" | "social", score: number) => ({ id, brand, region, category, score });
  const pool = [
    mk("a", "A", "France", "social", 4.9), mk("b", "A", "Europe", "social", 4.8), mk("c", "C", "France", "social", 4.7),
    mk("d", "D", "France", "social", 4.6), mk("e", "E", "Japon", "influence", 3.5), mk("f", "F", "Inde", "social", 4.0),
    mk("g", "G", "Afrique", "social", 3.9), mk("h", "H", "Océanie", "influence", 3.0),
  ];
  it("brief : 5 idées, une par marque, deux par région au plus, les deux catégories", () => {
    const b = selectBrief(pool, 5);
    expect(b).toHaveLength(5);
    expect(new Set(b.map(x => x.brand)).size).toBe(5);
    expect(b.filter(x => x.region === "France").length).toBeLessThanOrEqual(2);
    expect(b.some(x => x.category === "influence")).toBe(true);
    expect(b.filter(x => x.category === "social").length).toBeLessThanOrEqual(3);
  });
  it("radar du jour : jamais de remplissage sous le seuil", () => {
    const d = selectDay(pool, 3.8, 25);
    expect(d.every(x => x.score >= 3.8)).toBe(true);
    expect(d.map(x => x.id)).not.toContain("e");
  });
});
