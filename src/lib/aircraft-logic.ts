import type { Aircraft, FilterId } from "./types";

export interface Livery {
  id: string;
  name: string;
  /** Kolor kadłuba. */
  body: string;
  /** Kolor ogona / akcentu. */
  tail: string;
  /** Kolor pasa okien / napisu. */
  accent: string;
  belly: string;
}

export const LIVERIES: Record<string, Livery> = {
  lot: { id: "lot", name: "LOT Polish Airlines", body: "#f4f6f8", tail: "#1b2a6b", accent: "#1b2a6b", belly: "#d7dde6" },
  ryanair: { id: "ryanair", name: "Ryanair", body: "#f7f9fc", tail: "#073590", accent: "#f1c933", belly: "#073590" },
  wizz: { id: "wizz", name: "Wizz Air", body: "#f6f2f8", tail: "#c6007e", accent: "#06038d", belly: "#06038d" },
  lufthansa: { id: "lufthansa", name: "Lufthansa", body: "#f4f6f8", tail: "#05164d", accent: "#05164d", belly: "#c9d2de" },
  klm: { id: "klm", name: "KLM", body: "#eaf3fb", tail: "#00a1de", accent: "#003145", belly: "#d6e6f2" },
  enterair: { id: "enterair", name: "Enter Air", body: "#f5f7fa", tail: "#0b3d91", accent: "#2f9e44", belly: "#d7dde6" },
  smartwings: { id: "smartwings", name: "Smartwings", body: "#f5f7fa", tail: "#d71920", accent: "#d71920", belly: "#d7dde6" },
  military: { id: "military", name: "Wojskowy", body: "#7c8577", tail: "#5c665a", accent: "#454f43", belly: "#6b7468" },
  cargo: { id: "cargo", name: "Cargo", body: "#eef0f2", tail: "#5b21b6", accent: "#f59e0b", belly: "#d8dce1" },
  generic: { id: "generic", name: "Inna linia", body: "#eef1f4", tail: "#334155", accent: "#0ea5e9", belly: "#cfd8e1" },
  small: { id: "small", name: "Mały samolot", body: "#f2f4f6", tail: "#b91c1c", accent: "#334155", belly: "#d8dee5" },
  heli: { id: "heli", name: "Śmigłowiec", body: "#e8edf1", tail: "#b45309", accent: "#334155", belly: "#ccd4dc" },
};

const CALLSIGN_LIVERY: [RegExp, string][] = [
  [/^LOT/, "lot"],
  [/^(RYR|RYS|RUK|MAL)/, "ryanair"],
  [/^(WZZ|WMT)/, "wizz"],
  [/^(DLH|CLH)/, "lufthansa"],
  [/^KLM/, "klm"],
  [/^ENT/, "enterair"],
  [/^TVS/, "smartwings"],
  [/^(FDX|UPS|BCS|BOX|DHL)/, "cargo"],
];

const MILITARY_TYPES = new Set([
  "F16", "F35", "EUFI", "TOR", "A400", "C17", "C130", "C30J", "C295", "CN35",
  "P8", "E3TF", "K35R", "KC46", "A332", "B703", "GLF5", "C560", "BE20",
  "H60", "S70", "MI8", "MI17", "W3", "SW4", "M28", "PZL1", "TS11", "M346",
  "FA50", "AT46", "C27J", "AN26", "AN12", "IL76", "SU22", "MIG29", "RQ4",
  "MQ9", "E550", "GLEX", "CL60", "H47", "AH64", "EC45", "AS65", "LYNX",
]);

const HELI_TYPES = new Set([
  "EC35", "EC45", "EC30", "EC20", "AS50", "AS65", "H135", "H145", "H160",
  "A139", "A169", "A189", "S76", "S92", "B06", "B407", "B429", "R44", "R66",
  "MI8", "MI17", "W3", "H60", "S70", "H47", "AH64",
]);

const SMALL_TYPES = new Set([
  "C172", "C152", "C182", "C206", "C208", "P28A", "P28R", "PA46", "SR22",
  "SR20", "DA40", "DA42", "DA62", "DV20", "P06T", "BE36", "BE58", "M20P",
  "AT43", "AT72", "AT76", "DH8D", "SF34", "E120", "JS32", "SW4", "M28",
]);

export function isMilitaryType(typeCode: string | null): boolean {
  return !!typeCode && MILITARY_TYPES.has(typeCode.toUpperCase());
}

export function isHelicopter(a: Pick<Aircraft, "typeCode" | "category">): boolean {
  if (a.category === "A7") return true;
  return !!a.typeCode && HELI_TYPES.has(a.typeCode.toUpperCase());
}

export function liveryFor(a: Aircraft): Livery {
  if (a.military || isMilitaryType(a.typeCode)) return LIVERIES.military;
  const cs = (a.callsign ?? "").toUpperCase();
  for (const [re, id] of CALLSIGN_LIVERY) if (re.test(cs)) return LIVERIES[id];
  if (isHelicopter(a)) return LIVERIES.heli;
  if (a.typeCode && SMALL_TYPES.has(a.typeCode.toUpperCase())) return LIVERIES.small;
  return LIVERIES.generic;
}

export function airlineName(a: Aircraft): string {
  return liveryFor(a).name;
}

/** Klasa wielkości modelu wg typu — wpływa na proporcje sylwetki. */
export function sizeClass(a: Aircraft): "wide" | "narrow" | "regional" | "small" | "heli" | "military-jet" | "military-transport" {
  const t = (a.typeCode ?? "").toUpperCase();
  if (isHelicopter(a)) return "heli";
  if (["F16", "F35", "EUFI", "TOR", "M346", "FA50", "TS11", "SU22", "MIG29"].includes(t)) return "military-jet";
  if (["A400", "C17", "C130", "C30J", "C295", "CN35", "C27J", "AN26", "IL76"].includes(t)) return "military-transport";
  if (/^(B77|B78|B74|A33|A34|A35|A38|MD11)/.test(t)) return "wide";
  if (SMALL_TYPES.has(t) || a.category === "A1" || a.category === "A2") return "small";
  if (/^(E17|E19|E29|CRJ|AT7|DH8)/.test(t)) return "regional";
  return "narrow";
}

/**
 * Faza lotu szacowana wyłącznie z danych ADS-B (wysokość + prędkość pionowa).
 * Zwraca null, gdy danych brakuje — UI nie zgaduje.
 */
export function flightPhase(a: Aircraft): "landing" | "takeoff" | "cruise" | "ground" | null {
  if (a.onGround) return "ground";
  if (a.altFt === null || a.verticalRateFpm === null) return null;
  if (a.altFt < 6000 && a.verticalRateFpm < -300) return "landing";
  if (a.altFt < 6000 && a.verticalRateFpm > 300) return "takeoff";
  return "cruise";
}

export function matchesFilter(a: Aircraft, filter: FilterId): boolean {
  switch (filter) {
    case "all":
      return true;
    case "military":
      return a.military || isMilitaryType(a.typeCode);
    case "landing":
      return flightPhase(a) === "landing";
    case "takeoff":
      return flightPhase(a) === "takeoff";
    case "airlines":
      return ["lot", "ryanair", "wizz", "lufthansa", "klm", "enterair", "smartwings"].includes(liveryFor(a).id);
  }
}

export interface FeedCounts {
  total: number;
  airborne: number;
  onGround: number;
  military: number;
  filtered: number;
}

/** Wszystkie liczniki liczone z tego samego zbioru — nie mogą się rozjechać. */
export function countFeed(all: Aircraft[], filter: FilterId): FeedCounts {
  return {
    total: all.length,
    airborne: all.filter((a) => !a.onGround).length,
    onGround: all.filter((a) => a.onGround).length,
    military: all.filter((a) => matchesFilter(a, "military")).length,
    filtered: all.filter((a) => matchesFilter(a, filter)).length,
  };
}

export function searchAircraft(all: Aircraft[], query: string): Aircraft[] {
  const q = query.trim().toLowerCase();
  if (!q) return all;
  return all.filter((a) =>
    [a.callsign, a.registration, a.typeCode, a.hex, airlineName(a)]
      .filter(Boolean)
      .some((v) => v!.toLowerCase().includes(q)),
  );
}

/**
 * Długość modelu samolotu w jednostkach sceny (km) zależna od odległości kamery
 * i odległości do najbliższego sąsiada — po przybliżeniu samoloty nie zlewają się
 * w jedną bryłę, a z daleka pozostają czytelne.
 */
export function aircraftModelLength(cameraDistKm: number, nearestNeighbourKm: number): number {
  const byZoom = Math.min(10.5, Math.max(1.2, cameraDistKm * 0.015));
  const byNeighbour = Math.max(0.9, nearestNeighbourKm * 0.55);
  return Math.min(byZoom, byNeighbour);
}

export interface LabelCandidate {
  id: string;
  x: number;
  y: number;
  /** Wyższy priorytet wygrywa kolizję. */
  priority: number;
  width: number;
  height: number;
}

/**
 * Wybór etykiet bez kolizji: sortowanie wg priorytetu, odrzucanie nachodzących
 * oraz wychodzących poza bezpieczny obszar ekranu (pasek góry / bottom sheet).
 */
export function declutterLabels(
  candidates: LabelCandidate[],
  viewport: { width: number; height: number; topInset: number; bottomInset: number },
  maxLabels: number,
): Set<string> {
  const sorted = [...candidates].sort((a, b) => b.priority - a.priority);
  const placed: LabelCandidate[] = [];
  const result = new Set<string>();
  for (const c of sorted) {
    if (result.size >= maxLabels) break;
    if (c.x < 4 || c.y < viewport.topInset || c.x + c.width > viewport.width - 4 || c.y + c.height > viewport.height - viewport.bottomInset) {
      continue;
    }
    const collides = placed.some(
      (p) =>
        c.x < p.x + p.width + 6 &&
        c.x + c.width + 6 > p.x &&
        c.y < p.y + p.height + 4 &&
        c.y + c.height + 4 > p.y,
    );
    if (collides) continue;
    placed.push(c);
    result.add(c.id);
  }
  return result;
}

export type SourceResult =
  | { ok: true; source: "adsb.fi" | "adsb.lol"; aircraft: Aircraft[] }
  | { ok: false; source: "adsb.fi" | "adsb.lol"; error: string };

/**
 * Wybór źródła: główne adsb.fi, przy błędzie lub pustej odpowiedzi — adsb.lol.
 * Pusta odpowiedź głównego źródła traktowana jest jak awaria, nie jak „brak ruchu”.
 */
export function pickSource(primary: SourceResult, fallback: SourceResult): SourceResult {
  if (primary.ok && primary.aircraft.length > 0) return primary;
  if (fallback.ok && fallback.aircraft.length > 0) return fallback;
  if (primary.ok) return primary;
  if (fallback.ok) return fallback;
  return primary;
}

/** Priorytet etykiety: wybrany > wojskowy > nisko lecący > reszta. */
export function labelPriority(a: Aircraft, selectedHex: string | null): number {
  let p = 10;
  if (a.hex === selectedHex) p += 1000;
  if (a.military || isMilitaryType(a.typeCode)) p += 300;
  if (!a.onGround && a.altFt !== null && a.altFt < 6000) p += 120;
  if (a.callsign) p += 40;
  if (a.onGround) p -= 60;
  return p;
}
