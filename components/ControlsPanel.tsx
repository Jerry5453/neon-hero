"use client";

import Recorder from "./Recorder";

export type Bg = "black" | "white" | "neon";
export type Mode = "continuous" | "paging";
export type DriveMode = "speed" | "voice";

interface ControlsPanelProps {
  playing: boolean;
  onTogglePlay: () => void;
  wpm: number;
  setWpm: (n: number) => void;
  fontSizePx: number;
  setFontSizePx: (n: number) => void;
  mirror: boolean;
  setMirror: (b: boolean) => void;
  bg: Bg;
  setBg: (b: Bg) => void;
  mode: Mode;
  setMode: (m: Mode) => void;
  onStep: (dir: -1 | 1) => void;
  onReset: () => void;
  focusBand: boolean;
  setFocusBand: (b: boolean) => void;
  driveMode: DriveMode;
  setDriveMode: (d: DriveMode) => void;
  voiceStatus: { state: string; matchedChars: number; heard: string; message?: string };
  onRecordingStart: () => void;
  onRecordingChange: (recording: boolean) => void;
}

const BG_OPTIONS: Array<{ v: Bg; label: string }> = [
  { v: "black", label: "黑" },
  { v: "white", label: "白" },
  { v: "neon", label: "霓虹" },
];

export default function ControlsPanel(props: ControlsPanelProps) {
  const {
    playing, onTogglePlay, wpm, setWpm, fontSizePx, setFontSizePx,
    mirror, setMirror, bg, setBg, mode, setMode, onStep, onReset, focusBand, setFocusBand,
    driveMode, setDriveMode, voiceStatus, onRecordingStart, onRecordingChange,
  } = props;

  // Auto-play scroll only exists in continuous mode; paging scrolls by hand.
  const isPaging = mode === "paging";

  return (
    <div className="tp-dock tp-panel-scroll space-y-3 rounded-2xl border border-white/15 bg-black/70 p-3 shadow-[0_0_40px_rgba(0,240,255,0.12)] backdrop-blur-xl">
      {/* Transport row: step-back / play-pause / step-forward / reset */}
      <div className="flex items-center justify-center gap-2">
        <button type="button" onClick={() => onStep(-1)} aria-label="回退一行" className="btn-ctl inline-flex min-h-11 min-w-11 items-center justify-center">⏮</button>
        <button
          type="button"
          onClick={onTogglePlay}
          disabled={isPaging}
          aria-label={playing ? "暂停" : "播放"}
          className="inline-flex min-h-11 rounded-full bg-neon-pink px-5 py-2 text-sm font-bold text-white active:scale-95 disabled:opacity-40"
        >
          {playing ? "⏸ 暂停" : "▶ 播放"}
        </button>
        <button type="button" onClick={() => onStep(1)} aria-label="前进一行" className="btn-ctl inline-flex min-h-11 min-w-11 items-center justify-center">⏭</button>
        <button type="button" onClick={onReset} aria-label="回到开头" className="btn-ctl inline-flex min-h-11 min-w-11 items-center justify-center">↺</button>
      </div>

      {/* Drive mode: fixed speed vs voice follow (experimental) */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-white/70">驱动</span>
        {([["speed", "定速滚动"], ["voice", "🎙 语音跟随"]] as Array<[DriveMode, string]>).map(([v, label]) => (
          <button key={v} type="button" onClick={() => setDriveMode(v)} aria-pressed={driveMode === v}
            className={`rounded-md border px-2.5 py-1 text-xs ${driveMode === v ? "border-neon-cyan bg-neon-cyan/20" : "border-white/20 hover:border-white/40"}`}>
            {label}
          </button>
        ))}
        {(driveMode === "voice" || voiceStatus.message) && (
          <span className="text-xs text-white/60" role="status">
            {voiceStatus.state === "listening"
              ? `聆听中 · 已定位 ${voiceStatus.matchedChars} 字${voiceStatus.heard ? ` ·「${voiceStatus.heard.slice(-12)}」` : ""}`
              : voiceStatus.message ?? "启动中…"}
          </span>
        )}
      </div>

      <Recorder onRecordingStart={onRecordingStart} onRecordingChange={onRecordingChange} />

      {/* Speed (WPM) */}
      <label className="block text-xs text-white/70">
        <span className="mb-1 flex justify-between"><span>速度（字/分）</span><span className="tabular-nums">{wpm}</span></span>
        <input type="range" min={20} max={320} step={2} value={wpm}
          onChange={(e) => setWpm(Number(e.target.value))}
          className="w-full accent-neon-cyan" />
      </label>

      {/* Font size */}
      <label className="block text-xs text-white/70">
        <span className="mb-1 flex justify-between"><span>字号（px）</span><span className="tabular-nums">{fontSizePx}</span></span>
        <input type="range" min={18} max={72} step={2} value={fontSizePx}
          onChange={(e) => setFontSizePx(Number(e.target.value))}
          className="w-full accent-neon-cyan" />
      </label>

      {/* Background + mirror */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-white/70">背景</span>
        {BG_OPTIONS.map((o) => (
          <button key={o.v} type="button" onClick={() => setBg(o.v)} aria-pressed={bg === o.v}
            className={`rounded-md border px-2.5 py-1 text-xs ${bg === o.v ? "border-neon-cyan bg-neon-cyan/20" : "border-white/20 hover:border-white/40"}`}>
            {o.label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-white/70">镜像</span>
        <button type="button" onClick={() => setMirror(!mirror)} aria-pressed={mirror}
          className={`rounded-md border px-2.5 py-1 text-xs ${mirror ? "border-neon-cyan bg-neon-cyan/20" : "border-white/20 hover:border-white/40"}`}>
          {mirror ? "已开（前置镜头用）" : "关闭"}
        </button>
      </div>

      {/* Mode */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-white/70">模式</span>
        {([["continuous", "连续滚动"], ["paging", "翻页"]] as Array<[Mode, string]>).map(([v, label]) => (
          <button key={v} type="button" onClick={() => setMode(v)} aria-pressed={mode === v}
            className={`rounded-md border px-2.5 py-1 text-xs ${mode === v ? "border-neon-cyan bg-neon-cyan/20" : "border-white/20 hover:border-white/40"}`}>
            {label}
          </button>
        ))}
      </div>

      {/* One-tap presets: bg + font size combos for common setups. */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-white/70">预设</span>
        {([
          ["演播室", "black", 36],
          ["霓虹秀", "neon", 40],
          ["白天白底", "white", 32],
          ["大字远读", "black", 56],
        ] as Array<[string, Bg, number]>).map(([label, b, fs]) => (
          <button key={label} type="button" onClick={() => { setBg(b); setFontSizePx(fs); }}
            className="rounded-full border border-white/20 px-2.5 py-1 text-xs hover:border-neon-pink">
            {label}
          </button>
        ))}
        <span className="w-full text-[11px] leading-relaxed text-white/45">
          蓝牙翻页器/键盘：空格·Enter 播放暂停，PageDown·↓ 前进，PageUp·↑ 后退，→ 速度+10，← 速度-10
        </span>
        <button type="button" onClick={() => setFocusBand(!focusBand)} aria-pressed={focusBand}
          className={`rounded-full border px-2.5 py-1 text-xs ${focusBand ? "border-neon-cyan bg-neon-cyan/20" : "border-white/20 hover:border-white/40"}`}>
          焦点带{focusBand ? "开" : "关"}
        </button>
      </div>
    </div>
  );
}
