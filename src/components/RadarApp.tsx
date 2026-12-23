"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { AIRPORTS, CITIES, altitudeToY, haversineKm, project, type AirportInfo } from "@/lib/geo";
import {
  aircraftModelLength,
  airlineName,
  countFeed,
  declutterLabels,
  flightPhase,
  isMilitaryType,
  labelPriority,
  matchesFilter,
  searchAircraft,
  type LabelCandidate,
} from "@/lib/aircraft-logic";
import { buildAirports, buildEnvironment, createAircraftModel } from "@/lib/scene";
import type { Aircraft, AircraftFeed, CameraMode, FilterId } from "@/lib/types";

interface PlaneEntry {
  group: THREE.Group;
  shadow: THREE.Mesh;
  trail: THREE.Line;
  trailPoints: THREE.Vector3[];
  lastTrailAt: number;
  data: Aircraft;
  display: THREE.Vector3;
  nearestKm: number;
  scale: number;
}

interface LabelItem {
  id: string;
  kind: "plane" | "city" | "airport" | "cluster";
  x: number;
  y: number;
  text: string;
  sub?: string;
  military?: boolean;
  selected?: boolean;
  hex?: string;
  icao?: string;
  clusterX?: number;
  clusterZ?: number;
}

const FILTERS: { id: FilterId; label: string }[] = [
  { id: "all", label: "Wszystkie" },
  { id: "military", label: "🪖 Wojskowe" },
  { id: "landing", label: "🛬 Lądujące" },
  { id: "takeoff", label: "🛫 Startujące" },
  { id: "airlines", label: "Główne linie" },
];

const VIEWS: { id: CameraMode; label: string; icon: string }[] = [
  { id: "poland", label: "Polska", icon: "🇵🇱" },
  { id: "airport", label: "Lotnisko", icon: "🛬" },
  { id: "tower", label: "Wieża", icon: "🗼" },
  { id: "spotter", label: "Spotter", icon: "📸" },
  { id: "chase", label: "Za samolotem", icon: "✈️" },
  { id: "cockpit", label: "Kokpit", icon: "🧑‍✈️" },
];

function fmtAlt(a: Aircraft): string {
  if (a.onGround) return "na ziemi";
  if (a.altFt === null) return "—";
  return `${Math.round(a.altFt).toLocaleString("pl-PL")} ft`;
}
function fmtSpeed(a: Aircraft): string {
  if (a.groundSpeedKt === null) return "—";
  return `${Math.round(a.groundSpeedKt)} kt`;
}
function phaseLabel(a: Aircraft): string {
  switch (flightPhase(a)) {
    case "landing": return "🛬 Zniżanie / lądowanie";
    case "takeoff": return "🛫 Wznoszenie / start";
    case "cruise": return "✈️ Lot poziomy";
    case "ground": return "🅿️ Na ziemi";
    default: return "—";
  }
}

export default function RadarApp() {
  const mountRef = useRef<HTMLDivElement>(null);
  const [feed, setFeed] = useState<AircraftFeed | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterId>("all");
  const [query, setQuery] = useState("");
  const [selectedHex, setSelectedHex] = useState<string | null>(null);
  const [mode, setMode] = useState<CameraMode>("poland");
  const [airportIcao, setAirportIcao] = useState("EPKK");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [labels, setLabels] = useState<LabelItem[]>([]);
  const [now, setNow] = useState(Date.now());
  const [showInfo, setShowInfo] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const aircraft = useMemo(() => feed?.aircraft ?? [], [feed]);
  const filtered = useMemo(() => aircraft.filter((a) => matchesFilter(a, filter)), [aircraft, filter]);
  const counts = useMemo(() => countFeed(aircraft, filter), [aircraft, filter]);
  const selected = useMemo(
    () => aircraft.find((a) => a.hex === selectedHex) ?? null,
    [aircraft, selectedHex],
  );
  const airport = useMemo(
    () => AIRPORTS.find((a) => a.icao === airportIcao) ?? AIRPORTS[0],
    [airportIcao],
  );
  const ageSec = feed ? Math.max(0, Math.round((now - feed.fetchedAt) / 1000)) : null;
  const stale = ageSec !== null && ageSec > 25;

  const stateRef = useRef({ filtered, selectedHex, mode, airport, feed });
  stateRef.current = { filtered, selectedHex, mode, airport, feed };
  const labelsRef = useRef<LabelItem[]>([]);
  const threeRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    planes: Map<string, PlaneEntry>;
    tween: { fromPos: THREE.Vector3; toPos: THREE.Vector3; fromTg: THREE.Vector3; toTg: THREE.Vector3; start: number } | null;
  } | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3600);
  }, []);

  /* ---------------- pobieranie danych na żywo ---------------- */
  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const res = await fetch("/api/aircraft", { cache: "no-store" });
        const data = (await res.json()) as AircraftFeed & { error?: string };
        if (!alive) return;
        if (!res.ok || data.error) throw new Error(data.error ?? `HTTP ${res.status}`);
        setFeed(data);
        setFetchError(null);
      } catch (e) {
        if (!alive) return;
        setFetchError(e instanceof Error ? e.message : "Błąd pobierania danych");
      }
    };
    load();
    const id = window.setInterval(load, 8000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  /* ---------------- kamera ---------------- */
  const flyTo = useCallback((pos: THREE.Vector3, target: THREE.Vector3) => {
    const t = threeRef.current;
    if (!t) return;
    t.tween = {
      fromPos: t.camera.position.clone(),
      toPos: pos,
      fromTg: t.controls.target.clone(),
      toTg: target,
      start: performance.now(),
    };
  }, []);

  const airportVectors = useCallback((ap: AirportInfo) => {
    const p = project(ap.lat, ap.lon);
    const center = new THREE.Vector3(p.x, 3.4, p.z);
    const h = (ap.runways[0].headingDeg * Math.PI) / 180;
    const dir = new THREE.Vector3(Math.sin(h), 0, -Math.cos(h));
    const right = new THREE.Vector3(Math.cos(h), 0, Math.sin(h));
    const runwayLen = (ap.runways[0].lengthM / 1000) * 6;
    const side = ap.icao === "EPGD" ? 1 : -1;
    return { center, dir, right, runwayLen, side };
  }, []);

  const goToMode = useCallback(
    (next: CameraMode, ap: AirportInfo = airport, hex: string | null = selectedHex) => {
      const t = threeRef.current;
      if ((next === "chase" || next === "cockpit") && !hex) {
        const candidate =
          stateRef.current.filtered.find((a) => !a.onGround && a.altFt !== null && a.altFt < 15000) ??
          stateRef.current.filtered.find((a) => !a.onGround);
        if (!candidate) {
          showToast("Brak samolotu w powietrzu do śledzenia — poczekaj na kolejny odczyt.");
          return;
        }
        hex = candidate.hex;
        setSelectedHex(candidate.hex);
        showToast(`Śledzę ${candidate.callsign ?? candidate.hex.toUpperCase()}`);
      }
      setMode(next);
      if (next === "chase" || next === "cockpit") setSheetOpen(false);
      if (!t) return;
      t.controls.enabled = next !== "chase" && next !== "cockpit";
      const { center, dir, right, runwayLen, side } = airportVectors(ap);
      switch (next) {
        case "poland":
          flyTo(new THREE.Vector3(-10, 1120, 830), new THREE.Vector3(18, 0, -12));
          break;
        case "airport":
          flyTo(
            center.clone().addScaledVector(right, -side * 33).addScaledVector(dir, -15).add(new THREE.Vector3(0, 27, 0)),
            center.clone(),
          );
          break;
        case "tower":
          flyTo(
            center.clone().addScaledVector(right, side * 17).addScaledVector(dir, 7).add(new THREE.Vector3(0, 8.5, 0)),
            center.clone().addScaledVector(dir, 6).add(new THREE.Vector3(0, 2, 0)),
          );
          break;
        case "spotter":
          flyTo(
            center.clone().addScaledVector(dir, -(runwayLen / 2 + 7)).addScaledVector(right, 8).add(new THREE.Vector3(0, 2.4, 0)),
            center.clone().addScaledVector(dir, 12).add(new THREE.Vector3(0, 4, 0)),
          );
          break;
        case "chase":
        case "cockpit":
          t.tween = null;
          break;
      }
    },
    [airport, airportVectors, flyTo, selectedHex, showToast],
  );

  const selectAircraft = useCallback(
    (hex: string, fly = true) => {
      setSelectedHex(hex);
      setSheetOpen(true);
      const t = threeRef.current;
      const entry = t?.planes.get(hex);
      if (fly && t && entry && stateRef.current.mode !== "chase" && stateRef.current.mode !== "cockpit") {
        const p = entry.display.clone();
        // Cel kamery poniżej samolotu — samolot ląduje w górnej części ekranu, nad arkuszem.
        flyTo(p.clone().add(new THREE.Vector3(-19, 12, 24)), p.clone().add(new THREE.Vector3(0, -7, 7)));
        setMode("airport"); // widok swobodny wokół samolotu; pasek pokazuje aktywną kamerę orbit
      }
    },
    [flyTo],
  );

  /* ---------------- scena Three.js ---------------- */
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x9fc8e8);
    scene.fog = new THREE.Fog(0xa8cdea, 900, 2200);

    const camera = new THREE.PerspectiveCamera(56, mount.clientWidth / mount.clientHeight, 0.1, 4000);
    camera.position.set(-10, 1120, 830);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(18, 0, -12);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = 1.48;
    controls.minDistance = 6;
    controls.maxDistance = 1700;

    scene.add(new THREE.HemisphereLight(0xcfe8ff, 0x5d7a52, 1.05));
    const sun = new THREE.DirectionalLight(0xfff2d8, 2.1);
    sun.position.set(-320, 520, 240);
    scene.add(sun);
    const fill = new THREE.DirectionalLight(0xbcd9f5, 0.5);
    fill.position.set(380, 260, -320);
    scene.add(fill);

    scene.add(buildEnvironment());
    const { group: airportsGroup } = buildAirports();
    scene.add(airportsGroup);
    const planesGroup = new THREE.Group();
    scene.add(planesGroup);

    const planes = new Map<string, PlaneEntry>();
    threeRef.current = { renderer, scene, camera, controls, planes, tween: null };

    // Wybór samolotu dotykiem (tap bez przeciągania).
    let downPos: [number, number] | null = null;
    const raycaster = new THREE.Raycaster();
    const onDown = (e: PointerEvent) => {
      downPos = [e.clientX, e.clientY];
    };
    const onUp = (e: PointerEvent) => {
      if (!downPos) return;
      const moved = Math.hypot(e.clientX - downPos[0], e.clientY - downPos[1]);
      downPos = null;
      if (moved > 8) return;
      const rect = renderer.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      );
      raycaster.setFromCamera(ndc, camera);
      const hits = raycaster.intersectObjects(planesGroup.children, true);
      for (const hit of hits) {
        let obj: THREE.Object3D | null = hit.object;
        while (obj && !obj.userData.hex) obj = obj.parent;
        if (obj?.userData.hex) {
          selectAircraftRef.current(obj.userData.hex as string, false);
          setSheetOpen(true);
          return;
        }
      }
    };
    renderer.domElement.addEventListener("pointerdown", onDown);
    renderer.domElement.addEventListener("pointerup", onUp);

    const onResize = () => {
      camera.aspect = mount.clientWidth / mount.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(mount.clientWidth, mount.clientHeight);
    };
    window.addEventListener("resize", onResize);

    const clock = new THREE.Clock();
    let raf = 0;
    const tmpV = new THREE.Vector3();

    const animate = () => {
      raf = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.1);
      const st = stateRef.current;
      const t = threeRef.current!;
      const feedAgeSec = st.feed ? Math.min(20, (Date.now() - st.feed.fetchedAt) / 1000) : 0;

      // Animacja przelotu kamery.
      if (t.tween) {
        const k = Math.min(1, (performance.now() - t.tween.start) / 1400);
        const ease = 1 - Math.pow(1 - k, 3);
        camera.position.lerpVectors(t.tween.fromPos, t.tween.toPos, ease);
        controls.target.lerpVectors(t.tween.fromTg, t.tween.toTg, ease);
        if (k >= 1) t.tween = null;
      }

      const camDist = camera.position.distanceTo(controls.target);

      // Aktualizacja samolotów: interpolacja + ekstrapolacja wg prędkości/kursu.
      for (const entry of planes.values()) {
        const a = entry.data;
        const speedKmS = a.onGround || a.groundSpeedKt === null ? 0 : (a.groundSpeedKt * 1.852) / 3600;
        const trackRad = ((a.trackDeg ?? 0) * Math.PI) / 180;
        const p = project(a.lat, a.lon);
        const predicted = tmpV.set(
          p.x + Math.sin(trackRad) * speedKmS * feedAgeSec,
          altitudeToY(
            a.altFt === null ? null : a.altFt + ((a.verticalRateFpm ?? 0) / 60) * feedAgeSec,
            a.onGround,
          ) + 3.1,
          p.z - Math.cos(trackRad) * speedKmS * feedAgeSec,
        );
        entry.display.lerp(predicted, 1 - Math.exp(-dt * 2.2));
        entry.group.position.copy(entry.display);
        entry.group.rotation.y = -trackRad;
        const pitch = THREE.MathUtils.clamp(-((a.verticalRateFpm ?? 0) / 4000) * 0.12, -0.16, 0.16);
        entry.group.rotation.x = a.onGround ? 0 : pitch;

        const isSelected = a.hex === st.selectedHex;
        let targetLen = aircraftModelLength(camDist, entry.nearestKm);
        if (isSelected && (st.mode === "chase" || st.mode === "cockpit")) targetLen = 2.4;
        else if (isSelected) targetLen = Math.max(targetLen, 2.2);
        entry.scale += (targetLen - entry.scale) * Math.min(1, dt * 5);
        entry.group.scale.setScalar(entry.scale);
        entry.group.visible = !(isSelected && st.mode === "cockpit");

        // Cień pozorny na ziemi.
        entry.shadow.position.set(entry.display.x + 2.5, 3.55, entry.display.z + 1.5);
        const shadowScale = entry.scale * (a.onGround ? 0.62 : 0.5);
        entry.shadow.scale.set(shadowScale, shadowScale, 1);
        (entry.shadow.material as THREE.MeshBasicMaterial).opacity = a.onGround
          ? 0.32
          : Math.max(0.08, 0.3 - entry.display.y / 220);

        // Ślad trasy.
        const nowMs = performance.now();
        if (nowMs - entry.lastTrailAt > 1400 && !a.onGround) {
          entry.lastTrailAt = nowMs;
          entry.trailPoints.push(entry.display.clone());
          if (entry.trailPoints.length > 26) entry.trailPoints.shift();
          entry.trail.geometry.setFromPoints(entry.trailPoints);
        }
        entry.trail.visible = entry.trailPoints.length > 1 && camDist < 700;

        // Wirniki / śmigła.
        entry.group.traverse((obj) => {
          if (obj.name === "rotor") {
            if (obj instanceof THREE.Group) obj.rotation.y += dt * 22;
            else obj.rotation.z += dt * 30;
          }
        });
      }

      // Kamery śledzące wybrany samolot.
      const sel = st.selectedHex ? planes.get(st.selectedHex) : undefined;
      if (sel && (st.mode === "chase" || st.mode === "cockpit")) {
        const trackRad = ((sel.data.trackDeg ?? 0) * Math.PI) / 180;
        const forward = new THREE.Vector3(Math.sin(trackRad), 0, -Math.cos(trackRad));
        if (st.mode === "chase") {
          const desired = sel.display.clone().addScaledVector(forward, -13).add(new THREE.Vector3(0, 4.5, 0));
          camera.position.lerp(desired, 1 - Math.exp(-dt * 3));
          camera.lookAt(sel.display.clone().addScaledVector(forward, 8));
        } else {
          camera.position.copy(sel.display).addScaledVector(forward, 1.1).add(new THREE.Vector3(0, 0.55, 0));
          camera.lookAt(sel.display.clone().addScaledVector(forward, 60).add(new THREE.Vector3(0, -4, 0)));
        }
        controls.target.copy(sel.display);
      } else {
        controls.update();
      }

      const markerScale = THREE.MathUtils.clamp(camDist / 620, 0.22, 1);
      scene.traverse((obj) => {
        if (obj.name === "city-marker") obj.scale.set(markerScale, markerScale, 1);
      });
      renderer.render(scene, camera);
      computeLabels(camera, mount, planes, st);
    };

    const computeLabels = (
      cam: THREE.PerspectiveCamera,
      el: HTMLDivElement,
      planeMap: Map<string, PlaneEntry>,
      st: typeof stateRef.current,
    ) => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      const dist = cam.position.distanceTo(controls.target);
      const items: LabelItem[] = [];
      const candidates: (LabelCandidate & { item: LabelItem })[] = [];
      const visibleHexes = new Set(st.filtered.map((a) => a.hex));

      const projectToScreen = (v: THREE.Vector3) => {
        const p = v.clone().project(cam);
        if (p.z > 1 || p.z < -1) return null;
        return { x: ((p.x + 1) / 2) * w, y: ((1 - p.y) / 2) * h };
      };

      // Klastrowanie przy widoku całej Polski.
      const clustered = new Set<string>();
      if (dist > 500) {
        const cells = new Map<string, PlaneEntry[]>();
        for (const entry of planeMap.values()) {
          if (!visibleHexes.has(entry.data.hex) || entry.data.hex === st.selectedHex) continue;
          const key = `${Math.round(entry.display.x / 85)}:${Math.round(entry.display.z / 85)}`;
          const arr = cells.get(key) ?? [];
          arr.push(entry);
          cells.set(key, arr);
        }
        for (const arr of cells.values()) {
          if (arr.length < 5) continue;
          const cx = arr.reduce((s, e) => s + e.display.x, 0) / arr.length;
          const cz = arr.reduce((s, e) => s + e.display.z, 0) / arr.length;
          const cy = arr.reduce((s, e) => s + e.display.y, 0) / arr.length;
          const s = projectToScreen(new THREE.Vector3(cx, cy, cz));
          if (!s) continue;
          arr.forEach((e) => clustered.add(e.data.hex));
          items.push({
            id: `cluster-${cx.toFixed(0)}-${cz.toFixed(0)}`,
            kind: "cluster",
            x: s.x,
            y: s.y,
            text: `+${arr.length}`,
            clusterX: cx,
            clusterZ: cz,
          });
        }
      }

      for (const entry of planeMap.values()) {
        const a = entry.data;
        if (!visibleHexes.has(a.hex) || clustered.has(a.hex)) continue;
        const s = projectToScreen(entry.display.clone().add(new THREE.Vector3(0, entry.scale * 0.55, 0)));
        if (!s) continue;
        // Nie zasłaniaj przycisków zoomu po prawej stronie.
        if (a.hex !== st.selectedHex && s.x > w - 82 && s.y > h * 0.34 && s.y < h * 0.72) continue;
        const label = a.callsign ?? a.registration ?? a.hex.toUpperCase();
        const sub = dist > 520 && a.hex !== st.selectedHex ? undefined : a.onGround ? "na ziemi" : a.altFt !== null ? `FL${Math.round(a.altFt / 100)}` : undefined;
        const item: LabelItem = {
          id: `plane-${a.hex}`,
          kind: "plane",
          x: s.x,
          y: s.y,
          text: label,
          sub,
          military: a.military || isMilitaryType(a.typeCode),
          selected: a.hex === st.selectedHex,
          hex: a.hex,
        };
        candidates.push({
          id: item.id,
          x: s.x - 34,
          y: s.y - 34,
          width: 68,
          height: sub ? 32 : 22,
          priority: labelPriority(a, st.selectedHex),
          item,
        });
      }

      // Miasta i lotniska — niższy priorytet niż samoloty.
      if (dist > 130) {
        for (const city of CITIES) {
          if (dist > 620 && city.rank > 1) continue;
          if (dist > 340 && city.rank > 2) continue;
          const p = project(city.lat, city.lon);
          const s = projectToScreen(new THREE.Vector3(p.x, 4, p.z));
          if (!s) continue;
          const item: LabelItem = { id: `city-${city.name}`, kind: "city", x: s.x, y: s.y, text: city.name };
          candidates.push({
            id: item.id, x: s.x - 34, y: s.y + 4, width: 68, height: 18,
            priority: city.rank === 1 ? 5 : 2, item,
          });
        }
      }
      for (const ap of AIRPORTS) {
        if (dist > 700 && !ap.detailed) continue;
        const p = project(ap.lat, ap.lon);
        const s = projectToScreen(new THREE.Vector3(p.x, 6, p.z));
        if (!s) continue;
        const item: LabelItem = {
          id: `airport-${ap.icao}`, kind: "airport", x: s.x, y: s.y,
          text: `✈ ${ap.iata}`, icao: ap.icao,
        };
        candidates.push({
          id: item.id, x: s.x - 30, y: s.y - 26, width: 60, height: 24,
          priority: ap.detailed ? 60 : 25, item,
        });
      }

      const maxLabels = dist > 500 ? 26 : dist > 220 ? 34 : 44;
      const chosen = declutterLabels(
        candidates,
        { width: w, height: h, topInset: 168, bottomInset: 150 },
        maxLabels,
      );
      for (const c of candidates) if (chosen.has(c.id)) items.push(c.item);
      labelsRef.current = items;
    };

    animate();

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      renderer.domElement.removeEventListener("pointerdown", onDown);
      renderer.domElement.removeEventListener("pointerup", onUp);
      controls.dispose();
      renderer.dispose();
      mount.removeChild(renderer.domElement);
      threeRef.current = null;
    };
    // Scena tworzona raz; dane płyną przez refy.
  }, []);

  const selectAircraftRef = useRef(selectAircraft);
  selectAircraftRef.current = selectAircraft;

  /* Synchronizacja modeli z danymi. */
  useEffect(() => {
    const t = threeRef.current;
    if (!t) return;
    const visible = new Set(filtered.map((a) => a.hex));
    // Najbliższy sąsiad dla skalowania modeli.
    const nearest = new Map<string, number>();
    for (const a of filtered) {
      let best = Infinity;
      for (const b of filtered) {
        if (a.hex === b.hex) continue;
        const d = haversineKm(a.lat, a.lon, b.lat, b.lon);
        if (d < best) best = d;
      }
      nearest.set(a.hex, best === Infinity ? 120 : best);
    }
    for (const a of filtered) {
      let entry = t.planes.get(a.hex);
      if (!entry) {
        const group = createAircraftModel(a);
        group.userData.hex = a.hex;
        group.traverse((o) => (o.userData.hex = a.hex));
        const p = project(a.lat, a.lon);
        const display = new THREE.Vector3(p.x, altitudeToY(a.altFt, a.onGround) + 3.1, p.z);
        group.position.copy(display);
        const shadow = new THREE.Mesh(
          new THREE.CircleGeometry(1, 20),
          new THREE.MeshBasicMaterial({ color: 0x0a1a12, transparent: true, opacity: 0.25, depthWrite: false }),
        );
        shadow.rotation.x = -Math.PI / 2;
        const trail = new THREE.Line(
          new THREE.BufferGeometry(),
          new THREE.LineBasicMaterial({ color: a.military ? 0xfbbf24 : 0x38bdf8, transparent: true, opacity: 0.65 }),
        );
        t.scene.add(group, shadow, trail);
        entry = {
          group, shadow, trail, trailPoints: [], lastTrailAt: 0,
          data: a, display, nearestKm: nearest.get(a.hex) ?? 80, scale: 3,
        };
        t.planes.set(a.hex, entry);
      }
      entry.data = a;
      entry.nearestKm = nearest.get(a.hex) ?? 80;
      entry.group.visible = true;
      entry.shadow.visible = true;
    }
    for (const [hex, entry] of t.planes) {
      if (!visible.has(hex)) {
        entry.group.visible = false;
        entry.shadow.visible = false;
        entry.trail.visible = false;
      }
    }
    // Usuwanie samolotów, których nie ma już w odczycie.
    const inFeed = new Set(aircraft.map((a) => a.hex));
    for (const [hex, entry] of [...t.planes]) {
      if (!inFeed.has(hex)) {
        t.scene.remove(entry.group, entry.shadow, entry.trail);
        t.planes.delete(hex);
      }
    }
  }, [filtered, aircraft]);

  /* Etykiety HTML odświeżane z pętli 3D (throttle do ~7 fps). */
  useEffect(() => {
    const id = window.setInterval(() => {
      setLabels((prev) => {
        const next = labelsRef.current;
        const sig = (arr: LabelItem[]) => arr.map((l) => `${l.id}:${l.x.toFixed(0)},${l.y.toFixed(0)}`).join("|");
        return sig(prev) === sig(next) ? prev : [...next];
      });
    }, 140);
    return () => window.clearInterval(id);
  }, []);

  const zoomBy = (factor: number) => {
    const t = threeRef.current;
    if (!t) return;
    const dir = t.camera.position.clone().sub(t.controls.target);
    const len = THREE.MathUtils.clamp(dir.length() * factor, 8, 1400);
    flyTo(t.controls.target.clone().add(dir.setLength(len)), t.controls.target.clone());
  };

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    const results: { key: string; tag: string; title: string; sub: string; action: () => void }[] = [];
    for (const ap of AIRPORTS) {
      if ([ap.name, ap.city, ap.icao, ap.iata].some((v) => v.toLowerCase().includes(q))) {
        results.push({
          key: `ap-${ap.icao}`, tag: "LOTNISKO", title: `${ap.name} (${ap.iata})`,
          sub: ap.detailed ? "Makieta 3D" : "Znacznik lotniska",
          action: () => { setAirportIcao(ap.icao); setQuery(""); goToMode("airport", ap); },
        });
      }
    }
    for (const city of CITIES) {
      if (city.name.toLowerCase().includes(q)) {
        results.push({
          key: `city-${city.name}`, tag: "MIASTO", title: city.name, sub: "Przybliż widok",
          action: () => {
            setQuery("");
            const p = project(city.lat, city.lon);
            flyTo(new THREE.Vector3(p.x - 60, 150, p.z + 130), new THREE.Vector3(p.x, 0, p.z));
            setMode("airport");
          },
        });
      }
    }
    for (const a of searchAircraft(aircraft, q).slice(0, 6)) {
      results.push({
        key: `ac-${a.hex}`, tag: "LOT",
        title: a.callsign ?? a.registration ?? a.hex.toUpperCase(),
        sub: `${airlineName(a)}${a.typeCode ? ` • ${a.typeCode}` : ""} • ${fmtAlt(a)}`,
        action: () => { setQuery(""); selectAircraft(a.hex); },
      });
    }
    return results.slice(0, 8);
  }, [query, aircraft, flyTo, goToMode, selectAircraft]);

  const listFlights = useMemo(() => {
    const base = query.trim().length >= 2 ? searchAircraft(filtered, query) : filtered;
    return [...base].sort((a, b) => labelPriority(b, selectedHex) - labelPriority(a, selectedHex)).slice(0, 60);
  }, [filtered, query, selectedHex]);

  return (
    <div className="radar-root">
      <div className="radar-canvas" ref={mountRef} />

      {/* Etykiety nad sceną 3D */}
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
                    new THREE.Vector3((l.clusterX ?? 0) - 90, 230, (l.clusterZ ?? 0) + 190),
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

      {/* Górny pasek */}
      <header className="topbar">
        <div className="title-row">
          <div className="logo" aria-hidden>📡</div>
          <div>
            <h1>Radar <span>3D</span> Polska</h1>
            <div className="subtitle">Samoloty na żywo w 3D</div>
          </div>
          <div className="live-badge" aria-live="polite">
            <div className="count">
              <span className={`live-dot${stale || fetchError ? " stale" : ""}`} />
              {feed ? counts.filtered : "…"}
            </div>
            <div className="meta">
              {feed
                ? `z ${counts.total} nad Polską • ${feed.source} • ${ageSec}s temu${stale ? " • NIEAKTUALNE" : ""}`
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
              <button onClick={() => setQuery("")} aria-label="Wyczyść wyszukiwanie">✕</button>
            )}
          </label>
          <button className="icon-btn" onClick={() => setShowInfo(true)} aria-label="Informacje o stronie">
            ℹ️
          </button>
        </div>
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
                {f.id === "all" ? counts.total : aircraft.filter((a) => matchesFilter(a, f.id)).length}
              </span>
            </button>
          ))}
        </nav>
      </header>

      <div className="zoom-controls">
        <button onClick={() => zoomBy(0.68)} aria-label="Przybliż">+</button>
        <button onClick={() => zoomBy(1.45)} aria-label="Oddal">−</button>
      </div>

      <div className="attribution">
        Dane ADS-B:{" "}
        <a href="https://adsb.fi" target="_blank" rel="noreferrer">adsb.fi</a>
        {feed?.source === "adsb.lol" ? (
          <>
            {" "}/ <a href="https://adsb.lol" target="_blank" rel="noreferrer">adsb.lol</a>
          </>
        ) : null}{" "}
        • obrys: Natural Earth
      </div>

      {/* Dół ekranu: lotniska, arkusz, widoki kamery */}
      <div className="bottom-area">
        {(mode === "airport" || mode === "tower" || mode === "spotter") && (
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
                      className="close-btn"
                      aria-label="Zamknij szczegóły"
                      onClick={() => setSelectedHex(null)}
                    >
                      ✕
                    </button>
                  </div>
                  <div className="detail-grid">
                    <div className="detail-cell"><div className="k">Wysokość</div><div className="v">{fmtAlt(selected)}</div></div>
                    <div className="detail-cell"><div className="k">Prędkość</div><div className="v">{fmtSpeed(selected)}</div></div>
                    <div className="detail-cell"><div className="k">Kurs</div><div className="v">{selected.trackDeg !== null ? `${Math.round(selected.trackDeg)}°` : "—"}</div></div>
                    <div className="detail-cell"><div className="k">Wznoszenie</div><div className="v">{selected.verticalRateFpm !== null ? `${selected.verticalRateFpm > 0 ? "+" : ""}${Math.round(selected.verticalRateFpm)} ft/min` : "—"}</div></div>
                    <div className="detail-cell"><div className="k">Squawk</div><div className="v">{selected.squawk ?? "—"}</div></div>
                    <div className="detail-cell"><div className="k">Faza</div><div className="v" style={{ fontSize: 13.5 }}>{phaseLabel(selected)}</div></div>
                  </div>
                  <div className="detail-actions">
                    <button onClick={() => goToMode("chase", airport, selected.hex)}>✈️ Za samolotem</button>
                    <button className="secondary" onClick={() => goToMode("cockpit", airport, selected.hex)}>🧑‍✈️ Kokpit</button>
                  </div>
                  <p className="source-note">
                    Pozycja z publicznego ADS-B ({feed?.source ?? "—"}), odczyt sprzed {ageSec ?? "—"} s.
                    Źródło nie podaje trasy lotu, więc jej nie zgadujemy. Wysokość i rozmiar
                    samolotów na makiecie są powiększone dla czytelności.
                  </p>
                  <button
                    className="chip"
                    style={{ marginTop: 10 }}
                    onClick={() => setSelectedHex(null)}
                  >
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
                        <span className="main">{a.callsign ?? a.registration ?? a.hex.toUpperCase()}</span>
                        {(a.military || isMilitaryType(a.typeCode)) && <span className="mil-tag"> WOJSKOWY</span>}
                        <span className="sub" style={{ display: "block" }}>
                          {airlineName(a)}{a.typeCode ? ` • ${a.typeCode}` : ""}{a.registration ? ` • ${a.registration}` : ""}
                        </span>
                      </span>
                      <span className="right">
                        {fmtAlt(a)}
                        <span className="sub" style={{ display: "block" }}>{fmtSpeed(a)} • {phaseLabel(a)}</span>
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
              <span className="ico" aria-hidden>{v.icon}</span>
              {v.label}
            </button>
          ))}
        </nav>
      </div>

      {toast && <div className="toast">{toast}</div>}
      {fetchError && feed && (
        <div className="toast">⚠️ Błąd odświeżania ADS-B — pokazuję ostatni odczyt sprzed {ageSec}s.</div>
      )}

      {!feed && (
        <div className="loading">
          <div>
            <div className="plane" aria-hidden>✈️</div>
            <h2>Radar 3D Polska</h2>
            <p>
              {fetchError
                ? `Nie udało się pobrać danych ADS-B: ${fetchError}. Próbuję ponownie…`
                : "Łączę się z radarem ADS-B i buduję makietę Polski…"}
            </p>
          </div>
        </div>
      )}

      {showInfo && (
        <div className="info-modal" role="dialog" aria-modal="true" aria-label="Informacje">
          <div className="info-card">
            <h2>📡 Radar 3D Polska</h2>
            <p>
              Polska jako trójwymiarowa makieta z <strong>prawdziwymi samolotami na żywo</strong> z
              publicznego ADS-B. Przeciągaj palcem, aby obracać, szczypnij, aby przybliżyć,
              dotknij samolotu, aby zobaczyć szczegóły.
            </p>
            <p>
              <strong>Źródła:</strong> pozycje samolotów{" "}
              <a href="https://adsb.fi" target="_blank" rel="noreferrer">adsb.fi</a> (awaryjnie{" "}
              <a href="https://adsb.lol" target="_blank" rel="noreferrer">adsb.lol</a>), odświeżanie
              co ok. 9 s; obrys Polski i sąsiadów: Natural Earth 1:10m (domena publiczna).
              Część ruchu — zwłaszcza wojskowego — nie nadaje publicznego ADS-B i nie będzie widoczna.
            </p>
            <p>
              <strong>Skala makiety:</strong> kształt Polski i pozycje samolotów są prawdziwe, ale
              wysokość lotu, rozmiar samolotów i makiety lotnisk są powiększone dla czytelności.
              Makiety Balic, Warszawy i Gdańska są stylizowane (prawdziwe kierunki pasów,
              uproszczone budynki) — kolejne lotniska dokładamy etapami. To nie jest narzędzie
              nawigacyjne.
            </p>
            <button onClick={() => setShowInfo(false)}>Zamknij</button>
          </div>
        </div>
      )}
    </div>
  );
}
