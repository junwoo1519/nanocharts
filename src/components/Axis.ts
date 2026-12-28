import { AxisOptions, AxisTitleOptions, DataItem, Padding } from '../types';
import { LinearScale } from '../scale/LinearScale';
import { BandScale } from '../scale/BandScale';
import { resolveColor } from '../utils/tokens';

/**
 * 눈금 개수(`tickCount`) 옵션을 안전한 정수 범위(`2 ~ 20`)로 정규화합니다.
 */
export function normalizeAxisTickCount(tickCount?: number, defaultCount: number = 5): number {
  if (typeof tickCount !== 'number' || !Number.isFinite(tickCount) || tickCount <= 0) {
    return defaultCount;
  }
  return Math.max(2, Math.min(20, Math.round(tickCount)));
}

/**
 * 문자열 또는 객체 형태의 축 타이틀/단위(`AxisOptions.title`)를 정규화합니다.
 */
export function normalizeAxisTitle(
  title: string | AxisTitleOptions | undefined
): AxisTitleOptions | null {
  if (!title) return null;
  if (typeof title === 'string') {
    const trimmed = title.trim();
    return trimmed ? { text: trimmed } : null;
  }
  const trimmed = (title.text || '').trim();
  if (!trimmed) return null;
  return { ...title, text: trimmed };
}

/**
 * 데이터 자동 범위(`[autoMin, autoMax]`)와 사용자 지정 `yAxis` 옵션(`min`, `max`, `tickCount`)을
 * 조합하여 `LinearScale`의 최종 Y축 도메인을 설정합니다.
 */
export function applyYAxisDomain(
  yScale: LinearScale,
  autoMin: number,
  autoMax: number,
  yAxis?: AxisOptions
): void {
  const tickCount = normalizeAxisTickCount(yAxis?.tickCount, 5);
  const hasFixedMin = typeof yAxis?.min === 'number' && Number.isFinite(yAxis.min);
  const hasFixedMax = typeof yAxis?.max === 'number' && Number.isFinite(yAxis.max);

  if (hasFixedMin && hasFixedMax) {
    let lo = yAxis!.min as number;
    let hi = yAxis!.max as number;
    if (lo > hi) {
      const tmp = lo;
      lo = hi;
      hi = tmp;
    }
    if (lo === hi) {
      hi = lo + (Math.abs(lo) * 0.1 || 10);
    }
    yScale.domain([lo, hi]);
    return;
  }

  if (hasFixedMin) {
    const fixedMin = yAxis!.min as number;
    const rawUpper = autoMax > 0 ? autoMax * 1.1 : 0;
    const upperSeed = rawUpper > fixedMin ? rawUpper : fixedMin + (Math.abs(fixedMin) * 0.1 || 10);
    yScale.domain([fixedMin, upperSeed]).nice(tickCount);
    const [, niceUpper] = yScale.domain();
    yScale.domain([fixedMin, niceUpper > fixedMin ? niceUpper : upperSeed]);
    return;
  }

  if (hasFixedMax) {
    const fixedMax = yAxis!.max as number;
    const rawLower = autoMin < 0 ? autoMin * 1.1 : 0;
    const lowerSeed = rawLower < fixedMax ? rawLower : fixedMax - (Math.abs(fixedMax) * 0.1 || 10);
    yScale.domain([lowerSeed, fixedMax]).nice(tickCount);
    const [niceLower] = yScale.domain();
    yScale.domain([niceLower < fixedMax ? niceLower : lowerSeed, fixedMax]);
    return;
  }

  const yMin = autoMin < 0 ? autoMin * 1.1 : 0;
  const yMax = autoMax > 0 ? autoMax * 1.1 : 0;
  yScale.domain([yMin, yMax]).nice(tickCount);
}

/**
 * 캔버스에서 지정된 최대 픽셀 너비(`maxWidth`)를 초과하는 텍스트를 말줄임(`…`) 처리합니다.
 */
function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (maxWidth <= 0 || !text) return '';
  if (ctx.measureText(text).width <= maxWidth) return text;
  const ellipsis = '…';
  const ellipsisWidth = ctx.measureText(ellipsis).width;
  if (ellipsisWidth >= maxWidth) return ellipsis;

  let low = 0;
  let high = text.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    const slice = text.slice(0, mid);
    if (ctx.measureText(slice).width + ellipsisWidth <= maxWidth) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }
  return low > 0 ? text.slice(0, low) + ellipsis : ellipsis;
}

/**
 * CSS 폰트 문자열에서 폰트 크기(px)를 추출합니다.
 */
function extractFontSizePx(fontStr: string): number {
  const m = fontStr.match(/(\d+(?:\.\d+)?)px/i);
  return m ? parseFloat(m[1]) : 11;
}

export class Axis {
  static renderYAxis(
    ctx: CanvasRenderingContext2D,
    options: AxisOptions | undefined,
    yScale: LinearScale,
    padding: Padding
  ): void {
    if (options?.visible === false) return;

    const tickCount = normalizeAxisTickCount(options?.tickCount, 5);
    const ticks = yScale.ticks(tickCount);
    const font = options?.font || '11px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    const labelColor = resolveColor(options?.labelColor || '#94A3B8');
    const labelOffset = options?.labelOffset ?? 8;
    const x = padding.left - labelOffset;
    const maxLabelWidth = Math.max(12, padding.left - labelOffset - 2);

    ctx.save();
    ctx.font = font;
    ctx.fillStyle = labelColor;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';

    for (const tick of ticks) {
      const y = yScale.scale(tick);
      const rawText = options?.formatter ? options.formatter(tick) : tick.toLocaleString();
      const text = truncateText(ctx, rawText, maxLabelWidth);
      ctx.fillText(text, x, y);
    }

    // Y축 베이스라인 (옵션)
    if (options?.lineWidth && options.lineWidth > 0) {
      ctx.strokeStyle = resolveColor(options.color || '#CBD5E1');
      ctx.lineWidth = options.lineWidth;
      const [r0, r1] = yScale.range();
      ctx.beginPath();
      ctx.moveTo(padding.left, r0);
      ctx.lineTo(padding.left, r1);
      ctx.stroke();
    }

    // Y축 단위/타이틀 (플롯 최상단 좌측에 수평 배치)
    const titleOpt = normalizeAxisTitle(options?.title);
    if (titleOpt) {
      const [r0, r1] = yScale.range();
      const plotTop = Math.min(r0, r1);
      const titleFont = titleOpt.font || font;
      const titleColor = resolveColor(titleOpt.color || options?.labelColor || '#94A3B8');
      const titleOffset = titleOpt.offset ?? 10;
      const titleY = Math.max(12, plotTop - titleOffset);
      ctx.font = titleFont;
      ctx.fillStyle = titleColor;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText(titleOpt.text, Math.max(6, padding.left - labelOffset), titleY);
    }

    ctx.restore();
  }

  /**
   * 듀얼 Y축 차트 전용: 플롯 우측 경계에 보조 Y축 눈금, 기준선 및 단위/타이틀을 렌더링합니다.
   */
  static renderRightYAxis(
    ctx: CanvasRenderingContext2D,
    options: AxisOptions | undefined,
    rightYScale: LinearScale,
    chartWidth: number,
    padding: Padding
  ): void {
    if (options?.visible === false) return;

    const tickCount = normalizeAxisTickCount(options?.tickCount, 5);
    const ticks = rightYScale.ticks(tickCount);
    const font =
      options?.font || '11px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    const labelColor = resolveColor(options?.labelColor || '#94A3B8');
    const labelOffset = options?.labelOffset ?? 8;
    const axisX = chartWidth - padding.right;
    const x = axisX + labelOffset;
    const maxLabelWidth = Math.max(12, padding.right - labelOffset - 2);

    ctx.save();
    ctx.font = font;
    ctx.fillStyle = labelColor;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    for (const tick of ticks) {
      const y = rightYScale.scale(tick);
      const rawText = options?.formatter ? options.formatter(tick) : tick.toLocaleString();
      const text = truncateText(ctx, rawText, maxLabelWidth);
      ctx.fillText(text, x, y);
    }

    if (options?.lineWidth && options.lineWidth > 0) {
      ctx.strokeStyle = resolveColor(options.color || '#CBD5E1');
      ctx.lineWidth = options.lineWidth;
      const [r0, r1] = rightYScale.range();
      ctx.beginPath();
      ctx.moveTo(axisX, r0);
      ctx.lineTo(axisX, r1);
      ctx.stroke();
    }

    const titleOpt = normalizeAxisTitle(options?.title);
    if (titleOpt) {
      const [r0, r1] = rightYScale.range();
      const plotTop = Math.min(r0, r1);
      const titleFont = titleOpt.font || font;
      const titleColor = resolveColor(titleOpt.color || options?.labelColor || '#94A3B8');
      const titleOffset = titleOpt.offset ?? 10;
      const titleY = Math.max(12, plotTop - titleOffset);
      ctx.font = titleFont;
      ctx.fillStyle = titleColor;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillText(titleOpt.text, Math.min(chartWidth - 6, axisX + labelOffset + maxLabelWidth), titleY);
    }

    ctx.restore();
  }

  static renderXAxis(
    ctx: CanvasRenderingContext2D,
    options: AxisOptions | undefined,
    xScale: BandScale,
    data: DataItem[],
    chartHeight: number,
    padding: Padding
  ): void {
    if (options?.visible === false) return;

    const [start, end] = xScale.getViewport();
    const count = end - start + 1;
    if (count <= 0 || data.length === 0) return;

    const font = options?.font || '11px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    const labelColor = resolveColor(options?.labelColor || '#64748B');
    const labelOffset = options?.labelOffset ?? 10;
    const y = chartHeight - padding.bottom + labelOffset;

    ctx.save();
    ctx.font = font;
    ctx.fillStyle = labelColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';

    // 라벨 겹침 방지: 뷰포트 내 최대 24개 항목을 샘플링하여 최대 텍스트 너비 계산
    const bandwidth = xScale.bandwidth();
    const step = xScale.step();
    const [rangeX0, rangeX1] = xScale.range();
    const plotWidth = Math.max(1, rangeX1 - rangeX0);

    let maxTextWidth = 0;
    const sampleStep = Math.max(1, Math.floor(count / 24));
    for (let i = start; i <= end; i += sampleStep) {
      const rawLabel = data[i]?.label ?? '';
      const formatted = options?.formatter ? options.formatter(rawLabel) : rawLabel;
      const w = ctx.measureText(formatted).width;
      if (w > maxTextWidth) maxTextWidth = w;
    }

    // 단일 라벨이 플롯 전체 폭을 넘지 않도록 상한 적용
    const cappedSampleWidth = Math.min(maxTextWidth, Math.max(48, plotWidth * 0.45));
    const minSpacing = cappedSampleWidth + 12;
    let labelInterval = Math.max(1, Math.ceil(minSpacing / (step || 1)));
    if (typeof options?.tickCount === 'number' && Number.isFinite(options.tickCount) && options.tickCount > 0) {
      const desiredCount = Math.max(1, Math.round(options.tickCount));
      labelInterval = Math.max(labelInterval, Math.ceil(count / desiredCount));
    }
    const maxSlotLabelWidth = Math.max(20, Math.min(plotWidth, (step || plotWidth) * labelInterval - 8));

    for (let i = start; i <= end; i += labelInterval) {
      const item = data[i];
      if (!item) continue;

      const barX = xScale.scale(i);
      const centerX = barX + bandwidth / 2;
      const rawText = options?.formatter ? options.formatter(item.label ?? '') : (item.label ?? '');
      const text = truncateText(ctx, rawText, maxSlotLabelWidth);

      ctx.fillText(text, centerX, y);
    }

    // X축 기준선
    const axisColor = resolveColor(options?.color || '#E2E8F0');
    const axisWidth = options?.lineWidth ?? 1;
    if (axisWidth > 0) {
      ctx.strokeStyle = axisColor;
      ctx.lineWidth = axisWidth;
      const baselineY = chartHeight - padding.bottom;
      ctx.beginPath();
      ctx.moveTo(rangeX0, baselineY);
      ctx.lineTo(rangeX1, baselineY);
      ctx.stroke();
    }

    // X축 단위/타이틀 (X축 라벨 하단 중앙 배치)
    const titleOpt = normalizeAxisTitle(options?.title);
    if (titleOpt) {
      const tickFontSize = extractFontSizePx(font);
      const titleFont = titleOpt.font || font;
      const titleFontSize = extractFontSizePx(titleFont);
      const titleColor = resolveColor(titleOpt.color || options?.labelColor || '#64748B');
      const titleOffset = titleOpt.offset ?? 6;
      const desiredBottomY = y + tickFontSize + titleOffset + titleFontSize;
      const titleY = Math.min(chartHeight - 4, desiredBottomY);
      ctx.font = titleFont;
      ctx.fillStyle = titleColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(titleOpt.text, (rangeX0 + rangeX1) / 2, titleY);
    }

    ctx.restore();
  }

  /**
   * 가로형 바 차트 전용: 좌측 카테고리(BandScale) Y축을 렌더링합니다.
   */
  static renderCategoryYAxis(
    ctx: CanvasRenderingContext2D,
    options: AxisOptions | undefined,
    categoryScale: BandScale,
    data: DataItem[],
    padding: Padding
  ): void {
    if (options?.visible === false) return;

    const [start, end] = categoryScale.getViewport();
    const count = end - start + 1;
    if (count <= 0 || data.length === 0) return;

    const font = options?.font || '11px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    const labelColor = resolveColor(options?.labelColor || '#64748B');
    const labelOffset = options?.labelOffset ?? 8;
    const x = padding.left - labelOffset;
    const maxLabelWidth = Math.max(16, padding.left - labelOffset - 4);
    const bandwidth = categoryScale.bandwidth();
    const step = categoryScale.step();
    const fontSize = extractFontSizePx(font);

    let labelInterval = Math.max(1, Math.ceil((fontSize + 4) / (step || 1)));
    if (typeof options?.tickCount === 'number' && Number.isFinite(options.tickCount) && options.tickCount > 0) {
      const desiredCount = Math.max(1, Math.round(options.tickCount));
      labelInterval = Math.max(labelInterval, Math.ceil(count / desiredCount));
    }

    ctx.save();
    ctx.font = font;
    ctx.fillStyle = labelColor;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';

    for (let i = start; i <= end; i += labelInterval) {
      const item = data[i];
      if (!item) continue;
      const centerY = categoryScale.scale(i) + bandwidth / 2;
      const rawText = options?.formatter ? options.formatter(item.label ?? '') : (item.label ?? '');
      const text = truncateText(ctx, rawText, maxLabelWidth);
      ctx.fillText(text, x, centerY);
    }

    // 좌측 카테고리 축 기준선
    const axisColor = resolveColor(options?.color || '#E2E8F0');
    const axisWidth = options?.lineWidth ?? 1;
    if (axisWidth > 0) {
      const [r0, r1] = categoryScale.range();
      ctx.strokeStyle = axisColor;
      ctx.lineWidth = axisWidth;
      ctx.beginPath();
      ctx.moveTo(padding.left, r0);
      ctx.lineTo(padding.left, r1);
      ctx.stroke();
    }

    // 카테고리 축 타이틀 (상단 좌측)
    const titleOpt = normalizeAxisTitle(options?.title);
    if (titleOpt) {
      const [r0, r1] = categoryScale.range();
      const plotTop = Math.min(r0, r1);
      const titleFont = titleOpt.font || font;
      const titleColor = resolveColor(titleOpt.color || options?.labelColor || '#64748B');
      const titleOffset = titleOpt.offset ?? 10;
      const titleY = Math.max(12, plotTop - titleOffset);
      ctx.font = titleFont;
      ctx.fillStyle = titleColor;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText(titleOpt.text, Math.max(6, padding.left - labelOffset), titleY);
    }

    ctx.restore();
  }

  /**
   * 가로형 바 차트 전용: 하단 수치(LinearScale) X축을 렌더링합니다.
   */
  static renderValueXAxis(
    ctx: CanvasRenderingContext2D,
    options: AxisOptions | undefined,
    valueScale: LinearScale,
    chartHeight: number,
    padding: Padding
  ): void {
    if (options?.visible === false) return;

    const tickCount = normalizeAxisTickCount(options?.tickCount, 5);
    const ticks = valueScale.ticks(tickCount);
    const font = options?.font || '11px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    const labelColor = resolveColor(options?.labelColor || '#94A3B8');
    const labelOffset = options?.labelOffset ?? 10;
    const y = chartHeight - padding.bottom + labelOffset;
    const [rangeX0, rangeX1] = valueScale.range();

    ctx.save();
    ctx.font = font;
    ctx.fillStyle = labelColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';

    let lastRightEdge = -Infinity;
    for (const tick of ticks) {
      const x = valueScale.scale(tick);
      const text = options?.formatter ? options.formatter(tick) : tick.toLocaleString();
      const textW = ctx.measureText(text).width;
      const leftEdge = x - textW / 2;
      if (leftEdge < lastRightEdge + 6) continue;
      ctx.fillText(text, x, y);
      lastRightEdge = x + textW / 2;
    }

    // 하단 수치 축 기준선 (옵션)
    if (options?.lineWidth && options.lineWidth > 0) {
      ctx.strokeStyle = resolveColor(options.color || '#CBD5E1');
      ctx.lineWidth = options.lineWidth;
      const baselineY = chartHeight - padding.bottom;
      ctx.beginPath();
      ctx.moveTo(rangeX0, baselineY);
      ctx.lineTo(rangeX1, baselineY);
      ctx.stroke();
    }

    // 수치 축 단위/타이틀 (하단 중앙)
    const titleOpt = normalizeAxisTitle(options?.title);
    if (titleOpt) {
      const tickFontSize = extractFontSizePx(font);
      const titleFont = titleOpt.font || font;
      const titleFontSize = extractFontSizePx(titleFont);
      const titleColor = resolveColor(titleOpt.color || options?.labelColor || '#94A3B8');
      const titleOffset = titleOpt.offset ?? 6;
      const desiredBottomY = y + tickFontSize + titleOffset + titleFontSize;
      const titleY = Math.min(chartHeight - 4, desiredBottomY);
      ctx.font = titleFont;
      ctx.fillStyle = titleColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(titleOpt.text, (rangeX0 + rangeX1) / 2, titleY);
    }

    ctx.restore();
  }
}
