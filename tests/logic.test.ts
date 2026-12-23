import { describe, expect, it } from "vitest";
import { altitudeToY, haversineKm, project, unproject, AIRPORTS } from "@/lib/geo";
import { POLAND_OUTLINE } from "@/lib/geo-data";
import {
  aircraftModelLength,
  countFeed,
  declutterLabels,
  flightPhase,
  liveryFor,
  matchesFilter,
  pickSource,
  searchAircraft,
} from "@/lib/aircraft-logic";
import type { Aircraft } from "@/lib/types";

function ac(partial: Partial<Aircraft>): Aircraft {
  return {
    hex: "abc123",
    callsign: "LOT123",
    registration: "SP-LRA",
    typeCode: "B789",
    lat: 52.2,
    lon: 21.0,
    altFt: 35000,
    onGround: false,
    groundSpeedKt: 450,
    trackDeg: 90,
    verticalRateFpm: 0,
    squawk: "1000",
    category: "A5",
    military: false,
    seenPosSec: 1,
    ...partial,
  };
}

describe("projekcja geograficzna", () => {
  it("środek Polski projektuje się na początek układu", () => {
    const p = project(52.0, 19.4);
    expect(Math.abs(p.x)).toBeLessThan(0.001);
    expect(Math.abs(p.z)).toBeLessThan(0.001);
  });

  it("Warszawa jest na wschód i lekko na północ od środka", () => {
    const waw = project(52.2297, 21.0122);
    expect(waw.x).toBeGreaterThan(100);
    expect(waw.z).toBeLessThan(0);
  });

  it("zachowuje proporcje kraju: szerokość ≈ wysokość w km", () => {
    const lons = POLAND_OUTLINE.map((p) => p[0]);
    const lats = POLAND_OUTLINE.map((p) => p[1]);
    const widthKm = project(52, Math.max(...lons)).x - project(52, Math.min(...lons)).x;
    const heightKm = project(Math.min(...lats), 19.4).z - project(Math.max(...lats), 19.4).z;
    // Prawdziwa Polska: ok. 689 × 649 km.
    expect(widthKm).toBeGreaterThan(640);
    expect(widthKm).toBeLessThan(730);
    expect(heightKm).toBeGreaterThan(610);
    expect(heightKm).toBeLessThan(690);
  });

  it("unproject odwraca project", () => {
    const p = project(50.0777, 19.7848);
    const back = unproject(p.x, p.z);
    expect(back.lat).toBeCloseTo(50.0777, 4);
    expect(back.lon).toBeCloseTo(19.7848, 4);
  });

  it("odległość Kraków–Warszawa to ok. 252 km", () => {
    const d = haversineKm(50.0647, 19.945, 52.2297, 21.0122);
    expect(d).toBeGreaterThan(240);
    expect(d).toBeLessThan(265);
  });

  it("wysokość sceny rośnie z wysokością lotu, ziemia = minimum", () => {
    expect(altitudeToY(0, true)).toBeLessThan(altitudeToY(5000, false));
    expect(altitudeToY(5000, false)).toBeLessThan(altitudeToY(40000, false));
    expect(altitudeToY(null, false)).toBe(altitudeToY(0, true));
  });

  it("lotniska szczegółowe mają prawdziwe kierunki pasów", () => {
    const epkk = AIRPORTS.find((a) => a.icao === "EPKK")!;
    expect(epkk.runways[0].designators).toBe("07/25");
    const epwa = AIRPORTS.find((a) => a.icao === "EPWA")!;
    expect(epwa.runways.map((r) => r.designators)).toEqual(["11/29", "15/33"]);
    expect(AIRPORTS.filter((a) => a.detailed).map((a) => a.icao)).toEqual(["EPKK", "EPWA", "EPGD"]);
  });
});

describe("filtry i liczniki", () => {
  const feed = [
    ac({ hex: "1", callsign: "LOT1" }),
    ac({ hex: "2", callsign: "RYR2", typeCode: "B738" }),
    ac({ hex: "3", callsign: "PLF3", typeCode: "F16", military: true }),
    ac({ hex: "4", callsign: "WZZ4", altFt: 3000, verticalRateFpm: -900 }),
    ac({ hex: "5", callsign: "ENT5", altFt: 2500, verticalRateFpm: 1400 }),
    ac({ hex: "6", callsign: null, onGround: true, altFt: 0 }),
  ];

  it("liczniki pochodzą z tego samego zbioru", () => {
    const c = countFeed(feed, "all");
    expect(c.total).toBe(6);
    expect(c.airborne + c.onGround).toBe(c.total);
    expect(c.filtered).toBe(6);
    expect(countFeed(feed, "military").filtered).toBe(1);
    expect(countFeed(feed, "landing").filtered).toBe(1);
    expect(countFeed(feed, "takeoff").filtered).toBe(1);
  });

  it("faza lotu nie jest zgadywana bez danych", () => {
    expect(flightPhase(ac({ altFt: null }))).toBeNull();
    expect(flightPhase(ac({ verticalRateFpm: null }))).toBeNull();
    expect(flightPhase(ac({ onGround: true }))).toBe("ground");
  });

  it("malowania rozpoznawane po callsignie i typie", () => {
    expect(liveryFor(ac({ callsign: "LOT9" })).id).toBe("lot");
    expect(liveryFor(ac({ callsign: "RYR9" })).id).toBe("ryanair");
    expect(liveryFor(ac({ callsign: "WZZ9" })).id).toBe("wizz");
    expect(liveryFor(ac({ callsign: "DLH9" })).id).toBe("lufthansa");
    expect(liveryFor(ac({ callsign: "KLM9" })).id).toBe("klm");
    expect(liveryFor(ac({ callsign: "ENT9" })).id).toBe("enterair");
    expect(liveryFor(ac({ callsign: "PLF9", typeCode: "A400", military: true })).id).toBe("military");
  });

  it("wyszukiwarka znajduje po callsignie, rejestracji i typie", () => {
    expect(searchAircraft(feed, "lot1")).toHaveLength(1);
    expect(searchAircraft(feed, "f16")).toHaveLength(1);
    expect(searchAircraft(feed, "")).toHaveLength(6);
  });

  it("filtr głównych linii pomija wojskowe i nieznane", () => {
    expect(feed.filter((a) => matchesFilter(a, "airlines")).map((a) => a.hex)).toEqual(["1", "2", "4", "5"]);
  });
});

describe("źródło awaryjne", () => {
  it("pusta odpowiedź głównego źródła przełącza na awaryjne", () => {
    const chosen = pickSource(
      { ok: true, source: "adsb.fi", aircraft: [] },
      { ok: true, source: "adsb.lol", aircraft: [ac({})] },
    );
    expect(chosen.ok && chosen.source).toBe("adsb.lol");
  });

  it("błąd głównego źródła przełącza na awaryjne", () => {
    const chosen = pickSource(
      { ok: false, source: "adsb.fi", error: "HTTP 429" },
      { ok: true, source: "adsb.lol", aircraft: [ac({})] },
    );
    expect(chosen.ok && chosen.source).toBe("adsb.lol");
  });

  it("poprawne główne źródło wygrywa", () => {
    const chosen = pickSource(
      { ok: true, source: "adsb.fi", aircraft: [ac({})] },
      { ok: true, source: "adsb.lol", aircraft: [ac({}), ac({ hex: "x" })] },
    );
    expect(chosen.ok && chosen.source).toBe("adsb.fi");
  });
});

describe("skalowanie modeli i etykiety", () => {
  it("model maleje po przybliżeniu i przy bliskim sąsiedzie", () => {
    const far = aircraftModelLength(900, 200);
    const near = aircraftModelLength(120, 200);
    const crowded = aircraftModelLength(120, 2);
    expect(near).toBeLessThan(far);
    expect(crowded).toBeLessThan(near);
    expect(crowded).toBeGreaterThanOrEqual(0.9);
  });

  it("declutter odrzuca kolizje i etykiety poza bezpiecznym obszarem", () => {
    const chosen = declutterLabels(
      [
        { id: "a", x: 100, y: 300, width: 68, height: 30, priority: 10 },
        { id: "b", x: 110, y: 305, width: 68, height: 30, priority: 5 },
        { id: "c", x: 300, y: 300, width: 68, height: 30, priority: 1 },
        { id: "top", x: 100, y: 40, width: 68, height: 30, priority: 99 },
        { id: "edge", x: 370, y: 300, width: 68, height: 30, priority: 98 },
      ],
      { width: 390, height: 844, topInset: 168, bottomInset: 150 },
      10,
    );
    expect([...chosen].sort()).toEqual(["a", "c"]);
  });

  it("declutter respektuje limit etykiet wg priorytetu", () => {
    const candidates = Array.from({ length: 20 }, (_, i) => ({
      id: `l${i}`,
      x: 10 + (i % 4) * 90,
      y: 200 + Math.floor(i / 4) * 60,
      width: 68,
      height: 30,
      priority: i,
    }));
    const chosen = declutterLabels(candidates, { width: 390, height: 844, topInset: 168, bottomInset: 150 }, 5);
    expect(chosen.size).toBe(5);
    expect(chosen.has("l19")).toBe(true);
  });
});

import { isInPoland } from "@/lib/geo";
describe("granice Polski", () => {
  it("Warszawa i Balice w środku, Praga i Berlin poza", () => {
    expect(isInPoland(52.23, 21.01)).toBe(true);
    expect(isInPoland(50.078, 19.785)).toBe(true);
    expect(isInPoland(50.1, 14.25)).toBe(false); // Praga
    expect(isInPoland(52.52, 13.4)).toBe(false); // Berlin
    expect(isInPoland(54.35, 18.65)).toBe(true); // Gdańsk
  });
});
