/**
 * Parametry widoku zależne od odległości kamery (jednostka sceny = 1 km).
 *
 * W v3 stała mgła FogExp2 0,00042 przy dystansie startowym ~2300 j.
 * zasłaniała ok. 60% sceny niebieskim kolorem, a kamera near=0,05/far=7000
 * dawała tak słabą precyzję bufora głębi, że tafla wody z-fightowała
 * z nizinami Polski — mapa wyglądała „jak pod wodą”. Te funkcje trzymają
 * mgłę i płaszczyzny obcinania proporcjonalne do bieżącego kadru.
 */

export function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/** Gęstość mgły wykładniczej: przy celu kamery ok. 12–18% zamglenia. */
export function fogDensityForDistance(camDist: number): number {
  return clamp(0.42 / Math.max(8, camDist), 0.00006, 0.012);
}

/** Udział mgły na danej odległości (0 = brak, 1 = pełna mgła). */
export function fogFactor(density: number, dist: number): number {
  const k = density * dist;
  return 1 - Math.exp(-k * k);
}

/**
 * Płaszczyzny obcinania kamery dopasowane do kadru: stosunek far/near
 * ograniczony, żeby bufor głębi rozróżniał teren, wodę i makiety.
 */
export function cameraNearFar(camDist: number): { near: number; far: number } {
  const d = Math.max(2, camDist);
  const near = clamp(d * 0.015, 0.07, 18);
  const far = Math.max(600, d * 3.2 + 600);
  return { near, far };
}

export interface DetailSpec {
  /** Bok łatki szczegółów w km. */
  sizeKm: number;
  /** Zoom kafelków łatki. */
  zoom: number;
}

/**
 * Łatka szczegółów mapy pod celem kamery. Zwraca null na widoku całej
 * Polski — tam pracuje ostra mozaika bazowa (z9), bez dodatkowej warstwy.
 */
export function detailSpecForDistance(camDist: number): DetailSpec | null {
  if (camDist < 70) return { sizeKm: 22, zoom: 13 };
  if (camDist < 180) return { sizeKm: 42, zoom: 12 };
  if (camDist < 420) return { sizeKm: 110, zoom: 11 };
  if (camDist < 800) return { sizeKm: 260, zoom: 10 };
  return null;
}

/** Kwantyzacja celu łatki, żeby drobny ruch kamery nie przeładowywał kafelków. */
export function quantizeDetailTarget(
  lat: number,
  lon: number,
  sizeKm: number,
): { lat: number; lon: number } {
  const stepLat = sizeKm / 4 / 111.19;
  const stepLon = sizeKm / 4 / 68.5;
  return {
    lat: Math.round(lat / stepLat) * stepLat,
    lon: Math.round(lon / stepLon) * stepLon,
  };
}
