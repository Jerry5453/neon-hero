// 语音跟随（实验版）：Web Speech API 识别 + 字符级模糊匹配定位。
//
// 原理：把稿件和识别文本都归一化（去标点/空白/大小写），拿识别尾巴
// （最近说出的 ~24 字）在全稿里滑动比对，容忍同音字等识别误差；
// 带位置先验惩罚防乱跳，但跳行/重读时强匹配仍能重新定位。
// 识别服务不可用（Chrome 走谷歌、大陆可能连不上）时由调用方降级回定速。

export interface VoiceStatus {
state: "off" | "listening" | "error" | "unsupported";
/** 已定位到的稿件字数（归一化字符数），未定位为 0 */
matchedChars: number;
/** 最近识别到的文本尾巴（调试/状态显示用） */
heard: string;
message?: string;
}

const STRIP = /[\s，。！？、；：「」『』（）()《》〈〉“”‘’"'.,!?;:~～·…—\-_=+*#/\\|@#$%^&<>`]/g;

export function normalize(s: string): string {
return s.replace(STRIP, "").toLowerCase();
}

/**
* 在归一化稿件中定位识别尾巴的结束位置。
* @returns 结束位置（归一化下标，exclusive）；匹配太弱返回 -1。
*/
function locateRange(scriptNorm: string, tail: string, expectedPos: number, lo: number, hi: number): { end: number; ratio: number } {
let bestScore = -Infinity;
let bestEnd = -1;
let bestRatio = 0;
const tl = tail.length;
// 零分配比对：charCodeAt 直比，不 slice；剩余字符已不可能达标时提前退出。
for (let end = Math.max(4, lo); end <= Math.min(scriptNorm.length, hi); end++) {
const segLen = Math.min(tl, end);
const start = end - segLen;
const tOff = tl - segLen;
const need = Math.max(4, Math.ceil(segLen * 0.6));
let match = 0;
for (let i = 0; i < segLen; i++) {
if (scriptNorm.charCodeAt(start + i) === tail.charCodeAt(tOff + i)) match++;
else if (match + (segLen - i - 1) < need) break;
}
const ratio = match / segLen;
if (match < 4 || ratio < 0.6) continue;
// 位置先验：离预期越远惩罚越大，但封顶——强匹配（跳行/重读）仍可胜出。
const distPenalty = Math.min(6, Math.abs(end - expectedPos) * 0.02);
const score = match - (segLen - match) * 1.5 - distPenalty;
if (score > bestScore) {
bestScore = score;
bestEnd = end;
bestRatio = ratio;
}
}
return { end: bestEnd, ratio: bestRatio };
}

export function locateInScript(scriptNorm: string, heardTail: string, expectedPos: number): number {
const tail = heardTail.slice(-24);
if (tail.length < 4 || scriptNorm.length === 0) return -1;
// 先在预期位置附近窗口找（正常跟读绝大多数命中这里，计算量降一个量级，
// 不卡主线程）；窗口内匹配弱（跳行/重读/失配）才全稿搜索重新定位。
const win = locateRange(scriptNorm, tail, expectedPos, expectedPos - 40, expectedPos + 200);
if (win.end > 0 && win.ratio >= 0.72) return win.end;
const full = locateRange(scriptNorm, tail, expectedPos, 4, scriptNorm.length);
return full.end > 0 ? full.end : win.end;
}

interface SpeechRecognitionLike {
lang: string;
continuous: boolean;
interimResults: boolean;
maxAlternatives: number;
onresult: ((e: SpeechRecognitionEventLike) => void) | null;
onerror: ((e: { error: string}) => void) | null;
onend: (() => void) | null;
start(): void;
stop(): void;
}
interface SpeechRecognitionEventLike {
resultIndex: number;
results: ArrayLike<{ isFinal: boolean; 0: { transcript: string}}>;
}

export function speechSupported(): boolean {
if (typeof window === "undefined") return false;
const w = window as unknown as Record<string, unknown>;
return typeof w.SpeechRecognition === "function" || typeof w.webkitSpeechRecognition === "function";
}

export interface VoiceFollower {
stop(): void;
}

/**
* 启动识别。onHeard 收到归一化后的识别尾巴（final+interim 拼接的最近部分）。
* 识别意外结束会自动重启（continuous 在部分浏览器仍会断）；致命错误走 onError。
*/
export function startVoiceFollow(opts: {
onHeard: (tailNorm: string, rawTail: string) => void;
onError: (kind: "network" | "not-allowed" | "unsupported" | "other", message: string) => void;
}): VoiceFollower | null {
if (!speechSupported()) {
opts.onError("unsupported", "此浏览器不支持语音识别（建议 Chrome / Edge / Safari）");
return null;
}
const w = window as unknown as Record<string, new () => SpeechRecognitionLike>;
const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
const rec = new Ctor();
rec.lang = "zh-CN";
rec.continuous = true;
rec.interimResults = true;
rec.maxAlternatives = 1;

let stopped = false;
let finalText = "";
let restartTimer: ReturnType<typeof setTimeout> | null = null;
let netErrors = 0;

rec.onresult = (e) => {
netErrors = 0;
let interim = "";
for (let i = e.resultIndex; i < e.results.length; i++) {
const r = e.results[i];
if (r.isFinal) finalText += r[0].transcript;
else interim += r[0].transcript;
}
// 只保留尾巴，防止长稿识别文本无限增长。
if (finalText.length > 400) finalText = finalText.slice(-200);
const raw = (finalText + interim).slice(-60);
opts.onHeard(normalize(raw), raw);
};

rec.onerror = (e) => {
if (stopped) return;
if (e.error === "not-allowed" || e.error === "service-not-allowed") {
stopped = true;
opts.onError("not-allowed", "麦克风权限被拒绝，语音跟随已关闭");
} else if (e.error === "network") {
// Chrome 识别走谷歌服务，连不上会报 network。连错 3 次判定不可用并降级。
if (++netErrors >= 3) {
stopped = true;
opts.onError("network", "语音识别服务连不上（Chrome 走谷歌服务），已降级回定速滚动");
}
}
// no-speech / aborted 等瞬时错误忽略，靠 onend 重启。
};

rec.onend = () => {
if (stopped) return;
restartTimer = setTimeout(() => {
if (stopped) return;
try { rec.start();} catch { /* 已在运行则忽略 */}
}, 250);
};

try {
rec.start();
} catch {
opts.onError("other", "语音识别启动失败，已降级回定速滚动");
return null;
}

return {
stop() {
stopped = true;
if (restartTimer) clearTimeout(restartTimer);
try { rec.stop();} catch { /* ignore */}
},
};
}
