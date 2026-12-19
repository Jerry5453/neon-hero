// localStorage persistence for the teleprompter so reopening resumes exactly:
// scroll offset + all settings, and (optionally) the last script text.

export interface SavedState {
  offsetPx: number;
  wpm: number;
  fontSizePx: number;
  mirror: boolean;
  bg: "black" | "white" | "neon";
  mode: "continuous" | "paging";
  scriptText?: string;
}

const KEY = "neon-teleprompter:v1";

export function saveState(s: SavedState): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // Ignore quota / privacy-mode failures — persistence is best-effort.
  }
}

const BGS = new Set(["black", "white", "neon"]);
const MODES = new Set(["continuous", "paging"]);

// Validate the parsed blob field-by-field: a corrupt or hand-edited entry must
// degrade to `null` (fresh defaults) rather than crash the reader.
export function loadState(): Partial<SavedState> | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const v: unknown = JSON.parse(raw);
    if (typeof v !== "object" || v === null || Array.isArray(v)) return null;

    const out: Partial<SavedState> = {};
    const rec = v as Record<string, unknown>;

    const num = (k: string): number | undefined => {
      const n = rec[k];
      if (typeof n === "number" && Number.isFinite(n)) return n;
      return undefined;
    };
    const bool = (k: string): boolean | undefined =>
      typeof rec[k] === "boolean" ? (rec[k] as boolean) : undefined;

    const offsetPx = num("offsetPx");
    if (offsetPx !== undefined && offsetPx >= 0) out.offsetPx = offsetPx;

    const wpm = num("wpm");
    if (wpm !== undefined && wpm > 0) out.wpm = Math.min(320, Math.max(20, wpm));

    const fontSizePx = num("fontSizePx");
    if (fontSizePx !== undefined && fontSizePx > 0) out.fontSizePx = Math.min(72, Math.max(18, fontSizePx));

    const mirror = bool("mirror");
    if (mirror !== undefined) out.mirror = mirror;

    if (typeof rec.bg === "string" && BGS.has(rec.bg)) out.bg = rec.bg as SavedState["bg"];

    if (typeof rec.mode === "string" && MODES.has(rec.mode)) out.mode = rec.mode as SavedState["mode"];

    if (typeof rec.scriptText === "string") out.scriptText = rec.scriptText;

    return Object.keys(out).length > 0 ? out : null;
  } catch {
    return null; // JSON parse failure or storage denial — treat as no save.
  }
}
