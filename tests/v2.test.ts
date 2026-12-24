import { describe, expect, it } from "vitest";
import { project, unproject, AIRPORTS } from "../src/lib/geo";
import {
  LAYER_ATTRIBUTION,
  WORLD_BBOX,
  demHeightAt,
  lonLatToTile,
  terrainY,
  tileXToLon,
  tileYToLat,
  type DemGrid,
} from "../src/lib/tiles";
import { sunDirection, sunPosition } from "../src/lib/sun";
import {
  ReplayBuffer,
  altitudeProfile,
  decodeMetarPl,
  detectAlerts,
  flightStats,
  isRareType,
  nearestAirport,
  runwayInUse,
  type Metar,
} from "../src/lib/mechanics";
import type { Aircraft } from "../src/lib/types";

function plane(partial: Partial<Aircraft>): Aircraft {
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
    squawk: "2000",
    category: "A5",
    military: false,
    seenPosSec: 0,
    ...partial,
  };
}

describe("projekcja", () => {
  it("project/unproject są odwracalne", () => {
    const p = project(50.0777, 19.7848);
    const back = unproject(p.x, p.z);
    expect(back.lat).toBeCloseTo(50.0777, 6);
    expect(back.lon).toBeCloseTo(19.7848, 6);
  });
  it("Warszawa jest na wschód i północ od Krakowa", () => {
    const krk = project(50.0647, 19.945);
    const waw = project(52.2297, 21.0122);
    expect(waw.x).toBeGreaterThan(krk.x);
    expect(waw.z).toBeLessThan(krk.z);
  });
});

describe("kafelki i DEM", () => {
  it("lonLatToTile trafia w kafelek zawierający punkt", () => {
    const { x, y } = lonLatToTile(21.0122, 52.2297, 8);
    expect(tileXToLon(x, 8)).toBeLessThanOrEqual(21.0122 + 1e-9);
    expect(tileXToLon(x + 1, 8)).toBeGreaterThan(21.0122);
    expect(tileYToLat(y, 8)).toBeGreaterThanOrEqual(52.2297);
    expect(tileYToLat(y + 1, 8)).toBeLessThan(52.2297);
  });
  it("bbox świata obejmuje całą Polskę", () => {
    expect(WORLD_BBOX.minLon).toBeLessThan(14.12);
    expect(WORLD_BBOX.maxLon).toBeGreaterThan(24.15);
    expect(WORLD_BBOX.minLat).toBeLessThan(49.0);
    expect(WORLD_BBOX.maxLat).toBeGreaterThan(54.84);
  });
  it("demHeightAt interpoluje i ogranicza do siatki", () => {
    const dem: DemGrid = {
      bbox: { minLon: 19, maxLon: 20, minLat: 50, maxLat: 51 },
      cols: 2,
      rows: 2,
      heights: new Float32Array([0, 100, 200, 300]),
      coverage: 1,
    };
    expect(demHeightAt(dem, 50.5, 19.5)).toBeCloseTo(150, 0);
    expect(demHeightAt(dem, 60, 30)).toBeGreaterThanOrEqual(0);
    expect(demHeightAt(null, 52, 19)).toBe(0);
  });
  it("terrainY rośnie z wysokością i ma dolne ograniczenie dla morza", () => {
    expect(terrainY(2500)).toBeGreaterThan(terrainY(500));
    expect(terrainY(-40)).toBeGreaterThanOrEqual(-0.35);
  });
  it("każda warstwa ma atrybucję", () => {
    for (const layer of ["satellite", "terrain", "map", "night"] as const) {
      expect(LAYER_ATTRIBUTION[layer].length).toBeGreaterThan(10);
    }
    expect(LAYER_ATTRIBUTION.satellite).toContain("Esri");
  });
});

describe("słońce", () => {
  it("w południe latem słońce jest wysoko, o północy zimą pod horyzontem", () => {
    const noon = sunPosition(new Date("2026-06-21T10:00:00Z"), 52.0, 19.4);
    const midnight = sunPosition(new Date("2026-12-21T23:00:00Z"), 52.0, 19.4);
    expect(noon.elevationDeg).toBeGreaterThan(45);
    expect(noon.phase).toBe("day");
    expect(midnight.elevationDeg).toBeLessThan(-10);
    expect(midnight.phase).toBe("night");
  });
  it("rano słońce jest na wschodzie, wieczorem na zachodzie", () => {
    const morning = sunPosition(new Date("2026-06-21T04:00:00Z"), 52.0, 19.4);
    const evening = sunPosition(new Date("2026-06-21T17:00:00Z"), 52.0, 19.4);
    expect(sunDirection(morning, 100).x).toBeGreaterThan(0);
    expect(sunDirection(evening, 100).x).toBeLessThan(0);
  });
});

describe("replay", () => {
  it("interpoluje pozycję między odczytami i przycina do 30 minut", () => {
    const buf = new ReplayBuffer();
    buf.push(0, [plane({ lat: 52, lon: 20 })]);
    buf.push(10000, [plane({ lat: 52.1, lon: 20.2 })]);
    const mid = buf.atTime(5000);
    expect(mid[0].lat).toBeCloseTo(52.05, 5);
    expect(mid[0].lon).toBeCloseTo(20.1, 5);
    buf.push(31 * 60 * 1000, [plane({})]);
    expect(buf.earliest).toBe(10000);
    expect(buf.latest).toBe(31 * 60 * 1000);
  });
  it("statystyki i profil liczą się z bufora", () => {
    const buf = new ReplayBuffer();
    buf.push(0, [plane({ lat: 52, lon: 20, altFt: 10000 })]);
    buf.push(60000, [plane({ lat: 52.1, lon: 20.2, altFt: 20000 })]);
    const stats = flightStats(buf.all(), "abc123");
    expect(stats?.samples).toBe(2);
    expect(stats?.maxAltFt).toBe(20000);
    expect(stats!.distanceKm).toBeGreaterThan(10);
    expect(altitudeProfile(buf.all(), "abc123")).toHaveLength(2);
  });
});

describe("alerty", () => {
  it("wykrywa wojskowy, squawk alarmowy i rzadki typ tylko raz", () => {
    const prev = [plane({})];
    const next = [
      plane({}),
      plane({ hex: "mil1", callsign: "PLF101", typeCode: "C295", military: true }),
      plane({ hex: "sq1", callsign: "RYR1", squawk: "7700" }),
      plane({ hex: "rare1", callsign: "UAE1", typeCode: "A388" }),
    ];
    const alerts = detectAlerts(prev, next, 1000);
    expect(alerts.map((a) => a.kind).sort()).toEqual(["military", "rare", "squawk"]);
    expect(detectAlerts(next, next, 2000)).toHaveLength(0);
    expect(isRareType("A388")).toBe(true);
    expect(isRareType("B738")).toBe(false);
  });
});

describe("METAR i pas w użyciu", () => {
  const metar: Metar = {
    icao: "EPKK",
    raw: "EPKK 241200Z 26008KT 9999 SCT040 03/01 Q1020",
    obsTime: 0,
    tempC: 3,
    dewC: 1,
    windDirDeg: 260,
    windKt: 8,
    gustKt: null,
    visibilityM: 10000,
    qnhHpa: 1020,
    clouds: [{ cover: "SCT", baseFt: 4000 }],
    flightCategory: "VFR",
    wx: null,
  };
  it("dekoduje po polsku", () => {
    const lines = decodeMetarPl(metar).join(" ");
    expect(lines).toContain("Wiatr z zachodu");
    expect(lines).toContain("QNH 1020");
  });
  it("przy wietrze z zachodu Balice używają pasa 25, przy wschodnim 07", () => {
    const epkk = AIRPORTS.find((a) => a.icao === "EPKK")!;
    expect(runwayInUse(epkk, 260)).toBe("25");
    expect(runwayInUse(epkk, 80)).toBe("07");
    expect(runwayInUse(epkk, null)).toBeNull();
  });
  it("najbliższe lotnisko i ETA", () => {
    const near = nearestAirport(plane({ lat: 52.3, lon: 21.1, groundSpeedKt: 240 }));
    expect(near.airport.icao).toBe("EPWA");
    expect(near.etaMin).not.toBeNull();
  });
});
