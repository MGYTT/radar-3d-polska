import { NextResponse } from "next/server";
import { pickSource, type SourceResult } from "@/lib/aircraft-logic";
import type { Aircraft, AircraftFeed } from "@/lib/types";
import { isInPoland } from "@/lib/geo";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Serwerowy proxy ADS-B (przeglądarka nie może odpytywać źródeł bezpośrednio — brak CORS).
 * Główne źródło: adsb.fi open data v3 (limit 1 zapytanie/s, promień do 250 NM,
 * użytek osobisty/niekomercyjny, wymagane oznaczenie źródła).
 * Awaryjne: adsb.lol v2.
 * Środek Polski 52.0/19.5 + 250 NM pokrywa cały kraj.
 * Cache 8 s na serwerze chroni limity niezależnie od liczby odwiedzających.
 */
const CENTER = { lat: 52.0, lon: 19.5, distNm: 250 };
const CACHE_MS = 4_000;
const FETCH_TIMEOUT_MS = 6_000;

// Ramka Polski z marginesem — odrzucamy ruch spoza kraju (Berlin, Praga itd.).
const BBOX = { minLat: 48.9, maxLat: 55.1, minLon: 13.9, maxLon: 24.5 };

interface RawAircraft {
  hex?: string;
  flight?: string;
  r?: string;
  t?: string;
  lat?: number;
  lon?: number;
  alt_baro?: number | "ground";
  gs?: number;
  track?: number;
  baro_rate?: number;
  geom_rate?: number;
  squawk?: string;
  category?: string;
  dbFlags?: number;
  seen_pos?: number;
}

function normalize(raw: RawAircraft): Aircraft | null {
  if (!raw.hex || typeof raw.lat !== "number" || typeof raw.lon !== "number") return null;
  if (raw.lat < BBOX.minLat || raw.lat > BBOX.maxLat || raw.lon < BBOX.minLon || raw.lon > BBOX.maxLon) return null;
  // Tylko Polska (+ wąski bufor przy granicy) — bez Pragi/Berlina z rogów ramki.
  if (!isInPoland(raw.lat, raw.lon)) return null;
  // Pojazdy naziemne i wieże (kategoria C) to nie samoloty.
  if (raw.category?.startsWith("C") || raw.t === "TWR") return null;
  const onGround = raw.alt_baro === "ground";
  return {
    hex: raw.hex.toLowerCase(),
    callsign: raw.flight?.trim() || null,
    registration: raw.r?.trim() || null,
    typeCode: raw.t?.trim() || null,
    lat: raw.lat,
    lon: raw.lon,
    altFt: typeof raw.alt_baro === "number" ? raw.alt_baro : null,
    onGround,
    groundSpeedKt: typeof raw.gs === "number" ? raw.gs : null,
    trackDeg: typeof raw.track === "number" ? raw.track : null,
    verticalRateFpm:
      typeof raw.baro_rate === "number" ? raw.baro_rate : typeof raw.geom_rate === "number" ? raw.geom_rate : null,
    squawk: raw.squawk ?? null,
    category: raw.category ?? null,
    // dbFlags bit 0 = wojskowy w bazie adsb.fi/adsb.lol.
    military: typeof raw.dbFlags === "number" ? (raw.dbFlags & 1) === 1 : false,
    seenPosSec: typeof raw.seen_pos === "number" ? raw.seen_pos : null,
  };
}

async function fetchSource(
  source: "adsb.fi" | "adsb.lol",
  url: string,
): Promise<SourceResult> {
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "radar-3d-polska/0.1 (projekt hobbystyczny)" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      cache: "no-store",
    });
    if (!res.ok) return { ok: false, source, error: `HTTP ${res.status}` };
    const data = (await res.json()) as { ac?: RawAircraft[] };
    const aircraft = (data.ac ?? [])
      .map(normalize)
      .filter((a): a is Aircraft => a !== null);
    return { ok: true, source, aircraft };
  } catch (e) {
    return { ok: false, source, error: e instanceof Error ? e.message : "błąd sieci" };
  }
}

let cache: { at: number; feed: AircraftFeed } | null = null;
let inflight: Promise<AircraftFeed> | null = null;

async function loadFeed(): Promise<AircraftFeed> {
  const primary = await fetchSource(
    "adsb.fi",
    `https://opendata.adsb.fi/api/v3/lat/${CENTER.lat}/lon/${CENTER.lon}/dist/${CENTER.distNm}`,
  );
  let chosen: SourceResult = primary;
  if (!primary.ok || primary.aircraft.length === 0) {
    const fallback = await fetchSource(
      "adsb.lol",
      `https://api.adsb.lol/v2/lat/${CENTER.lat}/lon/${CENTER.lon}/dist/${CENTER.distNm}`,
    );
    chosen = pickSource(primary, fallback);
  }
  if (!chosen.ok) {
    throw new Error(`Źródła ADS-B niedostępne (${chosen.source}: ${chosen.error})`);
  }
  return {
    aircraft: chosen.aircraft,
    source: chosen.source,
    fetchedAt: Date.now(),
    cached: false,
  };
}

export async function GET() {
  const now = Date.now();
  if (cache && now - cache.at < CACHE_MS) {
    return NextResponse.json({ ...cache.feed, cached: true });
  }
  try {
    inflight ??= loadFeed().finally(() => {
      inflight = null;
    });
    const feed = await inflight;
    cache = { at: Date.now(), feed };
    return NextResponse.json(feed);
  } catch (e) {
    // Przy awarii obu źródeł zwracamy ostatni dobry odczyt z jego prawdziwym czasem,
    // żeby UI mogło oznaczyć dane jako nieaktualne — nigdy nie udajemy świeżości.
    if (cache) {
      return NextResponse.json({ ...cache.feed, cached: true, stale: true });
    }
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Błąd pobierania ADS-B" },
      { status: 502 },
    );
  }
}
