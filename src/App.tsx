import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Backpack,
  Check,
  Flashlight,
  Maximize2,
  Minimize2,
  Moon,
  Move,
  Radio,
  RotateCcw,
  Settings,
  Sun,
  Sunrise,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AnalogStick } from './components/AnalogStick';
import { TacticalScopeOverlay } from './components/TacticalScopeOverlay';
import { LoadoutState, LowPolySurvivalEngine, TimeOfDay } from './game/lowPolyEngine';
import { UNIVERSAL_ATTACHMENTS } from './game/weaponConfig';
import { soundEngine } from './lib/audio';
import {
  cloneLayout,
  DEFAULT_HUD_LAYOUT,
  GraphicsQualitySetting,
  HudControlId,
  HudLayout,
  loadSettings,
  saveSettings,
} from './lib/hudLayout';

interface ViewportInfo {
  width: number;
  height: number;
  isPortrait: boolean;
}

function readViewport(): ViewportInfo {
  if (typeof window === 'undefined') {
    return { width: 1280, height: 720, isPortrait: false };
  }
  const width = window.innerWidth;
  const height = window.innerHeight;
  return {
    width,
    height,
    isPortrait: height > width,
  };
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<LowPolySurvivalEngine | null>(null);

  const [viewport, setViewport] = useState<ViewportInfo>(readViewport);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [muted, setMuted] = useState(false);
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>('sunset');
  const [assetsReady, setAssetsReady] = useState(false);
  const [assetError, setAssetError] = useState<string | null>(null);
  const [scopeOverlayOpacity, setScopeOverlayOpacity] = useState(0);
  const scopeParallaxRef = useRef<HTMLDivElement | null>(null);
  const scopeShadowRef = useRef<HTMLDivElement | null>(null);

  // Settings & customizable draggable HUD layout (persisted in localStorage)
  const initialSettings = useRef(loadSettings());
  const [sensitivity, setSensitivity] = useState<number>(initialSettings.current.sensitivity);
  const [graphicsQuality, setGraphicsQuality] = useState<GraphicsQualitySetting>(
    initialSettings.current.graphicsQuality
  );
  const [savedLayout, setSavedLayout] = useState<HudLayout>(() =>
    cloneLayout(initialSettings.current.layout)
  );
  const [draftLayout, setDraftLayout] = useState<HudLayout>(() =>
    cloneLayout(initialSettings.current.layout)
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [saveToast, setSaveToast] = useState(false);
  const toastTimerRef = useRef<number | null>(null);

  // Active drag state in Edit Mode
  const dragRef = useRef<{
    id: HudControlId;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startX: number;
    startY: number;
  } | null>(null);

  // Drag-while-holding-Tembak tracking (spray aim directly with fire thumb!)
  const shootDragRef = useRef<{
    pointerId: number;
    lastX: number;
    lastY: number;
  } | null>(null);

  // Reusable weapon accessories stored in Tas (ready for any weapon)
  const [loadout, setLoadout] = useState<LoadoutState>({
    scopeAttached: false,
    senterAttached: false,
    laserAttached: false,
    laserOn: false,
    senterOn: false,
    bagOpen: false,
  });

  // Combat control visual states
  const [jumpPressed, setJumpPressed] = useState(false);
  const [crouchPressed, setCrouchPressed] = useState(false);
  const [runPressed, setRunPressed] = useState(false);
  const [shootPressed, setShootPressed] = useState(false);
  const [adsActive, setAdsActive] = useState(false);
  const [ammoInfo, setAmmoInfo] = useState({ ammo: 30, maxAmmo: 30, reloading: false });

  // Drag camera look tracking
  const lookPointerId = useRef<number | null>(null);
  const lastLookRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const isPortraitRef = useRef(viewport.isPortrait);
  isPortraitRef.current = viewport.isPortrait;

  // Logical game stage dimensions (swapped when CSS-rotated into landscape)
  const logicalW = viewport.isPortrait ? viewport.height : viewport.width;
  const logicalH = viewport.isPortrait ? viewport.width : viewport.height;
  const logicalSizeRef = useRef({ w: logicalW, h: logicalH });
  logicalSizeRef.current = { w: logicalW, h: logicalH };

  // Merged keyboard + analog movement state
  const keysRef = useRef({
    left: false,
    right: false,
    forward: false,
    back: false,
    run: false,
    shoot: false,
  });
  const analogRef = useRef({ x: 0, forward: 0 });

  const syncMoveToEngine = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const kx = (keysRef.current.right ? 1 : 0) - (keysRef.current.left ? 1 : 0);
    const ky = (keysRef.current.forward ? 1 : 0) - (keysRef.current.back ? 1 : 0);
    const mx = kx !== 0 ? kx : analogRef.current.x;
    const my = ky !== 0 ? ky : analogRef.current.forward;
    engine.setMove(mx, my);
  }, []);

  // Mount Three.js engine once
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const engine = new LowPolySurvivalEngine(mount, {
      onAssetsLoaded: () => setAssetsReady(true),
      onAssetError: (msg) => setAssetError(msg),
      onScopeOverlay: (opacity) => setScopeOverlayOpacity(opacity),
      onScopeMotion: (sx, sy, scale, shX, shY) => {
        if (scopeParallaxRef.current) {
          scopeParallaxRef.current.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) scale(${scale.toFixed(3)})`;
        }
        if (scopeShadowRef.current) {
          scopeShadowRef.current.style.transform = `translate3d(${shX.toFixed(1)}px, ${shY.toFixed(1)}px, 0)`;
        }
      },
      onCrouchChange: (crouching) => setCrouchPressed(crouching),
      onAmmoChange: (ammo, maxAmmo, reloading) => setAmmoInfo({ ammo, maxAmmo, reloading }),
    });
    engineRef.current = engine;
    engine.setSensitivity(initialSettings.current.sensitivity);
    engine.setGraphicsQuality(initialSettings.current.graphicsQuality);

    const initVp = readViewport();
    engine.setSize(
      initVp.isPortrait ? initVp.height : initVp.width,
      initVp.isPortrait ? initVp.width : initVp.height
    );
    engine.start();

    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Sync loadout (freeze movement while bag/settings/editMode open)
  useEffect(() => {
    engineRef.current?.setLoadout({
      ...loadout,
      bagOpen: loadout.bagOpen || settingsOpen || editMode,
    });
  }, [loadout, settingsOpen, editMode]);

  useEffect(() => {
    engineRef.current?.setAds(adsActive);
  }, [adsActive]);

  useEffect(() => {
    engineRef.current?.setSensitivity(sensitivity);
  }, [sensitivity]);

  useEffect(() => {
    engineRef.current?.setGraphicsQuality(graphicsQuality);
  }, [graphicsQuality]);

  useEffect(() => {
    engineRef.current?.setTimeOfDay(timeOfDay);
  }, [timeOfDay]);

  useEffect(() => {
    soundEngine.setRainActive(false);
    return () => {
      soundEngine.setRainActive(false);
    };
  }, []);

  // Resize & auto-landscape orientation handling
  useEffect(() => {
    const handleResize = () => {
      const vp = readViewport();
      setViewport(vp);
      const engine = engineRef.current;
      if (engine) {
        engine.setSize(vp.isPortrait ? vp.height : vp.width, vp.isPortrait ? vp.width : vp.height);
      }
    };

    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
      handleResize();
    };

    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);
    document.addEventListener('fullscreenchange', handleFullscreenChange);

    const orientation = screen.orientation as ScreenOrientation & {
      lock?: (mode: string) => Promise<void>;
    };
    if (orientation?.lock) {
      orientation.lock('landscape').catch(() => {});
    }

    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
    };
  }, []);

  // Keyboard bindings
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'Tab'].includes(e.code)) {
        e.preventDefault();
      }
      if (e.repeat) return;

      const engine = engineRef.current;
      if (!engine) return;

      if (e.code === 'KeyA' || e.code === 'ArrowLeft') {
        keysRef.current.left = true;
        syncMoveToEngine();
      } else if (e.code === 'KeyD' || e.code === 'ArrowRight') {
        keysRef.current.right = true;
        syncMoveToEngine();
      } else if (e.code === 'KeyW' || e.code === 'ArrowUp') {
        keysRef.current.forward = true;
        syncMoveToEngine();
      } else if (e.code === 'KeyS' || e.code === 'ArrowDown') {
        keysRef.current.back = true;
        syncMoveToEngine();
      } else if (e.code === 'Space') {
        if (!settingsOpen && !editMode) {
          setJumpPressed(true);
          setCrouchPressed(false);
          engine.triggerJump();
        }
      } else if (e.code === 'KeyC' || e.code === 'ControlLeft') {
        if (!settingsOpen && !editMode && !loadout.bagOpen) {
          soundEngine.unlock();
          setCrouchPressed((prev) => {
            const next = !prev;
            if (next) {
              keysRef.current.run = false;
              setRunPressed(false);
              engine.setRun(false);
            }
            engine.setCrouch(next);
            soundEngine.playSwitch(next);
            return next;
          });
        }
      } else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        keysRef.current.run = true;
        setRunPressed(true);
        setCrouchPressed(false);
        engine.setRun(true);
      } else if (e.code === 'KeyJ' || e.code === 'KeyZ' || e.code === 'KeyF' || e.code === 'Enter') {
        if (!settingsOpen && !editMode && !loadout.bagOpen) {
          keysRef.current.shoot = true;
          setShootPressed(true);
          engine.setShootHeld(true);
        }
      } else if (e.code === 'KeyE' || e.code === 'KeyQ') {
        if (!settingsOpen && !editMode && !loadout.bagOpen) {
          soundEngine.unlock();
          soundEngine.playSwitch(true);
          setAdsActive((v) => !v);
        }
      } else if (e.code === 'KeyR') {
        if (!settingsOpen && !editMode && !loadout.bagOpen) {
          setAdsActive(false);
          engine.triggerReload();
        }
      } else if (e.code === 'KeyL') {
        soundEngine.unlock();
        setLoadout((prev) => {
          if (!prev.laserAttached) return prev;
          soundEngine.playSwitch(!prev.laserOn);
          return { ...prev, laserOn: !prev.laserOn };
        });
      } else if (e.code === 'KeyT') {
        soundEngine.unlock();
        setLoadout((prev) => {
          if (!prev.senterAttached) return prev;
          soundEngine.playSwitch(!prev.senterOn);
          return { ...prev, senterOn: !prev.senterOn };
        });
      } else if (e.code === 'KeyN') {
        soundEngine.unlock();
        setTimeOfDay((prev) => {
          const next: TimeOfDay =
            prev === 'morning'
              ? 'noon'
              : prev === 'noon'
                ? 'sunset'
                : prev === 'sunset'
                  ? 'night'
                  : 'morning';
          soundEngine.playSwitch(next === 'night');
          return next;
        });
      } else if (e.code === 'KeyB' || e.code === 'Tab') {
        if (!settingsOpen && !editMode) {
          soundEngine.unlock();
          setLoadout((prev) => {
            const opening = !prev.bagOpen;
            if (opening) setAdsActive(false);
            soundEngine.playSwitch(opening);
            return { ...prev, bagOpen: opening };
          });
        }
      } else if (e.code === 'Escape') {
        setSettingsOpen(false);
        setEditMode(false);
        setLoadout((prev) => ({ ...prev, bagOpen: false }));
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const engine = engineRef.current;
      if (!engine) return;

      if (e.code === 'KeyA' || e.code === 'ArrowLeft') {
        keysRef.current.left = false;
        syncMoveToEngine();
      } else if (e.code === 'KeyD' || e.code === 'ArrowRight') {
        keysRef.current.right = false;
        syncMoveToEngine();
      } else if (e.code === 'KeyW' || e.code === 'ArrowUp') {
        keysRef.current.forward = false;
        syncMoveToEngine();
      } else if (e.code === 'KeyS' || e.code === 'ArrowDown') {
        keysRef.current.back = false;
        syncMoveToEngine();
      } else if (e.code === 'Space') {
        setJumpPressed(false);
      } else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        keysRef.current.run = false;
        setRunPressed(false);
        engine.setRun(false);
      } else if (e.code === 'KeyJ' || e.code === 'KeyZ' || e.code === 'KeyF' || e.code === 'Enter') {
        keysRef.current.shoot = false;
        setShootPressed(false);
        engine.setShootHeld(false);
      }
    };

    const handleBlur = () => {
      keysRef.current = {
        left: false,
        right: false,
        forward: false,
        back: false,
        run: false,
        shoot: false,
      };
      analogRef.current = { x: 0, forward: 0 };
      setJumpPressed(false);
      setCrouchPressed(false);
      setRunPressed(false);
      setShootPressed(false);
      engineRef.current?.setMove(0, 0);
      engineRef.current?.setCrouch(false);
      engineRef.current?.setRun(false);
      engineRef.current?.setShootHeld(false);
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, [syncMoveToEngine, settingsOpen, editMode, loadout.bagOpen]);

  const handleAnalogChange = useCallback(
    (x: number, forward: number) => {
      analogRef.current = { x, forward };
      syncMoveToEngine();
    },
    [syncMoveToEngine]
  );

  // Camera drag-to-look (auto-rotated safe)
  const handleLookDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (editMode || settingsOpen || loadout.bagOpen) return;
    if (lookPointerId.current !== null) return;
    soundEngine.unlock();
    lookPointerId.current = e.pointerId;
    lastLookRef.current = { x: e.clientX, y: e.clientY };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleLookMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerId.current !== e.pointerId) return;
    const rawDx = e.clientX - lastLookRef.current.x;
    const rawDy = e.clientY - lastLookRef.current.y;
    lastLookRef.current = { x: e.clientX, y: e.clientY };

    const rotated = isPortraitRef.current;
    const localDx = rotated ? rawDy : rawDx;
    const localDy = rotated ? -rawDx : rawDy;

    engineRef.current?.rotateLook(localDx, localDy);
  };

  const handleLookUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerId.current !== e.pointerId) return;
    lookPointerId.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  // Drag handlers for Mode Atur Tombol (works in portrait auto-rotated landscape too!)
  const startDragControl = (id: HudControlId) => (e: React.PointerEvent<HTMLDivElement>) => {
    if (!editMode) return;
    e.preventDefault();
    e.stopPropagation();
    const pos = draftLayout[id];
    dragRef.current = {
      id,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startX: pos.x,
      startY: pos.y,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const moveDragControl = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();

    const rawDx = e.clientX - drag.startClientX;
    const rawDy = e.clientY - drag.startClientY;
    const rotated = isPortraitRef.current;
    const localDx = rotated ? rawDy : rawDx;
    const localDy = rotated ? -rawDx : rawDy;

    const { w, h } = logicalSizeRef.current;
    const nextX = Math.max(5, Math.min(95, drag.startX + (localDx / Math.max(1, w)) * 100));
    const nextY = Math.max(7, Math.min(93, drag.startY + (localDy / Math.max(1, h)) * 100));

    setDraftLayout((prev) => ({
      ...prev,
      [drag.id]: { x: Math.round(nextX * 10) / 10, y: Math.round(nextY * 10) / 10 },
    }));
  };

  const endDragControl = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    dragRef.current = null;
  };

  const handleOpenSettings = () => {
    soundEngine.unlock();
    soundEngine.playSwitch(true);
    setAdsActive(false);
    setLoadout((prev) => ({ ...prev, bagOpen: false }));
    setSettingsOpen(true);
  };

  const handleEnterEditLayout = () => {
    soundEngine.unlock();
    soundEngine.playSwitch(true);
    setDraftLayout(cloneLayout(savedLayout));
    setSettingsOpen(false);
    setEditMode(true);
  };

  const handleSaveLayout = () => {
    soundEngine.unlock();
    soundEngine.playAttach(true);
    const next = cloneLayout(draftLayout);
    setSavedLayout(next);
    saveSettings({ sensitivity, graphicsQuality, layout: next });
    setEditMode(false);
    setSaveToast(true);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setSaveToast(false), 1800);
  };

  const handleResetLayout = () => {
    soundEngine.unlock();
    soundEngine.playSwitch(false);
    setDraftLayout(cloneLayout(DEFAULT_HUD_LAYOUT));
  };

  const handleCancelLayout = () => {
    soundEngine.unlock();
    soundEngine.playSwitch(false);
    setDraftLayout(cloneLayout(savedLayout));
    setEditMode(false);
  };

  const handleSensitivityChange = (value: number) => {
    setSensitivity(value);
    saveSettings({ sensitivity: value, graphicsQuality, layout: savedLayout });
  };

  const handleQualityChange = (mode: GraphicsQualitySetting) => {
    soundEngine.unlock();
    soundEngine.playSwitch(true);
    setGraphicsQuality(mode);
    saveSettings({ sensitivity, graphicsQuality: mode, layout: savedLayout });
  };

  const toggleFullscreen = async () => {
    soundEngine.unlock();
    try {
      if (!document.fullscreenElement) {
        if (document.documentElement.requestFullscreen) {
          await document.documentElement.requestFullscreen();
        }
        const orientation = screen.orientation as ScreenOrientation & {
          lock?: (mode: string) => Promise<void>;
        };
        if (orientation?.lock) {
          await orientation.lock('landscape').catch(() => {});
        }
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // ignore if fullscreen restricted in iframe
    }
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    soundEngine.setMuted(next);
    if (!next) soundEngine.unlock();
  };

  const toggleTimeOfDay = () => {
    if (editMode) return;
    soundEngine.unlock();
    setTimeOfDay((prev) => {
      const next: TimeOfDay =
        prev === 'morning'
          ? 'noon'
          : prev === 'noon'
            ? 'sunset'
            : prev === 'sunset'
              ? 'night'
              : 'morning';
      soundEngine.playSwitch(next === 'night');
      return next;
    });
  };

  const toggleBag = () => {
    if (editMode) return;
    soundEngine.unlock();
    setLoadout((prev) => {
      const opening = !prev.bagOpen;
      if (opening) setAdsActive(false);
      soundEngine.playSwitch(opening);
      return { ...prev, bagOpen: opening };
    });
  };

  const toggleLaser = () => {
    if (editMode) return;
    soundEngine.unlock();
    setLoadout((prev) => {
      if (!prev.laserAttached) return prev;
      const next = !prev.laserOn;
      soundEngine.playSwitch(next);
      return { ...prev, laserOn: next };
    });
  };

  const toggleAttachLaser = () => {
    soundEngine.unlock();
    setLoadout((prev) => {
      const next = !prev.laserAttached;
      soundEngine.playAttach(next);
      return { ...prev, laserAttached: next, laserOn: next };
    });
  };

  const toggleSenterLight = () => {
    if (editMode) return;
    soundEngine.unlock();
    setLoadout((prev) => {
      if (!prev.senterAttached) return prev;
      const next = !prev.senterOn;
      soundEngine.playSwitch(next);
      return { ...prev, senterOn: next };
    });
  };

  const toggleAttachScope = () => {
    soundEngine.unlock();
    setLoadout((prev) => {
      const next = !prev.scopeAttached;
      if (!next) setAdsActive(false);
      soundEngine.playAttach(next);
      return { ...prev, scopeAttached: next };
    });
  };

  const toggleAttachSenter = () => {
    soundEngine.unlock();
    setLoadout((prev) => {
      const next = !prev.senterAttached;
      soundEngine.playAttach(next);
      return { ...prev, senterAttached: next, senterOn: next ? prev.senterOn : false };
    });
  };

  const toggleAds = () => {
    if (editMode) return;
    soundEngine.unlock();
    setAdsActive((prev) => {
      const next = !prev;
      soundEngine.playSwitch(next);
      return next;
    });
  };

  const triggerReload = () => {
    if (editMode) return;
    setAdsActive(false);
    engineRef.current?.triggerReload();
  };

  const toggleRun = () => {
    if (editMode) return;
    soundEngine.unlock();
    setRunPressed((prev) => {
      const next = !prev;
      if (next) setCrouchPressed(false);
      engineRef.current?.setRun(next);
      soundEngine.playSwitch(next);
      return next;
    });
  };

  const toggleCrouch = () => {
    if (editMode) return;
    soundEngine.unlock();
    setCrouchPressed((prev) => {
      const next = !prev;
      if (next) {
        keysRef.current.run = false;
        setRunPressed(false);
        engineRef.current?.setRun(false);
      }
      engineRef.current?.setCrouch(next);
      soundEngine.playSwitch(next);
      return next;
    });
  };

  const handleShootDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (editMode) return;
    e.preventDefault();
    e.stopPropagation();
    soundEngine.unlock();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    shootDragRef.current = {
      pointerId: e.pointerId,
      lastX: e.clientX,
      lastY: e.clientY,
    };
    setShootPressed(true);
    engineRef.current?.setShootHeld(true);
  };

  const handleShootMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = shootDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    const rawDx = e.clientX - drag.lastX;
    const rawDy = e.clientY - drag.lastY;
    drag.lastX = e.clientX;
    drag.lastY = e.clientY;

    const rotated = isPortraitRef.current;
    const localDx = rotated ? rawDy : rawDx;
    const localDy = rotated ? -rawDx : rawDy;
    engineRef.current?.rotateLook(localDx, localDy);
  };

  const handleShootUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (editMode) return;
    e.preventDefault();
    e.stopPropagation();
    if (shootDragRef.current?.pointerId === e.pointerId) {
      shootDragRef.current = null;
    }
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    if (!keysRef.current.shoot) {
      setShootPressed(false);
      engineRef.current?.setShootHeld(false);
    }
  };

  const bindTapButton = (onTap: () => void) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (editMode) return;
      e.preventDefault();
      e.stopPropagation();
      onTap();
    },
    onContextMenu: (e: React.MouseEvent<HTMLButtonElement>) => e.preventDefault(),
  });

  const bindHoldButton = (onPress: () => void, onRelease: () => void) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (editMode) return;
      e.preventDefault();
      e.stopPropagation();
      soundEngine.unlock();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      onPress();
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (editMode) return;
      e.preventDefault();
      e.stopPropagation();
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      onRelease();
    },
    onPointerCancel: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (editMode) return;
      e.preventDefault();
      e.stopPropagation();
      onRelease();
    },
    onContextMenu: (e: React.MouseEvent<HTMLButtonElement>) => e.preventDefault(),
  });

  const stageStyle: React.CSSProperties = viewport.isPortrait
    ? {
        width: `${logicalW}px`,
        height: `${logicalH}px`,
        position: 'fixed',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%) rotate(90deg)',
        transformOrigin: 'center center',
      }
    : {
        width: '100vw',
        height: '100dvh',
        position: 'fixed',
        inset: 0,
      };

  const activeLayout = editMode ? draftLayout : savedLayout;
  const reticleHidden =
    editMode || settingsOpen || loadout.bagOpen || scopeOverlayOpacity > 0.35;
  const controlsHidden = loadout.bagOpen || settingsOpen;

  const controlWrapperStyle = (id: HudControlId): React.CSSProperties => ({
    position: 'absolute',
    left: `${activeLayout[id].x}%`,
    top: `${activeLayout[id].y}%`,
    transform: 'translate(-50%, -50%)',
    touchAction: 'none',
  });

  const dragFrameClass = editMode
    ? 'cursor-grab active:cursor-grabbing rounded-xl ring-2 ring-dashed ring-amber-400 ring-offset-2 ring-offset-slate-950/40'
    : '';

  return (
    <main
      className={`fixed inset-0 overflow-hidden transition-colors duration-300 ${
        timeOfDay === 'night'
          ? 'bg-[#0b1424]'
          : timeOfDay === 'noon'
            ? 'bg-[#4f95dc]'
            : timeOfDay === 'morning'
              ? 'bg-[#89b5d9]'
              : 'bg-[#c99d7d]'
      }`}
    >
      <div
        style={stageStyle}
        className="relative overflow-hidden select-none touch-none"
      >
        {/* Dedicated isolated WebGL canvas mount */}
        <div
          ref={mountRef}
          className="absolute inset-0 h-full w-full"
          aria-label="Dunia latihan 3D"
        />

        {/* Zero-cost cinematic optical lens vignette for crisp AAA depth framing */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[5]"
          style={{
            background:
              timeOfDay === 'night'
                ? 'radial-gradient(ellipse at center, rgba(0,0,0,0) 56%, rgba(4,8,16,0.46) 100%)'
                : timeOfDay === 'noon'
                  ? 'radial-gradient(ellipse at center, rgba(0,0,0,0) 68%, rgba(12,26,40,0.16) 100%)'
                  : timeOfDay === 'morning'
                    ? 'radial-gradient(ellipse at center, rgba(0,0,0,0) 64%, rgba(18,28,38,0.22) 100%)'
                    : 'radial-gradient(ellipse at center, rgba(0,0,0,0) 60%, rgba(22,12,8,0.34) 100%)',
          }}
        />

        {/* Drag-to-look transparent overlay behind controls */}
        <div
          onPointerDown={handleLookDown}
          onPointerMove={handleLookMove}
          onPointerUp={handleLookUp}
          onPointerCancel={handleLookUp}
          onContextMenu={(e) => e.preventDefault()}
          className="absolute inset-0 z-10 touch-none"
          aria-label="Geser untuk melihat sekitar"
        />

        {/* Subtle dim overlay while dragging HUD layout */}
        {editMode && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-20 bg-slate-950/40"
          />
        )}

        {/* Realistic lightweight AAA-style optical Scope overlay */}
        {scopeOverlayOpacity > 0.01 && !editMode && (
          <TacticalScopeOverlay
            opacity={scopeOverlayOpacity}
            laserOn={loadout.laserOn}
            isNight={timeOfDay === 'night'}
            parallaxRef={scopeParallaxRef}
            innerShadowRef={scopeShadowRef}
          />
        )}

        {/* Crisp hipfire crosshair with subtle center dot */}
        {!reticleHidden && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-1/2 z-20 -translate-x-1/2 -translate-y-1/2"
          >
            <div className="relative h-8 w-8">
              <span className="absolute top-0 left-1/2 h-2 w-[2px] -translate-x-1/2 rounded-full bg-white/95 shadow-[0_1px_3px_rgba(0,0,0,0.85)]" />
              <span className="absolute bottom-0 left-1/2 h-2 w-[2px] -translate-x-1/2 rounded-full bg-white/95 shadow-[0_1px_3px_rgba(0,0,0,0.85)]" />
              <span className="absolute top-1/2 left-0 h-[2px] w-2 -translate-y-1/2 rounded-full bg-white/95 shadow-[0_1px_3px_rgba(0,0,0,0.85)]" />
              <span className="absolute top-1/2 right-0 h-[2px] w-2 -translate-y-1/2 rounded-full bg-white/95 shadow-[0_1px_3px_rgba(0,0,0,0.85)]" />
              <span
                className={`absolute top-1/2 left-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full shadow-[0_0_3px_rgba(0,0,0,0.85)] ${
                  loadout.laserOn ? 'bg-red-500 shadow-[0_0_6px_rgba(239,68,68,0.9)]' : 'bg-white/95'
                }`}
              />
            </div>
          </div>
        )}

        {/* Loading / error / AK-74M ammo HUD readout */}
        {!assetsReady && !assetError && (
          <div className="pointer-events-none absolute top-2 left-3 z-30 rounded-md bg-slate-950/70 px-2.5 py-1 text-[11px] font-medium text-white">
            Memuat AK-74M...
          </div>
        )}
        {assetError && (
          <div className="pointer-events-none absolute top-2 left-3 z-30 rounded-md bg-rose-900/85 px-2.5 py-1 text-[11px] font-medium text-white">
            {assetError}
          </div>
        )}
        {assetsReady && !assetError && !editMode && !settingsOpen && (
          <div
            data-testid="ammo-hud"
            aria-live="polite"
            className="pointer-events-none absolute top-2 left-3 z-30 select-none sm:top-3 sm:left-4"
          >
            <div className="font-mono-num text-xl font-bold leading-none tracking-tight text-white [text-shadow:0_2px_6px_rgba(0,0,0,0.65)] sm:text-2xl">
              <span className={ammoInfo.ammo === 0 ? 'text-rose-300' : 'text-white'}>
                {ammoInfo.ammo}
              </span>
              <span className="mx-1 text-sm font-semibold text-white/65">/</span>
              <span className="text-sm font-semibold text-white/75">{ammoInfo.maxAmmo}</span>
            </div>
            <div className="mt-0.5 text-[10px] font-semibold tracking-wide text-white/85 [text-shadow:0_1px_4px_rgba(0,0,0,0.75)]">
              {ammoInfo.reloading ? 'Mengisi ulang...' : 'AK-74M'}
            </div>
          </div>
        )}

        {/* Save confirmation toast */}
        {saveToast && (
          <div className="pointer-events-none absolute top-12 left-1/2 z-50 -translate-x-1/2 rounded-md border border-emerald-400/50 bg-slate-950/85 px-3 py-1.5 text-xs font-semibold text-emerald-300 shadow-lg">
            Tata letak tersimpan
          </div>
        )}

        {/* Pengaturan button at top center */}
        {!editMode && (
          <div className="pointer-events-none absolute top-2 left-1/2 z-30 -translate-x-1/2">
            <button
              type="button"
              onClick={handleOpenSettings}
              aria-label="Pengaturan"
              className="pointer-events-auto flex h-8 items-center gap-1.5 rounded-[5px] border border-white/25 bg-black/52 px-3.5 text-[11px] font-semibold whitespace-nowrap text-white shadow-[0_3px_10px_rgba(0,0,0,0.28)] transition active:scale-95 hover:bg-black/68 sm:h-9 sm:px-4 sm:text-xs"
            >
              <Settings className="h-3.5 w-3.5 sm:h-4 sm:w-4" strokeWidth={1.9} />
              <span>Pengaturan</span>
            </button>
          </div>
        )}

        {/* Edit HUD Mode compact toolbar at top */}
        {editMode && (
          <div className="pointer-events-auto absolute top-2 left-1/2 z-50 flex -translate-x-1/2 items-center gap-1.5 rounded-lg border border-amber-300/60 bg-slate-950/92 px-2.5 py-1.5 text-white shadow-2xl">
            <Move className="h-3.5 w-3.5 shrink-0 text-amber-300" />
            <span className="hidden text-[11px] font-medium text-slate-200 whitespace-nowrap sm:inline">
              Geser tombol
            </span>
            <button
              type="button"
              onClick={handleResetLayout}
              className="flex h-7 items-center gap-1 rounded-md border border-white/20 bg-white/10 px-2 text-[11px] font-semibold whitespace-nowrap transition hover:bg-white/20"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset</span>
            </button>
            <button
              type="button"
              onClick={handleCancelLayout}
              className="flex h-7 items-center gap-1 rounded-md border border-white/20 bg-white/10 px-2 text-[11px] font-semibold whitespace-nowrap transition hover:bg-white/20"
            >
              <X className="h-3 w-3" />
              <span>Batal</span>
            </button>
            <button
              type="button"
              onClick={handleSaveLayout}
              className="flex h-7 items-center gap-1 rounded-md bg-emerald-600 px-2.5 text-[11px] font-semibold whitespace-nowrap text-white transition hover:bg-emerald-500 active:scale-95"
            >
              <Check className="h-3.5 w-3.5" />
              <span>Simpan</span>
            </button>
          </div>
        )}

        {/* Top-right compact utility bar (Pagi/Siang/Sore/Malam + Suara + Layar Penuh) */}
        {!editMode && (
          <div className="pointer-events-none absolute top-2 right-3 z-30 flex items-center gap-1.5 sm:right-4">
            <button
              type="button"
              {...bindTapButton(toggleTimeOfDay)}
              aria-label={
                timeOfDay === 'morning'
                  ? 'Ubah ke siang'
                  : timeOfDay === 'noon'
                    ? 'Ubah ke sore'
                    : timeOfDay === 'sunset'
                      ? 'Ubah ke malam'
                      : 'Ubah ke pagi'
              }
              aria-pressed={timeOfDay === 'night'}
              className={`pointer-events-auto flex h-8 items-center gap-1.5 rounded-[5px] border px-2.5 text-[11px] font-semibold whitespace-nowrap shadow-[0_3px_10px_rgba(0,0,0,0.28)] transition active:scale-95 touch-none sm:h-9 sm:px-3 sm:text-xs ${
                timeOfDay === 'night'
                  ? 'border-indigo-300/60 bg-indigo-950/75 text-indigo-100 hover:bg-indigo-900/85'
                  : timeOfDay === 'noon'
                    ? 'border-amber-200/65 bg-sky-900/50 text-amber-50 hover:bg-sky-800/68'
                    : timeOfDay === 'morning'
                      ? 'border-sky-200/55 bg-sky-950/48 text-sky-50 hover:bg-sky-900/65'
                      : 'border-white/25 bg-black/38 text-white hover:bg-black/55'
              }`}
            >
              {timeOfDay === 'night' ? (
                <Moon className="h-3.5 w-3.5 text-indigo-200 sm:h-4 sm:w-4" />
              ) : timeOfDay === 'noon' ? (
                <Sun className="h-3.5 w-3.5 text-yellow-200 sm:h-4 sm:w-4" />
              ) : timeOfDay === 'morning' ? (
                <Sun className="h-3.5 w-3.5 text-amber-100 sm:h-4 sm:w-4" />
              ) : (
                <Sunrise className="h-3.5 w-3.5 text-orange-300 sm:h-4 sm:w-4" />
              )}
              <span>
                {timeOfDay === 'night'
                  ? 'Malam'
                  : timeOfDay === 'noon'
                    ? 'Siang'
                    : timeOfDay === 'morning'
                      ? 'Pagi'
                      : 'Sore'}
              </span>
            </button>
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? 'Aktifkan suara' : 'Matikan suara'}
              className="pointer-events-auto flex h-8 w-8 items-center justify-center rounded-[5px] border border-white/25 bg-black/52 text-white shadow-[0_3px_10px_rgba(0,0,0,0.28)] transition active:scale-95 hover:bg-black/68 sm:h-9 sm:w-9"
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? 'Keluar layar penuh' : 'Layar penuh'}
              className="pointer-events-auto flex h-8 items-center gap-1.5 rounded-[5px] border border-white/25 bg-black/52 px-2.5 text-[11px] font-semibold whitespace-nowrap text-white shadow-[0_3px_10px_rgba(0,0,0,0.28)] transition active:scale-95 hover:bg-black/68 sm:h-9 sm:px-3 sm:text-xs"
            >
              {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              <span>{isFullscreen ? 'Keluar' : 'Penuh'}</span>
            </button>
          </div>
        )}

        {/* Pengaturan Modal */}
        {settingsOpen && (
          <div
            role="dialog"
            aria-label="Pengaturan"
            className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4"
          >
            <div className="w-full max-w-[330px] rounded-xl border border-white/25 bg-slate-950/95 p-4 text-white shadow-2xl">
              <div className="flex items-center justify-between border-b border-white/15 pb-2.5">
                <h2 className="text-sm font-bold">Pengaturan</h2>
                <button
                  type="button"
                  onClick={() => setSettingsOpen(false)}
                  aria-label="Tutup pengaturan"
                  className="flex h-8 w-8 items-center justify-center rounded-md border border-white/20 bg-white/5 hover:bg-white/15"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-3.5 space-y-4">
                {/* Atur tata letak tombol */}
                <button
                  type="button"
                  onClick={handleEnterEditLayout}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-amber-600 px-3 py-2.5 text-xs font-bold text-white transition hover:bg-amber-500 active:scale-[0.98]"
                >
                  <Move className="h-4 w-4" />
                  <span>Atur Tata Letak Tombol</span>
                </button>

                {/* Sensitivitas kamera */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="text-slate-200">Sensitivitas Kamera</span>
                    <span className="font-semibold tabular-nums text-amber-300">
                      {sensitivity.toFixed(1)}×
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.4}
                    max={2.0}
                    step={0.1}
                    value={sensitivity}
                    onChange={(e) => handleSensitivityChange(parseFloat(e.target.value))}
                    className="h-2 w-full cursor-pointer appearance-none rounded-lg bg-slate-700 accent-amber-500"
                  />
                </div>

                {/* Kualitas Grafik */}
                <div className="border-t border-white/10 pt-3">
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="text-slate-200">Kualitas Grafik</span>
                    <span className="text-[11px] font-semibold text-amber-300">
                      {graphicsQuality === 'auto'
                        ? 'Otomatis'
                        : graphicsQuality === 'low'
                          ? 'Hemat'
                          : graphicsQuality === 'medium'
                            ? 'Seimbang'
                            : 'Ultra'}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1 rounded-lg bg-slate-900 p-1">
                    {(
                      [
                        ['auto', 'Auto'],
                        ['low', 'Hemat'],
                        ['medium', 'Sedang'],
                        ['high', 'Ultra'],
                      ] as const
                    ).map(([mode, label]) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => handleQualityChange(mode)}
                        className={`rounded-md py-1.5 text-[11px] font-semibold transition ${
                          graphicsQuality === mode
                            ? 'bg-amber-600 text-white shadow'
                            : 'text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <p className="mt-1 text-[10px] leading-snug text-slate-400">
                    {graphicsQuality === 'auto'
                      ? 'Menyesuaikan spesifikasi HP & menjaga FPS tetap stabil.'
                      : graphicsQuality === 'low'
                        ? 'Mode ringan untuk HP kentang tanpa bayangan berat.'
                        : graphicsQuality === 'medium'
                          ? 'Tajam, bayangan halus & refleksi ringan.'
                          : 'Detail penuh, bayangan tajam & refleksi maksimal.'}
                  </p>
                </div>

                {/* Suara */}
                <div className="flex items-center justify-between border-t border-white/10 pt-3">
                  <span className="text-xs text-slate-200">Efek Suara</span>
                  <button
                    type="button"
                    onClick={toggleMute}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                      muted
                        ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        : 'bg-emerald-600 text-white hover:bg-emerald-500'
                    }`}
                  >
                    {muted ? 'Mati' : 'Nyala'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Tas Aksesoris Panel (Scope, Senter, Laser saved for future weapons) */}
        {loadout.bagOpen && !settingsOpen && !editMode && (
          <aside
            aria-label="Tas aksesoris"
            className="pointer-events-auto absolute top-4 bottom-4 left-4 z-40 flex w-[min(320px,52vw)] flex-col justify-between rounded-xl border border-white/25 bg-slate-950/92 p-4 text-white shadow-2xl"
          >
            <div className="space-y-4 overflow-y-auto pr-1">
              <div className="flex items-center justify-between border-b border-white/15 pb-3">
                <div>
                  <h2 className="text-sm font-bold tracking-tight text-white">Tas Aksesoris</h2>
                  <p className="text-[11px] text-slate-300">
                    Terpasang di AK-74M · siap dipakai ke senjata lain nanti
                  </p>
                </div>
                <button
                  type="button"
                  onClick={toggleBag}
                  aria-label="Tutup tas"
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/20 bg-white/5 text-white transition hover:bg-white/15"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-3">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-white">
                    {UNIVERSAL_ATTACHMENTS.scope.name}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {UNIVERSAL_ATTACHMENTS.scope.slotLabel} · Universal
                  </div>
                </div>
                <button
                  type="button"
                  onClick={toggleAttachScope}
                  className={`shrink-0 rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition active:scale-95 ${
                    loadout.scopeAttached
                      ? 'bg-rose-700 text-white hover:bg-rose-600'
                      : 'bg-emerald-600 text-white hover:bg-emerald-500'
                  }`}
                >
                  {loadout.scopeAttached ? 'Lepas' : 'Pasang'}
                </button>
              </div>

              <div className="space-y-2 border-b border-white/10 pb-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white">
                      {UNIVERSAL_ATTACHMENTS.senter.name}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {UNIVERSAL_ATTACHMENTS.senter.slotLabel} · Universal
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={toggleAttachSenter}
                    className={`shrink-0 rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition active:scale-95 ${
                      loadout.senterAttached
                        ? 'bg-rose-700 text-white hover:bg-rose-600'
                        : 'bg-emerald-600 text-white hover:bg-emerald-500'
                    }`}
                  >
                    {loadout.senterAttached ? 'Lepas' : 'Pasang'}
                  </button>
                </div>

                {loadout.senterAttached && (
                  <div className="flex items-center justify-between text-[11px] text-slate-300">
                    <span>Lampu senter</span>
                    <button
                      type="button"
                      onClick={toggleSenterLight}
                      className={`rounded-md px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition ${
                        loadout.senterOn
                          ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                          : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                      }`}
                    >
                      {loadout.senterOn ? 'Senter Nyala' : 'Senter Mati'}
                    </button>
                  </div>
                )}
              </div>

              <div className="space-y-2 pb-1">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white">
                      {UNIVERSAL_ATTACHMENTS.laser.name}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {UNIVERSAL_ATTACHMENTS.laser.slotLabel} · Universal
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={toggleAttachLaser}
                    className={`shrink-0 rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition active:scale-95 ${
                      loadout.laserAttached
                        ? 'bg-rose-700 text-white hover:bg-rose-600'
                        : 'bg-emerald-600 text-white hover:bg-emerald-500'
                    }`}
                  >
                    {loadout.laserAttached ? 'Lepas' : 'Pasang'}
                  </button>
                </div>

                {loadout.laserAttached && (
                  <div className="flex items-center justify-between text-[11px] text-slate-300">
                    <span>Sinar laser</span>
                    <button
                      type="button"
                      onClick={toggleLaser}
                      className={`rounded-md px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition ${
                        loadout.laserOn
                          ? 'bg-red-600 text-white hover:bg-red-500'
                          : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                      }`}
                    >
                      {loadout.laserOn ? 'Laser Nyala' : 'Laser Mati'}
                    </button>
                  </div>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={toggleBag}
              className="mt-3 w-full rounded-lg border border-white/20 bg-white/10 py-2 text-xs font-semibold text-white transition hover:bg-white/20 active:scale-[0.98]"
            >
              Selesai
            </button>
          </aside>
        )}

        {/* --- INDIVIDUALLY DRAGGABLE HUD CONTROLS --- */}
        {!controlsHidden && (
          <>
            {/* Analog Stick */}
            <div
              style={controlWrapperStyle('analog')}
              onPointerDown={startDragControl('analog')}
              onPointerMove={moveDragControl}
              onPointerUp={endDragControl}
              onPointerCancel={endDragControl}
              className={`z-30 ${dragFrameClass}`}
            >
              <div className={editMode ? 'pointer-events-none opacity-85' : ''}>
                <AnalogStick rotated={viewport.isPortrait} onChange={handleAnalogChange} />
              </div>
            </div>

            {/* Tas (tactical bracket rectangle button) */}
            <div
              style={controlWrapperStyle('bag')}
              onPointerDown={startDragControl('bag')}
              onPointerMove={moveDragControl}
              onPointerUp={endDragControl}
              onPointerCancel={endDragControl}
              className={`z-30 ${dragFrameClass}`}
            >
              <button
                type="button"
                {...bindTapButton(toggleBag)}
                aria-label="Tas"
                className={`relative flex h-9 w-[86px] items-center justify-center gap-1.5 border text-[11px] font-semibold whitespace-nowrap text-white shadow-[0_3px_12px_rgba(0,0,0,0.3)] transition active:scale-95 touch-none sm:h-10 sm:w-[96px] sm:text-xs ${
                  editMode ? 'pointer-events-none' : ''
                } ${
                  loadout.bagOpen
                    ? 'border-amber-300/80 bg-amber-600/85'
                    : 'border-white/22 bg-black/38 hover:bg-black/52'
                }`}
              >
                <span aria-hidden="true" className="pointer-events-none absolute -top-[1px] -left-[1px] h-2 w-2 border-t-2 border-l-2 border-white/80" />
                <span aria-hidden="true" className="pointer-events-none absolute -top-[1px] -right-[1px] h-2 w-2 border-t-2 border-r-2 border-white/80" />
                <span aria-hidden="true" className="pointer-events-none absolute -bottom-[1px] -left-[1px] h-2 w-2 border-b-2 border-l-2 border-white/80" />
                <span aria-hidden="true" className="pointer-events-none absolute -bottom-[1px] -right-[1px] h-2 w-2 border-b-2 border-r-2 border-white/80" />
                <Backpack className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" strokeWidth={2} />
                <span>Tas</span>
              </button>
            </div>

            {/* Laser (shown when equipped from Tas or during Edit Mode) */}
            {(loadout.laserAttached || editMode) && (
              <div
                style={controlWrapperStyle('laser')}
                onPointerDown={startDragControl('laser')}
                onPointerMove={moveDragControl}
                onPointerUp={endDragControl}
                onPointerCancel={endDragControl}
                className={`z-30 ${dragFrameClass}`}
              >
                <button
                  type="button"
                  {...bindTapButton(toggleLaser)}
                  aria-label="Laser"
                  aria-pressed={loadout.laserOn}
                  className={`relative flex h-9 w-[86px] items-center justify-center gap-1.5 border text-[11px] font-semibold whitespace-nowrap shadow-[0_3px_12px_rgba(0,0,0,0.3)] transition active:scale-95 touch-none sm:h-10 sm:w-[96px] sm:text-xs ${
                    editMode ? 'pointer-events-none opacity-85' : ''
                  } ${
                    loadout.laserOn
                      ? 'border-red-300/80 bg-red-700/80 text-white'
                      : 'border-white/22 bg-black/38 text-white/85 hover:bg-black/52'
                  }`}
                >
                  <span aria-hidden="true" className="pointer-events-none absolute -top-[1px] -left-[1px] h-2 w-2 border-t-2 border-l-2 border-white/75" />
                  <span aria-hidden="true" className="pointer-events-none absolute -top-[1px] -right-[1px] h-2 w-2 border-t-2 border-r-2 border-white/75" />
                  <span aria-hidden="true" className="pointer-events-none absolute -bottom-[1px] -left-[1px] h-2 w-2 border-b-2 border-l-2 border-white/75" />
                  <span aria-hidden="true" className="pointer-events-none absolute -bottom-[1px] -right-[1px] h-2 w-2 border-b-2 border-r-2 border-white/75" />
                  <Radio className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
                  <span>Laser</span>
                </button>
              </div>
            )}

            {/* Senter (always shown during Edit Mode so user can position it too!) */}
            {(loadout.senterAttached || editMode) && (
              <div
                style={controlWrapperStyle('senter')}
                onPointerDown={startDragControl('senter')}
                onPointerMove={moveDragControl}
                onPointerUp={endDragControl}
                onPointerCancel={endDragControl}
                className={`z-30 ${dragFrameClass}`}
              >
                <button
                  type="button"
                  {...bindTapButton(toggleSenterLight)}
                  aria-label="Senter"
                  aria-pressed={loadout.senterOn}
                  className={`relative flex h-9 w-[86px] items-center justify-center gap-1.5 border text-[11px] font-semibold whitespace-nowrap shadow-[0_3px_12px_rgba(0,0,0,0.3)] transition active:scale-95 touch-none sm:h-10 sm:w-[96px] sm:text-xs ${
                    editMode ? 'pointer-events-none opacity-85' : ''
                  } ${
                    loadout.senterOn
                      ? 'border-amber-200/85 bg-amber-500/90 text-slate-950'
                      : 'border-white/22 bg-black/38 text-white/85 hover:bg-black/52'
                  }`}
                >
                  <span aria-hidden="true" className="pointer-events-none absolute -top-[1px] -left-[1px] h-2 w-2 border-t-2 border-l-2 border-white/75" />
                  <span aria-hidden="true" className="pointer-events-none absolute -top-[1px] -right-[1px] h-2 w-2 border-t-2 border-r-2 border-white/75" />
                  <span aria-hidden="true" className="pointer-events-none absolute -bottom-[1px] -left-[1px] h-2 w-2 border-b-2 border-l-2 border-white/75" />
                  <span aria-hidden="true" className="pointer-events-none absolute -bottom-[1px] -right-[1px] h-2 w-2 border-b-2 border-r-2 border-white/75" />
                  <Flashlight className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
                  <span>Senter</span>
                </button>
              </div>
            )}

            {/* Isi Ulang (Reload) */}
            <div
              style={controlWrapperStyle('reload')}
              onPointerDown={startDragControl('reload')}
              onPointerMove={moveDragControl}
              onPointerUp={endDragControl}
              onPointerCancel={endDragControl}
              className={`z-30 ${dragFrameClass}`}
            >
              <button
                type="button"
                {...bindTapButton(triggerReload)}
                aria-label="Isi ulang"
                disabled={!editMode && (ammoInfo.reloading || ammoInfo.ammo >= ammoInfo.maxAmmo)}
                className={`relative flex h-[54px] w-[54px] flex-col items-center justify-center rounded-full border-[1.5px] text-white shadow-[0_4px_14px_rgba(0,0,0,0.34)] transition-transform duration-75 select-none touch-none sm:h-[62px] sm:w-[62px] ${
                  editMode ? 'pointer-events-none' : ''
                } ${
                  ammoInfo.reloading
                    ? 'scale-95 border-amber-300 bg-amber-600/80 ring-1 ring-inset ring-amber-100/40'
                    : ammoInfo.ammo === 0
                      ? 'border-rose-300 bg-rose-700/80 ring-1 ring-inset ring-rose-100/35 hover:bg-rose-600/90'
                      : 'border-white/50 bg-black/26 ring-1 ring-inset ring-white/18 hover:bg-black/38 disabled:opacity-90'
                }`}
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className={`h-[19px] w-[19px] sm:h-[21px] sm:w-[21px] ${ammoInfo.reloading ? 'animate-spin' : ''}`}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M20 11a8 8 0 0 0-13.7-5.6L4 7.7" />
                  <path d="M4 3.5v4.2h4.2" />
                  <path d="M4 13a8 8 0 0 0 13.7 5.6L20 16.3" />
                  <path d="M20 20.5v-4.2h-4.2" />
                </svg>
                <span className="mt-0.5 text-[10px] font-semibold leading-none whitespace-nowrap [text-shadow:0_1px_2px_rgba(0,0,0,0.65)]">
                  Isi
                </span>
              </button>
            </div>

            {/* Bidik / Skop */}
            <div
              style={controlWrapperStyle('ads')}
              onPointerDown={startDragControl('ads')}
              onPointerMove={moveDragControl}
              onPointerUp={endDragControl}
              onPointerCancel={endDragControl}
              className={`z-30 ${dragFrameClass}`}
            >
              <button
                type="button"
                {...bindTapButton(toggleAds)}
                aria-label={loadout.scopeAttached ? 'Skop' : 'Bidik'}
                aria-pressed={adsActive}
                className={`relative flex h-[54px] w-[54px] flex-col items-center justify-center rounded-full border-[1.5px] text-white shadow-[0_4px_14px_rgba(0,0,0,0.34)] transition-transform duration-75 select-none touch-none sm:h-[62px] sm:w-[62px] ${
                  editMode ? 'pointer-events-none' : ''
                } ${
                  adsActive
                    ? 'scale-95 border-cyan-200 bg-cyan-600/85 ring-1 ring-inset ring-cyan-100/45'
                    : 'border-white/50 bg-black/26 ring-1 ring-inset ring-white/18 hover:bg-black/38'
                }`}
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="h-[20px] w-[20px] sm:h-[22px] sm:w-[22px]"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9" />
                  <path d="M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9" />
                  <path d="M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15" />
                  <path d="M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15" />
                  <path d="M12 8.2v7.6M8.2 12h7.6" />
                </svg>
                <span className="mt-0.5 text-[10px] font-semibold leading-none whitespace-nowrap [text-shadow:0_1px_2px_rgba(0,0,0,0.65)]">
                  {loadout.scopeAttached ? 'Skop' : 'Bidik'}
                </span>
              </button>
            </div>

            {/* Loncat */}
            <div
              style={controlWrapperStyle('jump')}
              onPointerDown={startDragControl('jump')}
              onPointerMove={moveDragControl}
              onPointerUp={endDragControl}
              onPointerCancel={endDragControl}
              className={`z-30 ${dragFrameClass}`}
            >
              <button
                type="button"
                aria-label="Loncat"
                aria-pressed={jumpPressed}
                {...bindHoldButton(
                  () => {
                    setJumpPressed(true);
                    setCrouchPressed(false);
                    engineRef.current?.triggerJump();
                  },
                  () => {
                    setJumpPressed(false);
                  }
                )}
                className={`relative flex h-[54px] w-[54px] flex-col items-center justify-center rounded-full border-[1.5px] text-white shadow-[0_4px_14px_rgba(0,0,0,0.34)] transition-transform duration-75 select-none sm:h-[62px] sm:w-[62px] ${
                  editMode ? 'pointer-events-none' : ''
                } ${
                  jumpPressed
                    ? 'scale-92 border-emerald-200 bg-emerald-600/85 ring-1 ring-inset ring-emerald-100/45'
                    : 'border-white/50 bg-black/26 ring-1 ring-inset ring-white/18 hover:bg-black/38'
                }`}
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="h-[20px] w-[20px] sm:h-[22px] sm:w-[22px]"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M7 11.5l5-5 5 5" />
                  <path d="M7 17.5l5-5 5 5" />
                </svg>
                <span className="mt-0.5 text-[10px] font-semibold leading-none whitespace-nowrap [text-shadow:0_1px_2px_rgba(0,0,0,0.65)]">
                  Loncat
                </span>
              </button>
            </div>

            {/* Jongkok (realistic toggle crouch with smooth height drop & steadier recoil) */}
            <div
              style={controlWrapperStyle('crouch')}
              onPointerDown={startDragControl('crouch')}
              onPointerMove={moveDragControl}
              onPointerUp={endDragControl}
              onPointerCancel={endDragControl}
              className={`z-30 ${dragFrameClass}`}
            >
              <button
                type="button"
                aria-label="Jongkok"
                aria-pressed={crouchPressed}
                {...bindTapButton(toggleCrouch)}
                className={`relative flex h-[54px] w-[54px] flex-col items-center justify-center rounded-full border-[1.5px] text-white shadow-[0_4px_14px_rgba(0,0,0,0.34)] transition-transform duration-75 select-none touch-none sm:h-[62px] sm:w-[62px] ${
                  editMode ? 'pointer-events-none' : ''
                } ${
                  crouchPressed
                    ? 'scale-95 border-sky-200 bg-sky-600/85 ring-1 ring-inset ring-sky-100/45'
                    : 'border-white/50 bg-black/26 ring-1 ring-inset ring-white/18 hover:bg-black/38'
                }`}
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="h-[20px] w-[20px] sm:h-[22px] sm:w-[22px]"
                  fill="currentColor"
                >
                  <circle cx="13.2" cy="5.5" r="2.1" />
                  <path d="M12.1 8.4a1.6 1.6 0 0 1 1.7.4l2.7 2.5a1.1 1.1 0 1 1-1.5 1.6l-1.9-1.7-1.2 2.4 2.8 1.5a1.3 1.3 0 0 1 .6 1.6l-1.2 3.1a1.1 1.1 0 1 1-2-.8l.9-2.2-2.7-1.4-2.1 2.7a1.1 1.1 0 1 1-1.7-1.4l2.4-3.1c.2-.3.5-.4.8-.5l1.5-3.2c.2-.5.6-.9 1.2-1.1Z" />
                </svg>
                <span className="mt-0.5 text-[10px] font-semibold leading-none whitespace-nowrap [text-shadow:0_1px_2px_rgba(0,0,0,0.65)]">
                  Jongkok
                </span>
              </button>
            </div>

            {/* Lari (toggle so every button works freely while sprinting!) */}
            <div
              style={controlWrapperStyle('run')}
              onPointerDown={startDragControl('run')}
              onPointerMove={moveDragControl}
              onPointerUp={endDragControl}
              onPointerCancel={endDragControl}
              className={`z-30 ${dragFrameClass}`}
            >
              <button
                type="button"
                aria-label="Lari"
                aria-pressed={runPressed}
                {...bindTapButton(toggleRun)}
                className={`relative flex h-[54px] w-[54px] flex-col items-center justify-center rounded-full border-[1.5px] text-white shadow-[0_4px_14px_rgba(0,0,0,0.34)] transition-transform duration-75 select-none touch-none sm:h-[62px] sm:w-[62px] ${
                  editMode ? 'pointer-events-none' : ''
                } ${
                  runPressed
                    ? 'scale-95 border-amber-200 bg-amber-600/85 ring-1 ring-inset ring-amber-100/45'
                    : 'border-white/50 bg-black/26 ring-1 ring-inset ring-white/18 hover:bg-black/38'
                }`}
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="h-[20px] w-[20px] sm:h-[22px] sm:w-[22px]"
                  fill="currentColor"
                >
                  <circle cx="15.2" cy="5.2" r="2.1" />
                  <path d="M10.4 9.5l2.7-1.1c.6-.2 1.3-.1 1.7.4l1.6 1.8 2.2-.3a1.05 1.05 0 1 1 .3 2.1l-2.9.4c-.4 0-.7-.1-1-.4l-.8-.9-1.4 2.5 2.3 2a1.2 1.2 0 0 1 .3 1.4l-1.4 3a1.1 1.1 0 1 1-2-.9l1.1-2.3-2.3-1.9-1.7 2.9a1.1 1.1 0 0 1-.9.6H6.1a1.1 1.1 0 0 1 0-2.2h1.6l1.8-3.1L8 12.1l-1.7 1.2a1.05 1.05 0 1 1-1.2-1.7l2.5-1.7c.4-.3.9-.3 1.4-.1l1.4-.3Z" />
                </svg>
                <span className="mt-0.5 text-[10px] font-semibold leading-none whitespace-nowrap [text-shadow:0_1px_2px_rgba(0,0,0,0.65)]">
                  Lari
                </span>
              </button>
            </div>

            {/* Tembak (hold to fire + drag directly on button to aim/spray!) */}
            <div
              style={controlWrapperStyle('shoot')}
              onPointerDown={startDragControl('shoot')}
              onPointerMove={moveDragControl}
              onPointerUp={endDragControl}
              onPointerCancel={endDragControl}
              className={`z-30 ${dragFrameClass}`}
            >
              <button
                type="button"
                aria-label="Tembak"
                aria-pressed={shootPressed}
                onPointerDown={handleShootDown}
                onPointerMove={handleShootMove}
                onPointerUp={handleShootUp}
                onPointerCancel={handleShootUp}
                onContextMenu={(e) => e.preventDefault()}
                className={`relative flex h-[76px] w-[76px] flex-col items-center justify-center rounded-full border-2 text-white shadow-[0_6px_22px_rgba(190,18,60,0.45)] transition-transform duration-75 select-none touch-none sm:h-[88px] sm:w-[88px] ${
                  editMode ? 'pointer-events-none' : ''
                } ${
                  shootPressed
                    ? 'scale-93 border-white bg-gradient-to-b from-rose-500 to-rose-700 ring-4 ring-rose-300/35'
                    : 'border-white/80 bg-gradient-to-b from-rose-500/72 to-rose-900/78 ring-4 ring-white/15 hover:from-rose-500/82 hover:to-rose-800/85'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-[5px] rounded-full border border-white/30"
                />
                <svg
                  aria-hidden="true"
                  viewBox="0 0 32 32"
                  className="h-7 w-7 sm:h-8 sm:w-8"
                  fill="none"
                >
                  {/* Crosshair ring & ticks */}
                  <circle cx="16" cy="16" r="10.2" stroke="currentColor" strokeWidth="1.5" strokeOpacity="0.92" />
                  <path
                    d="M16 2.5v4.2M16 25.3v4.2M2.5 16h4.2M25.3 16h4.2"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinecap="round"
                  />
                  {/* Diagonal bullet silhouette */}
                  <g transform="translate(16 16) rotate(45) translate(-16 -16)">
                    <path
                      d="M13.6 13.8c0-2.9 1.1-5.2 2.4-6.3 1.3 1.1 2.4 3.4 2.4 6.3v5.9h-4.8v-5.9Z"
                      fill="currentColor"
                    />
                    <rect x="13.2" y="20.6" width="5.6" height="2.2" rx="0.6" fill="currentColor" />
                  </g>
                </svg>
                <span className="mt-0.5 text-[10px] font-bold leading-none tracking-wide whitespace-nowrap [text-shadow:0_1px_3px_rgba(0,0,0,0.65)] sm:text-[11px]">
                  Tembak
                </span>
              </button>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
