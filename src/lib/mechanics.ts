import { AIRPORTS, haversineKm, type AirportInfo } from "./geo";
import { isMilitaryType } from "./aircraft-logic";
import type { Aircraft } from "./types";

/* ------------------------------------------------------------------ */
/* Oś czasu / replay                                                   */
/* ------------------------------------------------------------------ */

export interface Snapshot {
  at: number;
  aircraft: Aircraft[];
}

/** Bufor odczytów do replayu ostatnich 30 minut (zapis w przeglądarce). */
export class ReplayBuffer {
  private snapshots: Snapshot[] = [];
  constructor(private readonly maxAgeMs = 30 * 60 * 1000) {}

  push(at: number, aircraft: Aircraft[]): void {
    if (this.snapshots.length && at <= this.snapshots[this.snapshots.length - 1].at) return;
    this.snapshots.push({ at, aircraft });
    const cutoff = at - this.maxAgeMs;
    while (this.snapshots.length > 2 && this.snapshots[0].at < cutoff) this.snapshots.shift();
  }

  get length(): number {
    return this.snapshots.length;
  }
  get earliest(): number | null {
    return this.snapshots[0]?.at ?? null;
  }
  get latest(): number | null {
    return this.snapshots[this.snapshots.length - 1]?.at ?? null;
  }
  all(): Snapshot[] {
    return this.snapshots;
  }

  /** Samoloty w chwili `at` — interpolacja pozycji między odczytami. */
  atTime(at: number): Aircraft[] {
    if (!this.snapshots.length) return [];
    if (at <= this.snapshots[0].at) return this.snapshots[0].aircraft;
    const last = this.snapshots[this.snapshots.length - 1];
    if (at >= last.at) return last.aircraft;
    let lo = 0;
    let hi = this.snapshots.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (this.snapshots[mid].at <= at) lo = mid;
      else hi = mid;
    }
    const a = this.snapshots[lo];
    const b = this.snapshots[hi];
    const k = (at - a.at) / Math.max(1, b.at - a.at);
    const bByHex = new Map(b.aircraft.map((x) => [x.hex, x]));
    return a.aircraft.map((x) => {
      const y = bByHex.get(x.hex);
      if (!y) return x;
      const lerp = (u: number | null, v: number | null) =>
        u === null || v === null ? (v ?? u) : u + (v - u) * k;
      return {
        ...x,
        lat: x.lat + (y.lat - x.lat) * k,
        lon: x.lon + (y.lon - x.lon) * k,
        altFt: lerp(x.altFt, y.altFt),
        groundSpeedKt: lerp(x.groundSpeedKt, y.groundSpeedKt),
        verticalRateFpm: lerp(x.verticalRateFpm, y.verticalRateFpm),
        onGround: k < 0.5 ? x.onGround : y.onGround,
      };
    });
  }
}

/* ------------------------------------------------------------------ */
/* Alerty                                                              */
/* ------------------------------------------------------------------ */

export interface FlightAlert {
  id: string;
  at: number;
  kind: "military" | "squawk" | "rare";
  hex: string;
  text: string;
}

const RARE_TYPES = new Set([
  "A388", "B748", "B744", "AN12", "AN26", "IL76", "C17", "A400", "E3TF",
  "RQ4", "MQ9", "P8", "K35R", "KC46", "B703", "GLF6", "A124", "L101",
]);

export function isRareType(typeCode: string | null): boolean {
  return !!typeCode && RARE_TYPES.has(typeCode.toUpperCase());
}

const SQUAWK_TEXT: Record<string, string> = {
  "7500": "kod 7500 — porwanie samolotu",
  "7600": "kod 7600 — utrata łączności radiowej",
  "7700": "kod 7700 — sytuacja awaryjna",
};

/**
 * Nowe alerty względem poprzedniego odczytu: samolot wojskowy, kod
 * alarmowy albo rzadki typ, który dopiero pojawił się na radarze.
 */
export function detectAlerts(prev: Aircraft[], next: Aircraft[], at: number): FlightAlert[] {
  const prevHex = new Set(prev.map((a) => a.hex));
  const prevSquawk = new Map(prev.map((a) => [a.hex, a.squawk]));
  const alerts: FlightAlert[] = [];
  for (const a of next) {
    const label = a.callsign ?? a.registration ?? a.hex.toUpperCase();
    if (a.squawk && SQUAWK_TEXT[a.squawk] && prevSquawk.get(a.hex) !== a.squawk) {
      alerts.push({
        id: `${a.hex}-sq-${at}`,
        at,
        kind: "squawk",
        hex: a.hex,
        text: `🚨 ${label}: ${SQUAWK_TEXT[a.squawk]}`,
      });
      continue;
    }
    if (prevHex.has(a.hex)) continue;
    if (a.military || isMilitaryType(a.typeCode)) {
      alerts.push({
        id: `${a.hex}-mil-${at}`,
        at,
        kind: "military",
        hex: a.hex,
        text: `🪖 Wojskowy ${label}${a.typeCode ? ` (${a.typeCode})` : ""} pojawił się nad Polską`,
      });
    } else if (isRareType(a.typeCode)) {
      alerts.push({
        id: `${a.hex}-rare-${at}`,
        at,
        kind: "rare",
        hex: a.hex,
        text: `⭐ Rzadki gość: ${label} (${a.typeCode}) nad Polską`,
      });
    }
  }
  return alerts;
}

/* ------------------------------------------------------------------ */
/* METAR                                                               */
/* ------------------------------------------------------------------ */

export interface Metar {
  icao: string;
  raw: string;
  obsTime: number;
  tempC: number | null;
  dewC: number | null;
  windDirDeg: number | null;
  windKt: number | null;
  gustKt: number | null;
  visibilityM: number | null;
  qnhHpa: number | null;
  clouds: { cover: string; baseFt: number | null }[];
  flightCategory: string | null;
  wx: string | null;
}

const COVER_PL: Record<string, string> = {
  SKC: "bezchmurnie",
  CLR: "bezchmurnie",
  FEW: "niewielkie zachmurzenie",
  SCT: "rozproszone chmury",
  BKN: "znaczne zachmurzenie",
  OVC: "pełne zachmurzenie",
  VV: "niebo zasłonięte",
};

const WX_PL: Record<string, string> = {
  RA: "deszcz",
  SN: "śnieg",
  FG: "mgła",
  BR: "zamglenie",
  MIFG: "mgła przyziemna",
  TS: "burza",
  DZ: "mżawka",
  HZ: "zmętnienie",
  FU: "dym",
  GR: "grad",
  SH: "przelotne opady",
  FZ: "marznące",
};

export function decodeMetarPl(m: Metar): string[] {
  const lines: string[] = [];
  if (m.windDirDeg !== null && m.windKt !== null) {
    const dirs = ["z północy", "z północnego wschodu", "ze wschodu", "z południowego wschodu", "z południa", "z południowego zachodu", "z zachodu", "z północnego zachodu"];
    const dirName = dirs[Math.round(m.windDirDeg / 45) % 8];
    lines.push(
      `Wiatr ${dirName} (${m.windDirDeg}°) ${m.windKt} kt${m.gustKt ? `, porywy ${m.gustKt} kt` : ""}`,
    );
  } else if (m.windKt === 0) {
    lines.push("Cisza (bez wiatru)");
  }
  if (m.visibilityM !== null) {
    lines.push(
      m.visibilityM >= 9999
        ? "Widzialność 10 km lub więcej"
        : `Widzialność ${(m.visibilityM / 1000).toFixed(m.visibilityM < 1000 ? 1 : 0)} km`,
    );
  }
  for (const c of m.clouds.slice(0, 3)) {
    const name = COVER_PL[c.cover] ?? c.cover;
    lines.push(c.baseFt ? `${name} od ${c.baseFt} ft` : name);
  }
  if (m.wx) {
    const parts = m.wx.split(/\s+/).map((w) => WX_PL[w.replace(/^[+-]/, "")] ?? w);
    lines.push(`Zjawiska: ${parts.join(", ")}`);
  }
  if (m.tempC !== null) lines.push(`Temperatura ${m.tempC}°C${m.dewC !== null ? `, punkt rosy ${m.dewC}°C` : ""}`);
  if (m.qnhHpa !== null) lines.push(`QNH ${m.qnhHpa} hPa`);
  if (m.flightCategory) lines.push(`Kategoria lotu: ${m.flightCategory}`);
  return lines;
}

/**
 * Pas w użyciu wnioskowany z wiatru: koniec pasa z największą składową
 * czołową wiatru. To wnioskowanie, nie oficjalna informacja ATIS.
 */
export function runwayInUse(airport: AirportInfo, windDirDeg: number | null): string | null {
  if (windDirDeg === null) return null;
  let best: { designator: string; headwind: number } | null = null;
  for (const rw of airport.runways) {
    const [a, b] = rw.designators.split("/");
    for (const [designator, heading] of [
      [a, rw.headingDeg],
      [b, (rw.headingDeg + 180) % 360],
    ] as [string, number][]) {
      const diff = ((windDirDeg - heading + 540) % 360) - 180;
      const headwind = Math.cos((diff * Math.PI) / 180);
      if (!best || headwind > best.headwind) best = { designator, headwind };
    }
  }
  return best?.designator ?? null;
}

/* ------------------------------------------------------------------ */
/* Wybrany lot: statystyki, najbliższe lotnisko, ETA                   */
/* ------------------------------------------------------------------ */

export interface FlightStats {
  samples: number;
  distanceKm: number;
  maxAltFt: number | null;
  maxSpeedKt: number | null;
  firstSeenAt: number;
  lastSeenAt: number;
}

export function flightStats(snapshots: Snapshot[], hex: string): FlightStats | null {
  const points: { at: number; a: Aircraft }[] = [];
  for (const s of snapshots) {
    const a = s.aircraft.find((x) => x.hex === hex);
    if (a) points.push({ at: s.at, a });
  }
  if (!points.length) return null;
  let distanceKm = 0;
  for (let i = 1; i < points.length; i++) {
    distanceKm += haversineKm(
      points[i - 1].a.lat,
      points[i - 1].a.lon,
      points[i].a.lat,
      points[i].a.lon,
    );
  }
  return {
    samples: points.length,
    distanceKm,
    maxAltFt: Math.max(...points.map((p) => p.a.altFt ?? 0)) || null,
    maxSpeedKt: Math.max(...points.map((p) => p.a.groundSpeedKt ?? 0)) || null,
    firstSeenAt: points[0].at,
    lastSeenAt: points[points.length - 1].at,
  };
}

export function nearestAirport(a: Aircraft): { airport: AirportInfo; distanceKm: number; etaMin: number | null } {
  let best: AirportInfo = AIRPORTS[0];
  let bestDist = Infinity;
  for (const ap of AIRPORTS) {
    const d = haversineKm(a.lat, a.lon, ap.lat, ap.lon);
    if (d < bestDist) {
      bestDist = d;
      best = ap;
    }
  }
  const speedKmH = a.groundSpeedKt ? a.groundSpeedKt * 1.852 : null;
  return {
    airport: best,
    distanceKm: bestDist,
    etaMin: speedKmH && speedKmH > 60 ? (bestDist / speedKmH) * 60 : null,
  };
}

/** Profil pionowy wybranego lotu z bufora replayu (czas → wysokość ft). */
export function altitudeProfile(snapshots: Snapshot[], hex: string): { at: number; altFt: number }[] {
  const out: { at: number; altFt: number }[] = [];
  for (const s of snapshots) {
    const a = s.aircraft.find((x) => x.hex === hex);
    if (a && a.altFt !== null) out.push({ at: s.at, altFt: a.altFt });
  }
  return out;
}
