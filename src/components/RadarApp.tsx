"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { AIRPORTS, CITIES, project, unproject, type AirportInfo } from "@/lib/geo";
import { POLAND_OUTLINE } from "@/lib/geo-data";
import {
  aircraftModelLength,
  airlineName,
  declutterLabels,
  flightPhase,
  isMilitaryType,
  labelPriority,
  liveryFor,
  matchesFilter,
  searchAircraft,
  type LabelCandidate,
} from "@/lib/aircraft-logic";
import {
  ReplayBuffer,
  altitudeProfile,
  decodeMetarPl,
  detectAlerts,
  flightStats,
  nearestAirport,
  runwayInUse,
  type FlightAlert,
  type Metar,
} from "@/lib/mechanics";
import { buildGround, type Ground } from "@/lib/ground";
import { LAYER_ATTRIBUTION, type MapLayerId } from "@/lib/tiles";
import { sunDirection, sunPosition } from "@/lib/sun";
import {
  AIRPORT_SCALE,
  buildAirports,
  buildCityMarkers,
  createAircraftModel,
  realLengthKm,
} from "@/lib/scene";
import type { Aircraft, AircraftFeed, CameraMode, FilterId } from "@/lib/types";

const FILTERS: { id: FilterId; label: string }[] = [
  { id: "all", label: "Wszystkie" },
  { id: "airlines", label: "Linie lotnicze" },
  { id: "military", label: "Wojskowe" },
  { id: "landing", label: "Lądujące" },
  { id: "takeoff", label: "Startujące" },
];

function phaseLabel(a: Aircraft): string {
  switch (flightPhase(a)) {
    case "landing": return "Lądowanie";
    case "takeoff": return "Start";
    case "cruise": return "Przelot";
    case "ground": return "Na ziemi";
    default: return "—";
  }
}

const VIEWS: { id: CameraMode; label: string; icon: string }[] = [
  { id: "poland", label: "Polska", icon: "🗺️" },
  { id: "airport", label: "Lotnisko", icon: "🛬" },
  { id: "tower", label: "Wieża", icon: "🗼" },
  { id: "spotter", label: "Spotter", icon: "📸" },
  { id: "chase", label: "Za samolotem", icon: "✈️" },
  { id: "cockpit", label: "Kokpit", icon: "🧑‍✈️" },
];

const LAYERS: { id: MapLayerId; label: string; icon: string }[] = [
  { id: "satellite", label: "Satelita", icon: "🛰️" },
  { id: "terrain", label: "Teren", icon: "⛰️" },
  { id: "map", label: "Mapa", icon: "🗺️" },
  { id: "night", label: "Noc", icon: "🌙" },
];

interface LabelState {
  id: string;
  kind: "plane" | "city" | "airport" | "cluster";
  text: string;
  sub?: string;
  x: number;
  y: number;
  hex?: string;
  icao?: string;
  military?: boolean;
  selected?: boolean;
  clusterX?: number;
  clusterZ?: number;
}

interface PlaneObject {
  group: THREE.Group;
  model: THREE.Group;
  key: string;
  lat: number;
  lon: number;
  altFt: number | null;
  trackDeg: number | null;
  trackRate: number;
  lastSeen: number;
}

function fmtAlt(a: Aircraft): string {
  if (a.onGround) return "na ziemi";
  if (a.altFt === null) return "—";
  return `${Math.round(a.altFt).toLocaleString("pl-PL")} ft`;
}
function fmtSpeed(a: Aircraft): string {
  if (a.groundSpeedKt === null) return "—";
  return `${Math.round(a.groundSpeedKt)} kt (${Math.round(a.groundSpeedKt * 1.852)} km/h)`;
}
/** Wysokość sceny (km) z wysokości lotu — skompresowana dla czytelności. */
function altitudeY(altFt: number | null, groundY: number): number {
  if (altFt === null || altFt <= 0) return groundY + 0.55;
  const km = altFt * 0.0003048;
  return groundY + 0.55 + Math.pow(km, 0.72) * 5.2;
}
function fmtClock(ms: number): string {
  return new Date(ms).toLocaleTimeString("pl-PL", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export default function RadarApp() {
  const mountRef = useRef<HTMLDivElement>(null);
  const minimapRef = useRef<HTMLCanvasElement>(null);
  const [feed, setFeed] = useState<AircraftFeed | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [filter, setFilter] = useState<FilterId>("all");
  const [mode, setMode] = useState<CameraMode>("poland");
  const [airportIcao, setAirportIcao] = useState("EPKK");
  const [selectedHex, setSelectedHex] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [labels, setLabels] = useState<LabelState[]>([]);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const [showLayers, setShowLayers] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [layer, setLayer] = useState<MapLayerId>("satellite");
  const [quality, setQuality] = useState<"high" | "perf">("high");
  const [scaleMode, setScaleMode] = useState<"readable" | "realistic">("readable");
  const [showAirspace, setShowAirspace] = useState(false);
  const [showClouds, setShowClouds] = useState(true);
  const [metars, setMetars] = useState<Metar[]>([]);
  const [alerts, setAlerts] = useState<FlightAlert[]>([]);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [tour, setTour] = useState(false);
  const [groundReady, setGroundReady] = useState(false);
  const [replay, setReplay] = useState<{ at: number; playing: boolean; speed: number } | null>(null);
  const [replayTick, setReplayTick] = useState(0);

  const bufferRef = useRef(new ReplayBuffer());
  const prevAircraftRef = useRef<Aircraft[]>([]);
  const stateRef = useRef({ mode, airportIcao, selectedHex, filter, layer, scaleMode, replay, tour });
  stateRef.current = { mode, airportIcao, selectedHex, filter, layer, scaleMode, replay, tour };
  const feedRef = useRef<AircraftFeed | null>(null);
  feedRef.current = feed;
  const displayRef = useRef<Aircraft[]>([]);
  const threeRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    ground: Ground | null;
    planes: Map<string, PlaneObject>;
    sun: THREE.DirectionalLight;
    hemi: THREE.HemisphereLight;
    ambient: THREE.AmbientLight;
    fly: {
      fromPos: THREE.Vector3;
      toPos: THREE.Vector3;
      fromTgt: THREE.Vector3;
      toTgt: THREE.Vector3;
      start: number;
      dur: number;
    } | null;
    trail: THREE.Line | null;
    predicted: THREE.Line | null;
    contrails: THREE.Group;
    shadowBlobs: THREE.InstancedMesh;
  } | null>(null);

  const airport = AIRPORTS.find((a) => a.icao === airportIcao) ?? AIRPORTS[0];

  /* ---------- dane na żywo / replay ---------- */
  const displayAircraft = useMemo(() => {
    void replayTick;
    if (!feed) return [];
    if (!replay) return feed.aircraft;
    return bufferRef.current.atTime(replay.at);
  }, [feed, replay, replayTick]);
  displayRef.current = displayAircraft;

  const aircraft = displayAircraft;
  const filtered = useMemo(
    () => aircraft.filter((a) => matchesFilter(a, filter)),
    [aircraft, filter],
  );
  const counts = useMemo(
    () => ({ total: aircraft.length, filtered: filtered.length }),
    [aircraft, filtered],
  );
  const selected = useMemo(
    () => aircraft.find((a) => a.hex === selectedHex) ?? null,
    [aircraft, selectedHex],
  );
  const ageSec = feed ? Math.max(0, Math.round((nowMs - feed.fetchedAt) / 1000)) : null;
  const stale = ageSec !== null && ageSec > 25 && !replay;

  useEffect(() => {
    if (!alerts.length) return;
    const id = window.setTimeout(
      () => setAlerts((prev) => prev.filter((a) => Date.now() - a.at < 30000)),
      30000,
    );
    return () => window.clearTimeout(id);
  }, [alerts]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const res = await fetch("/api/aircraft", { cache: "no-store" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as AircraftFeed;
        if (cancelled) return;
        bufferRef.current.push(data.fetchedAt, data.aircraft);
        const events = detectAlerts(prevAircraftRef.current, data.aircraft, data.fetchedAt);
        prevAircraftRef.current = data.aircraft;
        if (events.length) {
          setAlerts((prev) => [...events, ...prev].slice(0, 6));
          if (typeof Notification !== "undefined" && Notification.permission === "granted") {
            for (const e of events.slice(0, 2)) {
              new Notification("Radar 3D Polska", { body: e.text });
            }
          }
        }
        setFeed(data);
        setFetchError(null);
      } catch (e) {
        if (!cancelled) setFetchError(e instanceof Error ? e.message : "błąd sieci");
      }
    };
    load();
    const id = window.setInterval(load, 8000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const res = await fetch("/api/metar", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as { metars: Metar[] };
        if (!cancelled) setMetars(data.metars);
      } catch {
        /* pogoda jest dodatkiem — bez niej radar działa dalej */
      }
    };
    load();
    const id = window.setInterval(load, 5 * 60 * 1000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, []);

  useEffect(() => {
    try {
      const fav = JSON.parse(localStorage.getItem("radar3d-favorites") ?? "[]") as string[];
      if (Array.isArray(fav)) setFavorites(fav);
      const q = localStorage.getItem("radar3d-quality");
      if (q === "high" || q === "perf") setQuality(q);
      else if ((navigator.hardwareConcurrency ?? 8) <= 4) setQuality("perf");
    } catch {
      /* localStorage może być niedostępne */
    }
    const params = new URLSearchParams(window.location.search);
    const hex = params.get("lot");
    const view = params.get("widok") as CameraMode | null;
    const lay = params.get("warstwa") as MapLayerId | null;
    if (hex) {
      setSelectedHex(hex.toLowerCase());
      setSheetOpen(true);
    }
    if (view && VIEWS.some((v) => v.id === view)) setMode(view);
    if (lay && LAYERS.some((l) => l.id === lay)) setLayer(lay);
  }, []);

  // Odtwarzanie replayu.
  useEffect(() => {
    if (!replay?.playing) return;
    const id = window.setInterval(() => {
      setReplay((r) => {
        if (!r) return r;
        const next = r.at + 1000 * r.speed;
        const latest = bufferRef.current.latest;
        if (!latest || next >= latest) return null; // koniec = powrót do LIVE
        return { ...r, at: next };
      });
      setReplayTick((t) => t + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [replay?.playing]);

  const toggleFavorite = useCallback((hex: string) => {
    setFavorites((prev) => {
      const next = prev.includes(hex) ? prev.filter((h) => h !== hex) : [...prev, hex];
      try {
        localStorage.setItem("radar3d-favorites", JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  const shareSelected = useCallback(async () => {
    const url = new URL(window.location.href);
    if (selectedHex) url.searchParams.set("lot", selectedHex);
    url.searchParams.set("widok", mode);
    url.searchParams.set("warstwa", layer);
    const text = selected
      ? `✈️ ${selected.callsign ?? selected.registration ?? selected.hex.toUpperCase()} nad Polską — Radar 3D Polska`
      : "Radar 3D Polska — samoloty na żywo";
    try {
      if (navigator.share) {
        await navigator.share({ title: "Radar 3D Polska", text, url: url.toString() });
      } else {
        await navigator.clipboard.writeText(url.toString());
        setToast("Link skopiowany 📋");
        window.setTimeout(() => setToast(null), 2600);
      }
    } catch {
      /* użytkownik anulował udostępnianie */
    }
  }, [selectedHex, mode, layer, selected]);

  /* ---------- scena 3D ---------- */
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x9fc7e8);
    scene.fog = new THREE.FogExp2(0xbcd6ea, 0.00042);
    const camera = new THREE.PerspectiveCamera(
      50,
      mount.clientWidth / mount.clientHeight,
      0.05,
      7000,
    );
    camera.position.set(0, 1460, 985);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0, -75);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI * 0.495;
    controls.minDistance = 2.2;
    controls.maxDistance = 2100;
    controls.update();

    const hemi = new THREE.HemisphereLight(0xcfe6ff, 0x6b7a5a, 0.95);
    const ambient = new THREE.AmbientLight(0xffffff, 0.32);
    const sun = new THREE.DirectionalLight(0xfff2dd, 2.3);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 2600;
    const sc = sun.shadow.camera as THREE.OrthographicCamera;
    sc.left = -260;
    sc.right = 260;
    sc.top = 260;
    sc.bottom = -260;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 2.2;
    scene.add(hemi, ambient, sun, sun.target);

    const shadowBlobs = new THREE.InstancedMesh(
      new THREE.CircleGeometry(1, 20),
      new THREE.MeshBasicMaterial({ color: 0x0a1622, transparent: true, opacity: 0.3, depthWrite: false }),
      400,
    );
    shadowBlobs.rotation.x = 0; // macierze instancji ustawiają orientację
    shadowBlobs.frustumCulled = false;
    scene.add(shadowBlobs);
    const contrails = new THREE.Group();
    scene.add(contrails);

    const three: NonNullable<typeof threeRef.current> = {
      renderer,
      scene,
      camera,
      controls,
      ground: null,
      planes: new Map(),
      sun,
      hemi,
      ambient,
      fly: null,
      trail: null,
      predicted: null,
      contrails,
      shadowBlobs,
    };
    threeRef.current = three;

    let disposed = false;
    buildGround().then((ground) => {
      if (disposed) return;
      three.ground = ground;
      scene.add(ground.group);
      const { group: airportsGroup } = buildAirports(ground.terrainYAt);
      scene.add(airportsGroup);
      scene.add(buildCityMarkers(ground.terrainYAt));
      ground.setLayer(stateRef.current.layer);
      setGroundReady(true);
    });

    const onResize = () => {
      camera.aspect = mount.clientWidth / mount.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(mount.clientWidth, mount.clientHeight);
    };
    window.addEventListener("resize", onResize);
    return () => {
      disposed = true;
      window.removeEventListener("resize", onResize);
      renderer.dispose();
      mount.removeChild(renderer.domElement);
      threeRef.current = null;
    };
  }, []);

  // Słońce wg prawdziwej godziny w Polsce + warstwa nocna.
  useEffect(() => {
    const t = threeRef.current;
    if (!t || !groundReady) return;
    const apply = () => {
      const sunPos = sunPosition(new Date(), 52.0, 19.4);
      const forcedNight = stateRef.current.layer === "night";
      const elev = forcedNight ? -18 : sunPos.elevationDeg;
      const nightFactor = THREE.MathUtils.clamp((2 - elev) / 14, 0, 1);
      const dir = sunDirection(
        { ...sunPos, elevationDeg: Math.max(elev, -8) },
        1500,
      );
      t.sun.position.copy(dir);
      t.sun.target.position.set(0, 0, 0);
      const warm = sunPos.phase === "golden" && !forcedNight;
      t.sun.color.set(warm ? 0xffb36b : 0xfff2dd);
      t.sun.intensity = forcedNight ? 0.25 : THREE.MathUtils.clamp(0.35 + elev / 22, 0.25, 2.4);
      t.hemi.intensity = 0.95 - nightFactor * 0.38;
      t.ambient.intensity = 0.34 - nightFactor * 0.08;
      const day = new THREE.Color(warm ? 0xf2c49b : 0x9fc7e8);
      const night = new THREE.Color(0x060d1c);
      const bg = day.lerp(night, nightFactor);
      t.scene.background = bg;
      if (t.scene.fog) t.scene.fog.color.copy(bg);
      t.ground?.setNightFactor(nightFactor);
    };
    apply();
    const id = window.setInterval(apply, 60000);
    return () => window.clearInterval(id);
  }, [groundReady, layer]);

  useEffect(() => {
    const t = threeRef.current;
    if (!t?.ground) return;
    t.ground.setLayer(layer);
  }, [layer, groundReady]);

  useEffect(() => {
    threeRef.current?.ground?.setAirspaceVisible(showAirspace);
  }, [showAirspace, groundReady]);

  useEffect(() => {
    threeRef.current?.ground?.setCloudsVisible(showClouds);
  }, [showClouds, groundReady]);

  useEffect(() => {
    threeRef.current?.ground?.updateClouds(metars);
  }, [metars, groundReady]);

  useEffect(() => {
    const t = threeRef.current;
    if (!t) return;
    t.renderer.setPixelRatio(
      quality === "high" ? Math.min(window.devicePixelRatio, 2) : Math.min(window.devicePixelRatio, 1.4),
    );
    t.renderer.shadowMap.enabled = quality === "high";
    t.sun.castShadow = quality === "high";
    try {
      localStorage.setItem("radar3d-quality", quality);
    } catch {
      /* ignore */
    }
  }, [quality, groundReady]);

  const flyTo = useCallback((pos: THREE.Vector3, target: THREE.Vector3, dur = 1700) => {
    const t = threeRef.current;
    if (!t) return;
    t.fly = {
      fromPos: t.camera.position.clone(),
      toPos: pos,
      fromTgt: t.controls.target.clone(),
      toTgt: target,
      start: performance.now(),
      dur,
    };
  }, []);

  const selectAircraft = useCallback(
    (hex: string, openSheet = true) => {
      setSelectedHex(hex);
      if (openSheet) setSheetOpen(true);
      const a = displayRef.current.find((x) => x.hex === hex);
      const t = threeRef.current;
      if (a && t && stateRef.current.mode === "poland") {
        const p = project(a.lat, a.lon);
        const gy = t.ground?.terrainYAt(a.lat, a.lon) ?? 0;
        const y = altitudeY(a.altFt, gy);
        flyTo(new THREE.Vector3(p.x - 55, y + 62, p.z + 105), new THREE.Vector3(p.x, y, p.z));
        setMode("airport");
      }
    },
    [flyTo],
  );

  const goToMode = useCallback(
    (next: CameraMode, ap: AirportInfo = airport, hex: string | null = selectedHex) => {
      setMode(next);
      setTour(false);
      if (next === "chase" || next === "cockpit") setSheetOpen(false);
      const t = threeRef.current;
      if (!t) return;
      const gy = t.ground?.terrainYAt(ap.lat, ap.lon) ?? 0;
      const c = project(ap.lat, ap.lon);
      const heading = (ap.runways[0].headingDeg * Math.PI) / 180;
      const fwd = new THREE.Vector2(Math.sin(heading), -Math.cos(heading));
      if (next === "poland") {
        flyTo(new THREE.Vector3(0, 1460, 985), new THREE.Vector3(0, 0, -75));
      } else if (next === "airport") {
        const dist = ap.detailed ? 41 : 60;
        flyTo(
          new THREE.Vector3(c.x - fwd.x * dist * 0.55, gy + dist * 0.72, c.z - fwd.y * dist * 0.55 + dist * 0.42),
          new THREE.Vector3(c.x, gy, c.z),
        );
      } else if (next === "tower") {
        flyTo(
          new THREE.Vector3(c.x - fwd.x * 5.5, gy + 3.4, c.z - fwd.y * 5.5 + 3),
          new THREE.Vector3(c.x + fwd.x * 14, gy + 0.6, c.z + fwd.y * 14),
        );
      } else if (next === "spotter") {
        flyTo(
          new THREE.Vector3(c.x - fwd.x * 11, gy + 1.5, c.z - fwd.y * 11 + 4.5),
          new THREE.Vector3(c.x, gy + 1.2, c.z),
        );
      } else if (next === "chase" || next === "cockpit") {
        const targetHex =
          hex ??
          [...displayRef.current]
            .filter((a) => !a.onGround)
            .sort((a, b) => (b.altFt ?? 0) - (a.altFt ?? 0))[0]?.hex ??
          null;
        if (targetHex) {
          setSelectedHex(targetHex);
          const a = displayRef.current.find((x) => x.hex === targetHex);
          if (a) {
            const p = project(a.lat, a.lon);
            const y = altitudeY(a.altFt, t.ground?.terrainYAt(a.lat, a.lon) ?? 0);
            const track = ((a.trackDeg ?? 0) * Math.PI) / 180;
            const back = next === "chase" ? 7.5 : 0.4;
            flyTo(
              new THREE.Vector3(
                p.x - Math.sin(track) * back,
                y + (next === "chase" ? 2.4 : 0.35),
                p.z + Math.cos(track) * back,
              ),
              new THREE.Vector3(p.x + Math.sin(track) * 8, y, p.z - Math.cos(track) * 8),
              1300,
            );
          }
        } else {
          setToast("Brak samolotu w powietrzu w ostatnim odczycie.");
          window.setTimeout(() => setToast(null), 3000);
        }
      }
    },
    [airport, selectedHex, flyTo],
  );

  /* ---------- pętla renderowania ---------- */
  useEffect(() => {
    let raf = 0;
    let lastLabelAt = 0;
    let lastDetailAt = 0;
    let lastTrailAt = 0;
    let lastMinimapAt = 0;
    const v3 = new THREE.Vector3();
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const eul = new THREE.Euler();
    const scl = new THREE.Vector3();

    const loop = () => {
      raf = requestAnimationFrame(loop);
      const t = threeRef.current;
      const mount = mountRef.current;
      if (!t || !mount) return;
      const st = stateRef.current;
      const now = performance.now();
      const timeSec = now / 1000;

      if (t.fly) {
        const k = Math.min(1, (now - t.fly.start) / t.fly.dur);
        const e = 1 - Math.pow(1 - k, 3);
        t.camera.position.lerpVectors(t.fly.fromPos, t.fly.toPos, e);
        t.controls.target.lerpVectors(t.fly.fromTgt, t.fly.toTgt, e);
        if (k >= 1) t.fly = null;
      }
      t.controls.update();
      t.ground?.tick(timeSec, t.camera.position.distanceTo(t.controls.target));
      const camDistNow = t.camera.position.distanceTo(t.controls.target);
      t.sun.castShadow = camDistNow < 430;

      const data = displayRef.current.filter((a) => matchesFilter(a, st.filter));
      const camDist = t.camera.position.distanceTo(t.controls.target);
      const groundYAt = (lat: number, lon: number) => t.ground?.terrainYAt(lat, lon) ?? 0;

      // Synchronizacja modeli samolotów.
      const seen = new Set<string>();
      let blobIdx = 0;
      for (const a of data) {
        seen.add(a.hex);
        let obj = t.planes.get(a.hex);
        const modelKey = `${liveryFor(a).name}|${a.typeCode ?? ""}|${a.military}`;
        if (!obj || obj.key !== modelKey) {
          if (obj) t.scene.remove(obj.group);
          const group = new THREE.Group();
          const model = createAircraftModel(a);
          group.add(model);
          t.scene.add(group);
          obj = {
            group,
            model,
            key: modelKey,
            lat: a.lat,
            lon: a.lon,
            altFt: a.altFt,
            trackDeg: a.trackDeg,
            trackRate: 0,
            lastSeen: now,
          };
          t.planes.set(a.hex, obj);
        }
        // Prędkość zmiany kursu -> przechył w zakręcie.
        if (obj.trackDeg !== null && a.trackDeg !== null && now > obj.lastSeen) {
          let d = a.trackDeg - obj.trackDeg;
          if (d > 180) d -= 360;
          if (d < -180) d += 360;
          const rate = d / Math.max(1, (now - obj.lastSeen) / 1000);
          obj.trackRate = obj.trackRate * 0.7 + rate * 0.3;
        }
        obj.trackDeg = a.trackDeg;
        obj.lastSeen = now;

        // Płynna interpolacja z ekstrapolacją wg prędkości.
        const feedAge = st.replay ? 0 : Math.min(12, (Date.now() - (feedRef.current?.fetchedAt ?? Date.now())) / 1000);
        let lat = a.lat;
        let lon = a.lon;
        if (!a.onGround && a.groundSpeedKt && a.trackDeg !== null && feedAge > 0.5) {
          const distKm = a.groundSpeedKt * 1.852 * (feedAge / 3600);
          const tr = (a.trackDeg * Math.PI) / 180;
          lat += (Math.cos(tr) * distKm) / 111.19;
          lon += (Math.sin(tr) * distKm) / 68.5;
        }
        obj.lat += (lat - obj.lat) * 0.14;
        obj.lon += (lon - obj.lon) * 0.14;
        obj.altFt = a.altFt;
        const p = project(obj.lat, obj.lon);
        const gy = groundYAt(obj.lat, obj.lon);
        const y = altitudeY(a.altFt, gy);
        obj.group.position.set(p.x, y, p.z);
        const scale =
          st.scaleMode === "realistic"
            ? realLengthKm(a) * (camDist < 90 ? AIRPORT_SCALE : 16)
            : aircraftModelLength(camDist, 42);
        obj.group.scale.setScalar(Math.max(0.12, scale));
        const track = ((a.trackDeg ?? 0) * Math.PI) / 180;
        const bank = THREE.MathUtils.clamp(-obj.trackRate * 0.055, -0.5, 0.5);
        const pitch =
          a.verticalRateFpm !== null && !a.onGround
            ? THREE.MathUtils.clamp(-a.verticalRateFpm / 9000, -0.22, 0.22)
            : 0;
        obj.model.rotation.set(pitch, -track, bank, "YXZ");
        obj.group.visible = true;

        // Światła: strobe błyska, beacon pulsuje.
        const strobeOn = timeSec % 1.4 < 0.07 || (timeSec % 1.4 > 0.16 && timeSec % 1.4 < 0.23);
        const beaconOn = Math.sin(timeSec * 4.2) > 0.25;
        obj.model.traverse((o) => {
          if (o.name === "strobe") o.visible = strobeOn;
          else if (o.name === "beacon") o.visible = beaconOn;
        });

        // Cień-blob na ziemi.
        if (blobIdx < 400) {
          const altK = THREE.MathUtils.clamp(1 - ((a.altFt ?? 0) / 42000), 0.25, 1);
          eul.set(-Math.PI / 2, 0, 0);
          q.setFromEuler(eul);
          scl.set(scale * 0.62 * (2 - altK), scale * 0.62 * (2 - altK), 1);
          m4.compose(new THREE.Vector3(p.x, gy + 0.32, p.z), q, scl);
          t.shadowBlobs.setMatrixAt(blobIdx++, m4);
        }
      }
      for (const [hex, obj] of t.planes) {
        if (!seen.has(hex)) {
          obj.group.visible = false;
          if (now - obj.lastSeen > 90000) {
            t.scene.remove(obj.group);
            t.planes.delete(hex);
          }
        }
      }
      t.shadowBlobs.count = blobIdx;
      t.shadowBlobs.instanceMatrix.needsUpdate = true;

      // Kamera podążająca: chase / kokpit.
      if ((st.mode === "chase" || st.mode === "cockpit") && st.selectedHex && !t.fly) {
        const obj = t.planes.get(st.selectedHex);
        const a = data.find((x) => x.hex === st.selectedHex);
        if (obj && a) {
          const track = ((a.trackDeg ?? 0) * Math.PI) / 180;
          const pos = obj.group.position;
          if (st.mode === "chase") {
            v3.set(pos.x - Math.sin(track) * 5.2, pos.y + 1.7, pos.z + Math.cos(track) * 5.2);
            t.camera.position.lerp(v3, 0.06);
            t.controls.target.lerp(
              new THREE.Vector3(pos.x + Math.sin(track) * 6, pos.y, pos.z - Math.cos(track) * 6),
              0.12,
            );
          } else {
            v3.set(pos.x - Math.sin(track) * 0.2, pos.y + 0.32, pos.z + Math.cos(track) * 0.2);
            t.camera.position.lerp(v3, 0.35);
            t.controls.target.lerp(
              new THREE.Vector3(pos.x + Math.sin(track) * 30, pos.y - 1.2, pos.z - Math.cos(track) * 30),
              0.35,
            );
          }
        }
      }

      // Ślad 3D wybranego lotu (gradient wysokości) + przewidywana trasa.
      if (now - lastTrailAt > 1800) {
        lastTrailAt = now;
        if (t.trail) {
          t.scene.remove(t.trail);
          t.trail.geometry.dispose();
          t.trail = null;
        }
        if (t.predicted) {
          t.scene.remove(t.predicted);
          t.predicted.geometry.dispose();
          t.predicted = null;
        }
        t.contrails.clear();
        const sel = st.selectedHex ? data.find((a) => a.hex === st.selectedHex) : null;
        const trackOf = (hex: string) =>
          bufferRef.current
            .all()
            .map((snap) => snap.aircraft.find((x) => x.hex === hex))
            .filter((x): x is Aircraft => !!x);
        if (sel) {
          const pts = trackOf(sel.hex);
          if (pts.length > 1) {
            const positions: number[] = [];
            const colors: number[] = [];
            const cLow = new THREE.Color(0x22d3ee);
            const cHigh = new THREE.Color(0xf59e0b);
            for (const pt of pts) {
              const p = project(pt.lat, pt.lon);
              positions.push(p.x, altitudeY(pt.altFt, groundYAt(pt.lat, pt.lon)), p.z);
              const c = cLow.clone().lerp(cHigh, Math.min(1, (pt.altFt ?? 0) / 40000));
              colors.push(c.r, c.g, c.b);
            }
            const geo = new THREE.BufferGeometry();
            geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
            geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
            t.trail = new THREE.Line(
              geo,
              new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.95 }),
            );
            t.scene.add(t.trail);
          }
          if (!sel.onGround && sel.trackDeg !== null && sel.groundSpeedKt) {
            const p = project(sel.lat, sel.lon);
            const y = altitudeY(sel.altFt, groundYAt(sel.lat, sel.lon));
            const tr = (sel.trackDeg * Math.PI) / 180;
            const distKm = sel.groundSpeedKt * 1.852 * (5 / 60); // 5 minut lotu
            const end = new THREE.Vector3(
              p.x + Math.sin(tr) * distKm,
              y + ((sel.verticalRateFpm ?? 0) * 5 * 0.0003048) / 3,
              p.z - Math.cos(tr) * distKm,
            );
            const geo = new THREE.BufferGeometry().setFromPoints([
              new THREE.Vector3(p.x, y, p.z),
              end,
            ]);
            t.predicted = new THREE.Line(
              geo,
              new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: 2.2, gapSize: 1.6, transparent: true, opacity: 0.75 }),
            );
            t.predicted.computeLineDistances();
            t.scene.add(t.predicted);
          }
        }
        // Smugi kondensacyjne na dużej wysokości (z historii pozycji).
        let contrailCount = 0;
        for (const a of data) {
          if (contrailCount >= 36) break;
          if ((a.altFt ?? 0) < 28000 || a.onGround) continue;
          const pts = trackOf(a.hex).slice(-14);
          if (pts.length < 4) continue;
          const positions: number[] = [];
          for (const pt of pts) {
            const p = project(pt.lat, pt.lon);
            positions.push(p.x, altitudeY(pt.altFt, groundYAt(pt.lat, pt.lon)) - 0.25, p.z);
          }
          const geo = new THREE.BufferGeometry();
          geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
          t.contrails.add(
            new THREE.Line(
              geo,
              new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.34 }),
            ),
          );
          contrailCount++;
        }
      }

      // Łatka szczegółów mapy (LOD) pod celem kamery.
      if (t.ground && now - lastDetailAt > 1600) {
        lastDetailAt = now;
        const target = unproject(t.controls.target.x, t.controls.target.z);
        if (camDist < 110) t.ground.updateDetail(target.lat, target.lon, 19, 13, st.layer);
        else if (camDist < 300) t.ground.updateDetail(target.lat, target.lon, 85, 10, st.layer);
      }

      // Etykiety HTML z declutterem.
      if (now - lastLabelAt > 140) {
        lastLabelAt = now;
        const w = mount.clientWidth;
        const h = mount.clientHeight;
        const candidates: LabelCandidate[] = [];
        const meta = new Map<string, LabelState>();
        const push = (
          id: string,
          kind: LabelState["kind"],
          world: THREE.Vector3,
          text: string,
          priority: number,
          extra: Partial<LabelState> = {},
          sub?: string,
        ) => {
          v3.copy(world).project(t.camera);
          if (v3.z > 1 || v3.x < -1.05 || v3.x > 1.05 || v3.y < -1.05 || v3.y > 1.05) return;
          const x = ((v3.x + 1) / 2) * w;
          const y = ((1 - v3.y) / 2) * h;
          const lw = kind === "city" ? 74 : 96;
          candidates.push({ id, x: x - lw / 2, y: y - 14, priority, width: lw, height: sub ? 40 : 28 });
          meta.set(id, { id, kind, text, sub, x, y, ...extra });
        };
        const showCities = camDist > 240;
        if (showCities) {
          for (const city of CITIES.filter((c) => c.rank <= 2 || camDist < 520)) {
            const p = project(city.lat, city.lon);
            push(`city-${city.name}`, "city", new THREE.Vector3(p.x, groundYAt(city.lat, city.lon) + 1.5, p.z),
              city.name, city.rank === 1 ? 68 : 48);
          }
        }
        if (camDist < 900) {
          for (const ap of AIRPORTS) {
            const p = project(ap.lat, ap.lon);
            push(`ap-${ap.icao}`, "airport",
              new THREE.Vector3(p.x, groundYAt(ap.lat, ap.lon) + 2.2, p.z),
              `${ap.iata} ${ap.city}`, ap.detailed ? 58 : 44, { icao: ap.icao });
          }
        }
        const maxLabels = camDist > 800 ? 26 : camDist > 380 ? 44 : 70;
        const sorted = [...data].sort(
          (a, b) => labelPriority(b, st.selectedHex) - labelPriority(a, st.selectedHex),
        );
        if (camDist > 1050) {
          // Klastrowanie na widoku całej Polski.
          const cells = new Map<string, { n: number; x: number; z: number; y: number }>();
          for (const a of data) {
            const p = project(a.lat, a.lon);
            const key = `${Math.round(p.x / 95)}:${Math.round(p.z / 95)}`;
            const cell = cells.get(key) ?? { n: 0, x: 0, z: 0, y: 0 };
            cell.n++;
            cell.x += p.x;
            cell.z += p.z;
            cell.y += altitudeY(a.altFt, groundYAt(a.lat, a.lon));
            cells.set(key, cell);
          }
          for (const [key, cell] of cells) {
            if (cell.n < 4) continue;
            const cx = cell.x / cell.n;
            const cz = cell.z / cell.n;
            push(`cluster-${key}`, "cluster", new THREE.Vector3(cx, cell.y / cell.n, cz),
              `+${cell.n}`, 52, { clusterX: cx, clusterZ: cz });
          }
        }
        for (const a of sorted.slice(0, maxLabels)) {
          const obj = t.planes.get(a.hex);
          if (!obj) continue;
          const isSel = a.hex === st.selectedHex;
          push(
            `plane-${a.hex}`,
            "plane",
            obj.group.position.clone().add(new THREE.Vector3(0, 1.6, 0)),
            a.callsign ?? a.registration ?? a.hex.toUpperCase(),
            labelPriority(a, st.selectedHex),
            { hex: a.hex, military: a.military || isMilitaryType(a.typeCode), selected: isSel },
            camDist < 620 || isSel ? `${a.typeCode ?? ""} ${fmtAlt(a)}`.trim() : undefined,
          );
        }
        const kept = declutterLabels(
          candidates,
          { width: w, height: h, topInset: 150, bottomInset: 175 },
          90,
        );
        setLabels([...kept].map((id) => meta.get(id)!).filter(Boolean));
      }

      // Minimapa 2D.
      if (now - lastMinimapAt > 900 && minimapRef.current) {
        lastMinimapAt = now;
        const canvas = minimapRef.current;
        const g = canvas.getContext("2d");
        if (g) {
          const W = canvas.width;
          const H = canvas.height;
          g.clearRect(0, 0, W, H);
          g.fillStyle = "rgba(7,32,54,0.82)";
          g.fillRect(0, 0, W, H);
          const px = (lon: number) => ((lon - 13.8) / (24.6 - 13.8)) * W;
          const py = (lat: number) => ((55.1 - lat) / (55.1 - 48.9)) * H;
          g.beginPath();
          POLAND_OUTLINE.forEach(([lon, lat], i) =>
            i === 0 ? g.moveTo(px(lon), py(lat)) : g.lineTo(px(lon), py(lat)),
          );
          g.closePath();
          g.fillStyle = "rgba(56,189,248,0.16)";
          g.fill();
          g.strokeStyle = "rgba(186,230,253,0.85)";
          g.lineWidth = 1.2;
          g.stroke();
          for (const a of data) {
            g.fillStyle =
              a.hex === st.selectedHex ? "#fbbf24" : a.military ? "#f87171" : "#e0f2fe";
            g.beginPath();
            g.arc(px(a.lon), py(a.lat), a.hex === st.selectedHex ? 3 : 1.6, 0, Math.PI * 2);
            g.fill();
          }
          const target = unproject(t.controls.target.x, t.controls.target.z);
          g.strokeStyle = "#ffffff";
          g.strokeRect(px(target.lon) - 7, py(target.lat) - 7, 14, 14);
        }
      }

      t.renderer.render(t.scene, t.camera);
    };
    loop();
    return () => cancelAnimationFrame(raf);
  }, []);

  // Kinowy auto-tour.
  useEffect(() => {
    if (!tour) return;
    let step = 0;
    const stops: (() => void)[] = [
      () => goToMode("airport", AIRPORTS.find((a) => a.icao === "EPKK")!),
      () => goToMode("airport", AIRPORTS.find((a) => a.icao === "EPWA")!),
      () => goToMode("airport", AIRPORTS.find((a) => a.icao === "EPGD")!),
      () => goToMode("poland"),
    ];
    const run = () => {
      const interesting = [...displayRef.current]
        .filter((a) => !a.onGround)
        .sort((a, b) => labelPriority(b, null) - labelPriority(a, null))[0];
      if (step % 2 === 1 && interesting) {
        setSelectedHex(interesting.hex);
        goToMode("chase", airport, interesting.hex);
      } else {
        stops[Math.floor(step / 2) % stops.length]();
      }
      step++;
    };
    run();
    const id = window.setInterval(run, 9000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tour]);

  const zoomBy = (factor: number) => {
    const t = threeRef.current;
    if (!t) return;
    const dir = t.camera.position.clone().sub(t.controls.target);
    const len = THREE.MathUtils.clamp(dir.length() * factor, 4, 2050);
    flyTo(t.controls.target.clone().add(dir.setLength(len)), t.controls.target.clone(), 650);
  };

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    const results: { key: string; tag: string; title: string; sub: string; action: () => void }[] = [];
    for (const ap of AIRPORTS) {
      if ([ap.name, ap.city, ap.icao, ap.iata].some((v) => v.toLowerCase().includes(q))) {
        results.push({
          key: `ap-${ap.icao}`,
          tag: "LOTNISKO",
          title: `${ap.name} (${ap.iata})`,
          sub: ap.detailed ? "Makieta 3D z OSM" : "Znacznik lotniska",
          action: () => {
            setAirportIcao(ap.icao);
            setQuery("");
            goToMode("airport", ap);
          },
        });
      }
    }
    for (const city of CITIES) {
      if (city.name.toLowerCase().includes(q)) {
        results.push({
          key: `city-${city.name}`,
          tag: "MIASTO",
          title: city.name,
          sub: "Przybliż widok",
          action: () => {
            setQuery("");
            const p = project(city.lat, city.lon);
            flyTo(new THREE.Vector3(p.x - 55, 130, p.z + 115), new THREE.Vector3(p.x, 0, p.z));
            setMode("airport");
          },
        });
      }
    }
    for (const a of searchAircraft(aircraft, q).slice(0, 6)) {
      results.push({
        key: `ac-${a.hex}`,
        tag: "LOT",
        title: a.callsign ?? a.registration ?? a.hex.toUpperCase(),
        sub: `${airlineName(a)}${a.typeCode ? ` • ${a.typeCode}` : ""} • ${fmtAlt(a)}`,
        action: () => {
          setQuery("");
          selectAircraft(a.hex);
        },
      });
    }
    return results.slice(0, 8);
  }, [query, aircraft, flyTo, goToMode, selectAircraft]);

  const listFlights = useMemo(() => {
    const base = query.trim().length >= 2 ? searchAircraft(filtered, query) : filtered;
    return [...base]
      .sort((a, b) => {
        const fav = Number(favorites.includes(b.hex)) - Number(favorites.includes(a.hex));
        return fav !== 0 ? fav : labelPriority(b, selectedHex) - labelPriority(a, selectedHex);
      })
      .slice(0, 60);
  }, [filtered, query, selectedHex, favorites]);

  const airportMetar = metars.find((m) => m.icao === airportIcao) ?? null;
  const selStats = selected ? flightStats(bufferRef.current.all(), selected.hex) : null;
  const selNearest = selected && !selected.onGround ? nearestAirport(selected) : null;
  const selProfileRaw = selected ? altitudeProfile(bufferRef.current.all(), selected.hex) : [];
  const selProfile = (() => {
    if (selProfileRaw.length < 2) return [];
    const t0 = selProfileRaw[0].at;
    const t1 = selProfileRaw[selProfileRaw.length - 1].at;
    const maxAlt = Math.max(...selProfileRaw.map((p) => p.altFt), 1000);
    return selProfileRaw.map((p) => ({
      t: t1 > t0 ? (p.at - t0) / (t1 - t0) : 0,
      altNorm: p.altFt / maxAlt,
    }));
  })();
  const replayRange =
    bufferRef.current.earliest !== null && bufferRef.current.latest !== null
      ? { from: bufferRef.current.earliest, to: bufferRef.current.latest }
      : null;

  return (
    <div className="radar-root">
      <div className="radar-canvas" ref={mountRef} />

      <div className="labels">
        {labels.map((l) => {
          if (l.kind === "cluster") {
            return (
              <button
                key={l.id}
                className="cluster-chip"
                style={{ left: l.x, top: l.y }}
                aria-label={`Grupa ${l.text} samolotów — przybliż`}
                onClick={() => {
                  flyTo(
                    new THREE.Vector3((l.clusterX ?? 0) - 80, 210, (l.clusterZ ?? 0) + 170),
                    new THREE.Vector3(l.clusterX ?? 0, 0, l.clusterZ ?? 0),
                  );
                  setMode("airport");
                }}
              >
                {l.text}
              </button>
            );
          }
          if (l.kind === "city") {
            return (
              <span key={l.id} className="city-label" style={{ left: l.x, top: l.y }}>
                {l.text}
              </span>
            );
          }
          if (l.kind === "airport") {
            return (
              <button
                key={l.id}
                className="airport-label"
                style={{ left: l.x, top: l.y }}
                onClick={() => {
                  const ap = AIRPORTS.find((a) => a.icao === l.icao);
                  if (ap) {
                    setAirportIcao(ap.icao);
                    goToMode("airport", ap);
                  }
                }}
              >
                {l.text}
              </button>
            );
          }
          return (
            <button
              key={l.id}
              className={`plane-label${l.military ? " military" : ""}${l.selected ? " selected" : ""}`}
              style={{ left: l.x, top: l.y }}
              onClick={() => l.hex && selectAircraft(l.hex, false)}
            >
              {l.text}
              {l.sub && <small>{l.sub}</small>}
            </button>
          );
        })}
      </div>

      <header className="topbar">
        <div className="title-row">
          <div className="logo" aria-hidden>📡</div>
          <div className="title-block">
            <h1>
              Radar <span>3D</span> Polska
            </h1>
            <div className="subtitle">Samoloty na żywo w 3D</div>
          </div>
          <div className="live-badge" aria-live="polite">
            <div className="count">
              <span className={`live-dot${stale || fetchError ? " stale" : ""}${replay ? " replay" : ""}`} />
              {feed ? counts.filtered : "…"}
            </div>
            <div className="meta">
              {replay
                ? `REPLAY ${fmtClock(replay.at)} — nie na żywo`
                : feed
                  ? `z ${counts.total} • ${feed.source} • ${ageSec}s${stale ? " • NIEAKTUALNE" : ""}`
                  : "łączenie z ADS-B…"}
            </div>
          </div>
        </div>

        <div className="search-row">
          <label className="search-box">
            <span aria-hidden>🔍</span>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Szukaj lotu, lotniska, miasta…"
              aria-label="Szukaj lotu, lotniska lub miasta"
            />
            {query && (
              <button onClick={() => setQuery("")} aria-label="Wyczyść wyszukiwanie">
                ✕
              </button>
            )}
          </label>
          <button
            className={`icon-btn${showLayers ? " active" : ""}`}
            onClick={() => setShowLayers((v) => !v)}
            aria-label="Warstwy mapy i ustawienia"
          >
            🗂️
          </button>
          <button className="icon-btn" onClick={() => setShowInfo(true)} aria-label="Informacje o stronie">
            ℹ️
          </button>
        </div>

        {showLayers && (
          <div className="layers-panel">
            <div className="layers-row" role="group" aria-label="Warstwa mapy">
              {LAYERS.map((l) => (
                <button
                  key={l.id}
                  className={`chip${layer === l.id ? " active" : ""}`}
                  onClick={() => setLayer(l.id)}
                >
                  {l.icon} {l.label}
                </button>
              ))}
            </div>
            <div className="layers-row">
              <button
                className={`chip${scaleMode === "readable" ? " active" : ""}`}
                onClick={() => setScaleMode("readable")}
              >
                Skala: czytelna
              </button>
              <button
                className={`chip${scaleMode === "realistic" ? " active" : ""}`}
                onClick={() => setScaleMode("realistic")}
              >
                Skala: realistyczna
              </button>
              <button
                className={`chip${quality === "high" ? " active" : ""}`}
                onClick={() => setQuality(quality === "high" ? "perf" : "high")}
              >
                {quality === "high" ? "Jakość: wysoka" : "Jakość: wydajność"}
              </button>
            </div>
            <div className="layers-row">
              <button className={`chip${showAirspace ? " active" : ""}`} onClick={() => setShowAirspace((v) => !v)}>
                Przestrzeń CTR/TMA (przybliżona)
              </button>
              <button className={`chip${showClouds ? " active" : ""}`} onClick={() => setShowClouds((v) => !v)}>
                Chmury z METAR
              </button>
              <button
                className={`chip${tour ? " active" : ""}`}
                onClick={() => {
                  setTour((v) => !v);
                  setShowLayers(false);
                }}
              >
                🎬 Auto-tour
              </button>
            </div>
            <div className="layers-row">
              <button
                className="chip"
                disabled={!replayRange || replayRange.to - replayRange.from < 20000}
                onClick={() => {
                  const from = bufferRef.current.earliest;
                  const to = bufferRef.current.latest;
                  if (from === null || to === null) return;
                  setReplay({ at: Math.max(from, to - 10 * 60 * 1000), playing: true, speed: 4 });
                  setReplayTick((t) => t + 1);
                  setShowLayers(false);
                }}
              >
                ⏪ Replay ostatnich minut
              </button>
              <button
                className="chip"
                onClick={async () => {
                  if (typeof Notification === "undefined") {
                    setToast("Ta przeglądarka nie obsługuje powiadomień.");
                  } else {
                    const perm = await Notification.requestPermission();
                    setToast(
                      perm === "granted"
                        ? "Powiadomienia o alertach włączone 🔔"
                        : "Powiadomienia wyłączone — alerty pokażę w aplikacji.",
                    );
                  }
                  window.setTimeout(() => setToast(null), 3200);
                }}
              >
                🔔 Powiadomienia o alertach
              </button>
            </div>
            <p className="layers-note">
              Rzeźba terenu z danych DEM, wysokość przeskalowana ×6. Skala realistyczna:
              prawdziwe wymiary samolotów powiększone ×16 (przy lotnisku ×6, jak makieta).
            </p>
          </div>
        )}

        {searchResults.length > 0 && (
          <div className="search-results">
            {searchResults.map((r) => (
              <button key={r.key} onClick={r.action}>
                <span className="tag">{r.tag}</span>
                <span>
                  {r.title}
                  <span className="sub"> • {r.sub}</span>
                </span>
              </button>
            ))}
          </div>
        )}

        <nav className="filters" aria-label="Filtry lotów">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              className={`chip${filter === f.id ? " active" : ""}`}
              onClick={() => setFilter(f.id)}
            >
              {f.label}
              <span className="n">
                {f.id === "all"
                  ? counts.total
                  : aircraft.filter((a) => matchesFilter(a, f.id)).length}
              </span>
            </button>
          ))}
        </nav>
      </header>

      {alerts.length > 0 && (
        <div className="alerts" aria-live="polite">
          {alerts.slice(0, 3).map((a) => (
            <button
              key={a.id}
              className={`alert-chip ${a.kind}`}
              onClick={() => {
                selectAircraft(a.hex);
                setAlerts((prev) => prev.filter((x) => x.id !== a.id));
              }}
            >
              {a.kind === "squawk" ? "🚨" : a.kind === "military" ? "🪖" : "⭐"} {a.text}
              <span className="alert-time">{fmtClock(a.at)}</span>
            </button>
          ))}
          <button className="alert-clear" onClick={() => setAlerts([])}>
            Wyczyść alerty
          </button>
        </div>
      )}

      <div className="zoom-controls">
        <button onClick={() => zoomBy(0.68)} aria-label="Przybliż">
          +
        </button>
        <button onClick={() => zoomBy(1.45)} aria-label="Oddal">
          −
        </button>
        <button onClick={shareSelected} aria-label="Udostępnij link do widoku">
          🔗
        </button>
      </div>

      {mode !== "cockpit" && (
        <canvas ref={minimapRef} className="minimap" width={132} height={118} aria-hidden />
      )}

      {mode === "cockpit" && selected && (
        <div className="hud" aria-label="HUD kokpitu">
          <div className="hud-top">
            {selected.callsign ?? selected.registration ?? selected.hex.toUpperCase()}
            {selected.typeCode ? ` • ${selected.typeCode}` : ""}
          </div>
          <div className="hud-grid">
            <div>
              <span className="hud-k">SPD</span>
              <span className="hud-v">{selected.groundSpeedKt ? Math.round(selected.groundSpeedKt) : "—"}</span>
              <span className="hud-u">kt</span>
            </div>
            <div>
              <span className="hud-k">ALT</span>
              <span className="hud-v">
                {selected.altFt ? Math.round(selected.altFt).toLocaleString("pl-PL") : "—"}
              </span>
              <span className="hud-u">ft</span>
            </div>
            <div>
              <span className="hud-k">HDG</span>
              <span className="hud-v">
                {selected.trackDeg !== null ? String(Math.round(selected.trackDeg)).padStart(3, "0") : "—"}°
              </span>
            </div>
            <div>
              <span className="hud-k">V/S</span>
              <span className="hud-v">
                {selected.verticalRateFpm !== null
                  ? `${selected.verticalRateFpm > 0 ? "+" : ""}${Math.round(selected.verticalRateFpm)}`
                  : "—"}
              </span>
            </div>
          </div>
          <div className="hud-cross" aria-hidden>
            <span />
          </div>
        </div>
      )}

      <div className="attribution">
        {LAYER_ATTRIBUTION[layer]} • ADS-B:{" "}
        <a href="https://adsb.fi" target="_blank" rel="noreferrer">
          adsb.fi
        </a>
        {feed?.source === "adsb.lol" ? (
          <>
            {" "}
            /{" "}
            <a href="https://adsb.lol" target="_blank" rel="noreferrer">
              adsb.lol
            </a>
          </>
        ) : null}{" "}
        • lotniska: © OpenStreetMap • DEM: Tilezen/SRTM
      </div>

      <div className="bottom-area">
        {replay && replayRange && (
          <div className="replay-bar">
            <span className="replay-badge">⏪ REPLAY {fmtClock(replay.at)}</span>
            <input
              type="range"
              min={replayRange.from}
              max={replayRange.to}
              step={1000}
              value={replay.at}
              aria-label="Pozycja replayu"
              onChange={(e) => {
                setReplay({ ...replay, at: Number(e.target.value), playing: false });
                setReplayTick((t) => t + 1);
              }}
            />
            <button onClick={() => setReplay({ ...replay, playing: !replay.playing })}>
              {replay.playing ? "⏸" : "▶️"}
            </button>
            <button
              onClick={() =>
                setReplay({ ...replay, speed: replay.speed >= 16 ? 1 : replay.speed * 2 })
              }
            >
              {replay.speed}×
            </button>
            <button
              className="live-return"
              onClick={() => {
                setReplay(null);
                setReplayTick((t) => t + 1);
              }}
            >
              🔴 LIVE
            </button>
          </div>
        )}

        {(mode === "airport" || mode === "tower" || mode === "spotter") && (
          <>
            <div className="airport-bar" aria-label="Wybór lotniska">
              {AIRPORTS.filter((a) => a.detailed).map((ap) => (
                <button
                  key={ap.icao}
                  className={`airport-chip${airportIcao === ap.icao ? " active" : ""}`}
                  onClick={() => {
                    setAirportIcao(ap.icao);
                    goToMode(mode, ap);
                  }}
                >
                  ✈ {ap.city} {ap.iata}
                </button>
              ))}
            </div>
            {airportMetar && (
              <div className="metar-card">
                <strong>
                  🌦️ {airport.iata} METAR {fmtClock(airportMetar.obsTime)}
                </strong>
                <span>{decodeMetarPl(airportMetar).join(" • ")}</span>
                {(() => {
                  const designator = runwayInUse(airport, airportMetar.windDirDeg);
                  if (!designator || airportMetar.windDirDeg === null) return null;
                  const rw = airport.runways.find((r) => r.designators.split("/").includes(designator));
                  const heading = rw
                    ? rw.designators.split("/")[0] === designator
                      ? rw.headingDeg
                      : (rw.headingDeg + 180) % 360
                    : 0;
                  const diff = ((airportMetar.windDirDeg - heading + 540) % 360) - 180;
                  const headwind = Math.round(
                    (airportMetar.windKt ?? 0) * Math.cos((diff * Math.PI) / 180),
                  );
                  return (
                    <span className="metar-runway">
                      Pas w użyciu (wnioskowanie z wiatru): <strong>{designator}</strong> •
                      składowa czołowa {headwind} kt
                    </span>
                  );
                })()}
              </div>
            )}
          </>
        )}

        <section className="sheet">
          <button
            className="sheet-handle"
            onClick={() => setSheetOpen((v) => !v)}
            aria-expanded={sheetOpen}
          >
            <span className="grip" aria-hidden />
            {selected
              ? `✈️ ${selected.callsign ?? selected.registration ?? selected.hex.toUpperCase()}`
              : `Loty na radarze (${counts.filtered} z ${counts.total})`}
            <span className="chev">{sheetOpen ? "▾" : "▴"}</span>
          </button>
          {sheetOpen && (
            <div className="sheet-body">
              {selected ? (
                <div className="details">
                  <div className="details-head">
                    <div>
                      <div className="callsign">
                        {selected.callsign ?? selected.registration ?? selected.hex.toUpperCase()}
                        {(selected.military || isMilitaryType(selected.typeCode)) && (
                          <span className="mil-tag"> WOJSKOWY</span>
                        )}
                      </div>
                      <div className="airline">
                        {airlineName(selected)}
                        {selected.typeCode ? ` • ${selected.typeCode}` : ""}
                        {selected.registration ? ` • ${selected.registration}` : ""}
                      </div>
                    </div>
                    <button
                      className={`fav-btn${favorites.includes(selected.hex) ? " active" : ""}`}
                      aria-label="Ulubiony lot"
                      onClick={() => toggleFavorite(selected.hex)}
                    >
                      {favorites.includes(selected.hex) ? "★" : "☆"}
                    </button>
                    <button
                      className="close-btn"
                      aria-label="Zamknij szczegóły"
                      onClick={() => setSelectedHex(null)}
                    >
                      ✕
                    </button>
                  </div>
                  <div className="detail-grid">
                    <div className="detail-cell">
                      <div className="k">Wysokość</div>
                      <div className="v">{fmtAlt(selected)}</div>
                    </div>
                    <div className="detail-cell">
                      <div className="k">Prędkość</div>
                      <div className="v">{fmtSpeed(selected)}</div>
                    </div>
                    <div className="detail-cell">
                      <div className="k">Kurs</div>
                      <div className="v">
                        {selected.trackDeg !== null ? `${Math.round(selected.trackDeg)}°` : "—"}
                      </div>
                    </div>
                    <div className="detail-cell">
                      <div className="k">Wznoszenie</div>
                      <div className="v">
                        {selected.verticalRateFpm !== null
                          ? `${selected.verticalRateFpm > 0 ? "+" : ""}${Math.round(selected.verticalRateFpm)} ft/min`
                          : "—"}
                      </div>
                    </div>
                    <div className="detail-cell">
                      <div className="k">Squawk</div>
                      <div className="v">{selected.squawk ?? "—"}</div>
                    </div>
                    <div className="detail-cell">
                      <div className="k">Faza</div>
                      <div className="v" style={{ fontSize: 13.5 }}>
                        {phaseLabel(selected)}
                      </div>
                    </div>
                  </div>

                  {selProfile.length > 2 && (
                    <div className="profile-chart">
                      <div className="profile-title">
                        Profil wysokości od wykrycia
                        {selStats
                          ? ` • maks. ${Math.round(selStats.maxAltFt ?? 0).toLocaleString("pl-PL")} ft • dystans ${Math.round(selStats.distanceKm)} km • śledzony ${Math.max(1, Math.round((selStats.lastSeenAt - selStats.firstSeenAt) / 60000))} min`
                          : ""}
                      </div>
                      <svg viewBox="0 0 320 74" preserveAspectRatio="none" aria-hidden>
                        <polyline
                          fill="none"
                          stroke="#38bdf8"
                          strokeWidth="2"
                          points={selProfile
                            .map((p) => `${(p.t * 320).toFixed(1)},${(68 - p.altNorm * 60).toFixed(1)}`)
                            .join(" ")}
                        />
                      </svg>
                    </div>
                  )}

                  {selNearest && (
                    <p className="source-note">
                      Najbliższe lotnisko: <strong>{selNearest.airport.name} ({selNearest.airport.iata})</strong>{" "}
                      — {Math.round(selNearest.distanceKm)} km
                      {selNearest.etaMin !== null
                        ? `, przy obecnej prędkości ok. ${selNearest.etaMin} min lotu (szacunek, nie trasa).`
                        : "."}
                    </p>
                  )}

                  <div className="detail-actions">
                    <button onClick={() => goToMode("chase", airport, selected.hex)}>
                      ✈️ Za samolotem
                    </button>
                    <button className="secondary" onClick={() => goToMode("cockpit", airport, selected.hex)}>
                      🧑‍✈️ Kokpit
                    </button>
                    <button className="secondary" onClick={shareSelected}>
                      🔗 Udostępnij
                    </button>
                  </div>
                  <p className="source-note">
                    {replay
                      ? `Pozycja z replayu nagranego w przeglądarce (${fmtClock(replay.at)}) — to nie są dane na żywo.`
                      : `Pozycja z publicznego ADS-B (${feed?.source ?? "—"}), odczyt sprzed ${ageSec ?? "—"} s.`}{" "}
                    Źródło nie podaje trasy lotu, więc jej nie zgadujemy. Wysokość lotu na
                    makiecie jest skompresowana, a rozmiar samolotów zależy od trybu skali.
                  </p>
                  <button className="chip" style={{ marginTop: 10 }} onClick={() => setSelectedHex(null)}>
                    ← Wróć do listy lotów
                  </button>
                </div>
              ) : (
                <>
                  {listFlights.length === 0 && (
                    <p className="source-note" style={{ padding: "6px 8px" }}>
                      Brak lotów dla wybranego filtra w ostatnim odczycie ADS-B.
                    </p>
                  )}
                  {listFlights.map((a) => (
                    <button
                      key={a.hex}
                      className={`flight-row${a.hex === selectedHex ? " selected" : ""}`}
                      onClick={() => selectAircraft(a.hex)}
                    >
                      <span className="badge" aria-hidden>
                        {a.military || isMilitaryType(a.typeCode) ? "🪖" : "✈️"}
                      </span>
                      <span>
                        <span className="main">
                          {favorites.includes(a.hex) ? "★ " : ""}
                          {a.callsign ?? a.registration ?? a.hex.toUpperCase()}
                        </span>
                        {(a.military || isMilitaryType(a.typeCode)) && (
                          <span className="mil-tag"> WOJSKOWY</span>
                        )}
                        <span className="sub" style={{ display: "block" }}>
                          {airlineName(a)}
                          {a.typeCode ? ` • ${a.typeCode}` : ""}
                          {a.registration ? ` • ${a.registration}` : ""}
                        </span>
                      </span>
                      <span className="right">
                        {fmtAlt(a)}
                        <span className="sub" style={{ display: "block" }}>
                          {fmtSpeed(a)} • {phaseLabel(a)}
                        </span>
                      </span>
                    </button>
                  ))}
                </>
              )}
            </div>
          )}
        </section>

        <nav className="view-bar" aria-label="Widoki kamery">
          {VIEWS.map((v) => (
            <button
              key={v.id}
              className={`view-btn${mode === v.id ? " active" : ""}`}
              onClick={() => goToMode(v.id)}
            >
              <span className="ico" aria-hidden>
                {v.icon}
              </span>
              {v.label}
            </button>
          ))}
        </nav>
      </div>

      {tour && (
        <button className="tour-stop" onClick={() => setTour(false)}>
          ⏹ Zatrzymaj auto-tour
        </button>
      )}
      {toast && <div className="toast">{toast}</div>}
      {fetchError && feed && (
        <div className="toast">
          ⚠️ Błąd odświeżania ADS-B — pokazuję ostatni odczyt sprzed {ageSec}s.
        </div>
      )}

      {(!feed || !groundReady) && (
        <div className="loading">
          <div>
            <div className="plane" aria-hidden>
              ✈️
            </div>
            <h2>Radar 3D Polska</h2>
            <p>
              {fetchError
                ? `Nie udało się pobrać danych ADS-B: ${fetchError}. Próbuję ponownie…`
                : !groundReady
                  ? "Buduję mapę satelitarną Polski z rzeźbą terenu…"
                  : "Łączę się z radarem ADS-B…"}
            </p>
          </div>
        </div>
      )}

      {showInfo && (
        <div className="info-modal" role="dialog" aria-modal="true" aria-label="Informacje">
          <div className="info-card">
            <h2>📡 Radar 3D Polska</h2>
            <p>
              Polska na <strong>prawdziwej mapie satelitarnej w 3D</strong> z rzeźbą terenu z
              danych DEM i <strong>samolotami na żywo</strong> z publicznego ADS-B. Przeciągaj
              palcem, aby obracać, szczypnij, aby przybliżyć, dotknij samolotu, aby zobaczyć
              szczegóły.
            </p>
            <p>
              <strong>Źródła:</strong> pozycje samolotów{" "}
              <a href="https://adsb.fi" target="_blank" rel="noreferrer">
                adsb.fi
              </a>{" "}
              (awaryjnie{" "}
              <a href="https://adsb.lol" target="_blank" rel="noreferrer">
                adsb.lol
              </a>
              ), zdjęcia satelitarne i mapa: Esri (Powered by Esri), rzeźba terenu: Tilezen
              Terrain Tiles (SRTM/GMTED, USGS/NOAA), układy lotnisk: © OpenStreetMap
              contributors, pogoda METAR: NOAA Aviation Weather Center, granica: Natural Earth.
              Część ruchu — zwłaszcza wojskowego — nie nadaje publicznego ADS-B i nie będzie
              widoczna.
            </p>
            <p>
              <strong>Skala i przybliżenia:</strong> pozycje i geografia są prawdziwe, ale
              wysokość terenu jest przeskalowana ×6, wysokość lotu skompresowana, a makiety
              lotnisk powiększone ×6 (budynki mają prawdziwy obrys z OSM i przybliżoną
              wysokość). Warstwa CTR/TMA jest przybliżona, pas w użyciu wnioskujemy z wiatru
              METAR (to nie ATIS), a replay odtwarza tylko pozycje nagrane w tej przeglądarce.
              To nie jest narzędzie nawigacyjne.
            </p>
            <button onClick={() => setShowInfo(false)}>Zamknij</button>
          </div>
        </div>
      )}
    </div>
  );
}
