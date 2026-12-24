import * as THREE from "three";
import { AIRPORTS, CITIES, project } from "./geo";
import { POLAND_OUTLINE } from "./geo-data";
import {
  WORLD_BBOX,
  buildTileMosaic,
  demHeightAt,
  loadDem,
  terrainY,
  type BBox,
  type DemGrid,
  type MapLayerId,
} from "./tiles";
import type { Metar } from "./mechanics";

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export interface Ground {
  group: THREE.Group;
  dem: DemGrid | null;
  coverage: { satellite: number; map: number; dem: number };
  setLayer(layer: MapLayerId): void;
  setNightFactor(k: number): void;
  setAirspaceVisible(v: boolean): void;
  setCloudsVisible(v: boolean): void;
  updateClouds(metars: Metar[]): void;
  updateDetail(lat: number, lon: number, sizeKm: number, zoom: number, layer: MapLayerId): void;
  terrainYAt(lat: number, lon: number): number;
  tick(timeSec: number, camDist?: number): void;
}

function fallbackCanvas(): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 960;
  const g = c.getContext("2d")!;
  const grad = g.createLinearGradient(0, 0, 0, 960);
  grad.addColorStop(0, "#7fae6d");
  grad.addColorStop(1, "#8a8f5c");
  g.fillStyle = grad;
  g.fillRect(0, 0, 1024, 960);
  const rand = rng(20261224);
  for (let i = 0; i < 2200; i++) {
    g.fillStyle = ["#9dbb6f", "#b5c46e", "#7ea763", "#a8bd77"][i % 4];
    g.globalAlpha = 0.3 + rand() * 0.4;
    g.fillRect(rand() * 1024, rand() * 960, 14 + rand() * 40, 10 + rand() * 28);
  }
  return c;
}

/** Tekstura warstwy „Teren”: hipsometria + cieniowanie zboczy z DEM. */
function hypsometricCanvas(dem: DemGrid | null): HTMLCanvasElement {
  const W = 1024;
  const H = 960;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  const img = g.createImageData(W, H);
  const ramp: [number, [number, number, number]][] = [
    [-50, [46, 92, 140]],
    [0, [126, 178, 120]],
    [150, [150, 190, 110]],
    [300, [196, 198, 120]],
    [500, [214, 180, 110]],
    [800, [190, 140, 96]],
    [1200, [160, 118, 92]],
    [1800, [140, 124, 112]],
    [2600, [245, 246, 248]],
  ];
  const colorAt = (h: number): [number, number, number] => {
    for (let i = 1; i < ramp.length; i++) {
      if (h <= ramp[i][0]) {
        const [h0, c0] = ramp[i - 1];
        const [h1, c1] = ramp[i];
        const k = (h - h0) / (h1 - h0);
        return [
          c0[0] + (c1[0] - c0[0]) * k,
          c0[1] + (c1[1] - c0[1]) * k,
          c0[2] + (c1[2] - c0[2]) * k,
        ];
      }
    }
    return ramp[ramp.length - 1][1];
  };
  for (let y = 0; y < H; y++) {
    const lat = WORLD_BBOX.maxLat - (y / H) * (WORLD_BBOX.maxLat - WORLD_BBOX.minLat);
    for (let x = 0; x < W; x++) {
      const lon = WORLD_BBOX.minLon + (x / W) * (WORLD_BBOX.maxLon - WORLD_BBOX.minLon);
      const h = demHeightAt(dem, lat, lon);
      const hx = demHeightAt(dem, lat, lon + 0.02) - h;
      const hy = demHeightAt(dem, lat + 0.015, lon) - h;
      const shade = Math.max(0.55, Math.min(1.25, 1 - (hx + hy) / 260));
      const [r, gg, b] = colorAt(h);
      const i = (y * W + x) * 4;
      img.data[i] = r * shade;
      img.data[i + 1] = gg * shade;
      img.data[i + 2] = b * shade;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

let maxAnisotropy = 8;
function canvasTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  // Maksymalna anizotropia urządzenia + mipmapy: bez tego pochylona mapa
  // prążkuje i „pływa” (jeden z objawów zgłoszonych przez Maksa).
  tex.anisotropy = maxAnisotropy;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  return tex;
}

export async function buildGround(anisotropy = 8): Promise<Ground> {
  maxAnisotropy = Math.min(8, Math.max(1, anisotropy)); // >8 zabija swiftshader/słabsze GPU
  const group = new THREE.Group();
  // Mozaika bazowa z8/2560 px: na widoku całej Polski (ok. 360 px ekranu)
  // to więcej niż rozdzielczość telefonu, a start jest szybki; ostrość przy
  // przybliżeniu daje łatka LOD (z11–z14). Z9 blokowało start na telefonie.
  const [dem, satellite] = await Promise.all([
    loadDem(WORLD_BBOX, 8, 384, 336).catch(() => null),
    buildTileMosaic("satellite", WORLD_BBOX, 8, 2560, {
      enhance: true,
      dimOutsidePoland: true,
    }).catch(() => null),
  ]);
  const topoPromise = buildTileMosaic("map", WORLD_BBOX, 8, 2560, {
    dimOutsidePoland: true,
  }).catch(() => null);
  const coverage = {
    satellite: satellite?.coverage ?? 0,
    map: 0,
    dem: dem?.coverage ?? 0,
  };
  const textures: Record<MapLayerId, THREE.Texture> = {
    satellite: canvasTexture(
      satellite && satellite.coverage > 0.4 ? satellite.canvas : fallbackCanvas(),
    ),
    map: canvasTexture(fallbackCanvas()),
    terrain: canvasTexture(hypsometricCanvas(dem)),
    night: null as unknown as THREE.Texture,
  };
  textures.night = textures.satellite;
  // Warstwa „Mapa” doczytuje się w tle, żeby nie blokować startu.
  void topoPromise.then((topo) => {
    if (topo && topo.coverage > 0.4) {
      textures.map = canvasTexture(topo.canvas);
      coverage.map = topo.coverage;
    }
  });

  const terrainYAt = (lat: number, lon: number) => terrainY(demHeightAt(dem, lat, lon));

  // Siatka terenu z DEM.
  const widthKm = (WORLD_BBOX.maxLon - WORLD_BBOX.minLon) * 68.5;
  const heightKm = (WORLD_BBOX.maxLat - WORLD_BBOX.minLat) * 111.19;
  const center = project(
    (WORLD_BBOX.minLat + WORLD_BBOX.maxLat) / 2,
    (WORLD_BBOX.minLon + WORLD_BBOX.maxLon) / 2,
  );
  const segX = 288;
  const segY = 256;
  const geo = new THREE.PlaneGeometry(widthKm, heightKm, segX, segY);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + center.x;
    const z = pos.getZ(i) + center.z;
    const lon = 19.4 + x / 68.5;
    const lat = 52.0 - z / 111.19;
    pos.setX(i, x);
    pos.setZ(i, z);
    pos.setY(i, terrainYAt(lat, lon));
    uv[i * 2] = (lon - WORLD_BBOX.minLon) / (WORLD_BBOX.maxLon - WORLD_BBOX.minLon);
    uv[i * 2 + 1] = (lat - WORLD_BBOX.minLat) / (WORLD_BBOX.maxLat - WORLD_BBOX.minLat);
  }
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  // Cieniowanie zboczy w kolorach wierzchołków: rzeźba DEM (Tatry, Sudety,
  // Beskidy) ma być widoczna także na zdjęciu satelitarnym, bez niebieskiej mgły.
  {
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const lon = 19.4 + x / 68.5;
      const lat = 52.0 - z / 111.19;
      const h = demHeightAt(dem, lat, lon);
      const hx = demHeightAt(dem, lat, lon + 0.03) - h;
      const hy = demHeightAt(dem, lat + 0.022, lon) - h;
      const slope = Math.min(1, Math.hypot(hx, hy) / 420);
      const shade = 1 + slope * 0.16 * Math.sign(hx + hy || 1) + Math.min(0.1, Math.max(0, h - 700) / 9000);
      colors[i * 3] = shade;
      colors[i * 3 + 1] = shade;
      colors[i * 3 + 2] = shade;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  }
  const terrainMat = new THREE.MeshStandardMaterial({
    map: textures.satellite,
    roughness: 0.98,
    metalness: 0,
    vertexColors: true,
  });
  // Lekkie ocieplenie zdjęcia (zimowa satelita jest szarobrązowa).
  terrainMat.color.setRGB(1.13, 1.09, 1.0);
  const terrain = new THREE.Mesh(geo, terrainMat);
  terrain.receiveShadow = true;
  group.add(terrain);

  // Podstawa makiety (ziemia pod terenem, bez pływającej płyty).
  const base = new THREE.Mesh(
    new THREE.BoxGeometry(widthKm, 3, heightKm),
    new THREE.MeshStandardMaterial({ color: 0x4a4238, roughness: 1 }),
  );
  base.position.set(center.x, -2.1, center.z);
  group.add(base);

  // Bałtyk: tafla TYLKO nad morzem (kształt wybrzeża), pod poziomem lądu.
  // W v3 prostokąt 2800×2200 na cały świat z-fightował z nizinami Polski
  // i zalewał kraj niebieskim — stąd wrażenie mapy „pod wodą”.
  const waterUniforms = {
    uTime: { value: 0 },
    uNight: { value: 0 },
  };
  const coast: [number, number][] = [
    [10.5, 57.2], [27.5, 57.2], [27.5, 54.95], [23.8, 54.72],
    [22.35, 54.42], [21.2, 54.62], [19.9, 54.58], [18.95, 54.72],
    [18.05, 54.88], [16.95, 54.58], [15.65, 54.38], [14.65, 54.08],
    [13.95, 54.38], [10.5, 54.3],
  ];
  const waterShape = new THREE.Shape();
  coast.forEach(([lon, lat], i) => {
    const p = project(lat, lon);
    if (i === 0) waterShape.moveTo(p.x, -p.z);
    else waterShape.lineTo(p.x, -p.z);
  });
  waterShape.closePath();
  const waterGeo = new THREE.ShapeGeometry(waterShape);
  waterGeo.rotateX(-Math.PI / 2);
  const water = new THREE.Mesh(
    waterGeo,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: waterUniforms,
      vertexShader: `
        varying vec3 vWorld;
        void main(){ vec4 w=modelMatrix*vec4(position,1.0); vWorld=w.xyz;
          gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `
        varying vec3 vWorld;
        uniform float uTime; uniform float uNight;
        float wave(vec2 p){ return sin(p.x*0.11+uTime*0.35)*0.5+sin(p.y*0.16-uTime*0.28)*0.35+sin((p.x+p.y)*0.06+uTime*0.2)*0.4; }
        void main(){
          float w=wave(vWorld.xz);
          vec3 day=mix(vec3(0.07,0.23,0.36),vec3(0.16,0.38,0.52),0.5+0.3*w);
          vec3 night=mix(vec3(0.012,0.04,0.08),vec3(0.04,0.09,0.15),0.5+0.3*w);
          vec3 col=mix(day,night,uNight);
          float sparkle=smoothstep(1.02,1.25,w)*0.10*(1.0-uNight*0.6);
          gl_FragColor=vec4(col+sparkle,0.86);
        }`,
    }),
  );
  water.position.y = -0.28;
  water.renderOrder = 1;
  group.add(water);

  // Granica Polski — cienka jasna linia na terenie.
  const borderPts = POLAND_OUTLINE.map(([lon, lat]) => {
    const p = project(lat, lon);
    return new THREE.Vector3(p.x, terrainYAt(lat, lon) + 0.35, p.z);
  });
  // Wstęga granicy (linia 1 px znika na telefonie): jasny kontur kraju.
  {
    const verts: number[] = [];
    const idx: number[] = [];
    const W2 = 0.32;
    borderPts.forEach((p, i) => {
      const prev = borderPts[Math.max(0, i - 1)];
      const next = borderPts[Math.min(borderPts.length - 1, i + 1)];
      const dx = next.x - prev.x;
      const dz = next.z - prev.z;
      const len = Math.hypot(dx, dz) || 1;
      const nx = (-dz / len) * W2;
      const nz = (dx / len) * W2;
      verts.push(p.x - nx, p.y, p.z - nz, p.x + nx, p.y, p.z + nz);
      if (i > 0) {
        const a = (i - 1) * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    });
    const bg = new THREE.BufferGeometry();
    bg.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
    bg.setIndex(idx);
    const border = new THREE.Mesh(
      bg,
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    border.renderOrder = 2;
    group.add(border);
  }

  // Światła miast nocą.
  const rand = rng(5150);
  const lightPositions: number[] = [];
  for (const city of CITIES) {
    const p = project(city.lat, city.lon);
    const count = city.rank === 1 ? 260 : city.rank === 2 ? 120 : 45;
    const spread = city.rank === 1 ? 7 : city.rank === 2 ? 4.5 : 2.6;
    for (let i = 0; i < count; i++) {
      const a = rand() * Math.PI * 2;
      const d = Math.sqrt(rand()) * spread;
      const x = p.x + Math.cos(a) * d;
      const z = p.z + Math.sin(a) * d * 0.75;
      const lon = 19.4 + x / 68.5;
      const lat = 52.0 - z / 111.19;
      lightPositions.push(x, terrainYAt(lat, lon) + 0.28, z);
    }
  }
  const lightsGeo = new THREE.BufferGeometry();
  lightsGeo.setAttribute("position", new THREE.Float32BufferAttribute(lightPositions, 3));
  const spriteCanvas = document.createElement("canvas");
  spriteCanvas.width = spriteCanvas.height = 64;
  {
    const g = spriteCanvas.getContext("2d")!;
    const grad = g.createRadialGradient(32, 32, 2, 32, 32, 30);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.4, "rgba(255,255,255,0.55)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
  }
  const spriteTex = new THREE.CanvasTexture(spriteCanvas);
  const cityLightsMat = new THREE.PointsMaterial({
    color: 0xffc978,
    map: spriteTex,
    alphaTest: 0.01,
    size: 0.85,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  group.add(new THREE.Points(lightsGeo, cityLightsMat));

  // Gwiazdy.
  const starPos: number[] = [];
  for (let i = 0; i < 900; i++) {
    const a = rand() * Math.PI * 2;
    const el = Math.asin(rand() * 0.92 + 0.05);
    const r = 2600;
    starPos.push(
      Math.cos(a) * Math.cos(el) * r,
      Math.sin(el) * r,
      Math.sin(a) * Math.cos(el) * r,
    );
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute("position", new THREE.Float32BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({
    color: 0xdceaff,
    map: spriteTex,
    alphaTest: 0.01,
    size: 2.2,
    sizeAttenuation: false,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    fog: false,
  });
  group.add(new THREE.Points(starGeo, starMat));

  // Przestrzeń powietrzna (przybliżona): CTR/TMA wokół głównych lotnisk.
  const airspace = new THREE.Group();
  airspace.visible = false;
  for (const ap of AIRPORTS.filter((a) => a.detailed)) {
    const p = project(ap.lat, ap.lon);
    const y = terrainYAt(ap.lat, ap.lon);
    for (const [radius, height, color, opacity] of [
      [28, 16, 0x38bdf8, 0.1],
      [68, 30, 0x818cf8, 0.055],
    ] as const) {
      const cyl = new THREE.Mesh(
        new THREE.CylinderGeometry(radius, radius, height, 48, 1, true),
        new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      cyl.position.set(p.x, y + height / 2, p.z);
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(radius - 0.5, radius, 64),
        new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: opacity + 0.25,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(p.x, y + height, p.z);
      airspace.add(cyl, ring);
    }
  }
  group.add(airspace);

  // Chmury z METAR przy lotniskach: miękkie sprite'y, nie szare dyski/UFO.
  const clouds = new THREE.Group();
  clouds.visible = true;
  group.add(clouds);
  const cloudCanvas = document.createElement("canvas");
  cloudCanvas.width = cloudCanvas.height = 256;
  {
    const g = cloudCanvas.getContext("2d")!;
    const crand0 = rng(4242);
    for (let i = 0; i < 26; i++) {
      const cx = 50 + crand0() * 156;
      const cy = 96 + crand0() * 64;
      const r = 26 + crand0() * 46;
      const grad = g.createRadialGradient(cx, cy, 2, cx, cy, r);
      grad.addColorStop(0, "rgba(255,255,255,0.20)");
      grad.addColorStop(0.6, "rgba(255,255,255,0.09)");
      grad.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = grad;
      g.beginPath();
      g.arc(cx, cy, r, 0, Math.PI * 2);
      g.fill();
    }
  }
  const cloudTex = new THREE.CanvasTexture(cloudCanvas);
  cloudTex.colorSpace = THREE.SRGBColorSpace;
  const updateClouds = (metars: Metar[]) => {
    clouds.clear();
    const crand = rng(777);
    for (const m of metars) {
      const ap = AIRPORTS.find((a) => a.icao === m.icao);
      if (!ap || !m.clouds.length) continue;
      const cover = m.clouds[0].cover;
      const amount = cover === "OVC" || cover === "VV" ? 8 : cover === "BKN" ? 6 : cover === "SCT" ? 4 : 2;
      const baseFt = m.clouds[0].baseFt ?? 3000;
      const p = project(ap.lat, ap.lon);
      // Wysoko i daleko od makiety: chmura ma być tłem, nie plackiem nad pasem.
      const y = terrainYAt(ap.lat, ap.lon) + 13 + Math.sqrt(baseFt) * 0.14;
      for (let i = 0; i < amount; i++) {
        const mat = new THREE.SpriteMaterial({
          map: cloudTex,
          transparent: true,
          opacity: 0.32 + crand() * 0.25,
          depthWrite: false,
        });
        const sprite = new THREE.Sprite(mat);
        const w = 20 + crand() * 22;
        sprite.scale.set(w, w * 0.27, 1);
        sprite.position.set(
          p.x + (crand() - 0.5) * 95,
          y + crand() * 4,
          p.z + (crand() - 0.5) * 75,
        );
        sprite.renderOrder = 5;
        clouds.add(sprite);
      }
    }
  };

  /* Łatka szczegółów (LOD): wyższa rozdzielczość wokół celu kamery. */
  const detailMat = new THREE.MeshStandardMaterial({
    roughness: 0.98,
    transparent: true,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  detailMat.color.setRGB(1.13, 1.09, 1.0);
  const alphaCanvas = document.createElement("canvas");
  alphaCanvas.width = alphaCanvas.height = 256;
  {
    const g = alphaCanvas.getContext("2d")!;
    const grad = g.createRadialGradient(128, 128, 96, 128, 128, 128);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.85, "rgba(255,255,255,1)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 256);
  }
  detailMat.alphaMap = new THREE.CanvasTexture(alphaCanvas);
  let detailMesh: THREE.Mesh | null = null;
  let detailKey = "";
  let detailLoading = "";
  const detailCache = new Map<string, THREE.CanvasTexture>();

  const updateDetail = (lat: number, lon: number, sizeKm: number, zoom: number, layer: MapLayerId) => {
    if (layer === "terrain") {
      if (detailMesh) detailMesh.visible = false;
      return;
    }
    const srcLayer = layer === "map" ? "map" : "satellite";
    const key = `${srcLayer}/${zoom}/${lat.toFixed(2)}/${lon.toFixed(2)}/${Math.round(sizeKm)}`;
    if (key === detailKey || key === detailLoading) return;
    detailLoading = key;
    const bbox: BBox = {
      minLon: lon - sizeKm / 2 / 68.5,
      maxLon: lon + sizeKm / 2 / 68.5,
      minLat: lat - sizeKm / 2 / 111.19,
      maxLat: lat + sizeKm / 2 / 111.19,
    };
    const apply = (tex: THREE.CanvasTexture) => {
      if (detailLoading !== key) return;
      detailKey = key;
      detailLoading = "";
      detailMat.map = tex;
      detailMat.needsUpdate = true;
      const seg = 72;
      const g = new THREE.PlaneGeometry(sizeKm, sizeKm, seg, seg);
      g.rotateX(-Math.PI / 2);
      const pp = g.attributes.position;
      const c = project(lat, lon);
      for (let i = 0; i < pp.count; i++) {
        const x = pp.getX(i) + c.x;
        const z = pp.getZ(i) + c.z;
        const vLon = 19.4 + x / 68.5;
        const vLat = 52.0 - z / 111.19;
        pp.setX(i, x);
        pp.setZ(i, z);
        pp.setY(i, terrainYAt(vLat, vLon) + 0.2);
      }
      g.computeVertexNormals();
      if (!detailMesh) {
        detailMesh = new THREE.Mesh(g, detailMat);
        detailMesh.receiveShadow = true;
        group.add(detailMesh);
      } else {
        detailMesh.geometry.dispose();
        detailMesh.geometry = g;
      }
      detailMesh.visible = true;
    };
    const cached = detailCache.get(key);
    if (cached) {
      apply(cached);
      return;
    }
    buildTileMosaic(srcLayer, bbox, zoom, 2048, { enhance: srcLayer === "satellite" })
      .then((mosaic) => {
        if (mosaic.coverage < 0.35) {
          detailLoading = "";
          return;
        }
        const tex = canvasTexture(mosaic.canvas);
        detailCache.set(key, tex);
        if (detailCache.size > 8) {
          const first = detailCache.keys().next().value as string;
          detailCache.get(first)?.dispose();
          detailCache.delete(first);
        }
        apply(tex);
      })
      .catch(() => {
        detailLoading = "";
      });
  };

  let currentLayer: MapLayerId = "satellite";
  let cloudsUserVisible = true;
  return {
    group,
    dem,
    coverage,
    terrainYAt,
    setLayer(layer) {
      currentLayer = layer;
      terrainMat.map = textures[layer];
      if (layer === "night") terrainMat.color.setRGB(0.42, 0.5, 0.66);
      else terrainMat.color.setRGB(1.13, 1.09, 1.0);
      detailMat.color.copy(terrainMat.color);
      terrainMat.needsUpdate = true;
      if (detailMesh) detailMesh.visible = layer !== "terrain";
      detailKey = "";
    },
    setNightFactor(k) {
      waterUniforms.uNight.value = k;
      cityLightsMat.opacity = k * 0.95;
      starMat.opacity = k * 0.9;
      if (currentLayer !== "night") {
        const v = 1 - k * 0.42;
        terrainMat.color.setRGB(v * 1.13, v * 1.09, Math.min(1, v + k * 0.05));
        detailMat.color.copy(terrainMat.color);
      }
    },
    setAirspaceVisible(v) {
      airspace.visible = v;
    },
    setCloudsVisible(v) {
      cloudsUserVisible = v;
      clouds.visible = v;
    },
    updateClouds,
    updateDetail,
    tick(timeSec, camDist = 800) {
      waterUniforms.uTime.value = timeSec;
      // Chmury tylko na bliskich kadrach: na widoku Polski setki dużych
      // przezroczystych sprite'ów zabijały wydajność (overdraw).
      clouds.visible = cloudsUserVisible && camDist < 650;
      cityLightsMat.size = Math.min(1.7, Math.max(0.12, camDist * 0.0012));
    },
  };
}
