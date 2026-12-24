import { labelPriority } from "./aircraft-logic";
import type { Aircraft } from "./types";

/** Zakładki dolnej nawigacji / arkusze aplikacji mobilnej (v3). */
export type SheetId = "flights" | "airports" | "views" | "menu" | "flight";
export type SheetSnap = "peek" | "half" | "full";

/** Wysokość arkusza jako ułamek wysokości ekranu dla każdego punktu zatrzymania. */
export const SNAP_FRACTIONS: Record<SheetSnap, number> = {
  peek: 0.36,
  half: 0.62,
  full: 0.92,
};

const SNAP_ORDER: SheetSnap[] = ["peek", "half", "full"];

/**
 * Po przeciągnięciu uchwytu arkusza wybiera najbliższy punkt zatrzymania.
 * `dragDy` dodatnie = przeciągnięcie w dół (arkusz maleje). Szybki gest
 * (velocity) przesuwa o jeden punkt dalej; przeciągnięcie poniżej peek
 * zamyka arkusz (zwraca null).
 */
export function resolveSnap(
  current: SheetSnap,
  dragDy: number,
  velocityPxPerMs: number,
  viewportHeight: number,
): SheetSnap | null {
  const currentH = SNAP_FRACTIONS[current] * viewportHeight;
  const targetH = currentH - dragDy;
  if (targetH < SNAP_FRACTIONS.peek * viewportHeight * 0.55 && dragDy > 40) {
    return null; // zdecydowane przeciągnięcie w dół zamyka arkusz
  }
  let best: SheetSnap = current;
  let bestDist = Infinity;
  for (const snap of SNAP_ORDER) {
    const dist = Math.abs(SNAP_FRACTIONS[snap] * viewportHeight - targetH);
    if (dist < bestDist) {
      bestDist = dist;
      best = snap;
    }
  }
  // Szybki rzut palcem: jeden punkt w stronę gestu.
  if (Math.abs(velocityPxPerMs) > 0.55) {
    const idx = SNAP_ORDER.indexOf(best);
    const dir = velocityPxPerMs < 0 ? 1 : -1; // w górę = większy arkusz
    const next = SNAP_ORDER[idx + dir];
    if (next) return next;
    if (dir < 0 && best === "peek") return null;
  }
  return best;
}

/** Domyślny punkt zatrzymania przy otwarciu danego arkusza. */
export function defaultSnap(sheet: SheetId): SheetSnap {
  switch (sheet) {
    case "flight":
      return "peek"; // mapa ma zostać widoczna nad kartą lotu
    case "views":
      return "half";
    case "menu":
      return "full";
    default:
      return "half";
  }
}

export type FlightSort = "priority" | "altitude" | "speed" | "name";

/** Sortowanie listy lotów; ulubione zawsze na górze (poza sortowaniem po nazwie). */
export function sortFlights(
  flights: Aircraft[],
  sort: FlightSort,
  favorites: string[],
  selectedHex: string | null,
): Aircraft[] {
  const name = (a: Aircraft) => (a.callsign ?? a.registration ?? a.hex).toUpperCase();
  return [...flights].sort((a, b) => {
    if (sort !== "name") {
      const fav = Number(favorites.includes(b.hex)) - Number(favorites.includes(a.hex));
      if (fav !== 0) return fav;
    }
    switch (sort) {
      case "altitude":
        return (b.altFt ?? -1) - (a.altFt ?? -1);
      case "speed":
        return (b.groundSpeedKt ?? -1) - (a.groundSpeedKt ?? -1);
      case "name":
        return name(a).localeCompare(name(b), "pl");
      default:
        return labelPriority(b, selectedHex) - labelPriority(a, selectedHex);
    }
  });
}

export interface RecentChoice {
  kind: "flight" | "airport" | "city";
  id: string;
  title: string;
  sub: string;
}

/** Dokłada wybór na początek listy ostatnich (bez duplikatów, max 6). */
export function pushRecent(list: RecentChoice[], item: RecentChoice): RecentChoice[] {
  return [item, ...list.filter((r) => !(r.kind === item.kind && r.id === item.id))].slice(0, 6);
}

/** Bezpieczne wczytanie ostatnich wyborów z localStorage (JSON). */
export function parseRecents(raw: string | null): RecentChoice[] {
  if (!raw) return [];
  try {
    const data = JSON.parse(raw) as unknown;
    if (!Array.isArray(data)) return [];
    return data
      .filter(
        (r): r is RecentChoice =>
          !!r &&
          typeof r === "object" &&
          ["flight", "airport", "city"].includes((r as RecentChoice).kind) &&
          typeof (r as RecentChoice).id === "string" &&
          typeof (r as RecentChoice).title === "string",
      )
      .map((r) => ({ ...r, sub: typeof r.sub === "string" ? r.sub : "" }))
      .slice(0, 6);
  } catch {
    return [];
  }
}

/** Czy arkusz jest otwarty na tyle, że minimapa powinna zniknąć. */
export function minimapHidden(sheet: SheetId | null, mode: string): boolean {
  return sheet !== null || mode === "cockpit";
}
