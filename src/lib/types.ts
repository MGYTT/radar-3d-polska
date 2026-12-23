export interface Aircraft {
  hex: string;
  callsign: string | null;
  registration: string | null;
  typeCode: string | null;
  lat: number;
  lon: number;
  /** Wysokość barometryczna w stopach; null gdy źródło jej nie podaje. */
  altFt: number | null;
  onGround: boolean;
  groundSpeedKt: number | null;
  trackDeg: number | null;
  verticalRateFpm: number | null;
  squawk: string | null;
  category: string | null;
  military: boolean;
  /** Sekundy od ostatniego komunikatu pozycji wg źródła. */
  seenPosSec: number | null;
}

export interface AircraftFeed {
  aircraft: Aircraft[];
  /** Nazwa źródła, które faktycznie odpowiedziało. */
  source: "adsb.fi" | "adsb.lol";
  /** Czas pobrania danych na serwerze (epoch ms). */
  fetchedAt: number;
  /** Czy odpowiedź pochodzi z krótkiego cache serwera. */
  cached: boolean;
}

export type FilterId = "all" | "military" | "landing" | "takeoff" | "airlines";

export type CameraMode =
  | "poland"
  | "airport"
  | "tower"
  | "spotter"
  | "chase"
  | "cockpit";
