import { NextResponse } from "next/server";
import type { Metar } from "@/lib/mechanics";

/**
 * METAR z NOAA Aviation Weather Center (bez klucza, domena publiczna,
 * limit 100 zapytań/min — chronimy go 5-minutowym cache serwera).
 */
export const dynamic = "force-dynamic";

const AIRPORTS = "EPKK,EPWA,EPGD,EPKT,EPWR,EPPO,EPRZ,EPMO,EPLB,EPSC,EPBY,EPLL,EPSY,EPRA";
let cache: { at: number; data: Metar[] } | null = null;

interface RawMetar {
  icaoId: string;
  rawOb?: string;
  obsTime?: number;
  temp?: number;
  dewp?: number;
  wdir?: number | string;
  wspd?: number;
  wgst?: number;
  visib?: number | string;
  altim?: number;
  clouds?: { cover: string; base?: number }[];
  fltCat?: string;
  wxString?: string;
}

export async function GET() {
  if (cache && Date.now() - cache.at < 5 * 60 * 1000) {
    return NextResponse.json({ metars: cache.data, cached: true });
  }
  try {
    const res = await fetch(
      `https://aviationweather.gov/api/data/metar?ids=${AIRPORTS}&format=json`,
      {
        headers: { "User-Agent": "Radar3DPolska/2.0 (hobby project)" },
        signal: AbortSignal.timeout(9000),
      },
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const raw = (await res.json()) as RawMetar[];
    const byIcao = new Map<string, Metar>();
    for (const r of raw) {
      if (byIcao.has(r.icaoId)) continue; // najnowszy jest pierwszy
      const visib =
        typeof r.visib === "number"
          ? Math.round(r.visib * 1609.34)
          : r.visib
            ? Math.round(parseFloat(String(r.visib)) * 1609.34)
            : null;
      byIcao.set(r.icaoId, {
        icao: r.icaoId,
        raw: r.rawOb ?? "",
        obsTime: (r.obsTime ?? 0) * 1000,
        tempC: r.temp ?? null,
        dewC: r.dewp ?? null,
        windDirDeg: typeof r.wdir === "number" ? r.wdir : null,
        windKt: r.wspd ?? null,
        gustKt: r.wgst ?? null,
        visibilityM: visib,
        qnhHpa: r.altim ?? null,
        clouds: (r.clouds ?? []).map((c) => ({ cover: c.cover, baseFt: c.base ?? null })),
        flightCategory: r.fltCat ?? null,
        wx: r.wxString ?? null,
      });
    }
    const data = [...byIcao.values()];
    cache = { at: Date.now(), data };
    return NextResponse.json({ metars: data, cached: false });
  } catch (e) {
    if (cache) return NextResponse.json({ metars: cache.data, cached: true, stale: true });
    return NextResponse.json(
      { metars: [], error: e instanceof Error ? e.message : "Błąd METAR" },
      { status: 502 },
    );
  }
}
