import React from 'react';

interface TacticalScopeOverlayProps {
  opacity: number;
  laserOn: boolean;
  isNight?: boolean;
  /** Optional ref for zero-re-render GPU transform updates (eye-relief parallax & recoil punch). */
  parallaxRef?: React.RefObject<HTMLDivElement | null>;
  innerShadowRef?: React.RefObject<HTMLDivElement | null>;
}

/**
 * Lightweight AAA-style tactical LPVO / Mil-Dot optical scope overlay.
 * Built strictly with pure GPU-composited radial gradients + crisp vector SVG
 * (zero backdrop-blur, zero extra WebGL passes, zero frame drops).
 */
export const TacticalScopeOverlay: React.FC<TacticalScopeOverlayProps> = ({
  opacity,
  laserOn,
  isNight = false,
  parallaxRef,
  innerShadowRef,
}) => {
  const reticleGlow = laserOn ? '#ff3b3b' : '#45f59e';
  const reticleCore = laserOn ? '#ffe4e4' : '#e6fff2';

  return (
    <div
      aria-hidden="true"
      style={{ opacity }}
      className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center overflow-hidden"
    >
      {/* 1. Deep matte ocular housing vignette (soft organic edge, never flat ink) */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 50%, transparent 0%, transparent 29.2%, rgba(6,8,12,0.52) 32.5%, rgba(4,5,8,0.92) 35.6%, rgba(2,3,5,0.985) 42%, rgba(1,2,3,0.995) 100%)',
        }}
      />

      {/* 2. Subtle chromatic optical aberration fringe right along the outer glass rim */}
      <div
        className="absolute rounded-full"
        style={{
          width: '67vmin',
          height: '67vmin',
          boxShadow:
            'inset 0 0 18px 2px rgba(255,95,70,0.14), inset 0 0 10px 1px rgba(70,195,255,0.16), inset 0 0 42px 14px rgba(2,4,8,0.72)',
        }}
      />

      {/* 3. Main kinetic scope aperture (reacts subtly to recoil & breath with translate3d) */}
      <div
        ref={parallaxRef}
        className="relative flex items-center justify-center will-change-transform"
        style={{ width: '70vmin', height: '70vmin' }}
      >
        {/* Outer machined anodized aluminum bevel ring */}
        <div
          className="absolute inset-0 rounded-full"
          style={{
            background:
              'radial-gradient(circle at 50% 50%, transparent 62.5%, rgba(24,28,34,0.96) 64.5%, rgba(10,12,16,0.98) 69%, rgba(3,4,6,1) 73%)',
            boxShadow:
              'inset 0 1.5px 3px rgba(215,228,245,0.22), inset 0 -2px 5px rgba(0,0,0,0.92)',
          }}
        />

        {/* Inner lens glass housing, subtle anti-reflective coating & curved specular glint */}
        <div
          className="absolute overflow-hidden rounded-full"
          style={{
            width: '64.5vmin',
            height: '64.5vmin',
            border: '1.5px solid rgba(110,128,148,0.42)',
            boxShadow:
              'inset 0 0 26px rgba(0,0,0,0.88), 0 0 0 3px rgba(8,10,14,0.92), 0 0 0 4.5px rgba(82,94,110,0.26)',
            background:
              'radial-gradient(circle at 50% 50%, rgba(255,255,255,0) 64%, rgba(36,78,86,0.08) 84%, rgba(18,22,28,0.34) 100%)',
          }}
        >
          {/* Upper-left glass reflection arc (warm sunset vs cool moonlight) */}
          <div
            className="absolute inset-0 rounded-full"
            style={{
              background: isNight
                ? 'radial-gradient(ellipse 60% 34% at 28% 18%, rgba(186,214,255,0.1) 0%, rgba(130,168,225,0.025) 55%, transparent 100%)'
                : 'radial-gradient(ellipse 60% 34% at 28% 18%, rgba(255,232,196,0.11) 0%, rgba(255,210,150,0.03) 55%, transparent 100%)',
            }}
          />
          {/* Opposite cool multi-coating lens ghost reflection */}
          <div
            className="absolute inset-0 rounded-full"
            style={{
              background:
                'radial-gradient(ellipse 42% 24% at 74% 80%, rgba(110,208,238,0.09) 0%, rgba(80,165,205,0.02) 60%, transparent 100%)',
            }}
          />
          {/* Faint micro-edge radial distortion ring inside lens */}
          <div
            className="absolute inset-0 rounded-full"
            style={{
              background:
                'radial-gradient(circle at 50% 50%, transparent 74%, rgba(255,140,95,0.07) 92%, rgba(90,210,255,0.1) 97%, rgba(0,0,0,0.55) 100%)',
            }}
          />

          {/* Live eye-relief shadow crescent (shifts smoothly when turning/sprinting/firing) */}
          <div
            ref={innerShadowRef}
            className="pointer-events-none absolute -inset-[8%] rounded-full will-change-transform"
            style={{
              boxShadow: 'inset 0 0 36px 22px rgba(2,3,6,0.88)',
            }}
          />

          {/* Crisp precision etched Mil-Dot / BDC reticle SVG */}
          <svg
            viewBox="-200 -200 400 400"
            className="absolute inset-0 h-full w-full"
            style={{ shapeRendering: 'geometricPrecision' }}
          >
            <defs>
              <radialGradient id="scopeReticleGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor={reticleCore} stopOpacity="1" />
                <stop offset="40%" stopColor={reticleGlow} stopOpacity="0.95" />
                <stop offset="100%" stopColor={reticleGlow} stopOpacity="0" />
              </radialGradient>
            </defs>

            {/* Subtle etched rangefinder perimeter ring + micro cardinal notches */}
            <circle
              cx="0"
              cy="0"
              r="186"
              fill="none"
              stroke="rgba(16,20,26,0.55)"
              strokeWidth="1.2"
            />
            {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
              <line
                key={deg}
                x1="0"
                y1="-194"
                x2="0"
                y2={deg % 90 === 0 ? '-181' : '-187'}
                stroke="rgba(198,214,228,0.28)"
                strokeWidth={deg % 90 === 0 ? '1.3' : '0.9'}
                transform={`rotate(${deg})`}
              />
            ))}

            {/* Tapered duplex outer anodized stadia posts (left, right, bottom) */}
            {/* Left heavy post */}
            <polygon points="-200,-4.2 -106,-2.2 -106,2.2 -200,4.2" fill="rgba(8,10,13,0.96)" />
            {/* Right heavy post */}
            <polygon points="200,-4.2 106,-2.2 106,2.2 200,4.2" fill="rgba(8,10,13,0.96)" />
            {/* Bottom heavy post */}
            <polygon points="-4.6,200 -2.4,108 2.4,108 4.6,200" fill="rgba(8,10,13,0.96)" />
            {/* Top thin post */}
            <polygon points="-2.6,-200 -1.5,-124 1.5,-124 2.6,-200" fill="rgba(8,10,13,0.92)" />

            {/* Ultra-fine etched glass inner crosshairs (subtle precision gap around center dot) */}
            <line x1="-106" y1="0" x2="-12" y2="0" stroke="rgba(10,12,15,0.92)" strokeWidth="1.25" />
            <line x1="12" y1="0" x2="106" y2="0" stroke="rgba(10,12,15,0.92)" strokeWidth="1.25" />
            <line x1="0" y1="-124" x2="0" y2="-14" stroke="rgba(10,12,15,0.88)" strokeWidth="1.15" />
            <line x1="0" y1="12" x2="0" y2="108" stroke="rgba(10,12,15,0.92)" strokeWidth="1.25" />

            {/* Precision Horizontal Windage Mil-Dots / Hash Marks */}
            {[-90, -70, -50, -30, 30, 50, 70, 90].map((x) => {
              const tall = Math.abs(x) % 20 === 10 && Math.abs(x) !== 90 ? 5.5 : 3.5;
              return (
                <line
                  key={`wx-${x}`}
                  x1={x}
                  y1={-tall}
                  x2={x}
                  y2={tall}
                  stroke="rgba(12,14,18,0.9)"
                  strokeWidth="1.15"
                />
              );
            })}

            {/* Precision Vertical Elevation BDC Holdover Stadia */}
            {[
              { y: 26, w: 7, label: '' },
              { y: 46, w: 12, label: '2' },
              { y: 66, w: 9, label: '' },
              { y: 86, w: 15, label: '4' },
              { y: 102, w: 10, label: '6' },
            ].map(({ y, w, label }) => (
              <g key={`by-${y}`}>
                <line
                  x1={-w}
                  y1={y}
                  x2={w}
                  y2={y}
                  stroke="rgba(10,12,16,0.94)"
                  strokeWidth="1.25"
                />
                {label && (
                  <text
                    x={w + 5}
                    y={y + 3}
                    fill="rgba(16,18,22,0.85)"
                    fontSize="8.5"
                    fontFamily="ui-monospace, SFMono-Regular, monospace"
                    fontWeight="700"
                  >
                    {label}
                  </text>
                )}
              </g>
            ))}

            {/* Small upper vertical tick marks */}
            {[-34, -62, -90].map((y) => (
              <line
                key={`uy-${y}`}
                x1="-3.5"
                y1={y}
                x2="3.5"
                y2={y}
                stroke="rgba(12,14,18,0.82)"
                strokeWidth="1.0"
              />
            ))}

            {/* Subtle illuminated broken tactical horseshoe ring around center */}
            <circle
              cx="0"
              cy="0"
              r="14.5"
              fill="none"
              stroke={reticleGlow}
              strokeWidth="1.4"
              strokeDasharray="16 14"
              strokeDashoffset="-6"
              opacity="0.72"
            />

            {/* Crisp pinpoint glowing center aiming dot */}
            <circle cx="0" cy="0" r="6.5" fill="url(#scopeReticleGlow)" opacity="0.72" />
            <circle cx="0" cy="0" r="2.0" fill={reticleGlow} opacity="0.98" />
            <circle cx="0" cy="0" r="0.95" fill={reticleCore} opacity="1" />
          </svg>
        </div>
      </div>
    </div>
  );
};
