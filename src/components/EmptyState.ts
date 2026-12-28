import type { EmptyStateOptions, Padding } from '../types';
import { drawRoundedRect } from '../utils/canvas';
import { resolveColor } from '../utils/tokens';

export type EmptyStateChartKind = 'cartesian' | 'circular' | 'funnel' | 'radar';

export interface NormalizedEmptyStateOptions {
  enabled: boolean;
  text: string;
  subtext: string;
  color: string;
  subtextColor: string;
  font?: string;
  subtextFont?: string;
  showGrid: boolean;
  guideColor: string;
}

const DEFAULT_EMPTY_TEXT = '표시할 데이터가 없습니다';

/**
 * 사용자 `emptyState` 옵션(`boolean | string | EmptyStateOptions`)을 정규화합니다.
 */
export function normalizeEmptyStateOptions(
  opt?: boolean | string | EmptyStateOptions
): NormalizedEmptyStateOptions {
  if (!opt) {
    return {
      enabled: false,
      text: DEFAULT_EMPTY_TEXT,
      subtext: '',
      color: 'var(--on-surface)',
      subtextColor: 'var(--on-surface-mid)',
      showGrid: true,
      guideColor: 'var(--outline)',
    };
  }
  if (opt === true) {
    return {
      enabled: true,
      text: DEFAULT_EMPTY_TEXT,
      subtext: '',
      color: 'var(--on-surface)',
      subtextColor: 'var(--on-surface-mid)',
      showGrid: true,
      guideColor: 'var(--outline)',
    };
  }
  if (typeof opt === 'string') {
    const trimmed = opt.trim();
    return {
      enabled: true,
      text: trimmed || DEFAULT_EMPTY_TEXT,
      subtext: '',
      color: 'var(--on-surface)',
      subtextColor: 'var(--on-surface-mid)',
      showGrid: true,
      guideColor: 'var(--outline)',
    };
  }
  return {
    enabled: opt.enabled !== false,
    text: (opt.text ?? DEFAULT_EMPTY_TEXT).trim() || DEFAULT_EMPTY_TEXT,
    subtext: (opt.subtext ?? '').trim(),
    color: opt.color || 'var(--on-surface)',
    subtextColor: opt.subtextColor || 'var(--on-surface-mid)',
    font: opt.font,
    subtextFont: opt.subtextFont,
    showGrid: opt.showGrid !== false,
    guideColor: opt.guideColor || 'var(--outline)',
  };
}

export class EmptyState {
  /**
   * 활성 데이터가 비어 있을 때 플롯 영역 중앙에 은은한 가이드(옵션)와 안내 문구를 Canvas 2D로 렌더링합니다.
   */
  static render(
    ctx: CanvasRenderingContext2D,
    options: boolean | string | EmptyStateOptions | undefined,
    width: number,
    height: number,
    padding: Padding,
    chartKind: EmptyStateChartKind = 'cartesian',
    defaultFont?: string,
    defaultSubFont?: string
  ): void {
    const norm = normalizeEmptyStateOptions(options);
    if (!norm.enabled || width <= 0 || height <= 0) return;

    const plotLeft = padding.left;
    const plotRight = Math.max(plotLeft + 20, width - padding.right);
    const plotTop = padding.top;
    const plotBottom = Math.max(plotTop + 20, height - padding.bottom);
    const plotW = plotRight - plotLeft;
    const plotH = plotBottom - plotTop;
    const centerX = plotLeft + plotW / 2;
    const centerY = plotTop + plotH / 2;

    // 1. 선택적 은은한 가이드 배경 (격자 / 원형 링 / 퍼널 단계)
    if (norm.showGrid && plotW >= 40 && plotH >= 40) {
      const guideColor = resolveColor(norm.guideColor);
      ctx.save();
      ctx.strokeStyle = guideColor;
      ctx.lineWidth = 1;

      if (chartKind === 'cartesian') {
        ctx.globalAlpha = 0.55;
        ctx.setLineDash([4, 4]);
        const lineCount = 4;
        for (let i = 0; i < lineCount; i++) {
          const ratio = i / lineCount;
          const y = Math.round(plotTop + plotH * ratio) + 0.5;
          ctx.beginPath();
          ctx.moveTo(plotLeft, y);
          ctx.lineTo(plotRight, y);
          ctx.stroke();
        }
        ctx.setLineDash([]);
        ctx.globalAlpha = 0.75;
        const baseY = Math.round(plotBottom) + 0.5;
        ctx.beginPath();
        ctx.moveTo(plotLeft, baseY);
        ctx.lineTo(plotRight, baseY);
        ctx.stroke();
      } else if (chartKind === 'circular') {
        const radius = Math.max(24, Math.min(plotW, plotH) * 0.36);
        ctx.globalAlpha = 0.5;
        ctx.setLineDash([5, 5]);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
        ctx.stroke();
      } else if (chartKind === 'funnel') {
        ctx.globalAlpha = 0.45;
        ctx.setLineDash([4, 4]);
        const ratios = [0.76, 0.54, 0.34];
        const barH = Math.min(26, Math.max(14, (plotH - 24) / 4));
        const gap = 8;
        const totalH = ratios.length * barH + (ratios.length - 1) * gap;
        const startY = centerY - totalH / 2;
        for (let i = 0; i < ratios.length; i++) {
          const bw = plotW * ratios[i];
          const bx = centerX - bw / 2;
          const by = startY + i * (barH + gap);
          drawRoundedRect(ctx, bx, by, bw, barH, 6);
          ctx.stroke();
        }
      } else if (chartKind === 'radar') {
        const radius = Math.max(24, Math.min(plotW, plotH) * 0.36);
        const sides = 6;
        ctx.globalAlpha = 0.45;
        ctx.setLineDash([4, 4]);
        for (let lv = 1; lv <= 3; lv++) {
          const r = (radius * lv) / 3;
          ctx.beginPath();
          for (let i = 0; i < sides; i++) {
            const angle = -Math.PI / 2 + (i * Math.PI * 2) / sides;
            const px = centerX + Math.cos(angle) * r;
            const py = centerY + Math.sin(angle) * r;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.stroke();
        }
        ctx.setLineDash([]);
        ctx.globalAlpha = 0.32;
        for (let i = 0; i < sides; i++) {
          const angle = -Math.PI / 2 + (i * Math.PI * 2) / sides;
          ctx.beginPath();
          ctx.moveTo(centerX, centerY);
          ctx.lineTo(centerX + Math.cos(angle) * radius, centerY + Math.sin(angle) * radius);
          ctx.stroke();
        }
      }

      ctx.restore();
    }

    // 2. 중앙 메인/보조 안내 문구
    const mainFont =
      norm.font || defaultFont || '600 13px Pretendard, Inter, -apple-system, BlinkMacSystemFont, sans-serif';
    const subFont =
      norm.subtextFont ||
      defaultSubFont ||
      '400 11px Pretendard, Inter, -apple-system, BlinkMacSystemFont, sans-serif';
    const hasSub = Boolean(norm.subtext);

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = mainFont;
    ctx.fillStyle = resolveColor(norm.color);
    ctx.fillText(norm.text, centerX, hasSub ? centerY - 9 : centerY);

    if (hasSub) {
      ctx.font = subFont;
      ctx.fillStyle = resolveColor(norm.subtextColor);
      ctx.fillText(norm.subtext, centerX, centerY + 11);
    }
    ctx.restore();
  }
}
