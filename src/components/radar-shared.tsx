/** Stałe, pomocnicze funkcje formatowania i typy propsów UI Radaru.
 * Wydzielone z RadarApp.tsx (refaktor rozmiaru pliku, bez zmiany zachowania). */
import { flightPhase } from "@/lib/aircraft-logic";
import type { FlightAlert } from "@/lib/mechanics";
import type { MapLayerId } from "@/lib/tiles";
import type { Aircraft, CameraMode, FilterId } from "@/lib/types";
import { IconCamera, IconChase, IconCockpit, IconMap, IconPlane, IconTower } from "./ui-icons";

export interface ReplayState {
  at: number;
  playing: boolean;
  speed: number;
}

export interface SearchResult {
  key: string;
  tag: string;
  title: string;
  sub: string;
  action: () => void;
}

export const FILTERS: { id: FilterId; label: string }[] = [
  { id: "all", label: "Wszystkie" },
  { id: "airlines", label: "Linie lotnicze" },
  { id: "military", label: "Wojskowe" },
  { id: "landing", label: "Lądujące" },
  { id: "takeoff", label: "Startujące" },
];

export function phaseLabel(a: Aircraft): string {
  switch (flightPhase(a)) {
    case "landing": return "Lądowanie";
    case "takeoff": return "Start";
    case "cruise": return "Przelot";
    case "ground": return "Na ziemi";
    default: return "—";
  }
}

export const VIEWS: {
  id: CameraMode;
  label: string;
  desc: string;
  needs?: string;
  Icon: (p: { size?: number }) => React.ReactNode;
}[] = [
  { id: "poland", label: "Polska", desc: "Cały kraj i ruch na żywo", Icon: IconMap },
  { id: "airport", label: "Lotnisko", desc: "Makieta 3D wybranego lotniska", needs: "lotnisko", Icon: IconPlane },
  { id: "tower", label: "Wieża", desc: "Widok kontrolera na pas i płytę", needs: "lotnisko", Icon: IconTower },
  { id: "spotter", label: "Spotter", desc: "Kadr spod ogrodzenia lotniska", needs: "lotnisko", Icon: IconCamera },
  { id: "chase", label: "Za samolotem", desc: "Kamera podąża za wybranym lotem", needs: "samolot", Icon: IconChase },
  { id: "cockpit", label: "Kokpit", desc: "Widok pilota z HUD-em", needs: "samolot", Icon: IconCockpit },
];

export const LAYERS: { id: MapLayerId; label: string; desc: string }[] = [
  { id: "satellite", label: "Satelita", desc: "Prawdziwe zdjęcia terenu" },
  { id: "terrain", label: "Teren", desc: "Rzeźba i wysokości DEM" },
  { id: "map", label: "Mapa", desc: "Drogi, miasta i nazwy" },
  { id: "night", label: "Noc", desc: "Światła miast po zmroku" },
];

/** Czysty tekst alertu (bez emoji — ikona jest osobnym elementem UI). */
export function alertText(a: FlightAlert): string {
  return a.text.replace(/^[\u{1F300}-\u{1FAFF}\u2600-\u27BF]\uFE0F?\s*/u, "");
}


export function fmtAlt(a: Aircraft): string {
  if (a.onGround) return "na ziemi";
  if (a.altFt === null) return "—";
  return `${Math.round(a.altFt).toLocaleString("pl-PL")} ft`;
}
/** Wysokość sceny (km) z wysokości lotu — skompresowana dla czytelności. */
export function fmtClock(ms: number): string {
  return new Date(ms).toLocaleTimeString("pl-PL", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

