import { POLAND_OUTLINE } from "./geo-data";

/**
 * Projekcja geograficzna makiety.
 * Jednostka sceny = 1 km w poziomie. Środek: 52°N, 19.4°E.
 * Długość geograficzna skalowana cos(52°) — zachowuje prawdziwe proporcje Polski
 * (ok. 689 × 649 km), zamiast rozciągać kraj jak projekcja „stopień = stopień”.
 */
export const CENTER_LAT = 52.0;
export const CENTER_LON = 19.4;
const KM_PER_DEG_LAT = 111.19;
const KM_PER_DEG_LON = 111.32 * Math.cos((CENTER_LAT * Math.PI) / 180); // ≈ 68.5

export interface Vec2 {
  x: number;
  z: number;
}

/** lat/lon → współrzędne sceny (x = wschód, z = południe, jak w Three.js). */
export function project(lat: number, lon: number): Vec2 {
  return {
    x: (lon - CENTER_LON) * KM_PER_DEG_LON,
    z: -(lat - CENTER_LAT) * KM_PER_DEG_LAT,
  };
}

export function unproject(x: number, z: number): { lat: number; lon: number } {
  return {
    lat: CENTER_LAT - z / KM_PER_DEG_LAT,
    lon: CENTER_LON + x / KM_PER_DEG_LON,
  };
}

/**
 * Wysokość sceny dla wysokości lotu. Prawdziwa wysokość (max ~12 km) byłaby
 * niewidoczna przy kraju szerokim na 689 km, dlatego stosujemy skalę
 * pierwiastkową: 0 ft → 0, 10 000 ft → ~14 j., 40 000 ft → ~28 j.
 * UI informuje o powiększonej skali wysokości.
 */
export function altitudeToY(altFt: number | null, onGround: boolean): number {
  if (onGround || altFt === null || altFt <= 0) return 0.6;
  return 0.6 + Math.sqrt(altFt) * 0.14;
}

export function haversineKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export interface AirportInfo {
  icao: string;
  iata: string;
  name: string;
  city: string;
  lat: number;
  lon: number;
  /** Czy lotnisko ma szczegółową makietę 3D w tej wersji. */
  detailed: boolean;
  runways: { designators: string; headingDeg: number; lengthM: number }[];
}

/** Prawdziwe współrzędne i kierunki pasów (dane AIP / OurAirports). */
export const AIRPORTS: AirportInfo[] = [
  { icao: "EPKK", iata: "KRK", name: "Kraków-Balice", city: "Kraków", lat: 50.0777, lon: 19.7848, detailed: true, runways: [{ designators: "07/25", headingDeg: 79, lengthM: 2550 }] },
  { icao: "EPWA", iata: "WAW", name: "Warszawa Chopina", city: "Warszawa", lat: 52.1657, lon: 20.9671, detailed: true, runways: [
    { designators: "11/29", headingDeg: 113, lengthM: 2800 },
    { designators: "15/33", headingDeg: 153, lengthM: 3690 },
  ] },
  { icao: "EPGD", iata: "GDN", name: "Gdańsk im. Lecha Wałęsy", city: "Gdańsk", lat: 54.3776, lon: 18.4662, detailed: true, runways: [{ designators: "11/29", headingDeg: 113, lengthM: 2800 }] },
  { icao: "EPKT", iata: "KTW", name: "Katowice-Pyrzowice", city: "Katowice", lat: 50.4743, lon: 19.08, detailed: false, runways: [{ designators: "08/26", headingDeg: 86, lengthM: 3200 }] },
  { icao: "EPWR", iata: "WRO", name: "Wrocław-Strachowice", city: "Wrocław", lat: 51.1027, lon: 16.8858, detailed: false, runways: [{ designators: "11/29", headingDeg: 113, lengthM: 2503 }] },
  { icao: "EPPO", iata: "POZ", name: "Poznań-Ławica", city: "Poznań", lat: 52.421, lon: 16.8263, detailed: false, runways: [{ designators: "10/28", headingDeg: 102, lengthM: 2504 }] },
  { icao: "EPRZ", iata: "RZE", name: "Rzeszów-Jasionka", city: "Rzeszów", lat: 50.11, lon: 22.019, detailed: false, runways: [{ designators: "09/27", headingDeg: 94, lengthM: 3200 }] },
  { icao: "EPMO", iata: "WMI", name: "Warszawa-Modlin", city: "Modlin", lat: 52.4511, lon: 20.6518, detailed: false, runways: [{ designators: "08/26", headingDeg: 86, lengthM: 2500 }] },
  { icao: "EPLB", iata: "LUZ", name: "Lublin", city: "Lublin", lat: 51.24, lon: 22.7136, detailed: false, runways: [{ designators: "07/25", headingDeg: 75, lengthM: 2520 }] },
  { icao: "EPSC", iata: "SZZ", name: "Szczecin-Goleniów", city: "Szczecin", lat: 53.5847, lon: 14.9022, detailed: false, runways: [{ designators: "13/31", headingDeg: 134, lengthM: 2500 }] },
  { icao: "EPBY", iata: "BZG", name: "Bydgoszcz", city: "Bydgoszcz", lat: 53.0968, lon: 17.9777, detailed: false, runways: [{ designators: "08/26", headingDeg: 83, lengthM: 2500 }] },
  { icao: "EPLL", iata: "LCJ", name: "Łódź", city: "Łódź", lat: 51.7219, lon: 19.3981, detailed: false, runways: [{ designators: "07/25", headingDeg: 73, lengthM: 2500 }] },
  { icao: "EPSY", iata: "SZY", name: "Olsztyn-Mazury", city: "Olsztyn", lat: 53.4819, lon: 20.9377, detailed: false, runways: [{ designators: "01/19", headingDeg: 14, lengthM: 2500 }] },
  { icao: "EPRA", iata: "RDO", name: "Warszawa-Radom", city: "Radom", lat: 51.3892, lon: 21.2133, detailed: false, runways: [{ designators: "07/25", headingDeg: 73, lengthM: 2500 }] },
];

export interface CityInfo {
  name: string;
  lat: number;
  lon: number;
  /** 1 = największe, pokazywane zawsze; 3 = tylko po przybliżeniu. */
  rank: 1 | 2 | 3;
}

export const CITIES: CityInfo[] = [
  { name: "Warszawa", lat: 52.2297, lon: 21.0122, rank: 1 },
  { name: "Kraków", lat: 50.0647, lon: 19.945, rank: 1 },
  { name: "Gdańsk", lat: 54.352, lon: 18.6466, rank: 1 },
  { name: "Wrocław", lat: 51.1079, lon: 17.0385, rank: 1 },
  { name: "Poznań", lat: 52.4064, lon: 16.9252, rank: 1 },
  { name: "Łódź", lat: 51.7592, lon: 19.456, rank: 1 },
  { name: "Katowice", lat: 50.2649, lon: 19.0238, rank: 1 },
  { name: "Szczecin", lat: 53.4285, lon: 14.5528, rank: 1 },
  { name: "Lublin", lat: 51.2465, lon: 22.5684, rank: 1 },
  { name: "Bydgoszcz", lat: 53.1235, lon: 18.0084, rank: 2 },
  { name: "Białystok", lat: 53.1325, lon: 23.1688, rank: 2 },
  { name: "Rzeszów", lat: 50.0413, lon: 21.999, rank: 2 },
  { name: "Olsztyn", lat: 53.7784, lon: 20.4801, rank: 2 },
  { name: "Kielce", lat: 50.8661, lon: 20.6286, rank: 2 },
  { name: "Toruń", lat: 53.0138, lon: 18.5984, rank: 2 },
  { name: "Opole", lat: 50.6751, lon: 17.9213, rank: 2 },
  { name: "Gorzów Wlkp.", lat: 52.7368, lon: 15.2288, rank: 2 },
  { name: "Zielona Góra", lat: 51.9356, lon: 15.5062, rank: 2 },
  { name: "Radom", lat: 51.4027, lon: 21.1471, rank: 3 },
  { name: "Częstochowa", lat: 50.8118, lon: 19.1203, rank: 3 },
  { name: "Gdynia", lat: 54.5189, lon: 18.5305, rank: 3 },
  { name: "Koszalin", lat: 54.1944, lon: 16.1722, rank: 3 },
  { name: "Suwałki", lat: 54.1115, lon: 22.9308, rank: 3 },
  { name: "Zakopane", lat: 49.2992, lon: 19.9496, rank: 3 },
  { name: "Nowy Sącz", lat: 49.6216, lon: 20.6971, rank: 3 },
  { name: "Przemyśl", lat: 49.7839, lon: 22.7678, rank: 3 },
  { name: "Płock", lat: 52.5463, lon: 19.7065, rank: 3 },
  { name: "Kalisz", lat: 51.7611, lon: 18.0906, rank: 3 },
  { name: "Legnica", lat: 51.207, lon: 16.1553, rank: 3 },
  { name: "Elbląg", lat: 54.1522, lon: 19.4088, rank: 3 },
];


/** Czy punkt leży w Polsce (obrys Natural Earth) lub w buforze przy granicy. */
export function isInPoland(lat: number, lon: number, bufferKm = 28): boolean {
  // Ray casting na obrysie kraju.
  let inside = false;
  const pts = POLAND_OUTLINE;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    const intersects =
      yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  if (inside) return true;
  if (bufferKm <= 0) return false;
  // Bufor: odległość do najbliższego wierzchołka granicy (wystarcza przy gęstym obrysie).
  for (const [blon, blat] of pts) {
    if (Math.abs(blat - lat) > 0.45 || Math.abs(blon - lon) > 0.7) continue;
    if (haversineKm(lat, lon, blat, blon) <= bufferKm) return true;
  }
  return false;
}
