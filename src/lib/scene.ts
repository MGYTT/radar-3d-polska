import * as THREE from "three";
import { AIRPORTS, CITIES, project, type AirportInfo } from "./geo";
import { NEIGHBOUR_OUTLINES, POLAND_OUTLINE } from "./geo-data";
import { liveryFor, sizeClass } from "./aircraft-logic";
import type { Aircraft } from "./types";

/** Deterministyczny generator losowy — scena wygląda tak samo przy każdym wejściu. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  draw(g);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Ramka Polski w stopniach — do mapowania tekstury terenu. */
const BBOX = { minLon: 14.0, maxLon: 24.3, minLat: 48.95, maxLat: 54.95 };

function terrainTexture(): THREE.Texture {
  const W = 1400;
  const H = 1300;
  const px = (lon: number) => ((lon - BBOX.minLon) / (BBOX.maxLon - BBOX.minLon)) * W;
  const py = (lat: number) => H - ((lat - BBOX.minLat) / (BBOX.maxLat - BBOX.minLat)) * H;
  const rand = rng(20261223);
  return canvasTexture(W, H, (g) => {
    // Baza: niziny na północy/środku, wyżyny i góry na południu.
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, "#7fae6d");
    grad.addColorStop(0.45, "#86b06a");
    grad.addColorStop(0.75, "#93a95e");
    grad.addColorStop(1, "#8a8f5c");
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);
    // Mozaika pól uprawnych.
    const fieldColors = ["#9dbb6f", "#b5c46e", "#c9c276", "#7ea763", "#a8bd77", "#8fb573", "#d3c98a"];
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = fieldColors[Math.floor(rand() * fieldColors.length)];
      g.globalAlpha = 0.25 + rand() * 0.4;
      const w = 14 + rand() * 46;
      const h = 10 + rand() * 34;
      g.save();
      g.translate(rand() * W, rand() * H);
      g.rotate((rand() - 0.5) * 0.7);
      g.fillRect(-w / 2, -h / 2, w, h);
      g.restore();
    }
    g.globalAlpha = 1;
    // Duże kompleksy leśne w prawdziwych miejscach (przybliżone zasięgi).
    const forests: [number, number, number][] = [
      [23.85, 52.75, 46], // Puszcza Białowieska
      [17.9, 53.75, 62], // Bory Tucholskie
      [20.55, 52.32, 34], // Puszcza Kampinoska
      [22.6, 53.85, 40], // Puszcza Augustowska
      [21.55, 53.55, 44], // Puszcza Piska / Mazury
      [15.1, 51.45, 48], // Bory Dolnośląskie
      [18.75, 50.55, 34], // Lasy Lublinieckie
      [20.9, 50.85, 36], // Puszcza Świętokrzyska
      [22.35, 50.55, 40], // Lasy Janowskie / Roztocze
      [16.35, 52.75, 34], // Puszcza Notecka
      [19.6, 53.35, 30], // Lasy Iławskie
      [23.1, 51.65, 34], // Polesie
    ];
    for (const [lon, lat, r] of forests) {
      for (let i = 0; i < 130; i++) {
        const a = rand() * Math.PI * 2;
        const d = Math.sqrt(rand()) * r;
        g.fillStyle = rand() > 0.5 ? "#3f6d3a" : "#4a7a40";
        g.globalAlpha = 0.5 + rand() * 0.45;
        g.beginPath();
        g.arc(px(lon) + Math.cos(a) * d * 1.25, py(lat) + Math.sin(a) * d * 0.8, 5 + rand() * 13, 0, Math.PI * 2);
        g.fill();
      }
    }
    g.globalAlpha = 1;
    // Pasma górskie na południu (podkład pod bryły 3D).
    const ranges: [number, number, number, number][] = [
      [15.6, 50.75, 90, 26], // Sudety
      [18.9, 49.65, 70, 22], // Beskid Śląski/Żywiecki
      [19.95, 49.25, 52, 20], // Tatry
      [20.9, 49.45, 66, 22], // Beskid Sądecki/Niski
      [22.55, 49.15, 62, 24], // Bieszczady
    ];
    for (const [lon, lat, rx, ry] of ranges) {
      const rg = g.createRadialGradient(px(lon), py(lat), 4, px(lon), py(lat), rx);
      rg.addColorStop(0, "rgba(112,104,92,0.85)");
      rg.addColorStop(0.6, "rgba(110,116,84,0.55)");
      rg.addColorStop(1, "rgba(110,116,84,0)");
      g.fillStyle = rg;
      g.save();
      g.translate(px(lon), py(lat));
      g.scale(1, ry / rx);
      g.beginPath();
      g.arc(0, 0, rx, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
    // Jeziora mazurskie.
    g.fillStyle = "#4d7fa8";
    for (let i = 0; i < 90; i++) {
      const lon = 21.2 + rand() * 1.9;
      const lat = 53.55 + rand() * 0.75;
      g.globalAlpha = 0.55 + rand() * 0.4;
      g.beginPath();
      g.ellipse(px(lon), py(lat), 3 + rand() * 10, 2 + rand() * 5, rand() * 3, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
    // Plamy zabudowy miast.
    for (const city of CITIES) {
      const r = city.rank === 1 ? 17 : city.rank === 2 ? 11 : 7;
      const rg = g.createRadialGradient(px(city.lon), py(city.lat), 1, px(city.lon), py(city.lat), r);
      rg.addColorStop(0, "rgba(196,190,178,0.95)");
      rg.addColorStop(0.7, "rgba(178,172,158,0.55)");
      rg.addColorStop(1, "rgba(178,172,158,0)");
      g.fillStyle = rg;
      g.beginPath();
      g.arc(px(city.lon), py(city.lat), r, 0, Math.PI * 2);
      g.fill();
    }
    // Główne drogi między miastami (schematyczne, tylko dla czytelności makiety).
    g.strokeStyle = "rgba(240,238,230,0.5)";
    g.lineWidth = 2.4;
    const roads: [string, string][] = [
      ["Warszawa", "Kraków"], ["Warszawa", "Gdańsk"], ["Warszawa", "Poznań"],
      ["Warszawa", "Wrocław"], ["Warszawa", "Białystok"], ["Warszawa", "Lublin"],
      ["Kraków", "Katowice"], ["Kraków", "Rzeszów"], ["Poznań", "Wrocław"],
      ["Poznań", "Szczecin"], ["Gdańsk", "Bydgoszcz"], ["Wrocław", "Katowice"],
      ["Łódź", "Warszawa"], ["Łódź", "Poznań"], ["Szczecin", "Gdańsk"],
    ];
    const byName = new Map(CITIES.map((c) => [c.name, c]));
    for (const [a, b] of roads) {
      const ca = byName.get(a);
      const cb = byName.get(b);
      if (!ca || !cb) continue;
      g.beginPath();
      g.moveTo(px(ca.lon), py(ca.lat));
      g.lineTo(px(cb.lon), py(cb.lat));
      g.stroke();
    }
  });
}

function shapeFromOutline(outline: [number, number][]): THREE.Shape {
  const shape = new THREE.Shape();
  outline.forEach(([lon, lat], i) => {
    const p = project(lat, lon);
    if (i === 0) shape.moveTo(p.x, -p.z);
    else shape.lineTo(p.x, -p.z);
  });
  shape.closePath();
  return shape;
}

function remapUvs(geo: THREE.BufferGeometry) {
  const pos = geo.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  const min = project(BBOX.minLat, BBOX.minLon);
  const max = project(BBOX.maxLat, BBOX.maxLon);
  for (let i = 0; i < pos.count; i++) {
    // Po rotateX(-90°) pozycja to (x, wysokość, z); kształt miał y = -z.
    const x = pos.getX(i);
    const z = pos.getZ(i);
    uv[i * 2] = (x - min.x) / (max.x - min.x);
    uv[i * 2 + 1] = (z - max.z) / (min.z - max.z);
  }
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
}

const RIVERS: { name: string; points: [number, number][] }[] = [
  { name: "Wisła", points: [[19.95, 49.85], [19.95, 50.05], [20.6, 50.35], [21.35, 50.6], [21.75, 51.4], [21.95, 51.95], [21.05, 52.25], [19.7, 52.55], [18.6, 53.02], [18.45, 53.55], [18.6, 54.1], [18.95, 54.35]] },
  { name: "Odra", points: [[18.2, 49.9], [17.9, 50.65], [17.05, 51.1], [16.4, 51.6], [15.6, 52.05], [14.55, 52.35], [14.4, 53.0], [14.55, 53.45]] },
  { name: "Warta", points: [[19.45, 50.8], [18.9, 51.35], [18.1, 51.95], [17.35, 52.2], [16.93, 52.4], [15.9, 52.6], [15.23, 52.74], [14.65, 52.6]] },
  { name: "Bug", points: [[24.0, 50.45], [23.6, 51.2], [23.55, 52.05], [22.9, 52.45], [21.9, 52.5]] },
  { name: "Narew", points: [[23.9, 52.95], [22.9, 53.15], [21.95, 53.0], [21.05, 52.45]] },
];

function buildMountains(): THREE.Group {
  const group = new THREE.Group();
  const rand = rng(777);
  const peaks: { lat: number; lon: number; h: number; r: number }[] = [];
  const ranges: { lat: number; lon: number; spreadLon: number; spreadLat: number; count: number; maxH: number }[] = [
    { lat: 50.75, lon: 15.65, spreadLon: 1.15, spreadLat: 0.22, count: 46, maxH: 7 }, // Sudety
    { lat: 49.62, lon: 18.95, spreadLon: 0.75, spreadLat: 0.16, count: 34, maxH: 6 }, // Beskid Śląski
    { lat: 49.22, lon: 19.95, spreadLon: 0.42, spreadLat: 0.1, count: 30, maxH: 8.5 }, // Tatry
    { lat: 49.48, lon: 20.85, spreadLon: 0.85, spreadLat: 0.16, count: 38, maxH: 6.5 }, // Beskid Sądecki/Niski
    { lat: 49.15, lon: 22.55, spreadLon: 0.7, spreadLat: 0.18, count: 34, maxH: 7 }, // Bieszczady
    { lat: 50.9, lon: 20.95, spreadLon: 0.55, spreadLat: 0.2, count: 18, maxH: 3.2 }, // Świętokrzyskie
  ];
  for (const range of ranges) {
    for (let i = 0; i < range.count; i++) {
      const t = (rand() - 0.5) * 2;
      peaks.push({
        lat: range.lat + (rand() - 0.5) * 2 * range.spreadLat,
        lon: range.lon + t * range.spreadLon,
        h: range.maxH * (0.45 + rand() * 0.55) * (1 - Math.abs(t) * 0.35),
        r: 7 + rand() * 9,
      });
    }
  }
  const rock = new THREE.MeshStandardMaterial({ color: 0x77815f, roughness: 1, flatShading: true });
  const snow = new THREE.MeshStandardMaterial({ color: 0xf4f7f9, roughness: 0.85, flatShading: true });
  const cone = new THREE.ConeGeometry(1, 1, 6);
  const rockMesh = new THREE.InstancedMesh(cone, rock, peaks.length);
  const snowMesh = new THREE.InstancedMesh(cone, snow, peaks.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  peaks.forEach((p, i) => {
    const pos = project(p.lat, p.lon);
    e.set(0, rand() * Math.PI, 0);
    q.setFromEuler(e);
    m.compose(new THREE.Vector3(pos.x, 2.2 + p.h / 2, pos.z), q, new THREE.Vector3(p.r, p.h, p.r * 0.8));
    rockMesh.setMatrixAt(i, m);
    const snowH = p.h > 6.5 ? p.h * 0.3 : 0.001;
    m.compose(
      new THREE.Vector3(pos.x, 2.2 + p.h - snowH / 2, pos.z),
      q,
      new THREE.Vector3(p.r * 0.24, snowH, p.r * 0.2),
    );
    snowMesh.setMatrixAt(i, m);
  });
  group.add(rockMesh, snowMesh);
  return group;
}

function buildClouds(): THREE.Group {
  const group = new THREE.Group();
  const rand = rng(4242);
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.2,
    roughness: 1,
    depthWrite: false,
  });
  for (let i = 0; i < 26; i++) {
    const cloud = new THREE.Group();
    const puffs = 3 + Math.floor(rand() * 3);
    for (let j = 0; j < puffs; j++) {
      const s = new THREE.Mesh(new THREE.SphereGeometry(6 + rand() * 8, 12, 8), mat);
      s.position.set(j * 9 - puffs * 4, rand() * 2, (rand() - 0.5) * 8);
      s.scale.y = 0.2;
      cloud.add(s);
    }
    const lat = 49.6 + rand() * 4.8;
    const lon = 14.6 + rand() * 9;
    const p = project(lat, lon);
    cloud.position.set(p.x, 46 + rand() * 10, p.z); cloud.scale.setScalar(0.75);
    group.add(cloud);
  }
  return group;
}

export function buildEnvironment(): THREE.Group {
  const group = new THREE.Group();

  // Morze / tło wodne.
  const waterTex = canvasTexture(512, 512, (g) => {
    const grad = g.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, "#2e6b9e");
    grad.addColorStop(1, "#1d4e79");
    g.fillStyle = grad;
    g.fillRect(0, 0, 512, 512);
    const rand = rng(99);
    g.strokeStyle = "rgba(255,255,255,0.10)";
    for (let i = 0; i < 240; i++) {
      const y = rand() * 512;
      const x = rand() * 512;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + 14 + rand() * 30, y);
      g.stroke();
    }
  });
  waterTex.wrapS = waterTex.wrapT = THREE.RepeatWrapping;
  waterTex.repeat.set(6, 6);
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(1900, 1600),
    new THREE.MeshStandardMaterial({ map: waterTex, roughness: 0.55, metalness: 0.1 }),
  );
  water.rotation.x = -Math.PI / 2;
  water.position.y = -1.6;
  group.add(water);

  // Sąsiednie kraje — stonowane, żeby Polska była bohaterem makiety.
  const neighbourMat = new THREE.MeshStandardMaterial({ color: 0x9aa78e, roughness: 1 });
  for (const rings of Object.values(NEIGHBOUR_OUTLINES)) {
    for (const ring of rings) {
      const geo = new THREE.ShapeGeometry(shapeFromOutline(ring));
      geo.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(geo, neighbourMat);
      mesh.position.y = 0.15;
      group.add(mesh);
    }
  }

  // Polska jako wytłoczona makieta z teksturą terenu.
  const polandGeo = new THREE.ExtrudeGeometry(shapeFromOutline(POLAND_OUTLINE), {
    depth: 2.4,
    bevelEnabled: true,
    bevelThickness: 0.7,
    bevelSize: 0.9,
    bevelSegments: 1,
  });
  polandGeo.rotateX(-Math.PI / 2);
  remapUvs(polandGeo);
  const topMat = new THREE.MeshStandardMaterial({ map: terrainTexture(), roughness: 0.95 });
  const sideMat = new THREE.MeshStandardMaterial({ color: 0x8a7a5c, roughness: 1 });
  const poland = new THREE.Mesh(polandGeo, [topMat, sideMat]);
  group.add(poland);

  // Obrys granicy.
  const borderPts = POLAND_OUTLINE.map(([lon, lat]) => {
    const p = project(lat, lon);
    return new THREE.Vector3(p.x, 3.35, p.z);
  });
  const border = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(borderPts),
    new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75 }),
  );
  group.add(border);

  // Rzeki.
  const riverMat = new THREE.MeshStandardMaterial({ color: 0x3d7ab5, roughness: 0.4 });
  for (const river of RIVERS) {
    const pts = river.points.map(([lon, lat]) => {
      const p = project(lat, lon);
      return new THREE.Vector3(p.x, 3.3, p.z);
    });
    const curve = new THREE.CatmullRomCurve3(pts);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 80, 0.42, 5), riverMat);
    tube.scale.y = 0.25;
    tube.position.y = 2.45;
    group.add(tube);
  }

  group.add(buildMountains());

  // Znaczniki miast.
  const cityMat = new THREE.MeshBasicMaterial({ color: 0xfff3c4 });
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.2, side: THREE.DoubleSide });
  for (const city of CITIES) {
    const p = project(city.lat, city.lon);
    const r = city.rank === 1 ? 1.15 : city.rank === 2 ? 0.9 : 0.65;
    const dot = new THREE.Mesh(new THREE.CircleGeometry(r, 20), cityMat);
    dot.rotation.x = -Math.PI / 2;
    dot.position.set(p.x, 3.45, p.z);
    dot.name = "city-marker";
    const ring = new THREE.Mesh(new THREE.RingGeometry(r + 0.7, r + 1.15, 24), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(p.x, 3.42, p.z);
    ring.name = "city-marker";
    group.add(dot, ring);
  }

  group.add(buildClouds());
  return group;
}

/* ------------------------------------------------------------------ */
/* Modele samolotów                                                    */
/* ------------------------------------------------------------------ */

function mat(color: string, roughness = 0.55): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: new THREE.Color(color), roughness, metalness: 0.12 });
}

function fuselage(radius: number, body: string, belly: string): THREE.Group {
  const group = new THREE.Group();
  // Profil kadłuba: nos (-Z) → ogon (+Z), długość 1.
  const profile: [number, number][] = [
    [0.001, -0.5], [radius * 0.55, -0.47], [radius * 0.88, -0.42],
    [radius, -0.34], [radius, 0.28], [radius * 0.92, 0.38],
    [radius * 0.66, 0.46], [radius * 0.3, 0.5], [0.001, 0.52],
  ];
  const pts = profile.map(([r, y]) => new THREE.Vector2(r, y));
  const geo = new THREE.LatheGeometry(pts, 20);
  geo.rotateX(Math.PI / 2); // oś Y → Z; nos ląduje na -Z
  const hull = new THREE.Mesh(geo, mat(body, 0.42));
  group.add(hull);
  // Brzuch w kolorze linii.
  const bellyMesh = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.98, 16, 10), mat(belly, 0.5));
  bellyMesh.scale.set(0.92, 0.62, 4.4);
  bellyMesh.position.set(0, -radius * 0.55, 0.02);
  group.add(bellyMesh);
  // Pas okien.
  const winMat = mat("#16202c", 0.3);
  for (const side of [-1, 1]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.004, radius * 0.34, 0.62), winMat);
    strip.position.set(side * radius * 0.96, radius * 0.32, -0.02);
    group.add(strip);
  }
  // Szyby kokpitu.
  const cockpit = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.82, 14, 8), winMat);
  cockpit.scale.set(0.95, 0.55, 0.9);
  cockpit.position.set(0, radius * 0.42, -0.435);
  group.add(cockpit);
  return group;
}

function wing(span: number, chord: number, sweep: number, color: string, thickness = 0.008): THREE.Mesh {
  const shape = new THREE.Shape();
  shape.moveTo(0, -chord / 2);
  shape.lineTo(span / 2, -chord / 2 + sweep);
  shape.lineTo(span / 2, -chord / 2 + sweep + chord * 0.42);
  shape.lineTo(0, chord / 2);
  shape.lineTo(-span / 2, -chord / 2 + sweep + chord * 0.42);
  shape.lineTo(-span / 2, -chord / 2 + sweep);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
  geo.rotateX(Math.PI / 2);
  return new THREE.Mesh(geo, mat(color, 0.5));
}

function tailFin(height: number, chord: number, color: string, accent: string): THREE.Group {
  const group = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(chord * 0.55, height);
  shape.lineTo(chord * 0.95, height);
  shape.lineTo(chord, 0);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.008, bevelEnabled: false });
  geo.rotateY(Math.PI / 2);
  const fin = new THREE.Mesh(geo, mat(color, 0.45));
  fin.position.x = 0.004;
  group.add(fin);
  // Akcent na stateczniku (np. żuraw LOT / harfa Ryanaira w uproszczeniu).
  const dot = new THREE.Mesh(new THREE.CircleGeometry(height * 0.2, 16), mat(accent === color ? "#ffffff" : accent, 0.4));
  dot.position.set(0.01, height * 0.62, chord * 0.62);
  dot.rotation.y = Math.PI / 2;
  const dot2 = dot.clone();
  dot2.position.x = -0.01;
  dot2.rotation.y = -Math.PI / 2;
  group.add(dot, dot2);
  return group;
}

function engine(r: number, len: number, color: string): THREE.Group {
  const group = new THREE.Group();
  const nacelle = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.88, len, 14), mat(color, 0.4));
  nacelle.rotation.x = Math.PI / 2;
  const intake = new THREE.Mesh(new THREE.CircleGeometry(r * 0.82, 14), mat("#10161e", 0.35));
  intake.position.z = -len / 2 - 0.001;
  intake.rotation.y = Math.PI;
  group.add(nacelle, intake);
  return group;
}

/**
 * Proceduralny, ale rozpoznawalny model samolotu o długości 1 jednostki,
 * nos skierowany na -Z. Malowanie wg linii, sylwetka wg klasy typu.
 */
export function createAircraftModel(a: Aircraft): THREE.Group {
  const livery = liveryFor(a);
  const cls = sizeClass(a);
  const group = new THREE.Group();

  if (cls === "heli") {
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 12), mat(livery.body, 0.45));
    body.scale.set(0.85, 0.9, 1.7);
    body.position.z = -0.12;
    const glass = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 10), mat("#16202c", 0.3));
    glass.scale.set(0.9, 0.8, 1);
    glass.position.set(0, 0.03, -0.3);
    const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.07, 0.55, 10), mat(livery.tail, 0.5));
    boom.rotation.x = Math.PI / 2 - 0.08;
    boom.position.set(0, 0.05, 0.28);
    const fin = tailFin(0.16, 0.1, livery.tail, livery.accent);
    fin.position.set(0, 0.02, 0.48);
    const rotor = new THREE.Group();
    const bladeMat = mat("#22282f", 0.6);
    for (let i = 0; i < 4; i++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.006, 0.045), bladeMat);
      blade.rotation.y = (i * Math.PI) / 4;
      rotor.add(blade);
    }
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(0.5, 28),
      new THREE.MeshBasicMaterial({ color: 0x22282f, transparent: true, opacity: 0.16, side: THREE.DoubleSide }),
    );
    disc.rotation.x = -Math.PI / 2;
    rotor.add(disc);
    rotor.position.set(0, 0.2, -0.12);
    rotor.name = "rotor";
    const skidMat = mat("#334155", 0.6);
    for (const side of [-1, 1]) {
      const skid = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.42, 6), skidMat);
      skid.rotation.x = Math.PI / 2;
      skid.position.set(side * 0.13, -0.19, -0.12);
      group.add(skid);
    }
    group.add(body, glass, boom, fin, rotor);
    return group;
  }

  if (cls === "military-jet") {
    const hull = fuselage(0.045, livery.body, livery.belly);
    hull.scale.set(0.9, 0.85, 1);
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.04, 14, 10), mat("#1c2f42", 0.2));
    canopy.scale.set(0.8, 0.7, 2.6);
    canopy.position.set(0, 0.045, -0.22);
    const delta = wing(0.62, 0.34, 0.2, livery.tail, 0.01);
    delta.position.set(0, -0.01, 0.16);
    const fin = tailFin(0.17, 0.2, livery.tail, livery.accent);
    fin.position.set(0, 0.02, 0.3);
    const stab = wing(0.34, 0.12, 0.07, livery.tail, 0.008);
    stab.position.set(0, 0.01, 0.42);
    group.add(hull, canopy, delta, fin, stab);
    return group;
  }

  const radius = cls === "wide" ? 0.062 : cls === "small" ? 0.05 : 0.055;
  group.add(fuselage(radius, livery.body, livery.belly));

  const span = cls === "wide" ? 0.98 : cls === "regional" ? 0.86 : cls === "small" ? 0.92 : 0.9;
  const mainWing = wing(span, cls === "wide" ? 0.2 : 0.16, 0.13, "#c7d0da");
  mainWing.position.set(0, cls === "military-transport" || cls === "small" ? radius * 0.95 : -radius * 0.35, 0.03);
  mainWing.rotation.z = 0.045;
  group.add(mainWing);
  // Winglety w kolorze linii.
  for (const side of [-1, 1]) {
    const winglet = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.07, 0.05), mat(livery.tail, 0.45));
    winglet.position.set(side * (span / 2 - 0.01), mainWing.position.y + 0.035, 0.03 + 0.13);
    winglet.rotation.z = side * -0.25;
    group.add(winglet);
  }

  const fin = tailFin(cls === "wide" ? 0.2 : 0.17, 0.17, livery.tail, livery.accent);
  fin.position.set(0, radius * 0.55, 0.32);
  group.add(fin);
  const stab = wing(0.36, 0.11, 0.06, "#c7d0da", 0.007);
  stab.position.set(0, cls === "military-transport" ? 0.2 : radius * 0.6, 0.44);
  group.add(stab);

  if (cls === "small") {
    const prop = new THREE.Mesh(
      new THREE.CircleGeometry(0.14, 24),
      new THREE.MeshBasicMaterial({ color: 0x22282f, transparent: true, opacity: 0.2, side: THREE.DoubleSide }),
    );
    prop.position.z = -0.52;
    prop.name = "rotor";
    group.add(prop);
  } else if (cls === "military-transport") {
    for (const x of [-0.34, -0.15, 0.15, 0.34]) {
      const e = engine(0.032, 0.13, livery.tail);
      e.position.set(x, radius * 0.55, -0.02);
      const prop = new THREE.Mesh(
        new THREE.CircleGeometry(0.085, 20),
        new THREE.MeshBasicMaterial({ color: 0x22282f, transparent: true, opacity: 0.28, side: THREE.DoubleSide }),
      );
      prop.position.set(x, radius * 0.55, -0.095);
      prop.name = "rotor";
      group.add(e, prop);
    }
  } else {
    const engineXs = cls === "wide" ? [-0.3, 0.3] : [-0.24, 0.24];
    for (const x of engineXs) {
      const e = engine(cls === "wide" ? 0.042 : 0.036, 0.13, livery.tail);
      e.position.set(x, -radius * 0.95, -0.03);
      group.add(e);
    }
    if (cls === "wide" && (a.typeCode ?? "").startsWith("B74")) {
      for (const x of [-0.44, 0.44]) {
        const e = engine(0.038, 0.12, livery.tail);
        e.position.set(x, -radius * 0.8, 0.02);
        group.add(e);
      }
    }
  }
  return group;
}

/* ------------------------------------------------------------------ */
/* Makiety lotnisk                                                    */
/* ------------------------------------------------------------------ */

/** Skala makiet lotnisk względem mapy (pas 2550 m → ok. 15 j.). */
export const AIRPORT_SCALE = 6;

function runwayTexture(designators: string): THREE.Texture {
  const [a, b] = designators.split("/");
  const tex = canvasTexture(256, 1024, (g) => {
    g.fillStyle = "#33383f";
    g.fillRect(0, 0, 256, 1024);
    const rand = rng(31);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = rand() > 0.5 ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.12)";
      g.fillRect(rand() * 256, rand() * 1024, 3, 3);
    }
    g.fillStyle = "#e8ecf0";
    g.fillRect(8, 0, 5, 1024);
    g.fillRect(243, 0, 5, 1024);
    // Oś pasa.
    for (let y = 60; y < 980; y += 72) g.fillRect(124, y, 8, 42);
    // Progi.
    for (const y0 of [18, 1024 - 78]) {
      for (let i = 0; i < 8; i++) g.fillRect(28 + i * 26, y0, 13, 60);
    }
    // Numery pasa.
    g.fillStyle = "#ffffff";
    g.font = "bold 74px Arial";
    g.textAlign = "center";
    g.fillText(b, 128, 190);
    g.save();
    g.translate(128, 1024 - 118);
    g.rotate(Math.PI);
    g.fillText(a, 0, 0);
    g.restore();
    // Strefa przyziemienia.
    for (const y of [300, 360, 1024 - 330, 1024 - 390]) {
      g.fillRect(52, y, 26, 9);
      g.fillRect(178, y, 26, 9);
    }
  });
  // Numery rysowane są zamiennie (b na górze kanwy), bo górna ściana
  // BoxGeometry odwraca teksturę — dzięki temu 07 ląduje na zachodnim
  // progu pasa Balic, a 25 na wschodnim.
  return tex;
}

function glassTexture(base: string): THREE.Texture {
  return canvasTexture(512, 128, (g) => {
    g.fillStyle = base;
    g.fillRect(0, 0, 512, 128);
    for (let x = 6; x < 506; x += 26) {
      const grad = g.createLinearGradient(x, 0, x + 20, 128);
      grad.addColorStop(0, "#9fc6dd");
      grad.addColorStop(0.5, "#4d7592");
      grad.addColorStop(1, "#2e4d63");
      g.fillStyle = grad;
      g.fillRect(x, 14, 20, 100);
    }
  });
}

function building(w: number, h: number, d: number, wall: string, roof: string): THREE.Group {
  const group = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(wall, 0.8));
  body.position.y = h / 2;
  const roofMesh = new THREE.Mesh(new THREE.BoxGeometry(w * 1.04, h * 0.12, d * 1.04), mat(roof, 0.9));
  roofMesh.position.y = h + h * 0.06;
  group.add(body, roofMesh);
  return group;
}

function terminalBuilding(width: number, depth: number, height: number): THREE.Group {
  const group = new THREE.Group();
  const glass = new THREE.Mesh(
    new THREE.BoxGeometry(width, height, depth),
    new THREE.MeshStandardMaterial({ map: glassTexture("#cfd6dd"), roughness: 0.35, metalness: 0.25 }),
  );
  glass.position.y = height / 2;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(width * 1.05, height * 0.14, depth * 1.12), mat("#5b6672", 0.7));
  roof.position.y = height + height * 0.07;
  group.add(glass, roof);
  return group;
}

function controlTower(height: number): THREE.Group {
  const group = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, height, 10), mat("#d8dde2", 0.7));
  shaft.position.y = height / 2;
  const cab = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.34, 0.42, 10),
    new THREE.MeshStandardMaterial({ color: 0x2e4d63, roughness: 0.25, metalness: 0.3 }),
  );
  cab.position.y = height + 0.21;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.1, 10), mat("#3c4652", 0.7));
  cap.position.y = height + 0.47;
  group.add(shaft, cab, cap);
  return group;
}

function parkedPlane(callsign: string, typeCode: string, scale: number): THREE.Group {
  const fake: Aircraft = {
    hex: "parked", callsign, registration: null, typeCode, lat: 0, lon: 0,
    altFt: 0, onGround: true, groundSpeedKt: 0, trackDeg: 0,
    verticalRateFpm: 0, squawk: null, category: "A3", military: false, seenPosSec: 0,
  };
  const model = createAircraftModel(fake);
  model.scale.setScalar(scale);
  return model;
}

/**
 * Stylizowana makieta lotniska w prawdziwym miejscu i z prawdziwym kierunkiem pasów.
 * Układ budynków uproszczony (nie jest to model CAD) — UI/README to oznaczają.
 * Lokalny układ: pas wzdłuż osi Z, -X = lewa strona kierunku pasa.
 */
export function buildAirportDiorama(airport: AirportInfo): THREE.Group {
  const group = new THREE.Group();
  const pos = project(airport.lat, airport.lon);
  group.position.set(pos.x, 3.1, pos.z);

  const mainRunway = airport.runways[0];
  const runwayLen = (mainRunway.lengthM / 1000) * AIRPORT_SCALE;
  const runwayWid = 0.42 * AIRPORT_SCALE * 0.62;

  // Podstawa makiety — trawa z fakturą.
  const baseSize = runwayLen * 1.3;
  const grassTex = canvasTexture(256, 256, (g) => {
    g.fillStyle = "#6f9e57";
    g.fillRect(0, 0, 256, 256);
    const rand = rng(airport.icao.charCodeAt(2) * 100);
    for (let i = 0; i < 1600; i++) {
      g.fillStyle = rand() > 0.5 ? "rgba(255,255,220,0.08)" : "rgba(20,60,20,0.12)";
      g.fillRect(rand() * 256, rand() * 256, 4, 4);
    }
  });
  grassTex.wrapS = grassTex.wrapT = THREE.RepeatWrapping;
  grassTex.repeat.set(8, 8);
  const base = new THREE.Mesh(
    new THREE.BoxGeometry(baseSize, 0.35, baseSize * 0.74),
    new THREE.MeshStandardMaterial({ map: grassTex, roughness: 1 }),
  );
  base.position.y = 0.1;
  base.rotation.y = (-mainRunway.headingDeg * Math.PI) / 180;
  group.add(base);

  const field = new THREE.Group();
  field.rotation.y = (-mainRunway.headingDeg * Math.PI) / 180;
  group.add(field);

  const asphalt = mat("#3a4048", 0.95);
  const concrete = mat("#9aa1a8", 0.95);

  // Pasy startowe.
  airport.runways.forEach((rw, idx) => {
    const len = (rw.lengthM / 1000) * AIRPORT_SCALE;
    const runway = new THREE.Mesh(
      new THREE.BoxGeometry(runwayWid, 0.12, len),
      new THREE.MeshStandardMaterial({ map: runwayTexture(rw.designators), roughness: 0.95 }),
    );
    runway.position.y = 0.34;
    if (idx > 0) {
      // Drugi pas EPWA przecina pierwszy pod prawdziwym kątem względnym.
      const rel = ((rw.headingDeg - mainRunway.headingDeg) * Math.PI) / 180;
      runway.rotation.y = -rel;
      runway.position.x = -runwayLen * 0.08;
    }
    field.add(runway);
    // Światła krawędziowe pasa.
    const lightMat = new THREE.MeshBasicMaterial({ color: 0xffe9a8 });
    const lights = new THREE.InstancedMesh(new THREE.SphereGeometry(0.07, 6, 6), lightMat, 44);
    const m = new THREE.Matrix4();
    for (let i = 0; i < 22; i++) {
      const z = -len / 2 + (i / 21) * len;
      m.setPosition(-runwayWid / 2 - 0.16, 0.42, z);
      lights.setMatrixAt(i * 2, m);
      m.setPosition(runwayWid / 2 + 0.16, 0.42, z);
      lights.setMatrixAt(i * 2 + 1, m);
    }
    if (idx > 0) lights.rotation.y = runway.rotation.y;
    field.add(lights);
  });

  // Strona terminala: EPKK/EPWA po lewej (-X), EPGD po prawej (+X).
  const side = airport.icao === "EPGD" ? 1 : -1;
  const apronX = side * (runwayWid / 2 + 2.6);

  // Droga kołowania równoległa + łączniki, z żółtą linią środkową.
  const taxiway = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.1, runwayLen * 0.92), asphalt);
  taxiway.position.set(side * (runwayWid / 2 + 1.15), 0.32, 0);
  field.add(taxiway);
  const yellow = new THREE.MeshBasicMaterial({ color: 0xf2c230 });
  const taxiLine = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.02, runwayLen * 0.92), yellow);
  taxiLine.position.set(taxiway.position.x, 0.39, 0);
  field.add(taxiLine);
  for (const z of [-runwayLen * 0.32, 0, runwayLen * 0.32]) {
    const link = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.1, 0.8), asphalt);
    link.position.set(side * (runwayWid / 2 + 0.55), 0.32, z);
    field.add(link);
  }

  // Płyta postojowa z siatką betonu.
  const apronTex = canvasTexture(256, 256, (g) => {
    g.fillStyle = "#a7adb4";
    g.fillRect(0, 0, 256, 256);
    g.strokeStyle = "rgba(60,66,74,0.5)";
    g.lineWidth = 2;
    for (let i = 0; i <= 256; i += 42) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.stroke();
      g.beginPath(); g.moveTo(0, i); g.lineTo(256, i); g.stroke();
    }
  });
  apronTex.wrapS = apronTex.wrapT = THREE.RepeatWrapping;
  apronTex.repeat.set(3, 6);
  const apron = new THREE.Mesh(
    new THREE.BoxGeometry(3.4, 0.1, runwayLen * 0.62),
    new THREE.MeshStandardMaterial({ map: apronTex, roughness: 0.95 }),
  );
  apron.position.set(apronX, 0.32, -runwayLen * 0.04);
  field.add(apron);

  // Terminal + rękawy + zaparkowane samoloty.
  const terminal = terminalBuilding(1.7, runwayLen * 0.46, 1.35);
  terminal.position.set(apronX + side * 2.3, 0.35, -runwayLen * 0.04);
  field.add(terminal);
  const stands = airport.icao === "EPWA" ? 6 : 5;
  const liveries: [string, string][] =
    airport.icao === "EPKK"
      ? [["RYR", "B738"], ["WZZ", "A21N"], ["LOT", "E195"], ["RYR", "B38M"], ["ENT", "B738"]]
      : airport.icao === "EPWA"
        ? [["LOT", "B789"], ["LOT", "E195"], ["LOT", "B38M"], ["DLH", "A320"], ["KLM", "B738"], ["WZZ", "A21N"]]
        : [["WZZ", "A21N"], ["RYR", "B738"], ["LOT", "E195"], ["WZZ", "A320"], ["DLH", "A20N"]];
  for (let i = 0; i < stands; i++) {
    const z = -runwayLen * 0.04 - runwayLen * 0.19 + i * (runwayLen * 0.38) / Math.max(1, stands - 1);
    const jetway = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.34, 0.34), concrete);
    jetway.position.set(apronX + side * 1.25, 0.75, z);
    field.add(jetway);
    const [cs, tc] = liveries[i % liveries.length];
    const plane = parkedPlane(cs, tc, tc === "B789" ? 3.0 : 2.5);
    plane.position.set(apronX + side * 0.35, 0.72, z);
    plane.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    field.add(plane);
  }

  // Wieża kontroli.
  const tower = controlTower(2.3);
  tower.position.set(apronX + side * 3.4, 0.35, runwayLen * 0.16);
  field.add(tower);

  // Hangary i budynki techniczne.
  for (let i = 0; i < 3; i++) {
    const hangar = building(1.7, 0.85, 2.3, "#b9c0c7", "#6b7682");
    hangar.position.set(apronX + side * 2.6, 0.35, runwayLen * (0.3 + i * 0.11));
    field.add(hangar);
  }
  // Parking i droga dojazdowa przed terminalem.
  const parking = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.08, runwayLen * 0.36), mat("#565e68", 0.95));
  parking.position.set(apronX + side * 4.6, 0.3, -runwayLen * 0.04);
  field.add(parking);
  const carColors = ["#d8dde2", "#334155", "#b91c1c", "#1d4ed8", "#e5e7eb", "#111827"];
  const rand = rng(airport.icao.length * 977);
  for (let i = 0; i < 42; i++) {
    const car = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.34), mat(carColors[i % carColors.length], 0.5));
    car.position.set(
      apronX + side * (3.9 + rand() * 1.4),
      0.4,
      -runwayLen * 0.04 - runwayLen * 0.16 + rand() * runwayLen * 0.32,
    );
    field.add(car);
  }

  group.userData = { airport, field, runwayLen };
  return group;
}

/** Prosty znacznik lotniska bez szczegółowej makiety. */
export function buildAirportMarker(airport: AirportInfo): THREE.Group {
  const group = new THREE.Group();
  const pos = project(airport.lat, airport.lon);
  group.position.set(pos.x, 3.2, pos.z);
  const rw = airport.runways[0];
  const len = (rw.lengthM / 1000) * 3.2;
  const strip = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.14, len), mat("#3a4048", 0.95));
  strip.rotation.y = (-rw.headingDeg * Math.PI) / 180;
  const dot = new THREE.Mesh(
    new THREE.CircleGeometry(0.85, 20),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.85, side: THREE.DoubleSide }),
  );
  dot.rotation.x = -Math.PI / 2;
  dot.position.y = 0.12;
  group.add(strip, dot);
  return group;
}

export function buildAirports(): { group: THREE.Group; dioramas: Map<string, THREE.Group> } {
  const group = new THREE.Group();
  const dioramas = new Map<string, THREE.Group>();
  for (const airport of AIRPORTS) {
    if (airport.detailed) {
      const d = buildAirportDiorama(airport);
      dioramas.set(airport.icao, d);
      group.add(d);
    } else {
      group.add(buildAirportMarker(airport));
    }
  }
  return { group, dioramas };
}
