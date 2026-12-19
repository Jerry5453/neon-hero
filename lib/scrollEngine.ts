// rAF-driven vertical scroll engine for the teleprompter.
//
// The text column is moved with `transform: translateY()` on a GPU-composited
// layer — no layout thrash, no scrollTop animation. Speed scales with font size
// AND WPM so perceived reading pace stays constant across breakpoints/zoom.

export interface ScrollerParams {
  /** Reading speed in units/min (≈ chars/min for CJK, words/min for Latin). */
  wpm: number;
  /** Font size of the script text in px. */
  fontSizePx: number;
}

export interface ScrollerOptions {
  /** Called once when auto-scroll reaches the end of the script. The UI uses it to flip playing → false so the button state stays honest. */
  onAutoPause?: () => void;
}

const DEFAULT_WPM = 160;     // comfortable speaking pace
const DEFAULT_FONT_PX = 32;  // reference font the baseline is tuned against
const BASE_PX_PER_SEC = 90;  // px/s at (DEFAULT_WPM, DEFAULT_FONT_PX) — feels natural on mobile

export interface Scroller {
  play(): void;
  /** Returns true if it was playing. */
  pause(): boolean;
  isPlaying(): boolean;
  /** Jump up/down by one script line. dir: -1 = previous, +1 = next. Clamped to [0, max]. */
  step(dir: -1 | 1): number;
  getOffsetPx(): number;
  /** Max scrollable offset in px (voice-follow maps char position → px). */
  getMaxOffsetPx(): number;
  /** 0..1 progress through the script. */
  getProgress(): number;
  setOffsetPx(px: number): void;
  updateParams(p: ScrollerParams): void;
  dispose(): void;
}

export function createScroller(el: HTMLElement, initial: ScrollerParams, opts?: ScrollerOptions): Scroller {
  let params = { ...initial };
  let offset = 0;          // px scrolled (positive = further into the script)
  let playing = false;
  let rafId: number | null = null;
  let lastT = 0;
  let frame = 0;
  let speedScale = 0; // eases 0→1 on play so text doesn't jerk

  const applyTransform = () => {
    el.style.transform = `translateY(${-offset}px)`;
  };

  // px/s calibrated so bigger fonts / faster WPM move proportionally.
  const pxPerSecond = (): number =>
    BASE_PX_PER_SEC * (params.fontSizePx / DEFAULT_FONT_PX) * (params.wpm / DEFAULT_WPM);

  // ---- End-of-script boundary ------------------------------------------
  // With transform-based movement, the scrollable distance is: content height
  // minus viewport height. `el` is the text column (.tp-text) whose parent is
  // the clipping viewport; transform doesn't affect layout so both heights are
  // stable to read between frames. Recomputed on resize + font load because
  // font-size changes reflow line count and web fonts change metrics.
  const computeMaxOffset = (): number => {
    const container: HTMLElement | null = el.parentElement;
    const viewportH = container ? container.clientHeight : el.clientHeight;
    return Math.max(0, el.scrollHeight - viewportH);
  };

  let maxOffset = computeMaxOffset(); // may be a fallback-font estimate at first paint

  // Re-measure and keep the parked offset in bounds: if content shrinks below it
  // (web fonts landing with different metrics, window resize), clamp down so we
  // never rest past the end of the script. Growth needs no adjustment.
  const recompute = () => {
    maxOffset = computeMaxOffset();
    if (offset > maxOffset) {
      offset = maxOffset;
      applyTransform();
    }
  };

  const ro = new ResizeObserver(recompute);
  if (el.parentElement) ro.observe(el.parentElement);
  ro.observe(el);
  // Web fonts: metrics shift once they land, so re-measure when ready.
  if (typeof document !== "undefined" && "fonts" in document) {
    document.fonts.ready.then(recompute).catch(() => {});
  }

  function tick(t: number): void {
    if (!playing) return;
    // Geometry is RO-tracked; re-measuring every frame forces layout reads.
    // Every 30 frames is plenty to catch deferred RO events.
    if (++frame % 30 === 0) recompute();
    // Clamp dt so a backgrounded tab doesn't jump forward on resume.
    const dt = Math.min(64, t - lastT);
    lastT = t;
    speedScale = Math.min(1, speedScale + dt / 600); // ~0.6s ease-in
    offset += (pxPerSecond() * speedScale / 1000) * dt;

    if (offset >= maxOffset) {
      // Reached the end of the script: clamp and auto-pause.
      offset = maxOffset;
      applyTransform();
      playing = false;
      if (rafId != null) { cancelAnimationFrame(rafId); rafId = null; }
      opts?.onAutoPause?.();
      return; // don't reschedule the rAF loop
    }

    applyTransform();
    rafId = requestAnimationFrame(tick);
  }

  const clampOffset = (px: number): number => Math.min(maxOffset, Math.max(0, px));

  return {
    play() {
      if (playing) return;
      // Re-measure before the end-check: a stale maxOffset would otherwise make
      // playback think we're at the end and rewind from mid-script.
      recompute();
      // If we're already parked at the end, rewind to the start before playing.
      if (maxOffset > 0 && offset >= maxOffset) {
        offset = 0;
        applyTransform();
      }
      playing = true;
      speedScale = 0;
      lastT = performance.now();
      rafId = requestAnimationFrame(tick);
    },
    pause() {
      const was = playing;
      playing = false;
      if (rafId != null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      return was;
    },
    isPlaying: () => playing,
    step(dir) {
      // Re-measure so stepping isn't clamped against stale geometry.
      recompute();
      offset = clampOffset(offset + dir * params.fontSizePx * 1.5); // one line height (line-height 1.5)
      applyTransform();
      return Math.round(offset);
    },
    getOffsetPx: () => Math.round(offset),
    getMaxOffsetPx: () => { recompute(); return Math.round(maxOffset); },
    getProgress: () => (maxOffset > 0 ? Math.min(1, offset / maxOffset) : 0),
    setOffsetPx(px) {
      offset = clampOffset(px);
      applyTransform();
    },
    updateParams(p) {
      params = { ...p };
    },
    dispose() {
      if (rafId != null) cancelAnimationFrame(rafId);
      rafId = null;
      playing = false;
      ro.disconnect();
    },
  };
}
