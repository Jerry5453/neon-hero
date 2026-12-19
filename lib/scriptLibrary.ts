// 本地稿件库：多稿存 localStorage，当前稿自动保存防丢。纯本地，无账号无云。

export interface LibraryScript {
  id: string;
  title: string;
  text: string;
  updatedAt: number;
}

const KEY = "neon-teleprompter:library:v1";
const CURRENT_KEY = "neon-teleprompter:library-current:v1";

export function loadLibrary(): LibraryScript[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const v: unknown = JSON.parse(raw);
    if (!Array.isArray(v)) return [];
    return v.filter((x): x is LibraryScript =>
      typeof x === "object" && x !== null &&
      typeof (x as LibraryScript).id === "string" &&
      typeof (x as LibraryScript).title === "string" &&
      typeof (x as LibraryScript).text === "string");
  } catch {
    return [];
  }
}

export function saveLibrary(list: LibraryScript[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // 配额满等：静默，当前稿仍在 persist 的单稿保存里。
  }
}

export function loadCurrentId(): string | null {
  try { return localStorage.getItem(CURRENT_KEY); } catch { return null; }
}

export function saveCurrentId(id: string | null): void {
  try {
    if (id) localStorage.setItem(CURRENT_KEY, id);
    else localStorage.removeItem(CURRENT_KEY);
  } catch { /* ignore */ }
}

export function newScriptId(): string {
  return `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function titleFromText(text: string): string {
  const first = text.trim().split("\n")[0]?.trim() ?? "";
  return first ? first.slice(0, 18) : "未命名稿件";
}
