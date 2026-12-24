"use client";

import { useRef, useState, type ReactNode } from "react";
import { resolveSnap, type SheetSnap } from "@/lib/ui-state";
import { IconClose } from "./ui-icons";

interface BottomSheetProps {
  title: string;
  subtitle?: string;
  snap: SheetSnap;
  onSnapChange: (snap: SheetSnap) => void;
  onClose: () => void;
  children: ReactNode;
  /** Dodatkowa klasa (np. arkusz lotu). */
  className?: string;
}

/**
 * Bottom sheet z uchwytem: przeciąganie nagłówka zmienia punkt zatrzymania
 * (peek/half/full), zdecydowane przeciągnięcie w dół zamyka. Treść przewija
 * się niezależnie, więc gesty nie kłócą się z mapą ani listą.
 */
export default function BottomSheet({
  title,
  subtitle,
  snap,
  onSnapChange,
  onClose,
  children,
  className = "",
}: BottomSheetProps) {
  const [dragY, setDragY] = useState(0);
  const dragRef = useRef<{ startY: number; startT: number; lastY: number; lastT: number } | null>(
    null,
  );

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button")) return;
    dragRef.current = { startY: e.clientY, startT: performance.now(), lastY: e.clientY, lastT: performance.now() };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d) return;
    d.lastY = e.clientY;
    d.lastT = performance.now();
    setDragY(e.clientY - d.startY);
  };
  const endDrag = () => {
    const d = dragRef.current;
    dragRef.current = null;
    if (!d) return;
    const dy = d.lastY - d.startY;
    const dt = Math.max(1, performance.now() - d.lastT);
    const velocity = dy / Math.max(60, performance.now() - d.startT) + (dt < 40 ? dy / 220 : 0);
    setDragY(0);
    if (Math.abs(dy) < 6) return; // zwykłe dotknięcie uchwytu — bez zmiany
    const next = resolveSnap(snap, dy, velocity, window.innerHeight);
    if (next === null) onClose();
    else onSnapChange(next);
  };

  return (
    <section
      className={`sheet sheet-${snap} ${className}`}
      role="dialog"
      aria-label={title}
      style={dragY ? { transform: `translateY(${Math.max(-40, dragY)}px)`, transition: "none" } : undefined}
    >
      <div
        className="sheet-head"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <span className="sheet-grip" aria-hidden />
        <div className="sheet-titles">
          <h2>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        <button className="sheet-close" onClick={onClose} aria-label={`Zamknij: ${title}`}>
          <IconClose size={18} />
        </button>
      </div>
      <div className="sheet-body">{children}</div>
    </section>
  );
}
