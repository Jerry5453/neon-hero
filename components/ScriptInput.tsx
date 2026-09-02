"use client";

import { useRef, useState } from "react";

interface ScriptInputProps {
  value: string;
  onChange: (text: string) => void;
  /** Commit the draft: closes the editor and shows the script in the teleprompter window. */
  onCommit: () => void;
}

// Refuses files beyond this size — huge documents make the rAF layout pass and
// localStorage persistence slow on low-end phones.
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB

// Paste-a-script textarea + file upload.
//   .txt   → read directly with FileReader/f.text()
//   .docx  → parsed client-side by Mammoth's extractRawText(arrayBuffer)
//   .doc   (legacy binary Word) is NOT parseable in-browser — surfaced as an
//           explicit error instead of silently breaking.
export default function ScriptInput({ value, onChange, onCommit }: ScriptInputProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleFile(f: File): Promise<void> {
    setErr(null);
    if (f.size === 0) {
      setErr("文件为空，请重新选择。");
      return;
    }
    if (f.size > MAX_FILE_SIZE) {
      setErr("文件过大（超过 10MB），建议拆分或只粘贴需要的部分。");
      return;
    }
    setBusy(true);
    try {
      const name = f.name.toLowerCase();
      if (name.endsWith(".txt")) {
        onChange(await f.text());
        return;
      }
      // .docx via Mammoth; reject legacy binary .doc explicitly.
      if (name.endsWith(".docx")) {
        const { extractRawText } = await import("mammoth");
        const buf: ArrayBuffer = await f.arrayBuffer();
        const res = await extractRawText({ arrayBuffer: buf });
        onChange(res.value.trim());
        return;
      }
      if (name.endsWith(".doc")) {
        setErr("老式 .doc 无法解析：请先在 Word 里另存为 .txt / .docx 再上传。");
        return;
      }
      setErr(`暂不支持「${f.name}」这种格式，请改用 .txt / .docx。`);
    } catch (e) {
      setErr(`解析失败：${String(e)}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <label className="block text-xs tracking-wide text-white/60" htmlFor="script-textarea">
        粘贴或上传口播稿（.txt / .docx）
      </label>
      <textarea
        id="script-textarea"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="在这里粘贴你的口播文案，或用下面按钮上传文档…"
        className="h-40 w-full resize-none rounded-lg border border-white/15 bg-black/40 p-3 text-sm leading-relaxed outline-none focus:border-neon-cyan"
      />
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={busy}
          className="rounded-md border border-white/20 px-3 py-1.5 text-xs hover:border-neon-cyan disabled:opacity-50"
        >
          {busy ? "解析中…" : "上传文档"}
        </button>
        {/* 显式「加载到提词器」：收起编辑器、稿件上屏并回到开头。 */}
        <button
          type="button"
          onClick={onCommit}
          disabled={!value.trim()}
          aria-label="加载到提词器"
          className="rounded-md bg-neon-pink px-4 py-1.5 text-xs font-bold text-white active:scale-95 disabled:opacity-40"
        >
          ✓ 加载到提词器
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".txt,.docx"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleFile(f);
            e.target.value = ""; // allow re-selecting the same file name again
          }}
        />
      </div>
      {err && <p className="text-xs text-neon-pink">{err}</p>}
    </div>
  );
}
