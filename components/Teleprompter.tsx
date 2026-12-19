"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ScriptInput from "./ScriptInput";
import ControlsPanel, { type Bg, type Mode, type DriveMode } from "./ControlsPanel";
import { createScroller, type Scroller } from "@/lib/scrollEngine";
import { saveState, loadState } from "@/lib/persist";
import { normalize, locateInScript, startVoiceFollow, type VoiceFollower, type VoiceStatus } from "@/lib/voiceFollow";
import { VoiceTracker, SmoothChase } from "@/lib/voiceSmooth";
import {
  loadLibrary, saveLibrary, loadCurrentId, saveCurrentId, newScriptId, titleFromText,
  type LibraryScript,
} from "@/lib/scriptLibrary";

export default function Teleprompter() {
  const [scriptText, setScriptText] = useState("");
  const [wpm, setWpm] = useState(160);
  const [fontSizePx, setFontSizePx] = useState(32);
  const [mirror, setMirror] = useState(false);
  const [bg, setBg] = useState<Bg>("black");
  const [mode, setMode] = useState<Mode>("continuous");
  const [playing, setPlaying] = useState(false);
  const [focusBand, setFocusBand] = useState(true);
  const [driveMode, setDriveMode] = useState<DriveMode>("speed");
  const [voiceStatus, setVoiceStatus] = useState<VoiceStatus>({ state: "off", matchedChars: 0, heard: "" });
  const [library, setLibrary] = useState<LibraryScript[]>([]);
  const [currentScriptId, setCurrentScriptId] = useState<string | null>(null);
  // 进度直写 DOM（ref），不走 React state：避免 4Hz 整树重渲染（含大段稿件文本）
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const progressPctRef = useRef<HTMLSpanElement | null>(null);

  // 全屏/沉浸阅读：原生 Fullscreen API 可用时走原生（Android/桌面），
  // 不可用（iOS Safari）降级为隐藏顶栏+控制面板的沉浸式布局。
  const [immersive, setImmersive] = useState(false);
  const [fsNative, setFsNative] = useState(false); // true = 浏览器真的进了全屏（可隐藏其 UI）

  // UI toggles
  const [panelOpen, setPanelOpen] = useState(true);   // settings dock expanded
  const [inputOpen, setInputOpen] = useState(false);  // script editor overlay

  // DOM + engine refs (continuous mode)
  const contElRef = useRef<HTMLDivElement | null>(null);
  const pagViewRef = useRef<HTMLDivElement | null>(null);
  const scrollerRef = useRef<Scroller | null>(null);

  // Latest-value mirrors so the rAF loop & pointer handlers never go stale.
  const settingsRef = useRef({ wpm, fontSizePx });
  const modeRef = useRef(mode);
  const playingRef = useRef(playing);

  // Persisted non-volatile fields mirrored every render — the persist closures
  // below only read refs, so their effects can be built once and never go stale.
  const persistDataRef = useRef({ mirror: false, bg: "black" as Bg, mode: "continuous" as Mode, scriptText: "" });
  persistDataRef.current = { mirror, bg, mode, scriptText };

  // One-shot restore of the saved position (px). Set on mount from loadState();
  // consumed once when [mode, scriptText] have both settled (engine + content ready).
  const pendingRestoreOffsetRef = useRef<number | null>(null);
  // Continuous offset kept across in-session mode switches (paging has no engine offset).
  const lastOffsetRef = useRef(0);

  // Gesture state
  const downInfo = useRef<{ x: number; y: number; t: number; baseOffset: number; moved: boolean } | null>(null);
  const lastTapT = useRef(0);
  const singleTapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ---- Mirror latest values into refs (so rAF / handlers read fresh) ----
  useEffect(() => {
    settingsRef.current = { wpm, fontSizePx };
    scrollerRef.current?.updateParams(settingsRef.current);
  }, [wpm, fontSizePx]);
  useEffect(() => { modeRef.current = mode; }, [mode]);
  useEffect(() => { playingRef.current = playing; }, [playing]);

  // ---- One-shot restore on mount: settings + text from the last session.
  // Runs before the engine effect below (declaration order), so the first scroller
  // is created with fresh content. Saved mode/offset land via state + pending ref.
  useEffect(() => {
    setLibrary(loadLibrary());
    setCurrentScriptId(loadCurrentId());
    const saved = loadState();
    if (!saved) return;
    if (typeof saved.wpm === "number") setWpm(saved.wpm);
    if (typeof saved.fontSizePx === "number") setFontSizePx(saved.fontSizePx);
    if (typeof saved.mirror === "boolean") setMirror(saved.mirror);
    if (saved.bg) setBg(saved.bg);
    if (saved.mode && saved.mode !== modeRef.current) {
      setMode(saved.mode); // re-render switches the viewport; engine effect follows.
    }
    if (typeof saved.scriptText === "string" && saved.scriptText.length > 0) {
      setScriptText(saved.scriptText);
    }
    pendingRestoreOffsetRef.current = typeof saved.offsetPx === "number" ? Math.max(0, saved.offsetPx) : 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- 稿件库：当前稿自动保存（防丢），列表持久化 ----
  useEffect(() => {
    if (!currentScriptId || !scriptText.trim()) return;
    const id = setTimeout(() => {
      setLibrary((list) => {
        const idx = list.findIndex((s) => s.id === currentScriptId);
        const entry: LibraryScript = {
          id: currentScriptId,
          title: idx >= 0 && list[idx].title !== "未命名稿件" ? list[idx].title : titleFromText(scriptText),
          text: scriptText,
          updatedAt: Date.now(),
        };
        const next = idx >= 0 ? list.map((s, i) => (i === idx ? entry : s)) : [entry, ...list];
        saveLibrary(next);
        return next;
      });
    }, 800);
    return () => clearTimeout(id);
  }, [scriptText, currentScriptId]);

  const switchScript = useCallback((s: LibraryScript) => {
    setCurrentScriptId(s.id);
    saveCurrentId(s.id);
    setScriptText(s.text);
    if (modeRef.current === "continuous") { scrollerRef.current?.setOffsetPx(0); lastOffsetRef.current = 0; }
    else pagViewRef.current?.scrollTo({ top: 0 });
  }, []);

  const createScript = useCallback(() => {
    const id = newScriptId();
    setCurrentScriptId(id);
    saveCurrentId(id);
    setScriptText("");
    setInputOpen(true);
    if (modeRef.current === "continuous") { scrollerRef.current?.setOffsetPx(0); lastOffsetRef.current = 0; }
    else pagViewRef.current?.scrollTo({ top: 0 });
  }, []);

  const renameScript = useCallback((s: LibraryScript) => {
    const name = window.prompt("稿件名", s.title);
    if (!name?.trim()) return;
    setLibrary((list) => {
      const next = list.map((x) => (x.id === s.id ? { ...x, title: name.trim() } : x));
      saveLibrary(next);
      return next;
    });
  }, []);

  const deleteScript = useCallback((s: LibraryScript) => {
    if (!window.confirm(`删除稿件「${s.title}」？`)) return;
    setLibrary((list) => {
      const next = list.filter((x) => x.id !== s.id);
      saveLibrary(next);
      return next;
    });
    if (currentScriptId === s.id) { setCurrentScriptId(null); saveCurrentId(null); }
  }, [currentScriptId]);

  // ---- Create the continuous-scroll engine, scoped to mode (T1.2/1.3).
  // Continuous: tp-text exists → create scroller + restore its offset on remount.
  // Paging: el is null → early-return; saved position applies via pagView below.
  useEffect(() => {
    const el = contElRef.current;
    if (!el) return;

    const scroller = createScroller(el, settingsRef.current, {
      onAutoPause: () => setPlaying(false), // engine hit the end → flip button state honest.
    });
    scrollerRef.current = scroller;

    // Returning from paging this session: bring back where continuous was parked.
    if (mode === "continuous") {
      requestAnimationFrame(() => scroller.setOffsetPx(lastOffsetRef.current));
    }

    return () => {
      lastOffsetRef.current = scroller.getOffsetPx();
      scroller.dispose();
      scrollerRef.current = null;
    };
  }, [mode]);

  // ---- Apply the restored position once content + engine are ready (T1.2/1.3).
  // Waits a frame so layout settles after text/mode changes before measuring.
  useEffect(() => {
    const px = pendingRestoreOffsetRef.current;
    if (px === null) return;
    const id = requestAnimationFrame(() => {
      if (modeRef.current === "continuous") {
        const s = scrollerRef.current;
        if (s && contElRef.current) {
          s.setOffsetPx(px);
          lastOffsetRef.current = px;
          pendingRestoreOffsetRef.current = null; // consume once
        }
      } else if (modeRef.current === "paging" && pagViewRef.current) {
        // Saved offset for paging is a scrollTop value.
        const v = pagViewRef.current;
        requestAnimationFrame(() => {
          v.scrollTop = px;
          pendingRestoreOffsetRef.current = null;
        });
      }
    });
    return () => cancelAnimationFrame(id);
  }, [mode, scriptText]);

  // ---- Play/pause driven by state (only meaningful in continuous mode) ----
  useEffect(() => {
    const s = scrollerRef.current;
    if (!s) return;
    if (playing && mode === "continuous" && driveMode === "speed") s.play();
    else s.pause();
  }, [playing, mode, driveMode]);

  // ---- 语音跟随：识别定位 → 语速预测推进 → 临界阻尼弹簧平滑滚动 ----
  // 识别结果离散且延迟到达；预测层在两次识别之间按最近语速继续推进、
  // 停顿时衰减停下，弹簧层把目标跳变摊成平滑加减速，掩盖卡顿感。
  useEffect(() => {
    if (driveMode !== "voice") return;
    if (mode !== "continuous") setMode("continuous");
    let scriptRaw = persistDataRef.current.scriptText;
    let scriptNorm = normalize(scriptRaw);
    if (!scriptNorm) {
      setVoiceStatus({ state: "error", matchedChars: 0, heard: "", message: "先放稿件，再开语音跟随" });
      setDriveMode("speed");
      return;
    }
    const s0 = scrollerRef.current;
    let expectedPos = Math.round((s0?.getProgress() ?? 0) * scriptNorm.length);
    const tracker = new VoiceTracker();
    tracker.feed(expectedPos, performance.now());
    const chase = new SmoothChase(s0?.getOffsetPx() ?? 0, 6);
    let maxOffsetPx = s0?.getMaxOffsetPx() ?? 0;
    let lastMaxRefresh = performance.now();
    let lastStatusAt = 0;
    setVoiceStatus({ state: "listening", matchedChars: expectedPos, heard: "" });

    // 匹配节流 90ms 且带尾随：节流期内到达的最新 interim 不丢弃，
    // 到点用最新尾巴匹配（旧版直接丢弃，白白多等 250ms）。
    let pendingTail: { norm: string; raw: string } | null = null;
    let locateTimer: ReturnType<typeof setTimeout> | null = null;
    let lastLocateAt = 0;
    const doLocate = () => {
      locateTimer = null;
      if (!pendingTail) return;
      const { norm: tailNorm, raw: rawTail } = pendingTail;
      pendingTail = null;
      lastLocateAt = performance.now();
      // 稿件变了才重新归一化（旧版每次识别都全稿 normalize）。
      const curRaw = persistDataRef.current.scriptText;
      if (curRaw !== scriptRaw) { scriptRaw = curRaw; scriptNorm = normalize(curRaw); }
      if (!scriptNorm) return;
      const end = locateInScript(scriptNorm, tailNorm, expectedPos);
      const now = performance.now();
      if (end > 0) {
        expectedPos = end;
        tracker.feed(end, now);
      }
      // 状态反馈限频 2Hz，避免每次识别都整页重渲染、面板闪烁。
      if (now - lastStatusAt >= 500) {
        lastStatusAt = now;
        setVoiceStatus({ state: "listening", matchedChars: tracker.matchedChars, heard: rawTail });
      }
    };

    const follower: VoiceFollower | null = startVoiceFollow({
      onHeard: (tailNorm, rawTail) => {
        pendingTail = { norm: tailNorm, raw: rawTail };
        const wait = 90 - (performance.now() - lastLocateAt);
        if (wait <= 0) doLocate();
        else if (!locateTimer) locateTimer = setTimeout(doLocate, wait);
      },
      onError: (_kind, message) => {
        setVoiceStatus({ state: "error", matchedChars: 0, heard: "", message });
        setDriveMode("speed"); // 降级，绝不卡死
      },
    });

    let raf = 0;
    let lastT = performance.now();
    const tick = () => {
      const s = scrollerRef.current;
      const now = performance.now();
      const dt = (now - lastT) / 1000;
      lastT = now;
      if (s && scriptNorm.length > 0) {
        // maxOffset 每 2 秒刷新一次即可（旧版每次定位都强制布局读取）。
        if (now - lastMaxRefresh > 2000) {
          maxOffsetPx = s.getMaxOffsetPx();
          lastMaxRefresh = now;
        }
        const pxPerChar = maxOffsetPx / scriptNorm.length;
        const targetPx = tracker.predict(now) * pxPerChar;
        const targetVel = tracker.predictVelocity(now) * pxPerChar;
        const x = chase.step(dt, targetPx, targetVel);
        if (Math.abs(x - s.getOffsetPx()) > 0.05) s.setOffsetPx(x);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      follower?.stop();
      if (locateTimer) clearTimeout(locateTimer);
      cancelAnimationFrame(raf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [driveMode]);

  // ---- Auto-pause when the tab goes to background (drafted via web-Qwen) ----
  const wasPlayingBeforeHiddenRef = useRef(false);
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        wasPlayingBeforeHiddenRef.current = playingRef.current && modeRef.current === "continuous";
        if (playingRef.current) {
          scrollerRef.current?.pause();
          setPlaying(false);
        }
        return;
      }
      if (document.visibilityState === "visible" && wasPlayingBeforeHiddenRef.current) {
        wasPlayingBeforeHiddenRef.current = false;
        if (modeRef.current !== "continuous") return; // paging: never auto-resume
        setPlaying(true); // the [playing, mode] effect resumes the scroller.
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, []);

  // ---- Persist: interval built once + pagehide / visibility-hidden / beforeunload fallbacks (T1.7).
  // Reads offsetPx live from the engine/viewport each call so mid-scroll saves are accurate.
  useEffect(() => {
    const persist = () => {
      const d = persistDataRef.current;
      saveState({
        offsetPx: modeRef.current === "continuous"
          ? (scrollerRef.current?.getOffsetPx() ?? 0)
          : (pagViewRef.current?.scrollTop ?? 0),
        wpm: settingsRef.current.wpm,
        fontSizePx: settingsRef.current.fontSizePx,
        mirror: d.mirror,
        bg: d.bg,
        mode: d.mode,
        scriptText: d.scriptText,
      });
    };
    const id = setInterval(persist, 2000);

    // Safari/PWA reliability: pagehide + visibility-hidden often fire where
    // beforeunload doesn't (iOS in particular). beforeunload kept as backstop.
    const onHide = () => persist();
    window.addEventListener("pagehide", onHide);
    window.addEventListener("beforeunload", onHide);
    const onVis = () => { if (document.visibilityState === "hidden") persist(); };
    document.addEventListener("visibilitychange", onVis);

    return () => {
      clearInterval(id);
      window.removeEventListener("pagehide", onHide);
      window.removeEventListener("beforeunload", onHide);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  // ---- 防息屏 Wake Lock：播放/语音跟随时持有，停了释放；不支持静默降级 ----
  useEffect(() => {
    const want = playing || driveMode === "voice";
    if (!want) return;
    let lock: { release(): Promise<void> } | null = null;
    let cancelled = false;
    const nav = navigator as Navigator & { wakeLock?: { request(t: "screen"): Promise<{ release(): Promise<void> }> } };
    const acquire = () => {
      nav.wakeLock?.request("screen").then((l) => {
        if (cancelled) { void l.release().catch(() => {}); return; }
        lock = l;
        // 系统回收（切后台）后清掉引用，回前台 onVis 才能重新申请。
        (l as unknown as { addEventListener?: (t: string, f: () => void) => void })
          .addEventListener?.("release", () => { if (lock === l) lock = null; });
      }).catch(() => { /* 不支持/被拒：静默 */ });
    };
    acquire();
    // 切后台锁会被系统回收，回前台且仍在播放时重新申请。
    const onVis = () => { if (document.visibilityState === "visible" && !lock) acquire(); };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVis);
      if (lock) void lock.release().catch(() => {});
      lock = null;
    };
  }, [playing, driveMode]);

  // ---- PWA service worker：离线可打开。路径相对当前目录，适配 Pages 子路径 ----
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const swUrl = new URL("sw.js", window.location.href);
    navigator.serviceWorker.register(swUrl).catch(() => { /* 离线能力降级，不影响使用 */ });
  }, []);

  // ---- Progress poll (4 Hz)：直写 DOM，零 React 重渲染 ----
  useEffect(() => {
    let lastPct = -1;
    const id = setInterval(() => {
      let p = 0;
      if (modeRef.current === "continuous") p = scrollerRef.current?.getProgress() ?? 0;
      else {
        const v = pagViewRef.current;
        p = v && v.scrollHeight > v.clientHeight ? v.scrollTop / (v.scrollHeight - v.clientHeight) : 0;
      }
      const pct = Math.round(Math.min(1, Math.max(0, p)) * 100);
      if (pct === lastPct) return;
      lastPct = pct;
      if (progressBarRef.current) progressBarRef.current.style.width = `${pct}%`;
      if (progressPctRef.current) progressPctRef.current.textContent = `${pct}%`;
    }, 250);
    return () => clearInterval(id);
  }, []);

  // ---- Transport helpers ----
  const handleStep = useCallback((dir: -1 | 1) => {
    if (modeRef.current === "continuous") scrollerRef.current?.step(dir);
    else pagViewRef.current?.scrollBy({ top: dir * (pagViewRef.current?.clientHeight ?? 0), behavior: "smooth" });
  }, []);

  const handleReset = useCallback(() => {
    if (mode === "continuous") scrollerRef.current?.setOffsetPx(0);
    else pagViewRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  }, [mode]);

  // ---- Keyboard + 蓝牙翻页器/脚踏开关（本质是键盘 HID）----
  // 空格/Enter 播放暂停 · PageDown/↓ 前进一步 · PageUp/↑ 后退一步
  // → 速度+10 · ← 速度-10 · F 全屏 · R 回开头。常见翻页器发 PageUp/PageDown 或方向键。
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "TEXTAREA" || t.tagName === "INPUT")) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return; // 不劫持浏览器快捷键
      if (e.code === "Space" || e.key === "Enter") { e.preventDefault(); if (modeRef.current === "continuous" && persistDataRef.current.scriptText.trim()) setPlaying((v) => !v); }
      else if (e.key === "ArrowDown" || e.key === "PageDown") { e.preventDefault(); handleStep(1); }
      else if (e.key === "ArrowUp" || e.key === "PageUp") { e.preventDefault(); handleStep(-1); }
      else if (e.key === "ArrowRight") { e.preventDefault(); setWpm((v) => Math.min(320, v + 10)); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); setWpm((v) => Math.max(20, v - 10)); }
      else if (e.key === "f" || e.key === "F") void toggleFullscreen();
      else if (e.key === "r" || e.key === "R") handleReset();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 「✓ 加载到提词器」：收起编辑浮层，稿件正式上屏（回到稿首）。
  const commitScript = useCallback(() => {
    setInputOpen(false);
    if (modeRef.current === "continuous") {
      scrollerRef.current?.setOffsetPx(0);
      lastOffsetRef.current = 0;
    } else {
      pagViewRef.current?.scrollTo({ top: 0 });
    }
  }, []);

  // ---- 全屏 (fullscreen / immersive reading) ----
  const getFsEl = (): Element | null =>
    document.fullscreenElement ||
    (document as unknown as { webkitFullscreenElement?: Element }).webkitFullscreenElement ||
    null;

  async function toggleFullscreen(): Promise<void> {
    try {
      if (getFsEl()) {
        const d = document as unknown as { exitFullscreen?: () => Promise<void>; webkitExitFullscreen?: () => void };
        if (d.exitFullscreen) await d.exitFullscreen();
        else d.webkitExitFullscreen?.();
        // fullscreenchange listener flips immersive → false
      } else {
        const el = document.documentElement as unknown as {
          requestFullscreen?: (o?: { navigationUI?: string }) => Promise<void>;
          webkitRequestFullscreen?: () => void;
        };
        if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: "hide" });
        else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
        else setImmersive(true); // no API at all (iOS) → immersive chrome-hide fallback
      }
    } catch {
      setImmersive(true); // API refused (no gesture / denied) — still give the user the clean reading view
    }
  }

  function exitFullscreen(): void {
    if (getFsEl()) {
      const d = document as unknown as { exitFullscreen?: () => Promise<void>; webkitExitFullscreen?: () => void };
      if (d.exitFullscreen) void d.exitFullscreen().catch(() => {});
      else d.webkitExitFullscreen?.();
    }
    setImmersive(false);
    setFsNative(false);
  }

  // ESC / Android back / swipe-down exit → keep React state honest.
  useEffect(() => {
    const onChange = () => {
      const on = !!getFsEl();
      setFsNative(on);
      setImmersive(on);
    };
    document.addEventListener("fullscreenchange", onChange);
    document.addEventListener("webkitfullscreenchange", onChange);
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      document.removeEventListener("webkitfullscreenchange", onChange);
    };
  }, []);

  // ---- Pointer gestures on the reading viewport ----
  const onPointerDown = useCallback((e: React.PointerEvent) => {
    downInfo.current = {
      x: e.clientX, y: e.clientY, t: performance.now(),
      baseOffset: scrollerRef.current?.getOffsetPx() ?? 0,
      moved: false,
    };
    // Long-press → open the settings sheet.
    longPressTimer.current = setTimeout(() => {
      if (!downInfo.current?.moved) setPanelOpen(true);
    }, 500);
  }, []);

  const onPointerMove = useCallback((e: React.PointerEvent) => {
    const d = downInfo.current;
    if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (Math.hypot(dx, dy) > 8 && !d.moved) {
      // First real movement: cancel long-press intent. If we were playing, pause
      // immediately (engine + React state together) so the user can scrub.
      d.moved = true;
      if (longPressTimer.current) clearTimeout(longPressTimer.current);
      if (modeRef.current === "continuous" && playingRef.current) {
        scrollerRef.current?.pause();
        setPlaying(false);
      }
    }
    // Manual scrub while paused (continuous only). Dragging down = rewind.
    if (d.moved && modeRef.current === "continuous" && !scrollerRef.current?.isPlaying()) {
      scrollerRef.current?.setOffsetPx(d.baseOffset - dy);
    }
  }, []);

  // Capture the pointer during continuous-mode drags so scrub continues even as
  // the pointer leaves the element bounds (mobile browsers do this otherwise).
  const onPointerDownWithCapture = useCallback((e: React.PointerEvent) => {
    if (modeRef.current === "continuous") {
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
    }
    onPointerDown(e);
  }, [onPointerDown]);

  const onPointerUp = useCallback(() => {
    if (longPressTimer.current) clearTimeout(longPressTimer.current);
    const d = downInfo.current;
    // Always clean up the press tracking.
    downInfo.current = null;
    if (!d) return;

    const dt = performance.now() - d.t;
    // Quick tap (<250ms, no move) → single vs double tap.
    if (dt < 250 && !d.moved) {
      const now = performance.now();
      const isDouble = now - lastTapT.current < 350;
      lastTapT.current = now;
      if (isDouble) {
        // Double-tap: cancel any pending single-tap timer, then step back.
        if (singleTapTimer.current) { clearTimeout(singleTapTimer.current); singleTapTimer.current = null; }
        handleStep(-1);
      } else {
        // Single tap: defer the toggle by 350ms to give a double-tap a chance.
        if (modeRef.current !== "continuous") return; // paging: no play/pause
        if (singleTapTimer.current) clearTimeout(singleTapTimer.current);
        singleTapTimer.current = setTimeout(() => {
          // 空稿单击屏幕 → 弹输入面板（否则点了没反应，用户以为坏了）。
          if (!persistDataRef.current.scriptText.trim()) {
            setInputOpen(true);
            singleTapTimer.current = null;
            return;
          }
          if (modeRef.current === "continuous" && !playingRef.current) {
            setPlaying(true);
          } else if (modeRef.current === "continuous") {
            // Already playing (e.g., resumed by visibility): toggle off.
            scrollerRef.current?.pause();
            setPlaying(false);
          }
          singleTapTimer.current = null;
        }, 350);
      }
    } else {
      // Non-tap: cancel any pending single-tap timer.
      if (singleTapTimer.current) { clearTimeout(singleTapTimer.current); singleTapTimer.current = null; }
    }
  }, [handleStep]);

  const onPointerCancel = useCallback(() => {
    if (longPressTimer.current) { clearTimeout(longPressTimer.current); longPressTimer.current = null; }
    if (singleTapTimer.current) { clearTimeout(singleTapTimer.current); singleTapTimer.current = null; }
    downInfo.current = null;
  }, []);

  const onPointerLeave = useCallback(() => {
    // Only cancel the long-press intent when the pointer leaves mid-press.
    if (downInfo.current && longPressTimer.current) clearTimeout(longPressTimer.current);
  }, []);

  // ---- Render ----
  const isWhiteBg = bg === "white";
  const headerBtn = `whitespace-nowrap rounded-md border px-3 py-1.5 text-xs hover:border-neon-cyan ${isWhiteBg ? "border-black/20 bg-white/60" : "border-white/20 bg-black/40"}`;

  const charCount = useMemo(() => scriptText.replace(/\s/g, "").length, [scriptText]);
  const etaMin = charCount > 0 ? charCount / Math.max(1, wpm) : 0;
  const etaLabel = etaMin >= 1 ? `${etaMin.toFixed(1)} 分钟` : `${Math.round(etaMin * 60)} 秒`;

  return (
    <div className={`tp-root tp-bg-${bg}`}>
      <div ref={progressBarRef} className="tp-progress" style={{ width: "0%" }} aria-hidden />
      {/* Top bar — hidden while reading in fullscreen/immersive mode. */}
      {!immersive && (
        <header className="flex items-center justify-between px-4 pt-[env(safe-area-inset-top)] pb-2">
          <span className="font-orbitron text-xs font-bold tracking-widest"><span className="tp-brand">NEON HORIZON</span><span className={isWhiteBg ? "text-black/60" : "text-white/60"}> · 口播提词器</span>
            {charCount > 0 && <span className={`ml-2 font-normal tracking-normal ${isWhiteBg ? "text-black/50" : "text-white/50"}`}>{charCount} 字 · 约 {etaLabel} · <span ref={progressPctRef}>0%</span></span>}
          </span>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => void toggleFullscreen()} aria-label="全屏显示" title="全屏显示文稿" className={headerBtn}>
              ⛶ 全屏
            </button>
            <button type="button" onClick={() => setInputOpen((o) => !o)} className={headerBtn}>
              {inputOpen ? "收起输入" : "编辑稿件"}
            </button>
          </div>
        </header>
      )}

      {/* Floating exit — only in immersive reading. Unobtrusive corner pill. */}
      {immersive && (
        <>
          <button
            type="button"
            onClick={exitFullscreen}
            aria-label="退出全屏"
            className="fixed right-3 top-[calc(0.5rem+env(safe-area-inset-top))] z-50 rounded-full border border-white/25 bg-black/35 px-3 py-1.5 text-xs text-white/60 backdrop-blur active:scale-95"
          >
            ✕ 退出全屏
          </button>
          {/* 浏览器栏藏不掉（iOS Safari 等）时，指路 PWA 真全屏。 */}
          {!fsNative && typeof navigator !== "undefined" && !(navigator as unknown as { standalone?: boolean }).standalone && (
            <p className="fixed right-3 top-[calc(3.2rem+env(safe-area-inset-top))] z-50 max-w-[78%] rounded-lg border border-white/15 bg-black/45 px-2.5 py-1.5 text-right text-[11px] leading-relaxed text-white/55 backdrop-blur">
              浏览器栏藏不掉？iOS/安卓：菜单或分享 →「添加到主屏幕」，从桌面图标打开即真·全屏（无地址栏）。
            </p>
          )}
        </>
      )}

      {/* Reading viewport — gestures live here; mirror flips this layer only.
          In paging mode the viewport itself is the scroller (overflow-y + snap). */}
      <div
        ref={mode === "paging" ? pagViewRef : undefined}
        onPointerDown={onPointerDownWithCapture}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onPointerLeave={onPointerLeave}
        onContextMenu={(e) => e.preventDefault()}
        className={`tp-viewport ${focusBand ? "tp-viewport--focus" : ""} ${mode === "paging" ? "tp-viewport--paging" : ""} ${mirror ? "tp-mirror" : ""}`}
      >
        {/* Continuous mode: GPU-composited text column (engine moves it). */}
        {mode === "continuous" && (
          <>
            <div className="tp-guide" aria-hidden />
            <div ref={contElRef} className="tp-text" style={{ fontSize: `${fontSizePx}px` }}>
              {scriptText || "\n"}
            </div>
          </>
        )}

        {/* Paging mode: the viewport itself scrolls natively (pan-y + soft snap). */}
        {mode === "paging" && (
          <div className="px-[4%] sm:px-[7%] py-[45vh] text-center whitespace-pre-wrap leading-normal" style={{ fontSize: `${fontSizePx}px` }}>
            {scriptText || "\n"}
          </div>
        )}
      </div>

      {/* Control dock (outside the mirror-flip layer) — hidden in immersive reading. */}
      {!immersive && (
      <footer className="px-4 pb-[env(safe-area-inset-bottom)]">
        {panelOpen && (
          <ControlsPanel
            playing={playing}
            onTogglePlay={() => {
              // 空稿点播放 → 直接弹输入面板，引导先放稿。
              if (!scriptText.trim()) { setInputOpen(true); return; }
              setPlaying((p) => !p);
            }}
            wpm={wpm} setWpm={setWpm}
            fontSizePx={fontSizePx} setFontSizePx={setFontSizePx}
            mirror={mirror} setMirror={setMirror}
            bg={bg} setBg={setBg}
            mode={mode} setMode={(m) => { setMode(m); if (m === "paging") setDriveMode("speed"); }}
            onStep={handleStep}
            onReset={handleReset}
            focusBand={focusBand} setFocusBand={setFocusBand}
            driveMode={driveMode} setDriveMode={setDriveMode}
            voiceStatus={voiceStatus}
          />
        )}

        {/* Script editor overlay */}
        {inputOpen && (
          <div className="mt-2 rounded-xl border border-white/15 bg-black/80 p-3">
            {/* 本地稿件库 */}
            <div className="mb-2 flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-white/60">稿件库</span>
              {library.map((s) => (
                <span key={s.id} className={`flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${s.id === currentScriptId ? "border-neon-cyan bg-neon-cyan/20" : "border-white/20"}`}>
                  <button type="button" onClick={() => switchScript(s)} className="max-w-28 truncate">{s.title}</button>
                  <button type="button" onClick={() => renameScript(s)} aria-label={`重命名 ${s.title}`} className="text-white/50 hover:text-white">✎</button>
                  <button type="button" onClick={() => deleteScript(s)} aria-label={`删除 ${s.title}`} className="text-white/50 hover:text-neon-pink">✕</button>
                </span>
              ))}
              <button type="button" onClick={createScript} className="rounded-full border border-dashed border-white/30 px-2 py-0.5 text-xs hover:border-neon-cyan">
                ＋ 新稿件
              </button>
              {!currentScriptId && scriptText.trim() && (
                <button type="button" onClick={() => { const id = newScriptId(); setCurrentScriptId(id); saveCurrentId(id); }}
                  className="rounded-full border border-white/30 px-2 py-0.5 text-xs hover:border-neon-cyan">
                  存入稿件库
                </button>
              )}
            </div>
            <ScriptInput value={scriptText} onChange={(t) => setScriptText(t)} onCommit={commitScript} />
          </div>
        )}

        {/* Dock toggle */}
        {!panelOpen && (
          <button type="button" onClick={() => setPanelOpen(true)} className="mt-2 w-full rounded-lg border border-white/20 py-1.5 text-xs hover:border-neon-cyan">
            ⚙ 展开控制面板
          </button>
        )}
      </footer>
      )}
    </div>
  );
}
