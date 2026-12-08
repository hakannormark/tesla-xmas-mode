import { i18n } from './i18n';
import { TelemetryFrame } from './telemetry';

interface FrostStreak {
  angle: number;
  z: number;
  len: number;
  gold: boolean;
}

export class BoringTunnelRenderer {
  private streaks: FrostStreak[] = [];
  private scrollPhase = 0;
  private cachedW = 0;
  private cachedH = 0;
  private cachedBgGrad: CanvasGradient | null = null;
  private cachedFloorGrad: CanvasGradient | null = null;
  private bannerCanvas: HTMLCanvasElement | null = null;
  private bannerW = 0;
  private bannerH = 0;
  private bannerKey = '';

  constructor() {
    for (let i = 0; i < 65; i++) {
      this.streaks.push({
        angle: Math.random() * Math.PI * 2,
        z: Math.random(),
        len: 0.04 + Math.random() * 0.09,
        gold: Math.random() > 0.72,
      });
    }
  }

  render(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    dt: number,
    telemetry: TelemetryFrame
  ): void {
    const blend = telemetry.tunnelBlend;
    if (blend <= 0.01) return;

    const effectiveSpeed = telemetry.speedKmh > 3 ? telemetry.speedKmh : 68;
    const speedFactor = 0.55 + (effectiveSpeed / 80) * 1.45;
    this.scrollPhase = (this.scrollPhase + dt * speedFactor * 1.35) % 1;

    ctx.save();
    ctx.globalAlpha = Math.min(1, blend);

    // 1. Deep tunnel backdrop
    const cx = width * 0.5 + telemetry.turnRate * width * 0.08;
    const cy = height * 0.46;

    if (!this.cachedBgGrad || !this.cachedFloorGrad || this.cachedW !== width || this.cachedH !== height) {
      this.cachedW = width;
      this.cachedH = height;
      const baseCx = width * 0.5;
      const bgGrad = ctx.createRadialGradient(baseCx, cy, 12, baseCx, cy, Math.max(width, height) * 0.78);
      bgGrad.addColorStop(0, '#fff4dc');
      bgGrad.addColorStop(0.08, '#ffb868');
      bgGrad.addColorStop(0.24, '#5a1324');
      bgGrad.addColorStop(0.65, '#190612');
      bgGrad.addColorStop(1, '#090208');
      this.cachedBgGrad = bgGrad;

      const floorGrad = ctx.createLinearGradient(0, cy + 20, 0, height);
      floorGrad.addColorStop(0, 'rgba(255, 210, 140, 0.2)');
      floorGrad.addColorStop(0.35, 'rgba(130, 30, 48, 0.35)');
      floorGrad.addColorStop(1, 'rgba(12, 5, 16, 0.88)');
      this.cachedFloorGrad = floorGrad;
    }

    const dx = cx - width * 0.5;
    ctx.save();
    ctx.translate(dx, 0);
    ctx.fillStyle = this.cachedBgGrad;
    ctx.fillRect(-dx, 0, width, height);
    ctx.restore();

    // 2. Rushing Candy-Cane Perspective Rings
    const ringCount = 22;
    const maxRadius = Math.hypot(width, height) * 0.78;
    const minRadius = 18;
    const baseScroll = this.scrollPhase / ringCount;
    const phaseStep = Math.floor(this.scrollPhase * ringCount);

    for (let i = ringCount - 1; i >= 0; i--) {
      const z = ((i / ringCount) + baseScroll) % 1;
      const zNear = Math.pow(z, 2.35);
      const r = minRadius + zNear * maxRadius;
      const offsetX = dx * (1 - zNear) + telemetry.turnRate * 45 * (1 - zNear);
      const rx = width * 0.5 + offsetX;
      const ry = cy + (1 - zNear) * -10;

      const ringIndex = (i + phaseStep) % 3;
      let strokeColor = '#e6223a'; // Coca-Cola Crimson
      if (ringIndex === 1) strokeColor = '#f7f1e8'; // Peppermint Snow
      if (ringIndex === 2) strokeColor = '#ffcf70'; // Warm Gold

      const lineWidth = 2 + zNear * 24;

      ctx.beginPath();
      ctx.ellipse(rx, ry, r * 1.18, r * 0.88, 0, 0, Math.PI * 2);
      ctx.strokeStyle = strokeColor;
      ctx.globalAlpha = blend * (0.18 + zNear * 0.78);
      ctx.lineWidth = lineWidth;
      ctx.stroke();

      // Inner LED string accents along top arch
      if (zNear > 0.14 && i % 2 === 0) {
        ctx.beginPath();
        ctx.ellipse(rx, ry, r * 1.13, r * 0.84, 0, Math.PI * 1.1, Math.PI * 1.9);
        ctx.strokeStyle = 'rgba(255, 224, 150, 0.65)';
        ctx.lineWidth = 1.5 + zNear * 4;
        ctx.setLineDash([4 + zNear * 12, 10 + zNear * 24]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // 3. Reflective Snowy Tunnel Road Floor
    ctx.globalAlpha = Math.min(1, blend);
    ctx.fillStyle = this.cachedFloorGrad;
    ctx.beginPath();
    ctx.moveTo(cx - 28, cy + 16);
    ctx.lineTo(cx + 28, cy + 16);
    ctx.lineTo(width * 0.96, height);
    ctx.lineTo(width * 0.04, height);
    ctx.closePath();
    ctx.fill();

    // Glowing center guide lights on tunnel floor
    for (let i = 0; i < 12; i++) {
      const z = ((i / 12) + this.scrollPhase) % 1;
      const p = Math.pow(z, 2.2);
      const y = cy + 20 + p * (height - cy - 20);
      const x = cx + telemetry.turnRate * (1 - p) * 26;
      const rad = 2 + p * 8;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 216, 132, 0.85)' : 'rgba(255, 86, 104, 0.85)';
      ctx.beginPath();
      ctx.ellipse(x, y, rad * 1.8, rad * 0.7, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4. Sparkling speed frost streaks
    const baseAlpha = Math.min(1, blend);
    for (let i = 0; i < this.streaks.length; i++) {
      const s = this.streaks[i];
      s.z += dt * speedFactor * 0.85;
      if (s.z >= 1) s.z -= 1;
      const p1 = Math.pow(s.z, 2.0);
      const p2 = Math.pow(Math.min(1, s.z + s.len), 2.0);
      const r1 = 22 + p1 * maxRadius * 0.95;
      const r2 = 22 + p2 * maxRadius * 0.95;
      const cos = Math.cos(s.angle);
      const sin = Math.sin(s.angle);

      ctx.strokeStyle = s.gold ? 'rgb(255, 224, 145)' : 'rgb(235, 246, 255)';
      ctx.globalAlpha = baseAlpha * (s.gold ? 0.25 + p1 * 0.6 : 0.22 + p1 * 0.55);
      ctx.lineWidth = 1 + p1 * 2.5;
      ctx.beginPath();
      ctx.moveTo(cx + cos * r1 * 1.15, cy + sin * r1 * 0.85);
      ctx.lineTo(cx + cos * r2 * 1.15, cy + sin * r2 * 0.85);
      ctx.stroke();
    }

    // 5. Arch Portal Banner Sign (cached offscreen to avoid per-frame shadowBlur)
    ctx.globalAlpha = baseAlpha;
    const bannerText = i18n.t().tunnelBanner;
    const fontPx = Math.max(11, Math.round(width * 0.011));
    const bKey = `${bannerText}|${fontPx}`;
    if (!this.bannerCanvas || this.bannerKey !== bKey) {
      this.bannerKey = bKey;
      const bc = this.bannerCanvas ?? document.createElement('canvas');
      const bctx = bc.getContext('2d')!;
      const font = `600 ${fontPx}px "Cinzel", Georgia, serif`;
      bctx.font = font;
      const metrics = bctx.measureText(bannerText);
      const pad = 28;
      this.bannerW = Math.max(64, Math.ceil(metrics.width + pad * 2));
      this.bannerH = Math.max(36, Math.ceil(fontPx * 2.4 + pad));
      bc.width = this.bannerW;
      bc.height = this.bannerH;
      bctx.font = font;
      bctx.textAlign = 'center';
      bctx.textBaseline = 'middle';
      bctx.fillStyle = 'rgba(255, 232, 182, 0.92)';
      bctx.shadowColor = 'rgba(255, 170, 70, 0.9)';
      bctx.shadowBlur = 14;
      bctx.fillText(bannerText, this.bannerW * 0.5, this.bannerH * 0.5);
      this.bannerCanvas = bc;
    }
    const bannerY = Math.max(76, height * 0.14);
    ctx.drawImage(
      this.bannerCanvas,
      Math.round(width * 0.5 - this.bannerW * 0.5),
      Math.round(bannerY - this.bannerH * 0.5)
    );

    ctx.restore();
  }
}
