/**
 * Pozycja słońca (algorytm NOAA w uproszczeniu) — oświetlenie sceny zgodne
 * z prawdziwą godziną w Polsce: dzień, zachód/wschód, noc.
 */

export interface SunPosition {
  /** Wysokość słońca nad horyzontem w stopniach (ujemna = noc). */
  elevationDeg: number;
  /** Azymut w stopniach od północy, zgodnie z ruchem wskazówek zegara. */
  azimuthDeg: number;
  phase: "day" | "golden" | "twilight" | "night";
}

export function sunPosition(date: Date, lat: number, lon: number): SunPosition {
  const rad = Math.PI / 180;
  const start = Date.UTC(date.getUTCFullYear(), 0, 0);
  const dayOfYear = Math.floor((date.getTime() - start) / 86400000);
  const hourUtc = date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600;
  const gamma = ((2 * Math.PI) / 365) * (dayOfYear - 1 + (hourUtc - 12) / 24);
  const eqTime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));
  const decl =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);
  const timeOffset = eqTime + 4 * lon; // minuty; strefa UTC
  const trueSolarTime = (hourUtc * 60 + timeOffset) % 1440;
  const hourAngleDeg = trueSolarTime / 4 < 0 ? trueSolarTime / 4 + 180 : trueSolarTime / 4 - 180;
  const latRad = lat * rad;
  const cosZenith =
    Math.sin(latRad) * Math.sin(decl) +
    Math.cos(latRad) * Math.cos(decl) * Math.cos(hourAngleDeg * rad);
  const zenith = Math.acos(Math.max(-1, Math.min(1, cosZenith)));
  const elevationDeg = 90 - zenith / rad;
  const cosAzimuth =
    (Math.sin(decl) - Math.sin(elevationDeg * rad) * Math.sin(latRad)) /
    (Math.cos(elevationDeg * rad) * Math.cos(latRad) || 1);
  let azimuthDeg = Math.acos(Math.max(-1, Math.min(1, cosAzimuth))) / rad;
  if (hourAngleDeg > 0) azimuthDeg = 360 - azimuthDeg;
  const phase: SunPosition["phase"] =
    elevationDeg > 12 ? "day" : elevationDeg > 0 ? "golden" : elevationDeg > -8 ? "twilight" : "night";
  return { elevationDeg, azimuthDeg, phase };
}

/** Kierunek światła słonecznego w scenie (x = wschód, z = południe). */
export function sunDirection(sun: SunPosition, distance = 900): { x: number; y: number; z: number } {
  const el = (Math.max(sun.elevationDeg, -4) * Math.PI) / 180;
  const az = (sun.azimuthDeg * Math.PI) / 180;
  return {
    x: Math.sin(az) * Math.cos(el) * distance,
    y: Math.sin(el) * distance + 60,
    z: -Math.cos(az) * Math.cos(el) * distance,
  };
}
