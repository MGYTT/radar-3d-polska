/**
 * Kafelki mapowe (Web Mercator) i model wysokości terenu (DEM).
 *
 * Źródła (bez klucza API, z atrybucją w UI i README):
 * - Satelita: Esri World Imagery — "Powered by Esri — Source: Esri, Vantor,
 *   Earthstar Geographics, and the GIS User Community". Kafelki pobierane na
 *   bieżąco do wyświetlenia (bez pobierania offline / bulk), cache przeglądarki.
 * - Mapa: Esri World Topo Map — "Powered by Esri" i dostawcy danych usługi.
 * - Wysokości: Terrain Tiles (Tilezen/Mapzen) na AWS Open Data, format
 *   Terrarium; dane m.in. SRTM/GMTED2010 (USGS), ETOPO1 (NOAA), EU-DEM.
 */

import { POLAND_OUTLINE } from "./geo-data";

export type MapLayerId = "satellite" | "terrain" | "map" | "night";

export const LAYER_ATTRIBUTION: Record<MapLayerId, string> = {
  satellite:
    "Satelita: Powered by Esri — Source: Esri, Vantor, Earthstar Geographics, and the GIS User Community",
  terrain:
    "Teren: Terrain Tiles (Tilezen/Mapzen, AWS Open Data) — SRTM/GMTED2010 courtesy of USGS, ETOPO1 NOAA, EU-DEM",
  map: "Mapa: Powered by Esri — Esri, HERE, Garmin, FAO, NOAA, USGS, © OpenStreetMap contributors",
  night:
    "Noc: Powered by Esri — Source: Esri, Vantor, Earthstar Geographics, and the GIS User Community",
};

// Kafelki idą przez ograniczony proxy /api/tiles (cache CDN, jedna domena);
// źródła i atrybucje: nagłówek pliku, UI i README.
const TILE_URLS: Record<"satellite" | "map", (z: number, x: number, y: number) => string> = {
  satellite: (z, x, y) => `/api/tiles?layer=satellite&z=${z}&x=${x}&y=${y}`,
  map: (z, x, y) => `/api/tiles?layer=map&z=${z}&x=${x}&y=${y}`,
};

export function tileUrl(layer: "satellite" | "map", z: number, x: number, y: number): string {
  return TILE_URLS[layer](z, x, y);
}

export function demTileUrl(z: number, x: number, y: number): string {
  return `/api/tiles?layer=dem&z=${z}&x=${x}&y=${y}`;
}

/** lon/lat → numer kafelka Web Mercator (ułamkowy). */
export function lonLatToTile(lon: number, lat: number, z: number): { x: number; y: number } {
  const n = 2 ** z;
  const latRad = (lat * Math.PI) / 180;
  return {
    x: ((lon + 180) / 360) * n,
    y: ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n,
  };
}

/** Krawędź kafelka (ułamkowa y) → szerokość geograficzna. */
export function tileYToLat(y: number, z: number): number {
  const n = 2 ** z;
  const merc = Math.PI * (1 - (2 * y) / n);
  return (Math.atan(Math.sinh(merc)) * 180) / Math.PI;
}

export function tileXToLon(x: number, z: number): number {
  return (x / 2 ** z) * 360 - 180;
}

export interface BBox {
  minLon: number;
  maxLon: number;
  minLat: number;
  maxLat: number;
}

/** Obszar makiety: Polska z sąsiedztwem (Bałtyk, Niemcy, Czechy, Słowacja, Ukraina, Białoruś, Litwa). */
export const WORLD_BBOX: BBox = { minLon: 10.5, maxLon: 27.5, minLat: 46.8, maxLat: 57.2 };

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`tile ${url}`));
    img.src = url;
  });
}

export interface MosaicResult {
  canvas: HTMLCanvasElement;
  /** Udział kafelków, które udało się pobrać (0–1). */
  coverage: number;
}

/**
 * Składa mozaikę kafelków dla prostokąta lon/lat na canvas o proporcjach
 * zgodnych z projekcją sceny (x ~ lon, y ~ lat), korygując zniekształcenie
 * Web Mercator rysowaniem każdego kafelka w poziomych paskach.
 */
export interface MosaicOptions {
  /** Wzmocnienie kolorów zdjęć satelitarnych (zimowe zdjęcia są wyblakłe). */
  enhance?: boolean;
  /** Przygaszenie obszaru poza granicą Polski (tylko duża mozaika bazowa). */
  dimOutsidePoland?: boolean;
}

export async function buildTileMosaic(
  layer: "satellite" | "map",
  bbox: BBox,
  zoom: number,
  targetWidth = 2048,
  options: MosaicOptions = {},
): Promise<MosaicResult> {
  const tl = lonLatToTile(bbox.minLon, bbox.maxLat, zoom);
  const br = lonLatToTile(bbox.maxLon, bbox.minLat, zoom);
  const x0 = Math.floor(tl.x);
  const x1 = Math.floor(br.x);
  const y0 = Math.floor(tl.y);
  const y1 = Math.floor(br.y);
  const lonSpan = bbox.maxLon - bbox.minLon;
  const latSpan = bbox.maxLat - bbox.minLat;
  const W = targetWidth;
  const H = Math.round((targetWidth * latSpan * 111.19) / (lonSpan * 68.5));
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext("2d")!;
  // Neutralny kolor lądu pod brakującymi kafelkami — nigdy niebieski,
  // żeby dziury w danych nie wyglądały jak woda na środku Polski.
  g.fillStyle = "#77815f";
  g.fillRect(0, 0, W, H);
  const px = (lon: number) => ((lon - bbox.minLon) / lonSpan) * W;
  const py = (lat: number) => ((bbox.maxLat - lat) / latSpan) * H;
  // UWAGA: celowo bez ctx.filter — saturate() na setkach pasków kafelków
  // blokuje wątek główny na słabszych telefonach. Kolory wzmacnia materiał
  // terenu (ekspozycja + ocieplenie), nie canvas.

  const jobs: Promise<boolean>[] = [];
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      jobs.push(
        loadImage(tileUrl(layer, zoom, tx, ty))
          .then((img) => {
            const lonL = tileXToLon(tx, zoom);
            const lonR = tileXToLon(tx + 1, zoom);
            const strips = 16;
            for (let s = 0; s < strips; s++) {
              const latTop = tileYToLat(ty + s / strips, zoom);
              const latBot = tileYToLat(ty + (s + 1) / strips, zoom);
              const dy = py(latTop);
              const dh = Math.max(1, py(latBot) - dy);
              g.drawImage(
                img,
                0,
                (s / strips) * 256,
                256,
                256 / strips,
                px(lonL),
                dy,
                px(lonR) - px(lonL),
                dh,
              );
            }
            return true;
          })
          .catch(() => false),
      );
    }
  }
  const results = await Promise.all(jobs);
  const coverage = results.filter(Boolean).length / Math.max(1, results.length);
  if (options.dimOutsidePoland && lonSpan > 5) {
    // Sąsiednie kraje lekko przygaszone, Polska zostaje jasna i czytelna.
    g.beginPath();
    g.rect(0, 0, W, H);
    POLAND_OUTLINE.forEach(([lon, lat], i) =>
      i === 0 ? g.moveTo(px(lon), py(lat)) : g.lineTo(px(lon), py(lat)),
    );
    g.closePath();
    g.fillStyle = "rgba(9, 22, 36, 0.24)";
    g.fill("evenodd");
  }
  return { canvas, coverage };
}

/** Siatka wysokości DEM (metry) dla prostokąta lon/lat. */
export interface DemGrid {
  bbox: BBox;
  cols: number;
  rows: number;
  /** Wysokości w metrach, wiersze od północy do południa. */
  heights: Float32Array;
  coverage: number;
}

export async function loadDem(bbox: BBox, zoom = 8, cols = 288, rows = 256): Promise<DemGrid> {
  const tl = lonLatToTile(bbox.minLon, bbox.maxLat, zoom);
  const br = lonLatToTile(bbox.maxLon, bbox.minLat, zoom);
  const x0 = Math.floor(tl.x);
  const x1 = Math.floor(br.x);
  const y0 = Math.floor(tl.y);
  const y1 = Math.floor(br.y);
  const tileImgs = new Map<string, HTMLImageElement>();
  const jobs: Promise<boolean>[] = [];
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      jobs.push(
        loadImage(demTileUrl(zoom, tx, ty))
          .then((img) => {
            tileImgs.set(`${tx}/${ty}`, img);
            return true;
          })
          .catch(() => false),
      );
    }
  }
  const results = await Promise.all(jobs);
  const coverage = results.filter(Boolean).length / Math.max(1, results.length);

  // Dekodowanie Terrarium: wysokość = R*256 + G + B/256 − 32768.
  const tileData = new Map<string, ImageData>();
  for (const [key, img] of tileImgs) {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext("2d", { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0);
    tileData.set(key, ctx.getImageData(0, 0, 256, 256));
  }
  const sample = (lon: number, lat: number): number => {
    const t = lonLatToTile(lon, lat, zoom);
    const tx = Math.floor(t.x);
    const ty = Math.floor(t.y);
    const data = tileData.get(`${tx}/${ty}`);
    if (!data) return 0;
    const px = Math.min(255, Math.max(0, Math.floor((t.x - tx) * 256)));
    const py = Math.min(255, Math.max(0, Math.floor((t.y - ty) * 256)));
    const i = (py * 256 + px) * 4;
    return data.data[i] * 256 + data.data[i + 1] + data.data[i + 2] / 256 - 32768;
  };
  const heights = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    const lat = bbox.maxLat - (r / (rows - 1)) * (bbox.maxLat - bbox.minLat);
    for (let c = 0; c < cols; c++) {
      const lon = bbox.minLon + (c / (cols - 1)) * (bbox.maxLon - bbox.minLon);
      heights[r * cols + c] = sample(lon, lat);
    }
  }
  return { bbox, cols, rows, heights, coverage };
}

/** Wysokość terenu (m) w punkcie — interpolacja dwuliniowa siatki DEM. */
export function demHeightAt(dem: DemGrid | null, lat: number, lon: number): number {
  if (!dem) return 0;
  const fx = ((lon - dem.bbox.minLon) / (dem.bbox.maxLon - dem.bbox.minLon)) * (dem.cols - 1);
  const fy = ((dem.bbox.maxLat - lat) / (dem.bbox.maxLat - dem.bbox.minLat)) * (dem.rows - 1);
  const x0 = Math.max(0, Math.min(dem.cols - 2, Math.floor(fx)));
  const y0 = Math.max(0, Math.min(dem.rows - 2, Math.floor(fy)));
  const tx = Math.max(0, Math.min(1, fx - x0));
  const ty = Math.max(0, Math.min(1, fy - y0));
  const h = (x: number, y: number) => dem.heights[y * dem.cols + x];
  return (
    h(x0, y0) * (1 - tx) * (1 - ty) +
    h(x0 + 1, y0) * tx * (1 - ty) +
    h(x0, y0 + 1) * (1 - tx) * ty +
    h(x0 + 1, y0 + 1) * tx * ty
  );
}

/** Przeskalowanie wysokości terenu w scenie (jednostka = 1 km): Tatry ~15 j. */
export const TERRAIN_EXAGGERATION = 6;
export function terrainY(heightM: number): number {
  // Dno Bałtyku wyraźnie pod taflą wody (y=-0,28), ląd przybrzeżny nad nią —
  // linia brzegowa wynika z DEM, a nie z prostokąta wody na cały świat.
  return Math.max(-0.55, (heightM / 1000) * TERRAIN_EXAGGERATION);
}
