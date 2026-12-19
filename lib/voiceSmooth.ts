// 语音跟随平滑层：预测推进 + 临界阻尼弹簧。
//
// 识别结果是离散、延迟到达的（interim 也常 300–800ms 一跳）。直接把
// 滚动目标钉在最近一次定位上，画面就是「窜一下、停一下」的卡顿感。
// 这里做两件事掩盖延迟：
// 1) 预测：两次识别之间按最近语速（字/秒，EMA 估计）继续匀速推进；
//    长时间无新识别（停顿）时预测速度指数衰减并封顶提前量，不冲过头。
// 2) 弹簧：像素偏移用临界阻尼弹簧追赶目标（带目标速度前馈），
//    目标跳变被摊成平滑加减速，绝不瞬移。

export interface VoiceTrackerOpts {
  /** 初始语速估计 字/秒（中文口播约 3–5） */
  initialRate?: number;
  /** 无新识别后全速预测的宽限期 ms（覆盖正常识别间隔） */
  graceMs?: number;
  /** 宽限期后预测速度衰减时间常数 ms */
  decayTauMs?: number;
  /** 预测最多领先最近定位多少字（防停顿时冲过头） */
  maxLeadChars?: number;
  /** 预读提前量 = 语速 × 此秒数，让焦点带落在当前句稍后 */
  lookaheadSec?: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export class VoiceTracker {
  private matched = 0;          // 最近一次识别定位（归一化字数）
  private matchedAt = 0;        // 该定位到达时刻 ms
  private rate: number;         // 语速估计 字/秒
  private hasMatch = false;
  private readonly graceMs: number;
  private readonly decayTauMs: number;
  private readonly maxLead: number;
  private readonly lookaheadSec: number;

  constructor(opts: VoiceTrackerOpts = {}) {
    this.rate = opts.initialRate ?? 3.6;
    this.graceMs = opts.graceMs ?? 900;
    this.decayTauMs = opts.decayTauMs ?? 800;
    this.maxLead = opts.maxLeadChars ?? 26;
    this.lookaheadSec = opts.lookaheadSec ?? 0.6;
  }

  /** 新的识别定位到达。跳行/重读（大跳变）重置语速估计，不污染 EMA。 */
  feed(endPos: number, nowMs: number): void {
    if (this.hasMatch) {
      const dt = (nowMs - this.matchedAt) / 1000;
      const delta = endPos - this.matched;
      if (dt >= 0.15 && dt <= 4 && delta >= 0 && delta <= 48) {
        const inst = clamp(delta / dt, 0, 11);
        // 停顿后恢复时 delta 小、dt 大会把语速拖低；只在真推进时学。
        if (delta >= 2) this.rate = this.rate * 0.62 + inst * 0.38;
      } else if (delta < -12 || delta > 48) {
        this.rate = 3.6; // 跳行/重读：回到默认语速重新学
      }
    }
    this.matched = endPos;
    this.matchedAt = nowMs;
    this.hasMatch = true;
  }

  /** 当前预测阅读位置（字）：定位 + 预测推进 + 预读提前量。 */
  predict(nowMs: number): number {
    if (!this.hasMatch) return 0;
    const elapsed = Math.max(0, nowMs - this.matchedAt);
    // 有效推进时长：宽限期内全速，之后速度指数衰减，
    // 积分 = grace + tau*(1-exp(-(t-grace)/tau))，天然封顶。
    let effMs: number;
    if (elapsed <= this.graceMs) effMs = elapsed;
    else effMs = this.graceMs + this.decayTauMs * (1 - Math.exp(-(elapsed - this.graceMs) / this.decayTauMs));
    const lead = Math.min(this.maxLead, (this.rate * effMs) / 1000);
    const lookahead = clamp(this.rate * this.lookaheadSec, 2, 10);
    return this.matched + lead + lookahead;
  }

  /** 预测位置的瞬时速度 字/秒（给弹簧做速度前馈）。 */
  predictVelocity(nowMs: number): number {
    if (!this.hasMatch) return 0;
    const elapsed = Math.max(0, nowMs - this.matchedAt);
    const leadSoFar = Math.min(this.maxLead, (this.rate * Math.min(elapsed, this.graceMs)) / 1000);
    if (leadSoFar >= this.maxLead) return 0;
    if (elapsed <= this.graceMs) return this.rate;
    return this.rate * Math.exp(-(elapsed - this.graceMs) / this.decayTauMs);
  }

  get rateCharsPerSec(): number { return this.rate; }
  get matchedChars(): number { return this.matched; }
}

/** 临界阻尼弹簧（zeta=1）：追赶移动目标不振荡、不瞬移。 */
export class SmoothChase {
  x: number;
  private v = 0;
  private readonly omega: number; // 角频率 rad/s，越大追得越紧

  private readonly maxVel: number; // px/s 上限：跳行大回滚也不窜屏

  constructor(startX: number, omega = 6, maxVel = 1000) {
    this.x = startX;
    this.omega = omega;
    this.maxVel = maxVel;
  }

  /** 推进一步。targetVel 为目标自身速度（前馈，消除匀速追赶的稳态滞后）。 */
  step(dtSec: number, target: number, targetVel = 0): number {
    const dt = clamp(dtSec, 0, 0.05); // 切后台回来不窜
    if (dt === 0) return this.x;
    // 半隐式积分；omega*dt 远小于 1 时稳定（6*0.05=0.3）。
    const a = this.omega * this.omega * (target - this.x)
      + 2 * this.omega * (targetVel - this.v);
    this.v = clamp(this.v + a * dt, -this.maxVel, this.maxVel);
    this.x += this.v * dt;
    return this.x;
  }

  snap(x: number): void { this.x = x; this.v = 0; }
  get velocity(): number { return this.v; }
}
