import type {
  AnnotationLabelAlign,
  AnnotationLabelOptions,
  AnnotationLayer,
  AnnotationOptions,
  AnnotationStrokeStyle,
  DataItem,
  Padding,
  ReferenceBandAnnotation,
  ReferenceLineAnnotation,
} from '../types';
import { LinearScale } from '../scale/LinearScale';
import { BandScale } from '../scale/BandScale';
import { drawRoundedRect } from '../utils/canvas';
import { resolveColor } from '../utils/tokens';

/**
 * 어노테이션 선 스타일 프리셋과 커스텀 점선 배열로부터 실제 점선 패턴(`number[]`)을 계산합니다.
 */
export function resolveAnnotationDash(
  style?: AnnotationStrokeStyle,
  lineDash?: number[],
  defaultStyle: AnnotationStrokeStyle = 'dashed'
): number[] {
  if (lineDash !== undefined) {
    return lineDash;
  }
  const effectiveStyle = style ?? defaultStyle;
  if (effectiveStyle === 'solid') return [];
  if (effectiveStyle === 'dotted') return [2, 3];
  return [5, 4];
}

/**
 * Y축 어노테이션(`includeInDomain !== false`)들의 최소/최대 수치 범위를 수집합니다.
 * 차트 스케일 초기화 시 목표선/정상 구간이 플롯 영역 밖으로 잘리지 않도록 도메인 확장에 사용합니다.
 */
export function collectAnnotationYBounds(
  annotations?: AnnotationOptions
): { hasBounds: boolean; min: number; max: number } {
  let hasBounds = false;
  let min = Infinity;
  let max = -Infinity;

  if (!annotations) {
    return { hasBounds: false, min: 0, max: 0 };
  }

  const pushVal = (v: unknown) => {
    if (typeof v !== 'number' || !Number.isFinite(v)) return;
    hasBounds = true;
    if (v < min) min = v;
    if (v > max) max = v;
  };

  if (annotations.lines) {
    for (const line of annotations.lines) {
      if ((line.axis ?? 'y') !== 'y') continue;
      if (line.includeInDomain === false) continue;
      pushVal(line.value);
    }
  }

  if (annotations.bands) {
    for (const band of annotations.bands) {
      if ((band.axis ?? 'y') !== 'y') continue;
      if (band.includeInDomain === false) continue;
      if (
        typeof band.from === 'number' &&
        Number.isFinite(band.from) &&
        typeof band.to === 'number' &&
        Number.isFinite(band.to)
      ) {
        pushVal(band.from);
        pushVal(band.to);
      }
    }
  }

  return hasBounds ? { hasBounds: true, min, max } : { hasBounds: false, min: 0, max: 0 };
}

/**
 * X축 어노테이션 값(인덱스 숫자 또는 라벨 문자열)을 데이터 인덱스로 해석합니다.
 */
export function resolveXAnnotationIndex(raw: number | string, data: DataItem[]): number | null {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : null;
  }
  if (typeof raw === 'string') {
    const idx = data.findIndex((d) => d.label === raw);
    return idx >= 0 ? idx : null;
  }
  return null;
}

/**
 * X축 데이터 인덱스(정수 또는 소수)를 플롯 상의 X 중심 좌표(px)로 변환합니다.
 */
export function resolveXAnnotationCoord(idx: number, xScale: BandScale): number | null {
  const step = xScale.step();
  const bw = xScale.bandwidth();
  if (!Number.isFinite(step) || step <= 0 || !Number.isFinite(idx)) return null;
  const baseIdx = Math.floor(idx);
  const frac = idx - baseIdx;
  const x = xScale.scale(baseIdx) + bw / 2 + frac * step;
  return Number.isFinite(x) ? x : null;
}

/**
 * X축 밴드 어노테이션의 시작/종료 인덱스를 슬롯 외곽 기준 `[leftX, rightX]` 픽셀 범위로 변환합니다.
 */
export function resolveXAnnotationBandBounds(
  fromIdx: number,
  toIdx: number,
  xScale: BandScale
): [number, number] | null {
  const step = xScale.step();
  const bw = xScale.bandwidth();
  if (!Number.isFinite(step) || step <= 0) return null;

  const startIdx = Math.min(fromIdx, toIdx);
  const endIdx = Math.max(fromIdx, toIdx);
  const halfGap = (step - bw) / 2;

  const startBase = Math.floor(startIdx);
  const startFrac = startIdx - startBase;
  const endBase = Math.floor(endIdx);
  const endFrac = endIdx - endBase;

  const leftX = xScale.scale(startBase) - halfGap + startFrac * step;
  const rightX = xScale.scale(endBase) + bw + halfGap + endFrac * step;

  if (!Number.isFinite(leftX) || !Number.isFinite(rightX)) return null;
  return [leftX, rightX];
}

/**
 * 문자열 또는 객체 형태의 어노테이션 라벨 옵션을 정규화합니다.
 */
export function normalizeAnnotationLabel(
  label: string | AnnotationLabelOptions | undefined
): AnnotationLabelOptions | null {
  if (!label) return null;
  if (typeof label === 'string') {
    const trimmed = label.trim();
    return trimmed ? { text: trimmed } : null;
  }
  const trimmed = (label.text || '').trim();
  if (!trimmed) return null;
  return { ...label, text: trimmed };
}

/**
 * CSS 폰트 문자열에서 폰트 크기(px)를 추출합니다.
 */
function extractFontSizePx(fontStr: string): number {
  const m = fontStr.match(/(\d+(?:\.\d+)?)px/i);
  return m ? parseFloat(m[1]) : 11;
}

/**
 * 캔버스에 어노테이션 라벨(선택적 배지 배경 포함)을 그립니다.
 */
function drawCanvasAnnotationLabel(
  ctx: CanvasRenderingContext2D,
  text: string,
  anchorX: number,
  anchorY: number,
  textAlign: CanvasTextAlign,
  textBaseline: CanvasTextBaseline,
  labelOpt: AnnotationLabelOptions,
  fallbackColor: string,
  defaultFont: string
): void {
  const font = labelOpt.font || defaultFont;
  const textColor = resolveColor(labelOpt.color || fallbackColor);
  const bgColor = labelOpt.backgroundColor ? resolveColor(labelOpt.backgroundColor) : '';
  const fontSize = extractFontSizePx(font);

  ctx.save();
  ctx.font = font;

  if (bgColor && bgColor !== 'transparent' && bgColor !== 'none') {
    const padX = labelOpt.padding?.x ?? 6;
    const padY = labelOpt.padding?.y ?? 2;
    const radius = labelOpt.borderRadius ?? 4;
    const textW = ctx.measureText(text).width;
    const boxW = textW + padX * 2;
    const boxH = fontSize + padY * 2 + 2;

    let boxX = anchorX;
    if (textAlign === 'center') boxX = anchorX - boxW / 2;
    else if (textAlign === 'right' || textAlign === 'end') boxX = anchorX - boxW;

    let boxY = anchorY;
    if (textBaseline === 'middle') boxY = anchorY - boxH / 2;
    else if (textBaseline === 'bottom') boxY = anchorY - boxH;

    ctx.fillStyle = bgColor;
    drawRoundedRect(ctx, boxX, boxY, boxW, boxH, radius);
    ctx.fill();

    ctx.fillStyle = textColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, boxX + boxW / 2, boxY + boxH / 2 + 0.5);
  } else {
    ctx.fillStyle = textColor;
    ctx.textAlign = textAlign;
    ctx.textBaseline = textBaseline;
    ctx.fillText(text, anchorX, anchorY);
  }

  ctx.restore();
}

export class Annotations {
  /**
   * 지정된 레이어(`'behind'` 또는 `'front'`)에 해당하는 기준선(Reference Line) 및
   * 목표/정상 구간(Reference Band) 어노테이션을 Canvas 2D로 렌더링합니다.
   */
  static render(
    ctx: CanvasRenderingContext2D,
    options: AnnotationOptions | undefined,
    layer: AnnotationLayer,
    yScale: LinearScale,
    xScale: BandScale,
    data: DataItem[],
    chartWidth: number,
    chartHeight: number,
    padding: Padding,
    defaultFont?: string,
    horizontal: boolean = false
  ): void {
    if (!options) return;

    const bands = (options.bands || []).filter((b) => (b.layer ?? 'behind') === layer);
    const lines = (options.lines || []).filter((l) => (l.layer ?? 'front') === layer);
    if (bands.length === 0 && lines.length === 0) return;

    const plotLeft = padding.left;
    const plotRight = chartWidth - padding.right;
    const [yRangeBottom, yRangeTop] = yScale.range();
    const plotTop = horizontal ? padding.top : Math.min(yRangeTop, yRangeBottom);
    const plotBottom = Math.max(plotTop, chartHeight - padding.bottom);
    const plotW = Math.max(0, plotRight - plotLeft);
    const plotH = Math.max(0, plotBottom - plotTop);
    if (plotW <= 0 || plotH <= 0) return;

    const fallbackFont =
      defaultFont || '600 11px Pretendard, Inter, -apple-system, BlinkMacSystemFont, sans-serif';

    for (const band of bands) {
      this.renderBand(
        ctx,
        band,
        yScale,
        xScale,
        data,
        plotLeft,
        plotTop,
        plotRight,
        plotBottom,
        plotW,
        plotH,
        fallbackFont,
        horizontal
      );
    }

    for (const line of lines) {
      this.renderLine(
        ctx,
        line,
        yScale,
        xScale,
        data,
        plotLeft,
        plotTop,
        plotRight,
        plotBottom,
        plotW,
        plotH,
        fallbackFont,
        horizontal
      );
    }
  }

  private static renderBand(
    ctx: CanvasRenderingContext2D,
    band: ReferenceBandAnnotation,
    yScale: LinearScale,
    xScale: BandScale,
    data: DataItem[],
    plotLeft: number,
    plotTop: number,
    plotRight: number,
    plotBottom: number,
    plotW: number,
    plotH: number,
    defaultFont: string,
    horizontal: boolean = false
  ): void {
    const axis = band.axis ?? 'y';
    const isVisualHorizontalBand = horizontal ? axis === 'x' : axis === 'y';
    let rx = plotLeft;
    let ry = plotTop;
    let rw = plotW;
    let rh = plotH;

    if (axis === 'y') {
      if (
        typeof band.from !== 'number' ||
        !Number.isFinite(band.from) ||
        typeof band.to !== 'number' ||
        !Number.isFinite(band.to)
      ) {
        return;
      }
      const p1 = yScale.scale(band.from);
      const p2 = yScale.scale(band.to);
      if (horizontal) {
        const clampedLeft = Math.max(plotLeft, Math.min(p1, p2));
        const clampedRight = Math.min(plotRight, Math.max(p1, p2));
        if (clampedRight <= clampedLeft) return;
        rx = clampedLeft;
        rw = clampedRight - clampedLeft;
      } else {
        const clampedTop = Math.max(plotTop, Math.min(p1, p2));
        const clampedBottom = Math.min(plotBottom, Math.max(p1, p2));
        if (clampedBottom <= clampedTop) return;
        ry = clampedTop;
        rh = clampedBottom - clampedTop;
      }
    } else {
      const idxFrom = resolveXAnnotationIndex(band.from, data);
      const idxTo = resolveXAnnotationIndex(band.to, data);
      if (idxFrom === null || idxTo === null) return;
      const bounds = resolveXAnnotationBandBounds(idxFrom, idxTo, xScale);
      if (!bounds) return;
      if (horizontal) {
        const clampedTop = Math.max(plotTop, bounds[0]);
        const clampedBottom = Math.min(plotBottom, bounds[1]);
        if (clampedBottom <= clampedTop) return;
        ry = clampedTop;
        rh = clampedBottom - clampedTop;
      } else {
        const clampedLeft = Math.max(plotLeft, bounds[0]);
        const clampedRight = Math.min(plotRight, bounds[1]);
        if (clampedRight <= clampedLeft) return;
        rx = clampedLeft;
        rw = clampedRight - clampedLeft;
      }
    }

    const baseColor = resolveColor(band.color || '#10B981');
    const opacity = band.opacity !== undefined ? Math.max(0, Math.min(1, band.opacity)) : 0.12;

    ctx.save();
    ctx.fillStyle = baseColor;
    ctx.globalAlpha = opacity;
    ctx.fillRect(rx, ry, rw, rh);
    ctx.restore();

    if (band.borderWidth && band.borderWidth > 0) {
      const borderColor = resolveColor(band.borderColor || band.color || '#10B981');
      const dash = resolveAnnotationDash(band.borderStyle, undefined, 'solid');
      ctx.save();
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = band.borderWidth;
      ctx.setLineDash(dash);
      ctx.strokeRect(rx + 0.5, ry + 0.5, Math.max(0, rw - 1), Math.max(0, rh - 1));
      ctx.restore();
    }

    const labelOpt = normalizeAnnotationLabel(band.label);
    if (!labelOpt || !labelOpt.text) return;

    const offset = labelOpt.offset ?? 6;
    if (isVisualHorizontalBand) {
      const align: AnnotationLabelAlign = labelOpt.align ?? 'end';
      const anchorX =
        align === 'start' ? rx + offset : align === 'center' ? rx + rw / 2 : rx + rw - offset;
      const textAlign: CanvasTextAlign =
        align === 'start' ? 'left' : align === 'center' ? 'center' : 'right';
      const isTight = rh < 24;
      const anchorY = isTight || align === 'center' ? ry + rh / 2 : ry + offset;
      const textBaseline: CanvasTextBaseline = isTight || align === 'center' ? 'middle' : 'top';
      drawCanvasAnnotationLabel(
        ctx,
        labelOpt.text,
        anchorX,
        anchorY,
        textAlign,
        textBaseline,
        labelOpt,
        baseColor,
        defaultFont
      );
    } else {
      const align: AnnotationLabelAlign = labelOpt.align ?? 'start';
      const anchorX = rx + rw / 2;
      const anchorY =
        align === 'end' ? ry + rh - offset : align === 'center' ? ry + rh / 2 : ry + offset;
      const textBaseline: CanvasTextBaseline =
        align === 'end' ? 'bottom' : align === 'center' ? 'middle' : 'top';
      drawCanvasAnnotationLabel(
        ctx,
        labelOpt.text,
        anchorX,
        anchorY,
        'center',
        textBaseline,
        labelOpt,
        baseColor,
        defaultFont
      );
    }
  }

  private static renderLine(
    ctx: CanvasRenderingContext2D,
    line: ReferenceLineAnnotation,
    yScale: LinearScale,
    xScale: BandScale,
    data: DataItem[],
    plotLeft: number,
    plotTop: number,
    plotRight: number,
    plotBottom: number,
    plotW: number,
    plotH: number,
    defaultFont: string,
    horizontal: boolean = false
  ): void {
    const axis = line.axis ?? 'y';
    const isVisualHorizontalLine = horizontal ? axis === 'x' : axis === 'y';
    const strokeColor = resolveColor(line.color || '#EF4444');
    const lineWidth = line.lineWidth ?? 1.5;
    const opacity = line.opacity !== undefined ? Math.max(0, Math.min(1, line.opacity)) : 1;
    const dash = resolveAnnotationDash(line.style, line.lineDash, 'dashed');
    const labelOpt = normalizeAnnotationLabel(line.label);

    let coord: number | null = null;
    if (axis === 'y') {
      if (typeof line.value !== 'number' || !Number.isFinite(line.value)) return;
      coord = yScale.scale(line.value);
    } else {
      const idx = resolveXAnnotationIndex(line.value, data);
      if (idx === null) return;
      coord = resolveXAnnotationCoord(idx, xScale);
    }
    if (coord === null || !Number.isFinite(coord)) return;

    if (isVisualHorizontalLine) {
      if (coord < plotTop - 0.5 || coord > plotBottom + 0.5) return;
      const y = Math.round(coord) + 0.5;

      ctx.save();
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = lineWidth;
      ctx.globalAlpha = opacity;
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(plotLeft, y);
      ctx.lineTo(plotRight, y);
      ctx.stroke();
      ctx.restore();

      if (labelOpt && labelOpt.text) {
        const align: AnnotationLabelAlign = labelOpt.align ?? 'end';
        const offset = labelOpt.offset ?? 6;
        const fontSize = extractFontSizePx(labelOpt.font || defaultFont);
        const padY = labelOpt.backgroundColor ? (labelOpt.padding?.y ?? 2) * 2 + 2 : 0;
        const estLabelH = fontSize + padY;
        const placeBelow = coord - offset - estLabelH < plotTop;

        const anchorX =
          align === 'start'
            ? plotLeft + 6
            : align === 'center'
              ? plotLeft + plotW / 2
              : plotRight - 6;
        const textAlign: CanvasTextAlign =
          align === 'start' ? 'left' : align === 'center' ? 'center' : 'right';
        const anchorY = placeBelow ? coord + offset : coord - offset;
        const textBaseline: CanvasTextBaseline = placeBelow ? 'top' : 'bottom';

        drawCanvasAnnotationLabel(
          ctx,
          labelOpt.text,
          anchorX,
          anchorY,
          textAlign,
          textBaseline,
          labelOpt,
          strokeColor,
          defaultFont
        );
      }
      return;
    }

    // Visual vertical line
    if (coord < plotLeft - 0.5 || coord > plotRight + 0.5) return;
    const x = Math.round(coord) + 0.5;

    ctx.save();
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = lineWidth;
    ctx.globalAlpha = opacity;
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(x, plotTop);
    ctx.lineTo(x, plotBottom);
    ctx.stroke();
    ctx.restore();

    if (labelOpt && labelOpt.text) {
      const align: AnnotationLabelAlign = labelOpt.align ?? 'start';
      const offset = labelOpt.offset ?? 6;
      const font = labelOpt.font || defaultFont;
      ctx.save();
      ctx.font = font;
      const textW = ctx.measureText(labelOpt.text).width;
      ctx.restore();
      const padX = labelOpt.backgroundColor ? (labelOpt.padding?.x ?? 6) * 2 : 0;
      const placeLeft = coord + offset + textW + padX > plotRight;

      const anchorX = placeLeft ? coord - offset : coord + offset;
      const textAlign: CanvasTextAlign = placeLeft ? 'right' : 'left';
      const anchorY =
        align === 'end'
          ? plotBottom - 6
          : align === 'center'
            ? plotTop + plotH / 2
            : plotTop + 6;
      const textBaseline: CanvasTextBaseline =
        align === 'end' ? 'bottom' : align === 'center' ? 'middle' : 'top';

      drawCanvasAnnotationLabel(
        ctx,
        labelOpt.text,
        anchorX,
        anchorY,
        textAlign,
        textBaseline,
        labelOpt,
        strokeColor,
        defaultFont
      );
    }
  }
}
