import React, { useRef, useState } from 'react';
import { soundEngine } from '../lib/audio';

interface AnalogStickProps {
  /** True when the container is CSS-rotated 90deg clockwise (portrait auto-landscape fallback). */
  rotated: boolean;
  /** x: -1 left..+1 right, forward: -1 back..+1 forward */
  onChange: (x: number, forward: number) => void;
}

const MAX_RADIUS = 44;

export const AnalogStick: React.FC<AnalogStickProps> = ({ rotated, onChange }) => {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const activePointerId = useRef<number | null>(null);
  const centerRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [knob, setKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [active, setActive] = useState(false);

  const updateFromClient = (clientX: number, clientY: number) => {
    const rawDx = clientX - centerRef.current.x;
    const rawDy = clientY - centerRef.current.y;

    // When container is rotated 90deg clockwise:
    // container +X points down on screen (+rawDy)
    // container +Y points left on screen (-rawDx)
    const localDx = rotated ? rawDy : rawDx;
    const localDy = rotated ? -rawDx : rawDy;

    const dist = Math.hypot(localDx, localDy);
    const clamped = Math.min(dist, MAX_RADIUS);
    const angle = Math.atan2(localDy, localDx);

    const knobX = dist > 0.001 ? Math.cos(angle) * clamped : 0;
    const knobY = dist > 0.001 ? Math.sin(angle) * clamped : 0;

    setKnob({ x: knobX, y: knobY });
    // Pushing thumb up (negative localDy) means moving forward (+1)
    onChange(knobX / MAX_RADIUS, -knobY / MAX_RADIUS);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== null) return;
    e.preventDefault();
    e.stopPropagation();
    soundEngine.unlock();

    const rect = baseRef.current?.getBoundingClientRect();
    if (!rect) return;

    activePointerId.current = e.pointerId;
    centerRef.current = {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture unavailable
    }

    setActive(true);
    updateFromClient(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    updateFromClient(e.clientX, e.clientY);
  };

  const releasePointer = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    activePointerId.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    setActive(false);
    setKnob({ x: 0, y: 0 });
    onChange(0, 0);
  };

  return (
    <div
      ref={baseRef}
      role="group"
      aria-label="Analog gerak"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={releasePointer}
      onPointerCancel={releasePointer}
      onContextMenu={(e) => e.preventDefault()}
      className="relative flex h-32 w-32 touch-none items-center justify-center rounded-full border border-white/35 bg-black/18 shadow-[inset_0_0_24px_rgba(255,255,255,0.06)] select-none sm:h-36 sm:w-36"
    >
      {/* Subtle inner guide ring */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-4 rounded-full border border-white/12"
      />

      {/* Thin line-art directional chevrons */}
      <svg
        aria-hidden="true"
        viewBox="0 0 16 10"
        className="pointer-events-none absolute top-2.5 h-2.5 w-3.5 text-white/45"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M2 8L8 2L14 8" />
      </svg>
      <svg
        aria-hidden="true"
        viewBox="0 0 16 10"
        className="pointer-events-none absolute bottom-2.5 h-2.5 w-3.5 text-white/45"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M2 2L8 8L14 2" />
      </svg>
      <svg
        aria-hidden="true"
        viewBox="0 0 10 16"
        className="pointer-events-none absolute left-2.5 h-3.5 w-2.5 text-white/45"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M8 2L2 8L8 14" />
      </svg>
      <svg
        aria-hidden="true"
        viewBox="0 0 10 16"
        className="pointer-events-none absolute right-2.5 h-3.5 w-2.5 text-white/45"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M2 2L8 8L2 14" />
      </svg>

      {/* Concentric translucent thumb knob */}
      <div
        aria-hidden="true"
        className="pointer-events-none relative flex h-14 w-14 items-center justify-center rounded-full border border-white/65 bg-white/22 shadow-[0_2px_10px_rgba(0,0,0,0.28)] transition-transform will-change-transform sm:h-[60px] sm:w-[60px]"
        style={{
          transform: `translate3d(${knob.x}px, ${knob.y}px, 0) scale(${active ? 0.94 : 1})`,
          transitionDuration: active ? '0ms' : '140ms',
        }}
      >
        <div className="flex h-8 w-8 items-center justify-center rounded-full border border-white/75 bg-white/22 shadow-inner sm:h-9 sm:w-9">
          <div className="h-2.5 w-2.5 rounded-full bg-white shadow-[0_0_6px_rgba(255,255,255,0.75)]" />
        </div>
      </div>
    </div>
  );
};
