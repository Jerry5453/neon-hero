"use client";

import { useEffect, useRef, useState } from "react";

// 同页录制：摄像头小窗预览 + MediaRecorder。开始录制带 3 秒倒计时，
// 倒计时结束回调父组件自动开始滚动；停止后直接下载视频文件。
// mimeType 特性检测：Safari 偏 mp4，Chrome 偏 webm，逐个试降级。

const MIME_CANDIDATES = [
  "video/mp4;codecs=avc1,mp4a.40.2",
  "video/mp4",
  "video/webm;codecs=vp9,opus",
  "video/webm;codecs=vp8,opus",
  "video/webm",
];

function pickMime(): string {
  if (typeof MediaRecorder === "undefined") return "";
  for (const m of MIME_CANDIDATES) {
    try { if (MediaRecorder.isTypeSupported(m)) return m; } catch { /* next */ }
  }
  return "";
}

export default function Recorder({ onRecordingStart, onRecordingChange }: {
  onRecordingStart: () => void;
  onRecordingChange: (recording: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const [previewOn, setPreviewOn] = useState(true);
  const [countdown, setCountdown] = useState(0);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const cdTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const supported = typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia
    && typeof MediaRecorder !== "undefined";

  async function ensureStream(): Promise<MediaStream | null> {
    if (streamRef.current) return streamRef.current;
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: true,
      });
      streamRef.current = s;
      if (videoRef.current) videoRef.current.srcObject = s;
      return s;
    } catch {
      setErr("摄像头/麦克风权限被拒绝或不可用");
      return null;
    }
  }

  async function toggleOpen() {
    setErr(null);
    if (open) {
      stopAll();
      setOpen(false);
      return;
    }
    if (!supported) { setErr("此浏览器不支持同页录制"); return; }
    setOpen(true);
    await ensureStream();
  }

  function startCountdown() {
    setErr(null);
    void ensureStream().then((s) => {
      if (!s) return;
      setCountdown(3);
      cdTimerRef.current = setInterval(() => {
        setCountdown((c) => {
          if (c <= 1) {
            if (cdTimerRef.current) clearInterval(cdTimerRef.current);
            beginRecording(s);
            return 0;
          }
          return c - 1;
        });
      }, 1000);
    });
  }

  function beginRecording(stream: MediaStream) {
    const mime = pickMime();
    let rec: MediaRecorder;
    try {
      rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 8_000_000 } : undefined);
    } catch {
      setErr("录制器启动失败");
      return;
    }
    chunksRef.current = [];
    rec.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data); };
    rec.onstop = () => {
      const type = rec.mimeType || mime || "video/webm";
      const ext = type.includes("mp4") ? "mp4" : "webm";
      const blob = new Blob(chunksRef.current, { type });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const ts = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
      a.href = url;
      a.download = `口播-${ts}.${ext}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    };
    recorderRef.current = rec;
    rec.start(1000);
    setRecording(true);
    onRecordingChange(true);
    setElapsed(0);
    timerRef.current = setInterval(() => setElapsed((v) => v + 1), 1000);
    onRecordingStart(); // 父组件：自动开始滚动
  }

  function stopRecording() {
    try { if (recorderRef.current && recorderRef.current.state !== "inactive") recorderRef.current.stop(); } catch { /* 已停止 */ }
    recorderRef.current = null;
    setRecording(false);
    onRecordingChange(false);
    if (timerRef.current) clearInterval(timerRef.current);
  }

  function stopAll() {
    if (cdTimerRef.current) clearInterval(cdTimerRef.current);
    setCountdown(0);
    if (recorderRef.current) stopRecording();
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }

  useEffect(() => () => stopAll(), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (open && previewOn && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
    }
  }, [open, previewOn]);

  const mm = String(Math.floor(elapsed / 60)).padStart(2, "0");
  const ss = String(elapsed % 60).padStart(2, "0");

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-xs text-white/70">录制</span>
      <button type="button" onClick={() => void toggleOpen()} aria-pressed={open}
        className={`rounded-md border px-2.5 py-1 text-xs ${open ? "border-neon-cyan bg-neon-cyan/20" : "border-white/20 hover:border-white/40"}`}>
        {open ? "关闭摄像头" : "🎥 同页录制"}
      </button>
      {open && !recording && countdown === 0 && (
        <button type="button" onClick={startCountdown}
          className="rounded-full bg-neon-pink px-3 py-1 text-xs font-bold text-white active:scale-95">
          ● 开始录制
        </button>
      )}
      {countdown > 0 && <span className="text-sm font-bold text-neon-pink" role="status">{countdown}…</span>}
      {recording && (
        <>
          <span className="flex items-center gap-1.5 text-xs text-white/80" role="status">
            <span className="tp-rec-dot" aria-hidden /> {mm}:{ss}
          </span>
          <button type="button" onClick={stopRecording}
            className="rounded-full border border-neon-pink px-3 py-1 text-xs font-bold text-neon-pink active:scale-95">
            ■ 停止并下载
          </button>
        </>
      )}
      {open && (
        <button type="button" onClick={() => setPreviewOn((v) => !v)} aria-pressed={previewOn}
          className="rounded-md border border-white/20 px-2.5 py-1 text-xs hover:border-white/40">
          预览{previewOn ? "开" : "关"}
        </button>
      )}
      {err && <span className="text-xs text-neon-pink">{err}</span>}

      {/* Camera preview: small corner window, never blocks the reading band. */}
      {open && previewOn && (
        <video ref={videoRef} autoPlay muted playsInline
          className="fixed bottom-24 right-3 z-40 aspect-video w-32 rounded-lg border border-white/25 object-cover shadow-lg sm:w-44"
          style={{ transform: "scaleX(-1)" }} />
      )}
      {countdown > 0 && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center" aria-hidden>
          <span className="text-8xl font-black text-white/90 drop-shadow-[0_0_30px_rgba(255,0,110,.8)]">{countdown}</span>
        </div>
      )}
    </div>
  );
}
