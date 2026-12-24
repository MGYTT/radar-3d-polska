import { NextResponse } from "next/server";

/**
 * Ograniczony proxy kafelków mapy/DEM: tylko warstwy używane przez radar,
 * zoomy 8–15 i kafelki pokrywające Polskę z sąsiedztwem. Daje cache CDN
 * i niezawodność (CORS, jedna domena), atrybucja źródeł jest w UI/README.
 * Kafelki służą wyłącznie bieżącemu wyświetlaniu mapy.
 */
export const dynamic = "force-dynamic";

const UPSTREAM: Record<string, (z: number, x: number, y: number) => string> = {
  satellite: (z, x, y) =>
    `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`,
  map: (z, x, y) =>
    `https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/${z}/${y}/${x}`,
  dem: (z, x, y) =>
    `https://elevation-tiles-prod.s3.amazonaws.com/terrarium/${z}/${x}/${y}.png`,
};

function tileLon(x: number, z: number): number {
  return (x / 2 ** z) * 360 - 180;
}
function tileLat(y: number, z: number): number {
  const merc = Math.PI * (1 - (2 * y) / 2 ** z);
  return (Math.atan(Math.sinh(merc)) * 180) / Math.PI;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const layer = url.searchParams.get("layer") ?? "";
  const z = Number(url.searchParams.get("z"));
  const x = Number(url.searchParams.get("x"));
  const y = Number(url.searchParams.get("y"));
  if (
    !UPSTREAM[layer] ||
    !Number.isInteger(z) || z < 8 || z > 15 ||
    !Number.isInteger(x) || !Number.isInteger(y) ||
    x < 0 || y < 0 || x >= 2 ** z || y >= 2 ** z
  ) {
    return NextResponse.json({ error: "nieprawidłowy kafelek" }, { status: 400 });
  }
  // Tylko obszar makiety (Polska z sąsiedztwem) — to nie jest otwarty proxy.
  const lon = tileLon(x, z);
  const lat = tileLat(y, z);
  if (lon < 11 || lon > 26.5 || lat < 47.5 || lat > 56.5) {
    return NextResponse.json({ error: "poza obszarem mapy" }, { status: 400 });
  }
  try {
    const res = await fetch(UPSTREAM[layer](z, x, y), {
      headers: { "User-Agent": "Radar3DPolska/2.0 (hobby project, tile display)" },
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = await res.arrayBuffer();
    return new NextResponse(body, {
      headers: {
        "Content-Type": res.headers.get("content-type") ?? "image/png",
        "Cache-Control": "public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400",
      },
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "błąd kafelka" },
      { status: 502 },
    );
  }
}
