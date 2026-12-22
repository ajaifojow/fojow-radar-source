import { describe, expect, it } from "vitest";
import { canonicalUrl, houseStyle, jaccard, pickSocialUrl, prefilterScore, stripUnverifiedSentences, titleSig, unverifiedNumbers } from "../src/text";

describe("déduplication", () => {
  it("canonicalise les URL (tracking, ancre, slash final, amp)", () => {
    expect(canonicalUrl("https://WWW.Example.com/a/b/?utm_source=x&id=3#top")).toBe("https://www.example.com/a/b?id=3");
    expect(canonicalUrl("https://example.com/story/amp/")).toBe("https://example.com/story");
    expect(canonicalUrl("https://example.com/x?fbclid=123")).toBe("https://example.com/x");
  });
  it("repère un même sujet repris avec un titre proche", () => {
    const a = titleSig("Heineken turns long voice notes into free beers on WhatsApp");
    const b = titleSig("Heineken turns long WhatsApp voice notes into free beers");
    const c = titleSig("Nielsen splits into four business units");
    expect(jaccard(a, b)).toBeGreaterThanOrEqual(0.6);
    expect(jaccard(a, c)).toBeLessThan(0.2);
  });
});

describe("préfiltre gratuit", () => {
  it("garde une campagne créateurs", () => {
    expect(prefilterScore("KitKat launches TikTok creator campaign", "")).toBeGreaterThanOrEqual(2);
    expect(prefilterScore("Bexley s'associe à des créateurs de contenu pour Movember", "")).toBeGreaterThanOrEqual(2);
    expect(prefilterScore("Grido lanza campaña para el Mundial", "")).toBeGreaterThanOrEqual(2);
  });
  it("écarte nominations, résultats financiers et nécrologies", () => {
    expect(prefilterScore("Acme appoints new CMO", "")).toBeLessThan(2);
    expect(prefilterScore("Ogilvy wins the Bunnings account", "")).toBeLessThan(2);
    expect(prefilterScore("Actress dies: cause of death and net worth", "")).toBeLessThan(2);
  });
});

describe("garde-fous anti-invention", () => {
  const source = "The campaign drew 125.2 million views, 27 million of them organic, across 5 episodes.";
  it("accepte les chiffres présents dans la source, même reformatés", () => {
    expect(unverifiedNumbers("125,2 millions de vues dont 27 millions organiques sur 5 épisodes", source)).toEqual([]);
  });
  it("signale un chiffre inventé", () => {
    expect(unverifiedNumbers("Les ventes ont progressé de 40 %", source)).toEqual(["40"]);
  });
  it("retire uniquement la phrase fautive", () => {
    const out = stripUnverifiedSentences("La série cumule 125,2 millions de vues. Les ventes ont bondi de 40 %. L'idée est simple.", source);
    expect(out).toBe("La série cumule 125,2 millions de vues. L'idée est simple.");
  });
  it("supprime les tirets cadratins", () => {
    expect(houseStyle("Une idée — simple — et forte")).toBe("Une idée, simple, et forte");
  });
  it("ne prend un lien social que s'il pointe vers un contenu", () => {
    expect(pickSocialUrl(["https://www.tiktok.com/", "https://twitter.com/intent/tweet?x", "https://www.tiktok.com/@brand/video/123"]))
      .toBe("https://www.tiktok.com/@brand/video/123");
    expect(pickSocialUrl(["https://example.com/a"])).toBeNull();
  });
});
