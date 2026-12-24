import { describe, expect, it } from "vitest";
import {
  defaultSnap,
  minimapHidden,
  parseRecents,
  pushRecent,
  resolveSnap,
  sortFlights,
} from "@/lib/ui-state";
import type { Aircraft } from "@/lib/types";

const VH = 844;

function plane(partial: Partial<Aircraft>): Aircraft {
  return {
    hex: "abc123",
    callsign: "LOT1",
    registration: null,
    typeCode: "B789",
    lat: 52,
    lon: 19,
    altFt: 30000,
    onGround: false,
    groundSpeedKt: 450,
    trackDeg: 90,
    verticalRateFpm: 0,
    squawk: null,
    category: null,
    military: false,
    seenPosSec: 1,
    ...partial,
  };
}

describe("bottom sheet: punkty zatrzymania", () => {
  it("małe przeciągnięcie wraca do tego samego punktu", () => {
    expect(resolveSnap("half", 30, 0, VH)).toBe("half");
    expect(resolveSnap("peek", -20, 0, VH)).toBe("peek");
  });
  it("przeciągnięcie w górę powiększa arkusz do najbliższego punktu", () => {
    expect(resolveSnap("peek", -160, 0, VH)).toBe("half");
    expect(resolveSnap("half", -220, 0, VH)).toBe("full");
  });
  it("przeciągnięcie w dół zmniejsza arkusz", () => {
    expect(resolveSnap("full", 200, 0, VH)).toBe("half");
    expect(resolveSnap("half", 180, 0, VH)).toBe("peek");
  });
  it("zdecydowane przeciągnięcie w dół z peek zamyka arkusz", () => {
    expect(resolveSnap("peek", 260, 0, VH)).toBeNull();
  });
  it("szybki rzut palcem przesuwa o punkt dalej", () => {
    expect(resolveSnap("peek", -60, -0.9, VH)).toBe("half");
    expect(resolveSnap("half", 60, 0.9, VH)).toBe("peek");
    expect(resolveSnap("peek", 30, 0.9, VH)).toBeNull();
  });
  it("domyślne punkty: lot peek (mapa widoczna), menu full", () => {
    expect(defaultSnap("flight")).toBe("peek");
    expect(defaultSnap("menu")).toBe("full");
    expect(defaultSnap("flights")).toBe("half");
    expect(defaultSnap("airports")).toBe("half");
  });
});

describe("lista lotów: sortowanie", () => {
  const flights = [
    plane({ hex: "a1", callsign: "WZZ9", altFt: 10000, groundSpeedKt: 300 }),
    plane({ hex: "b2", callsign: "LOT2", altFt: 39000, groundSpeedKt: 480 }),
    plane({ hex: "c3", callsign: "RYR3", altFt: 20000, groundSpeedKt: 520 }),
  ];
  it("wg wysokości i prędkości malejąco", () => {
    expect(sortFlights(flights, "altitude", [], null).map((f) => f.hex)).toEqual(["b2", "c3", "a1"]);
    expect(sortFlights(flights, "speed", [], null).map((f) => f.hex)).toEqual(["c3", "b2", "a1"]);
  });
  it("wg nazwy alfabetycznie, ulubione nie wyprzedzają", () => {
    expect(sortFlights(flights, "name", ["a1"], null).map((f) => f.callsign)).toEqual([
      "LOT2",
      "RYR3",
      "WZZ9",
    ]);
  });
  it("ulubione na górze przy sortowaniu priorytetowym", () => {
    expect(sortFlights(flights, "priority", ["a1"], null)[0].hex).toBe("a1");
  });
  it("nie mutuje wejścia", () => {
    const copy = [...flights];
    sortFlights(flights, "altitude", [], null);
    expect(flights).toEqual(copy);
  });
});

describe("ostatnie wybory wyszukiwarki", () => {
  it("dokłada na początek, usuwa duplikaty i ogranicza do 6", () => {
    let list = pushRecent([], { kind: "airport", id: "EPKK", title: "Kraków", sub: "" });
    list = pushRecent(list, { kind: "flight", id: "abc", title: "LOT1", sub: "" });
    list = pushRecent(list, { kind: "airport", id: "EPKK", title: "Kraków-Balice", sub: "KRK" });
    expect(list).toHaveLength(2);
    expect(list[0].title).toBe("Kraków-Balice");
    for (let i = 0; i < 8; i++) {
      list = pushRecent(list, { kind: "city", id: `c${i}`, title: `Miasto ${i}`, sub: "" });
    }
    expect(list).toHaveLength(6);
  });
  it("parseRecents odrzuca śmieci", () => {
    expect(parseRecents(null)).toEqual([]);
    expect(parseRecents("nie-json")).toEqual([]);
    expect(parseRecents('[{"kind":"zly","id":1}]')).toEqual([]);
    expect(parseRecents('[{"kind":"city","id":"Kraków","title":"Kraków"}]')).toEqual([
      { kind: "city", id: "Kraków", title: "Kraków", sub: "" },
    ]);
  });
});

describe("minimapa", () => {
  it("znika przy otwartym arkuszu i w kokpicie", () => {
    expect(minimapHidden(null, "poland")).toBe(false);
    expect(minimapHidden("flights", "poland")).toBe(true);
    expect(minimapHidden(null, "cockpit")).toBe(true);
  });
});
