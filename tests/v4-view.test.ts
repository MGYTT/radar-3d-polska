import { describe, expect, it } from "vitest";
import {
  cameraNearFar,
  detailSpecForDistance,
  fogDensityForDistance,
  fogFactor,
  quantizeDetailTarget,
} from "../src/lib/view-quality";
import { terrainY } from "../src/lib/tiles";

describe("mgła proporcjonalna do kadru (naprawa efektu „pod wodą”)", () => {
  it("widok całej Polski nie jest zalany mgłą", () => {
    const density = fogDensityForDistance(2300);
    // v3: stałe 0,00042 dawało ponad 60% niebieskiej mgły na starcie.
    expect(fogFactor(0.00042, 2300)).toBeGreaterThan(0.55);
    expect(fogFactor(density, 2300)).toBeLessThan(0.22);
  });

  it("przy lotnisku mgła działa tylko na dalekim tle", () => {
    const density = fogDensityForDistance(30);
    expect(fogFactor(density, 30)).toBeLessThan(0.25);
    expect(fogFactor(density, 300)).toBeGreaterThan(0.6);
  });
});

describe("płaszczyzny obcinania kamery", () => {
  it("stosunek far/near ograniczony na każdym kadrze (brak z-fightingu wody)", () => {
    for (const dist of [5, 27, 120, 600, 2300]) {
      const { near, far } = cameraNearFar(dist);
      expect(near).toBeGreaterThan(0);
      expect(far / near).toBeLessThan(9000);
      expect(far).toBeGreaterThan(dist);
    }
  });
});

describe("LOD łatki szczegółów mapy", () => {
  it("lotnisko dostaje ostry zoom 13, Polska bazę bez łatki", () => {
    expect(detailSpecForDistance(27)).toEqual({ sizeKm: 22, zoom: 13 });
    expect(detailSpecForDistance(120)?.zoom).toBe(12);
    expect(detailSpecForDistance(300)?.zoom).toBe(11);
    expect(detailSpecForDistance(2300)).toBeNull();
  });

  it("kwantyzacja celu ogranicza przeładowywanie kafelków", () => {
    const a = quantizeDetailTarget(50.0777, 19.7848, 22);
    const b = quantizeDetailTarget(50.081, 19.79, 22);
    expect(a).toEqual(b);
  });
});

describe("poziom wody względem terenu", () => {
  it("dno Bałtyku pod taflą (-0,28), ląd przybrzeżny nad nią", () => {
    expect(terrainY(-60)).toBeLessThan(-0.28);
    expect(terrainY(2)).toBeGreaterThan(-0.28);
    expect(terrainY(61)).toBeGreaterThan(0.3); // Poznań
  });
});
