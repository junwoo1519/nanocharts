/**
 * @fileoverview 피그마(`figma.createNodeFromSvg`) 호환 순수 벡터(SVG) 직렬화 유틸리티
 * 
 * Canvas 2D로 그려지는 모든 차트 요소(둥근 사각형, 그라데이션, 베지에 곡선, 도넛 아크, 축, 격자선, 범례, 텍스트)를
 * 피그마에서 Frame, Rectangle, Vector, Text 노드로 깔끔하게 분해·편집할 수 있는 표준 SVG 문자열로 변환합니다.
 */

import type {
  AnnotationLabelAlign,
  AnnotationLabelOptions,
  AnnotationLayer,
  AnnotationOptions,
  AxisOptions,
  BorderRadius,
  ColorStyle,
  DataItem,
  EmptyStateOptions,
  GradientConfig,
  GridOptions,
  LegendItem,
  LegendOptions,
  LineCurveType,
  LinePointGeometry,
  Padding,
} from '../types';
import { BandScale } from '../scale/BandScale';
import { LinearScale } from '../scale/LinearScale';
import { resolveGridLineDash } from '../components/Grid';
import { normalizeAxisTickCount, normalizeAxisTitle } from '../components/Axis';
import {
  EmptyStateChartKind,
  normalizeEmptyStateOptions,
} from '../components/EmptyState';
import {
  normalizeAnnotationLabel,
  resolveAnnotationDash,
  resolveXAnnotationBandBounds,
  resolveXAnnotationCoord,
  resolveXAnnotationIndex,
} from '../components/Annotations';
import { parseLegendAnchor } from '../components/Legend';
import { resolveColor } from './tokens';

/**
 * XML/SVG 특수문자 이스케이프
 */
export function escapeXml(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * 소수점 2자리 반올림 포맷터 (SVG 용량 절감 및 정밀도 유지)
 */
export function fmt(n: number): string {
  return Number.isFinite(n) ? Number(n.toFixed(2)).toString() : '0';
}

/**
 * CSS 색상 문자열(`#hex`, `rgb()`, `rgba()`)을 피그마 SVG 파서가 가장 정확하게 인식하는
 * `{ color: '#RRGGBB', opacity: number }` 형태로 분리합니다.
 */
export function parseSvgColor(input: string): { color: string; opacity: number } {
  const resolved = resolveColor(input || '#226CFF');
  const trimmed = resolved.trim();
  if (trimmed === 'transparent' || trimmed === 'none') {
    return { color: 'none', opacity: 0 };
  }

  const rgbaMatch = trimmed.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)$/i);
  if (rgbaMatch) {
    const r = Math.max(0, Math.min(255, parseInt(rgbaMatch[1], 10)));
    const g = Math.max(0, Math.min(255, parseInt(rgbaMatch[2], 10)));
    const b = Math.max(0, Math.min(255, parseInt(rgbaMatch[3], 10)));
    const a = rgbaMatch[4] !== undefined ? Math.max(0, Math.min(1, parseFloat(rgbaMatch[4]))) : 1;
    const hex =
      '#' +
      [r, g, b]
        .map((v) => v.toString(16).padStart(2, '0'))
        .join('')
        .toUpperCase();
    return { color: hex, opacity: a };
  }

  return { color: trimmed, opacity: 1 };
}

/**
 * SVG `<defs>` 내에 선형 그라데이션(`<linearGradient>`)을 등록하고 `url(#id)` 참조 문자열을 반환합니다.
 */
export function createSvgGradientDef(
  defs: string[],
  id: string,
  config: GradientConfig,
  x: number,
  y: number,
  width: number,
  height: number
): string {
  const isHorizontal = config.direction === 'horizontal';
  const x1 = fmt(x);
  const y1 = fmt(y);
  const x2 = fmt(isHorizontal ? x + width : x);
  const y2 = fmt(isHorizontal ? y : y + height);

  const fromParsed = parseSvgColor(config.from);
  const toParsed = parseSvgColor(config.to);

  defs.push(
    `<linearGradient id="${escapeXml(id)}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" gradientUnits="userSpaceOnUse">` +
      `<stop offset="0%" stop-color="${escapeXml(fromParsed.color)}" stop-opacity="${fmt(fromParsed.opacity)}" />` +
      `<stop offset="100%" stop-color="${escapeXml(toParsed.color)}" stop-opacity="${fmt(toParsed.opacity)}" />` +
      `</linearGradient>`
  );

  return `url(#${id})`;
}

/**
 * 단색 또는 그라데이션 `ColorStyle`을 SVG `fill` / `stroke` 속성 문자열로 변환합니다.
 */
export function resolveSvgPaintAttrs(
  attrPrefix: 'fill' | 'stroke',
  style: ColorStyle,
  defs: string[],
  gradId: string,
  x: number,
  y: number,
  width: number,
  height: number,
  extraOpacity: number = 1
): string {
  if (typeof style === 'string') {
    const parsed = parseSvgColor(style);
    const totalOpacity = parsed.opacity * extraOpacity;
    const opacityAttr = totalOpacity < 0.999 ? ` ${attrPrefix}-opacity="${fmt(totalOpacity)}"` : '';
    return `${attrPrefix}="${escapeXml(parsed.color)}"${opacityAttr}`;
  }

  const url = createSvgGradientDef(defs, gradId, style, x, y, width, height);
  const opacityAttr = extraOpacity < 0.999 ? ` ${attrPrefix}-opacity="${fmt(extraOpacity)}"` : '';
  return `${attrPrefix}="${url}"${opacityAttr}`;
}

/**
 * CSS 폰트 문자열(예: `'600 11px Pretendard, sans-serif'`)에서 두께, 크기, 패밀리를 추출합니다.
 */
export function parseCssFont(fontStr?: string): {
  fontWeight: string;
  fontSize: number;
  fontFamily: string;
} {
  const fallback = {
    fontWeight: '500',
    fontSize: 11,
    fontFamily: 'Pretendard, Inter, -apple-system, sans-serif',
  };
  if (!fontStr) return fallback;

  const sizeMatch = fontStr.match(/(\d+(?:\.\d+)?)px/i);
  const fontSize = sizeMatch ? parseFloat(sizeMatch[1]) : 11;

  const weightMatch = fontStr.match(/^\s*(bold|normal|[1-9]00)\b/i);
  const fontWeight = weightMatch ? weightMatch[1] : '500';

  const familyPart = fontStr.replace(/^\s*(?:bold|normal|[1-9]00)?\s*\d+(?:\.\d+)?px\s*/i, '').trim();
  const fontFamily = (familyPart || fallback.fontFamily).replace(/"/g, "'");

  return { fontWeight, fontSize, fontFamily };
}

/**
 * 피그마 호환 `<text>` 요소를 생성합니다.
 * 피그마의 `createNodeFromSvg`는 `dominant-baseline`을 무시하는 경우가 있으므로
 * `baseline` 기준에 맞춰 Y 좌표를 수학적으로 보정하여 픽셀 단위로 정확히 배치합니다.
 */
export function svgTextElement(params: {
  id?: string;
  x: number;
  y: number;
  text: string;
  font?: string;
  fill?: string;
  align?: 'left' | 'center' | 'right';
  baseline?: 'top' | 'middle' | 'bottom';
}): string {
  const { id, x, y, text, font, fill = '#94A3B8', align = 'center', baseline = 'middle' } = params;
  const { fontWeight, fontSize, fontFamily } = parseCssFont(font);
  const parsedColor = parseSvgColor(fill);

  let anchor = 'middle';
  if (align === 'left') anchor = 'start';
  else if (align === 'right') anchor = 'end';

  let adjustedY = y;
  if (baseline === 'middle') {
    adjustedY = y + fontSize * 0.35;
  } else if (baseline === 'top') {
    adjustedY = y + fontSize * 0.85;
  } else if (baseline === 'bottom') {
    adjustedY = y - fontSize * 0.1;
  }

  const idAttr = id ? ` id="${escapeXml(id)}"` : '';
  const opacityAttr = parsedColor.opacity < 0.999 ? ` fill-opacity="${fmt(parsedColor.opacity)}"` : '';

  return `<text${idAttr} x="${fmt(x)}" y="${fmt(adjustedY)}" text-anchor="${anchor}" fill="${escapeXml(parsedColor.color)}"${opacityAttr} font-family="${escapeXml(fontFamily)}" font-size="${fmt(fontSize)}" font-weight="${escapeXml(fontWeight)}">${escapeXml(text)}</text>`;
}

/**
 * 둥근 모서리 사각형을 피그마 친화적인 `<rect>` 또는 `<path>` 태그로 변환합니다.
 * - 4개 모서리 반지름이 동일하면 `<rect rx="..." />`를 사용하여 피그마에서 Rectangle 노드로 인식되게 합니다.
 * - 상단만 둥근 바(`[6, 6, 0, 0]`)처럼 모서리별 반지름이 다르면 정밀 `<path>` 벡터로 생성합니다.
 */
export function svgRoundedRectElement(params: {
  id?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  radius?: BorderRadius;
  fillAttrs: string;
  strokeAttrs?: string;
}): string {
  const { id, x, y, width, height, radius = 0, fillAttrs, strokeAttrs = '' } = params;
  if (width <= 0 || height <= 0) return '';

  let rawTl = 0,
    rawTr = 0,
    rawBr = 0,
    rawBl = 0;
  if (typeof radius === 'number') {
    rawTl = rawTr = rawBr = rawBl = Math.max(0, radius);
  } else if (Array.isArray(radius)) {
    rawTl = Math.max(0, radius[0] || 0);
    rawTr = Math.max(0, radius[1] || 0);
    rawBr = Math.max(0, radius[2] || 0);
    rawBl = Math.max(0, radius[3] || 0);
  }

  const maxR = Math.min(width / 2, height / 2);
  const tl = Math.max(0, Math.min(rawTl, maxR));
  const tr = Math.max(0, Math.min(rawTr, maxR));
  const br = Math.max(0, Math.min(rawBr, maxR));
  const bl = Math.max(0, Math.min(rawBl, maxR));

  const idAttr = id ? ` id="${escapeXml(id)}"` : '';
  const strokePart = strokeAttrs ? ` ${strokeAttrs}` : '';
  const cornersMeta =
    rawTl > 0 || rawTr > 0 || rawBr > 0 || rawBl > 0
      ? ` data-corners="${fmt(rawTl)},${fmt(rawTr)},${fmt(rawBr)},${fmt(rawBl)}" data-box="${fmt(x)},${fmt(y)},${fmt(width)},${fmt(height)}"`
      : '';

  if (rawTl === rawTr && rawTr === rawBr && rawBr === rawBl) {
    const rxAttr = rawTl > 0 ? ` rx="${fmt(rawTl)}" ry="${fmt(rawTl)}"` : '';
    return `<rect${idAttr} x="${fmt(x)}" y="${fmt(y)}" width="${fmt(width)}" height="${fmt(height)}"${rxAttr}${cornersMeta} ${fillAttrs}${strokePart} />`;
  }

  const d = [
    `M ${fmt(x + tl)} ${fmt(y)}`,
    `L ${fmt(x + width - tr)} ${fmt(y)}`,
    tr > 0 ? `A ${fmt(tr)} ${fmt(tr)} 0 0 1 ${fmt(x + width)} ${fmt(y + tr)}` : '',
    `L ${fmt(x + width)} ${fmt(y + height - br)}`,
    br > 0 ? `A ${fmt(br)} ${fmt(br)} 0 0 1 ${fmt(x + width - br)} ${fmt(y + height)}` : '',
    `L ${fmt(x + bl)} ${fmt(y + height)}`,
    bl > 0 ? `A ${fmt(bl)} ${fmt(bl)} 0 0 1 ${fmt(x)} ${fmt(y + height - bl)}` : '',
    `L ${fmt(x)} ${fmt(y + tl)}`,
    tl > 0 ? `A ${fmt(tl)} ${fmt(tl)} 0 0 1 ${fmt(x + tl)} ${fmt(y)}` : '',
    'Z',
  ]
    .filter(Boolean)
    .join(' ');

  return `<path${idAttr}${cornersMeta} d="${d}" ${fillAttrs}${strokePart} />`;
}

/**
 * 라인 포인트 배열을 SVG 경로(`d` 속성 문자열)로 변환합니다 (`linear` | `smooth` | `step`).
 */
export function buildSvgLinePathData(
  points: LinePointGeometry[],
  curve: LineCurveType = 'smooth',
  tension: number = 0.35,
  connectFromCurrent: boolean = false
): string {
  if (points.length === 0) return '';

  const cmds: string[] = [];
  cmds.push(`${connectFromCurrent ? 'L' : 'M'} ${fmt(points[0].x)} ${fmt(points[0].y)}`);

  if (points.length === 1) return cmds.join(' ');

  const clampedTension = Math.max(0, Math.min(1, tension));

  if (curve === 'linear') {
    for (let i = 1; i < points.length; i++) {
      cmds.push(`L ${fmt(points[i].x)} ${fmt(points[i].y)}`);
    }
  } else if (curve === 'step') {
    for (let i = 1; i < points.length; i++) {
      const prev = points[i - 1];
      const curr = points[i];
      const midX = (prev.x + curr.x) / 2;
      cmds.push(`L ${fmt(midX)} ${fmt(prev.y)}`);
      cmds.push(`L ${fmt(midX)} ${fmt(curr.y)}`);
      cmds.push(`L ${fmt(curr.x)} ${fmt(curr.y)}`);
    }
  } else {
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[i > 0 ? i - 1 : 0];
      const p1 = points[i];
      const p2 = points[i + 1];
      const p3 = points[i + 2 < points.length ? i + 2 : i + 1];

      const cp1x = p1.x + ((p2.x - p0.x) * clampedTension) / 2;
      const cp1y = p1.y + ((p2.y - p0.y) * clampedTension) / 2;
      const cp2x = p2.x - ((p3.x - p1.x) * clampedTension) / 2;
      const cp2y = p2.y - ((p3.y - p1.y) * clampedTension) / 2;

      cmds.push(
        `C ${fmt(cp1x)} ${fmt(cp1y)}, ${fmt(cp2x)} ${fmt(cp2y)}, ${fmt(p2.x)} ${fmt(p2.y)}`
      );
    }
  }

  return cmds.join(' ');
}

/**
 * 파이/도넛 부채꼴 조각의 SVG `<path d="..." />` 문자열을 생성합니다.
 * `innerStartAngle` / `innerEndAngle`이 전달되면 외곽과 내부 아크의 각도를 분리하여
 * 평행한 일정 픽셀 간격(`sliceGap`) 도넛/파이 벡터를 생성합니다.
 */
export function buildSvgPieSlicePathData(
  cx: number,
  cy: number,
  innerRadius: number,
  outerRadius: number,
  startAngle: number,
  endAngle: number,
  innerStartAngle?: number,
  innerEndAngle?: number
): string {
  const sweep = endAngle - startAngle;
  if (!Number.isFinite(sweep) || sweep <= 0 || outerRadius <= 0) return '';

  // 360도 전체 원(단일 항목 100%)인 경우 내부 절단선이 생기지 않도록 연속된 두 반원 아크로 닫힌 원/링을 구성
  if (sweep >= Math.PI * 2 - 0.0001) {
    const midAngle = startAngle + Math.PI;
    const oxStart = cx + Math.cos(startAngle) * outerRadius;
    const oyStart = cy + Math.sin(startAngle) * outerRadius;
    const oxMid = cx + Math.cos(midAngle) * outerRadius;
    const oyMid = cy + Math.sin(midAngle) * outerRadius;

    const outerCircleCmds = [
      `M ${fmt(oxStart)} ${fmt(oyStart)}`,
      `A ${fmt(outerRadius)} ${fmt(outerRadius)} 0 1 1 ${fmt(oxMid)} ${fmt(oyMid)}`,
      `A ${fmt(outerRadius)} ${fmt(outerRadius)} 0 1 1 ${fmt(oxStart)} ${fmt(oyStart)}`,
      'Z',
    ];

    if (innerRadius <= 0) {
      return outerCircleCmds.join(' ');
    }

    const ixStart = cx + Math.cos(startAngle) * innerRadius;
    const iyStart = cy + Math.sin(startAngle) * innerRadius;
    const ixMid = cx + Math.cos(midAngle) * innerRadius;
    const iyMid = cy + Math.sin(midAngle) * innerRadius;

    return [
      ...outerCircleCmds,
      `M ${fmt(ixStart)} ${fmt(iyStart)}`,
      `A ${fmt(innerRadius)} ${fmt(innerRadius)} 0 1 0 ${fmt(ixMid)} ${fmt(iyMid)}`,
      `A ${fmt(innerRadius)} ${fmt(innerRadius)} 0 1 0 ${fmt(ixStart)} ${fmt(iyStart)}`,
      'Z',
    ].join(' ');
  }

  const outerLargeArc = sweep > Math.PI ? 1 : 0;

  const ox1 = cx + Math.cos(startAngle) * outerRadius;
  const oy1 = cy + Math.sin(startAngle) * outerRadius;
  const ox2 = cx + Math.cos(endAngle) * outerRadius;
  const oy2 = cy + Math.sin(endAngle) * outerRadius;

  if (innerRadius <= 0) {
    return [
      `M ${fmt(cx)} ${fmt(cy)}`,
      `L ${fmt(ox1)} ${fmt(oy1)}`,
      `A ${fmt(outerRadius)} ${fmt(outerRadius)} 0 ${outerLargeArc} 1 ${fmt(ox2)} ${fmt(oy2)}`,
      'Z',
    ].join(' ');
  }

  const iStart = innerStartAngle ?? startAngle;
  const iEnd = innerEndAngle ?? endAngle;
  const innerSweep = iEnd - iStart;

  // 좁은 조각에서 평행 경계선이 내부 아크 도달 전에 한 점으로 만나는 경우
  if (innerSweep <= 0.0001) {
    const midAngle = (iStart + iEnd) / 2;
    const mx = cx + Math.cos(midAngle) * innerRadius;
    const my = cy + Math.sin(midAngle) * innerRadius;
    return [
      `M ${fmt(ox1)} ${fmt(oy1)}`,
      `A ${fmt(outerRadius)} ${fmt(outerRadius)} 0 ${outerLargeArc} 1 ${fmt(ox2)} ${fmt(oy2)}`,
      `L ${fmt(mx)} ${fmt(my)}`,
      'Z',
    ].join(' ');
  }

  const innerLargeArc = innerSweep > Math.PI ? 1 : 0;
  const ix1 = cx + Math.cos(iEnd) * innerRadius;
  const iy1 = cy + Math.sin(iEnd) * innerRadius;
  const ix2 = cx + Math.cos(iStart) * innerRadius;
  const iy2 = cy + Math.sin(iStart) * innerRadius;

  return [
    `M ${fmt(ox1)} ${fmt(oy1)}`,
    `A ${fmt(outerRadius)} ${fmt(outerRadius)} 0 ${outerLargeArc} 1 ${fmt(ox2)} ${fmt(oy2)}`,
    `L ${fmt(ix1)} ${fmt(iy1)}`,
    `A ${fmt(innerRadius)} ${fmt(innerRadius)} 0 ${innerLargeArc} 0 ${fmt(ix2)} ${fmt(iy2)}`,
    'Z',
  ].join(' ');
}

/**
 * 배경 격자선(수평 Y, 수직 X, 줄무늬 배경, 플롯 외곽 박스)을 `<g id="Grid">` 벡터 그룹으로 변환합니다.
 */
export function buildSvgGridGroup(
  options: GridOptions | undefined,
  yScale: LinearScale,
  chartWidth: number,
  padding: Padding,
  xScale?: BandScale,
  chartHeight?: number,
  yTickCount?: number,
  horizontal: boolean = false
): string {
  const left = padding.left;
  const right = chartWidth - padding.right;
  const [yRangeBottom, yRangeTop] = yScale.range();
  const top = horizontal ? padding.top : Math.min(yRangeTop, yRangeBottom);
  const bottom = chartHeight
    ? chartHeight - padding.bottom
    : horizontal
      ? padding.top
      : Math.max(yRangeTop, yRangeBottom);
  const plotW = Math.max(0, right - left);
  const plotH = Math.max(0, bottom - top);

  const ticks = yScale.ticks(normalizeAxisTickCount(yTickCount, 5));
  const els: string[] = [];

  // 1. 줄무늬 배경 (Alternate Band)
  if (options?.alternateBand?.visible && plotW > 0 && plotH > 0) {
    const parsedBand = parseSvgColor(options.alternateBand.color || 'rgba(148, 163, 184, 0.06)');
    const opAttr = parsedBand.opacity < 0.999 ? ` fill-opacity="${fmt(parsedBand.opacity)}"` : '';
    const dir = options.alternateBand.direction || 'horizontal';

    if (horizontal) {
      if (dir === 'vertical' && ticks.length >= 2) {
        for (let i = 0; i < ticks.length - 1; i++) {
          if (i % 2 === 0) {
            const x1 = yScale.scale(ticks[i]);
            const x2 = yScale.scale(ticks[i + 1]);
            const bandLeft = Math.max(left, Math.min(x1, x2));
            const bandRight = Math.min(right, Math.max(x1, x2));
            if (bandRight > bandLeft) {
              els.push(
                `<rect id="Grid Band X (${i})" x="${fmt(bandLeft)}" y="${fmt(top)}" width="${fmt(bandRight - bandLeft)}" height="${fmt(plotH)}" fill="${escapeXml(parsedBand.color)}"${opAttr} />`
              );
            }
          }
        }
      } else if (xScale) {
        const [start, end] = xScale.getViewport();
        const step = xScale.step();
        const bw = xScale.bandwidth();
        for (let i = start; i <= end; i++) {
          if (i % 2 === 1) {
            const slotY = xScale.scale(i) - (step - bw) / 2;
            const clampedY = Math.max(top, slotY);
            const clampedH = Math.min(bottom, slotY + step) - clampedY;
            if (clampedH > 0) {
              els.push(
                `<rect id="Grid Band Y (${i})" x="${fmt(left)}" y="${fmt(clampedY)}" width="${fmt(plotW)}" height="${fmt(clampedH)}" fill="${escapeXml(parsedBand.color)}"${opAttr} />`
              );
            }
          }
        }
      }
    } else if (dir === 'vertical' && xScale) {
      const [start, end] = xScale.getViewport();
      const step = xScale.step();
      const bw = xScale.bandwidth();
      for (let i = start; i <= end; i++) {
        if (i % 2 === 1) {
          const slotX = xScale.scale(i) - (step - bw) / 2;
          const clampedX = Math.max(left, slotX);
          const clampedW = Math.min(right, slotX + step) - clampedX;
          if (clampedW > 0) {
            els.push(
              `<rect id="Grid Band X (${i})" x="${fmt(clampedX)}" y="${fmt(top)}" width="${fmt(clampedW)}" height="${fmt(plotH)}" fill="${escapeXml(parsedBand.color)}"${opAttr} />`
            );
          }
        }
      }
    } else if (ticks.length >= 2) {
      for (let i = 0; i < ticks.length - 1; i++) {
        if (i % 2 === 0) {
          const y1 = yScale.scale(ticks[i]);
          const y2 = yScale.scale(ticks[i + 1]);
          const bandTop = Math.min(y1, y2);
          const bandH = Math.abs(y1 - y2);
          els.push(
            `<rect id="Grid Band Y (${i})" x="${fmt(left)}" y="${fmt(bandTop)}" width="${fmt(plotW)}" height="${fmt(bandH)}" fill="${escapeXml(parsedBand.color)}"${opAttr} />`
          );
        }
      }
    }
  }

  // 2. 수치 축 격자선 (세로 차트: 수평선 / 가로 차트: 수직선)
  const yGrid = options?.y ?? { visible: true, color: '#1E293B', lineWidth: 1, lineDash: [3, 3] };
  if (yGrid.visible !== false) {
    const parsedColor = parseSvgColor(yGrid.color || '#1E293B');
    const yDash = resolveGridLineDash(yGrid, [3, 3]);
    const dashAttr = yDash.length > 0 ? ` stroke-dasharray="${yDash.join(' ')}"` : '';
    const totalOpacity = parsedColor.opacity * (yGrid.opacity ?? 1);
    const opacityAttr = totalOpacity < 0.999 ? ` stroke-opacity="${fmt(totalOpacity)}"` : '';

    for (const tick of ticks) {
      if (horizontal) {
        const x = Math.round(yScale.scale(tick)) + 0.5;
        if (x >= left && x <= right) {
          els.push(
            `<line id="Grid Line X (${tick})" x1="${fmt(x)}" y1="${fmt(top)}" x2="${fmt(x)}" y2="${fmt(bottom)}" stroke="${escapeXml(parsedColor.color)}"${opacityAttr} stroke-width="${fmt(yGrid.lineWidth || 1)}"${dashAttr} />`
          );
        }
      } else {
        const y = Math.round(yScale.scale(tick)) + 0.5;
        els.push(
          `<line id="Grid Line (${tick})" x1="${fmt(left)}" y1="${fmt(y)}" x2="${fmt(right)}" y2="${fmt(y)}" stroke="${escapeXml(parsedColor.color)}"${opacityAttr} stroke-width="${fmt(yGrid.lineWidth || 1)}"${dashAttr} />`
        );
      }
    }
  }

  // 3. 카테고리 축 격자선 (세로 차트: 수직선 / 가로 차트: 수평선)
  const xGrid = options?.x;
  if (xGrid?.visible && xScale) {
    const [start, end] = xScale.getViewport();
    const bandwidth = xScale.bandwidth();
    const parsedColor = parseSvgColor(xGrid.color || '#1E293B');
    const xDash = resolveGridLineDash(xGrid, [3, 3]);
    const dashAttr = xDash.length > 0 ? ` stroke-dasharray="${xDash.join(' ')}"` : '';
    const totalOpacity = parsedColor.opacity * (xGrid.opacity ?? 1);
    const opacityAttr = totalOpacity < 0.999 ? ` stroke-opacity="${fmt(totalOpacity)}"` : '';

    for (let i = start; i <= end; i++) {
      if (horizontal) {
        const y = Math.round(xScale.scale(i) + bandwidth / 2) + 0.5;
        if (y >= top && y <= bottom) {
          els.push(
            `<line id="Grid Line (${i})" x1="${fmt(left)}" y1="${fmt(y)}" x2="${fmt(right)}" y2="${fmt(y)}" stroke="${escapeXml(parsedColor.color)}"${opacityAttr} stroke-width="${fmt(xGrid.lineWidth || 1)}"${dashAttr} />`
          );
        }
      } else {
        const x = Math.round(xScale.scale(i) + bandwidth / 2) + 0.5;
        if (x >= left && x <= right) {
          els.push(
            `<line id="Grid Line X (${i})" x1="${fmt(x)}" y1="${fmt(top)}" x2="${fmt(x)}" y2="${fmt(bottom)}" stroke="${escapeXml(parsedColor.color)}"${opacityAttr} stroke-width="${fmt(xGrid.lineWidth || 1)}"${dashAttr} />`
          );
        }
      }
    }
  }

  // 4. 플롯 외곽 테두리 박스 (Plot Border)
  const border = options?.border;
  if (border?.visible && plotW > 0 && plotH > 0) {
    const parsedBorder = parseSvgColor(border.color || '#CBD5E1');
    const dashAttr =
      border.lineDash && border.lineDash.length > 0
        ? ` stroke-dasharray="${border.lineDash.join(' ')}"`
        : '';
    const rxAttr = border.radius && border.radius > 0 ? ` rx="${fmt(border.radius)}"` : '';
    els.push(
      `<rect id="Plot Border" x="${fmt(left)}" y="${fmt(top)}" width="${fmt(plotW)}" height="${fmt(plotH)}"${rxAttr} fill="none" stroke="${escapeXml(parsedBorder.color)}" stroke-width="${fmt(border.lineWidth || 1)}"${dashAttr} />`
    );
  }

  if (els.length === 0) return '';
  return `<g id="Grid">\n    ${els.join('\n    ')}\n  </g>`;
}

/**
 * SVG 환경에서 한글(CJK)과 영문/숫자를 구분해 텍스트 대략 너비(px)를 추정합니다.
 */
function estimateSvgTextWidth(text: string, fontSize: number): number {
  let width = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    width += code > 127 ? fontSize * 0.94 : fontSize * 0.58;
  }
  return width;
}

/**
 * 어노테이션 라벨(선택적 배지 배경 사각형 + 텍스트)을 SVG 요소 배열에 추가합니다.
 */
function appendSvgAnnotationLabel(
  els: string[],
  idSuffix: string,
  text: string,
  anchorX: number,
  anchorY: number,
  align: 'left' | 'center' | 'right',
  baseline: 'top' | 'middle' | 'bottom',
  labelOpt: AnnotationLabelOptions,
  fallbackColor: string,
  defaultFont: string
): void {
  const font = labelOpt.font || defaultFont;
  const parsedFont = parseCssFont(font);
  const textColor = labelOpt.color || fallbackColor;
  const rawBg = labelOpt.backgroundColor;

  if (rawBg && rawBg !== 'transparent' && rawBg !== 'none') {
    const padX = labelOpt.padding?.x ?? 6;
    const padY = labelOpt.padding?.y ?? 2;
    const radius = labelOpt.borderRadius ?? 4;
    const estW = estimateSvgTextWidth(text, parsedFont.fontSize);
    const boxW = estW + padX * 2;
    const boxH = parsedFont.fontSize + padY * 2 + 2;

    let boxX = anchorX;
    if (align === 'center') boxX = anchorX - boxW / 2;
    else if (align === 'right') boxX = anchorX - boxW;

    let boxY = anchorY;
    if (baseline === 'middle') boxY = anchorY - boxH / 2;
    else if (baseline === 'bottom') boxY = anchorY - boxH;

    const parsedBg = parseSvgColor(rawBg);
    const opAttr = parsedBg.opacity < 0.999 ? ` fill-opacity="${fmt(parsedBg.opacity)}"` : '';
    const rxAttr = radius > 0 ? ` rx="${fmt(radius)}" ry="${fmt(radius)}"` : '';

    els.push(
      `<rect id="Ref Label Bg: ${escapeXml(idSuffix)}" x="${fmt(boxX)}" y="${fmt(boxY)}" width="${fmt(boxW)}" height="${fmt(boxH)}"${rxAttr} fill="${escapeXml(parsedBg.color)}"${opAttr} />`
    );
    els.push(
      svgTextElement({
        id: `Ref Label: ${idSuffix}`,
        x: boxX + boxW / 2,
        y: boxY + boxH / 2,
        text,
        font,
        fill: textColor,
        align: 'center',
        baseline: 'middle',
      })
    );
  } else {
    els.push(
      svgTextElement({
        id: `Ref Label: ${idSuffix}`,
        x: anchorX,
        y: anchorY,
        text,
        font,
        fill: textColor,
        align,
        baseline,
      })
    );
  }
}

/**
 * 기준선(Reference Line) 및 목표/정상 구간(Reference Band) 어노테이션을
 * 피그마 호환 `<g id="Annotations ...">` 벡터 그룹으로 변환합니다.
 */
export function buildSvgAnnotationsGroup(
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
): string {
  if (!options) return '';

  const bands = (options.bands || []).filter((b) => (b.layer ?? 'behind') === layer);
  const lines = (options.lines || []).filter((l) => (l.layer ?? 'front') === layer);
  if (bands.length === 0 && lines.length === 0) return '';

  const plotLeft = padding.left;
  const plotRight = chartWidth - padding.right;
  const [yRangeBottom, yRangeTop] = yScale.range();
  const plotTop = horizontal ? padding.top : Math.min(yRangeTop, yRangeBottom);
  const plotBottom = Math.max(plotTop, chartHeight - padding.bottom);
  const plotW = Math.max(0, plotRight - plotLeft);
  const plotH = Math.max(0, plotBottom - plotTop);
  if (plotW <= 0 || plotH <= 0) return '';

  const fallbackFont =
    defaultFont || '600 11px Pretendard, Inter, -apple-system, sans-serif';
  const els: string[] = [];

  // 1. Reference Bands
  bands.forEach((band, idx) => {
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

    const baseColorStr = band.color || '#10B981';
    const parsedFill = parseSvgColor(baseColorStr);
    const fillOpacity =
      parsedFill.opacity * (band.opacity !== undefined ? Math.max(0, Math.min(1, band.opacity)) : 0.12);
    const fillOpAttr = fillOpacity < 0.999 ? ` fill-opacity="${fmt(fillOpacity)}"` : '';

    let strokeAttr = '';
    if (band.borderWidth && band.borderWidth > 0) {
      const parsedBorder = parseSvgColor(band.borderColor || baseColorStr);
      const dash = resolveAnnotationDash(band.borderStyle, undefined, 'solid');
      const dashAttr = dash.length > 0 ? ` stroke-dasharray="${dash.join(' ')}"` : '';
      const borderOpAttr =
        parsedBorder.opacity < 0.999 ? ` stroke-opacity="${fmt(parsedBorder.opacity)}"` : '';
      strokeAttr = ` stroke="${escapeXml(parsedBorder.color)}"${borderOpAttr} stroke-width="${fmt(band.borderWidth)}"${dashAttr}`;
    }

    const visualAxisTag = isVisualHorizontalBand ? 'Y' : 'X';
    const bandId =
      band.id ||
      `Ref Band (${visualAxisTag}: ${String(band.from)}-${String(band.to)}${idx > 0 ? ` #${idx + 1}` : ''})`;

    els.push(
      `<rect id="${escapeXml(bandId)}" x="${fmt(rx)}" y="${fmt(ry)}" width="${fmt(rw)}" height="${fmt(rh)}" fill="${escapeXml(parsedFill.color)}"${fillOpAttr}${strokeAttr} />`
    );

    const labelOpt = normalizeAnnotationLabel(band.label);
    if (labelOpt && labelOpt.text) {
      const offset = labelOpt.offset ?? 6;
      if (isVisualHorizontalBand) {
        const align: AnnotationLabelAlign = labelOpt.align ?? 'end';
        const anchorX =
          align === 'start' ? rx + offset : align === 'center' ? rx + rw / 2 : rx + rw - offset;
        const svgAlign: 'left' | 'center' | 'right' =
          align === 'start' ? 'left' : align === 'center' ? 'center' : 'right';
        const isTight = rh < 24;
        const anchorY = isTight || align === 'center' ? ry + rh / 2 : ry + offset;
        const svgBaseline: 'top' | 'middle' | 'bottom' =
          isTight || align === 'center' ? 'middle' : 'top';
        appendSvgAnnotationLabel(
          els,
          labelOpt.text,
          labelOpt.text,
          anchorX,
          anchorY,
          svgAlign,
          svgBaseline,
          labelOpt,
          baseColorStr,
          fallbackFont
        );
      } else {
        const align: AnnotationLabelAlign = labelOpt.align ?? 'start';
        const anchorX = rx + rw / 2;
        const anchorY =
          align === 'end' ? ry + rh - offset : align === 'center' ? ry + rh / 2 : ry + offset;
        const svgBaseline: 'top' | 'middle' | 'bottom' =
          align === 'end' ? 'bottom' : align === 'center' ? 'middle' : 'top';
        appendSvgAnnotationLabel(
          els,
          labelOpt.text,
          labelOpt.text,
          anchorX,
          anchorY,
          'center',
          svgBaseline,
          labelOpt,
          baseColorStr,
          fallbackFont
        );
      }
    }
  });

  // 2. Reference Lines
  lines.forEach((line, idx) => {
    const axis = line.axis ?? 'y';
    const isVisualHorizontalLine = horizontal ? axis === 'x' : axis === 'y';
    const baseColorStr = line.color || '#EF4444';
    const parsedStroke = parseSvgColor(baseColorStr);
    const lineWidth = line.lineWidth ?? 1.5;
    const totalOpacity =
      parsedStroke.opacity * (line.opacity !== undefined ? Math.max(0, Math.min(1, line.opacity)) : 1);
    const opAttr = totalOpacity < 0.999 ? ` stroke-opacity="${fmt(totalOpacity)}"` : '';
    const dash = resolveAnnotationDash(line.style, line.lineDash, 'dashed');
    const dashAttr = dash.length > 0 ? ` stroke-dasharray="${dash.join(' ')}"` : '';
    const labelOpt = normalizeAnnotationLabel(line.label);

    let coord: number | null = null;
    if (axis === 'y') {
      if (typeof line.value !== 'number' || !Number.isFinite(line.value)) return;
      coord = yScale.scale(line.value);
    } else {
      const dataIdx = resolveXAnnotationIndex(line.value, data);
      if (dataIdx === null) return;
      coord = resolveXAnnotationCoord(dataIdx, xScale);
    }
    if (coord === null || !Number.isFinite(coord)) return;

    if (isVisualHorizontalLine) {
      if (coord < plotTop - 0.5 || coord > plotBottom + 0.5) return;
      const y = Math.round(coord) + 0.5;
      const lineId = line.id || `Ref Line (Y: ${String(line.value)}${idx > 0 ? ` #${idx + 1}` : ''})`;

      els.push(
        `<line id="${escapeXml(lineId)}" x1="${fmt(plotLeft)}" y1="${fmt(y)}" x2="${fmt(plotRight)}" y2="${fmt(y)}" stroke="${escapeXml(parsedStroke.color)}"${opAttr} stroke-width="${fmt(lineWidth)}"${dashAttr} />`
      );

      if (labelOpt && labelOpt.text) {
        const align: AnnotationLabelAlign = labelOpt.align ?? 'end';
        const offset = labelOpt.offset ?? 6;
        const parsedFont = parseCssFont(labelOpt.font || fallbackFont);
        const padY = labelOpt.backgroundColor ? (labelOpt.padding?.y ?? 2) * 2 + 2 : 0;
        const estLabelH = parsedFont.fontSize + padY;
        const placeBelow = coord - offset - estLabelH < plotTop;

        const anchorX =
          align === 'start'
            ? plotLeft + 6
            : align === 'center'
              ? plotLeft + plotW / 2
              : plotRight - 6;
        const svgAlign: 'left' | 'center' | 'right' =
          align === 'start' ? 'left' : align === 'center' ? 'center' : 'right';
        const anchorY = placeBelow ? coord + offset : coord - offset;
        const svgBaseline: 'top' | 'middle' | 'bottom' = placeBelow ? 'top' : 'bottom';

        appendSvgAnnotationLabel(
          els,
          labelOpt.text,
          labelOpt.text,
          anchorX,
          anchorY,
          svgAlign,
          svgBaseline,
          labelOpt,
          baseColorStr,
          fallbackFont
        );
      }
      return;
    }

    // Visual vertical line
    if (coord < plotLeft - 0.5 || coord > plotRight + 0.5) return;
    const x = Math.round(coord) + 0.5;
    const lineId = line.id || `Ref Line (X: ${String(line.value)}${idx > 0 ? ` #${idx + 1}` : ''})`;

    els.push(
      `<line id="${escapeXml(lineId)}" x1="${fmt(x)}" y1="${fmt(plotTop)}" x2="${fmt(x)}" y2="${fmt(plotBottom)}" stroke="${escapeXml(parsedStroke.color)}"${opAttr} stroke-width="${fmt(lineWidth)}"${dashAttr} />`
    );

    if (labelOpt && labelOpt.text) {
      const align: AnnotationLabelAlign = labelOpt.align ?? 'start';
      const offset = labelOpt.offset ?? 6;
      const parsedFont = parseCssFont(labelOpt.font || fallbackFont);
      const estW = estimateSvgTextWidth(labelOpt.text, parsedFont.fontSize);
      const padX = labelOpt.backgroundColor ? (labelOpt.padding?.x ?? 6) * 2 : 0;
      const placeLeft = coord + offset + estW + padX > plotRight;

      const anchorX = placeLeft ? coord - offset : coord + offset;
      const svgAlign: 'left' | 'center' | 'right' = placeLeft ? 'right' : 'left';
      const anchorY =
        align === 'end'
          ? plotBottom - 6
          : align === 'center'
            ? plotTop + plotH / 2
            : plotTop + 6;
      const svgBaseline: 'top' | 'middle' | 'bottom' =
        align === 'end' ? 'bottom' : align === 'center' ? 'middle' : 'top';

      appendSvgAnnotationLabel(
        els,
        labelOpt.text,
        labelOpt.text,
        anchorX,
        anchorY,
        svgAlign,
        svgBaseline,
        labelOpt,
        baseColorStr,
        fallbackFont
      );
    }
  });

  if (els.length === 0) return '';
  const groupId = layer === 'behind' ? 'Annotations (Back)' : 'Annotations (Front)';
  return `<g id="${groupId}">\n    ${els.join('\n    ')}\n  </g>`;
}

/**
 * X축 및 Y축을 `<g id="Y-Axis">`, `<g id="X-Axis">` 벡터 그룹으로 변환합니다.
 */
export function buildSvgAxesGroups(
  xAxisOpt: AxisOptions | undefined,
  yAxisOpt: AxisOptions | undefined,
  xScale: BandScale,
  yScale: LinearScale,
  data: DataItem[],
  chartHeight: number,
  padding: Padding,
  horizontal: boolean = false
): string {
  const groups: string[] = [];

  if (horizontal) {
    // 1. 좌측 카테고리 Y-Axis (xAxisOpt + BandScale)
    if (xAxisOpt?.visible !== false) {
      const [start, end] = xScale.getViewport();
      const count = end - start + 1;
      if (count > 0 && data.length > 0) {
        const font = xAxisOpt?.font || '11px Pretendard, sans-serif';
        const parsedFont = parseCssFont(font);
        const labelColor = xAxisOpt?.labelColor || '#64748B';
        const labelOffset = xAxisOpt?.labelOffset ?? 8;
        const x = padding.left - labelOffset;
        const bandwidth = xScale.bandwidth();
        const step = xScale.step();

        let labelInterval = Math.max(1, Math.ceil((parsedFont.fontSize + 4) / (step || 1)));
        if (
          typeof xAxisOpt?.tickCount === 'number' &&
          Number.isFinite(xAxisOpt.tickCount) &&
          xAxisOpt.tickCount > 0
        ) {
          labelInterval = Math.max(labelInterval, Math.ceil(count / Math.max(1, Math.round(xAxisOpt.tickCount))));
        }

        const yEls: string[] = [];
        const axisColor = xAxisOpt?.color || '#1E293B';
        const axisWidth = xAxisOpt?.lineWidth ?? 1;
        if (axisWidth > 0) {
          const [r0, r1] = xScale.range();
          const parsedAxisColor = parseSvgColor(axisColor);
          yEls.push(
            `<line id="Y-Axis Line" x1="${fmt(padding.left)}" y1="${fmt(r0)}" x2="${fmt(padding.left)}" y2="${fmt(r1)}" stroke="${escapeXml(parsedAxisColor.color)}" stroke-width="${fmt(axisWidth)}" />`
          );
        }

        for (let i = start; i <= end; i += labelInterval) {
          const item = data[i];
          if (!item) continue;
          const centerY = xScale.scale(i) + bandwidth / 2;
          const text = xAxisOpt?.formatter ? xAxisOpt.formatter(item.label) : item.label;
          yEls.push(
            svgTextElement({
              id: `Y-Tick: ${text}`,
              x,
              y: centerY,
              text,
              font,
              fill: labelColor,
              align: 'right',
              baseline: 'middle',
            })
          );
        }

        const catTitleOpt = normalizeAxisTitle(xAxisOpt?.title);
        if (catTitleOpt) {
          const [r0, r1] = xScale.range();
          const plotTop = Math.min(r0, r1);
          const titleOffset = catTitleOpt.offset ?? 10;
          const titleY = Math.max(12, plotTop - titleOffset);
          yEls.push(
            svgTextElement({
              id: 'Y-Axis Title',
              x: Math.max(6, padding.left - labelOffset),
              y: titleY,
              text: catTitleOpt.text,
              font: catTitleOpt.font || font,
              fill: catTitleOpt.color || labelColor,
              align: 'left',
              baseline: 'bottom',
            })
          );
        }

        groups.push(`<g id="Y-Axis">\n    ${yEls.join('\n    ')}\n  </g>`);
      }
    }

    // 2. 하단 수치 X-Axis (yAxisOpt + LinearScale)
    if (yAxisOpt?.visible !== false) {
      const tickCount = normalizeAxisTickCount(yAxisOpt?.tickCount, 5);
      const ticks = yScale.ticks(tickCount);
      const font = yAxisOpt?.font || '11px Pretendard, sans-serif';
      const labelColor = yAxisOpt?.labelColor || '#94A3B8';
      const labelOffset = yAxisOpt?.labelOffset ?? 10;
      const y = chartHeight - padding.bottom + labelOffset;
      const [rangeX0, rangeX1] = yScale.range();

      const xEls: string[] = [];
      if (yAxisOpt?.lineWidth && yAxisOpt.lineWidth > 0) {
        const baselineY = chartHeight - padding.bottom;
        const parsedAxisColor = parseSvgColor(yAxisOpt.color || '#CBD5E1');
        xEls.push(
          `<line id="X-Axis Baseline" x1="${fmt(rangeX0)}" y1="${fmt(baselineY)}" x2="${fmt(rangeX1)}" y2="${fmt(baselineY)}" stroke="${escapeXml(parsedAxisColor.color)}" stroke-width="${fmt(yAxisOpt.lineWidth)}" />`
        );
      }

      const parsedTickFont = parseCssFont(font);
      let lastRightEdge = -Infinity;
      for (const tick of ticks) {
        const x = yScale.scale(tick);
        const text = yAxisOpt?.formatter ? yAxisOpt.formatter(tick) : tick.toLocaleString();
        const estW = estimateSvgTextWidth(text, parsedTickFont.fontSize);
        if (x - estW / 2 < lastRightEdge + 6) continue;
        lastRightEdge = x + estW / 2;
        xEls.push(
          svgTextElement({
            id: `X-Tick: ${text}`,
            x,
            y,
            text,
            font,
            fill: labelColor,
            align: 'center',
            baseline: 'top',
          })
        );
      }

      const valTitleOpt = normalizeAxisTitle(yAxisOpt?.title);
      if (valTitleOpt) {
        const parsedTitleFont = parseCssFont(valTitleOpt.font || font);
        const titleOffset = valTitleOpt.offset ?? 6;
        const desiredBottomY = y + parsedTickFont.fontSize + titleOffset + parsedTitleFont.fontSize;
        const titleY = Math.min(chartHeight - 4, desiredBottomY);
        xEls.push(
          svgTextElement({
            id: 'X-Axis Title',
            x: (rangeX0 + rangeX1) / 2,
            y: titleY,
            text: valTitleOpt.text,
            font: valTitleOpt.font || font,
            fill: valTitleOpt.color || labelColor,
            align: 'center',
            baseline: 'bottom',
          })
        );
      }

      groups.push(`<g id="X-Axis">\n    ${xEls.join('\n    ')}\n  </g>`);
    }

    return groups.join('\n  ');
  }

  // 1. Y-Axis
  if (yAxisOpt?.visible !== false) {
    const tickCount = normalizeAxisTickCount(yAxisOpt?.tickCount, 5);
    const ticks = yScale.ticks(tickCount);
    const font = yAxisOpt?.font || '11px Pretendard, sans-serif';
    const labelColor = yAxisOpt?.labelColor || '#94A3B8';
    const labelOffset = yAxisOpt?.labelOffset ?? 8;
    const x = padding.left - labelOffset;

    const yEls: string[] = [];
    if (yAxisOpt?.lineWidth && yAxisOpt.lineWidth > 0) {
      const [r0, r1] = yScale.range();
      const parsedAxisColor = parseSvgColor(yAxisOpt.color || '#CBD5E1');
      yEls.push(
        `<line id="Y-Axis Line" x1="${fmt(padding.left)}" y1="${fmt(r0)}" x2="${fmt(padding.left)}" y2="${fmt(r1)}" stroke="${escapeXml(parsedAxisColor.color)}" stroke-width="${fmt(yAxisOpt.lineWidth)}" />`
      );
    }

    for (const tick of ticks) {
      const y = yScale.scale(tick);
      const text = yAxisOpt?.formatter ? yAxisOpt.formatter(tick) : tick.toLocaleString();
      yEls.push(
        svgTextElement({
          id: `Y-Tick: ${text}`,
          x,
          y,
          text,
          font,
          fill: labelColor,
          align: 'right',
          baseline: 'middle',
        })
      );
    }

    const yTitleOpt = normalizeAxisTitle(yAxisOpt?.title);
    if (yTitleOpt) {
      const [r0, r1] = yScale.range();
      const plotTop = Math.min(r0, r1);
      const titleOffset = yTitleOpt.offset ?? 10;
      const titleY = Math.max(12, plotTop - titleOffset);
      yEls.push(
        svgTextElement({
          id: 'Y-Axis Title',
          x: Math.max(6, padding.left - labelOffset),
          y: titleY,
          text: yTitleOpt.text,
          font: yTitleOpt.font || font,
          fill: yTitleOpt.color || labelColor,
          align: 'left',
          baseline: 'bottom',
        })
      );
    }

    groups.push(`<g id="Y-Axis">\n    ${yEls.join('\n    ')}\n  </g>`);
  }

  // 2. X-Axis
  if (xAxisOpt?.visible !== false) {
    const [start, end] = xScale.getViewport();
    const count = end - start + 1;
    if (count > 0) {
      const font = xAxisOpt?.font || '11px Pretendard, sans-serif';
      const labelColor = xAxisOpt?.labelColor || '#64748B';
      const labelOffset = xAxisOpt?.labelOffset ?? 10;
      const y = chartHeight - padding.bottom + labelOffset;
      const [rangeX0, rangeX1] = xScale.range();

      const xEls: string[] = [];
      const axisColor = xAxisOpt?.color || '#1E293B';
      const axisWidth = xAxisOpt?.lineWidth ?? 1;
      if (axisWidth > 0) {
        const baselineY = chartHeight - padding.bottom;
        const parsedAxisColor = parseSvgColor(axisColor);
        xEls.push(
          `<line id="X-Axis Baseline" x1="${fmt(rangeX0)}" y1="${fmt(baselineY)}" x2="${fmt(rangeX1)}" y2="${fmt(baselineY)}" stroke="${escapeXml(parsedAxisColor.color)}" stroke-width="${fmt(axisWidth)}" />`
        );
      }

      const sampleText = data[start]?.label || 'Sample';
      const approxTextWidth = sampleText.length * 6.5;
      const bandwidth = xScale.bandwidth();
      const step = xScale.step();
      const minSpacing = approxTextWidth + 12;
      let labelInterval = Math.max(1, Math.ceil(minSpacing / (step || 1)));
      if (
        typeof xAxisOpt?.tickCount === 'number' &&
        Number.isFinite(xAxisOpt.tickCount) &&
        xAxisOpt.tickCount > 0
      ) {
        const desiredCount = Math.max(1, Math.round(xAxisOpt.tickCount));
        labelInterval = Math.max(labelInterval, Math.ceil(count / desiredCount));
      }

      for (let i = start; i <= end; i += labelInterval) {
        const item = data[i];
        if (!item) continue;
        const barX = xScale.scale(i);
        const centerX = barX + bandwidth / 2;
        const text = xAxisOpt?.formatter ? xAxisOpt.formatter(item.label) : item.label;
        xEls.push(
          svgTextElement({
            id: `X-Tick: ${text}`,
            x: centerX,
            y,
            text,
            font,
            fill: labelColor,
            align: 'center',
            baseline: 'top',
          })
        );
      }

      const xTitleOpt = normalizeAxisTitle(xAxisOpt?.title);
      if (xTitleOpt) {
        const parsedTickFont = parseCssFont(font);
        const parsedTitleFont = parseCssFont(xTitleOpt.font || font);
        const titleOffset = xTitleOpt.offset ?? 6;
        const desiredBottomY = y + parsedTickFont.fontSize + titleOffset + parsedTitleFont.fontSize;
        const titleY = Math.min(chartHeight - 4, desiredBottomY);
        xEls.push(
          svgTextElement({
            id: 'X-Axis Title',
            x: (rangeX0 + rangeX1) / 2,
            y: titleY,
            text: xTitleOpt.text,
            font: xTitleOpt.font || font,
            fill: xTitleOpt.color || labelColor,
            align: 'center',
            baseline: 'bottom',
          })
        );
      }

      groups.push(`<g id="X-Axis">\n    ${xEls.join('\n    ')}\n  </g>`);
    }
  }

  return groups.join('\n  ');
}

/**
 * 듀얼 Y축 차트 전용: 우측 보조 Y축을 `<g id="Right Y-Axis">` SVG 벡터 그룹으로 변환합니다.
 */
export function buildSvgRightYAxisGroup(
  rightYAxisOpt: AxisOptions | undefined,
  rightYScale: LinearScale,
  chartWidth: number,
  padding: Padding
): string {
  if (rightYAxisOpt?.visible === false) return '';

  const tickCount = normalizeAxisTickCount(rightYAxisOpt?.tickCount, 5);
  const ticks = rightYScale.ticks(tickCount);
  const font = rightYAxisOpt?.font || '11px Pretendard, sans-serif';
  const labelColor = rightYAxisOpt?.labelColor || '#94A3B8';
  const labelOffset = rightYAxisOpt?.labelOffset ?? 8;
  const axisX = chartWidth - padding.right;
  const x = axisX + labelOffset;

  const els: string[] = [];
  if (rightYAxisOpt?.lineWidth && rightYAxisOpt.lineWidth > 0) {
    const [r0, r1] = rightYScale.range();
    const parsedAxisColor = parseSvgColor(rightYAxisOpt.color || '#CBD5E1');
    els.push(
      `<line id="Right Y-Axis Line" x1="${fmt(axisX)}" y1="${fmt(r0)}" x2="${fmt(axisX)}" y2="${fmt(r1)}" stroke="${escapeXml(parsedAxisColor.color)}" stroke-width="${fmt(rightYAxisOpt.lineWidth)}" />`
    );
  }

  for (const tick of ticks) {
    const y = rightYScale.scale(tick);
    const text = rightYAxisOpt?.formatter ? rightYAxisOpt.formatter(tick) : tick.toLocaleString();
    els.push(
      svgTextElement({
        id: `Right Y-Tick: ${text}`,
        x,
        y,
        text,
        font,
        fill: labelColor,
        align: 'left',
        baseline: 'middle',
      })
    );
  }

  const titleOpt = normalizeAxisTitle(rightYAxisOpt?.title);
  if (titleOpt) {
    const [r0, r1] = rightYScale.range();
    const plotTop = Math.min(r0, r1);
    const titleOffset = titleOpt.offset ?? 10;
    const titleY = Math.max(12, plotTop - titleOffset);
    els.push(
      svgTextElement({
        id: 'Right Y-Axis Title',
        x: Math.min(chartWidth - 6, chartWidth - 8),
        y: titleY,
        text: titleOpt.text,
        font: titleOpt.font || font,
        fill: titleOpt.color || labelColor,
        align: 'right',
        baseline: 'bottom',
      })
    );
  }

  return `<g id="Right Y-Axis">\n    ${els.join('\n    ')}\n  </g>`;
}

/**
 * 범례(Legend) 항목들을 `<g id="Legend">` 벡터 그룹으로 변환합니다.
 */
export function buildSvgLegendGroup(
  items: LegendItem[],
  legendOpt: boolean | LegendOptions | undefined,
  chartWidth: number,
  chartHeight: number
): string {
  if (legendOpt === false || items.length === 0) return '';
  const opts: LegendOptions = typeof legendOpt === 'object' ? legendOpt : {};
  if (opts.visible === false) return '';

  const { side, align } = parseLegendAnchor(opts.position, opts.align ?? 'end');
  const shape = opts.markerShape || 'rounded';
  const fontSize = opts.fontSize ?? 12;
  const fontFamily = opts.fontFamily || 'Pretendard, sans-serif';
  const fontWeight = opts.fontWeight ?? 500;
  const textColor = opts.textColor || '#E2E8F0';
  const inactiveColor = opts.inactiveColor || '#64748B';
  const maxItems = opts.maxItems ?? 12;
  const visibleItems = items.slice(0, maxItems);

  const itemWidths = visibleItems.map((it) => {
    const label = opts.formatter ? opts.formatter(it) : it.label;
    return 16 + label.length * (fontSize * 0.62) + 16;
  });

  const els: string[] = [];

  if (side === 'top' || side === 'bottom') {
    const totalW = itemWidths.reduce((a, b) => a + b, 0);
    let curX = Math.max(16, (chartWidth - totalW) / 2);
    if (align === 'start') {
      curX = 16;
    } else if (align === 'end') {
      curX = Math.max(16, chartWidth - totalW - 16);
    }
    const centerY = side === 'top' ? 18 : chartHeight - 16;

    visibleItems.forEach((it, idx) => {
      const isActive = it.active !== false;
      const color = isActive ? it.color : inactiveColor;
      const label = opts.formatter ? opts.formatter(it) : it.label;
      const parsedMarker = parseSvgColor(color);
      const markerOpacityAttr =
        parsedMarker.opacity < 0.999 ? ` fill-opacity="${fmt(parsedMarker.opacity)}"` : '';

      let markerEl = '';
      if (shape === 'circle') {
        markerEl = `<circle id="Marker: ${escapeXml(label)}" cx="${fmt(curX + 5)}" cy="${fmt(centerY)}" r="5" fill="${escapeXml(parsedMarker.color)}"${markerOpacityAttr} />`;
      } else if (shape === 'line') {
        markerEl = `<rect id="Marker: ${escapeXml(label)}" x="${fmt(curX)}" y="${fmt(centerY - 1.5)}" width="12" height="3" rx="1.5" fill="${escapeXml(parsedMarker.color)}"${markerOpacityAttr} />`;
      } else {
        const rx = shape === 'rounded' ? 3 : 0;
        markerEl = `<rect id="Marker: ${escapeXml(label)}" x="${fmt(curX)}" y="${fmt(centerY - 5)}" width="10" height="10" rx="${rx}" fill="${escapeXml(parsedMarker.color)}"${markerOpacityAttr} />`;
      }

      const textEl = svgTextElement({
        id: `Label: ${escapeXml(label)}`,
        x: curX + 16,
        y: centerY,
        text: label,
        font: `${fontWeight} ${fontSize}px ${fontFamily}`,
        fill: isActive ? textColor : inactiveColor,
        align: 'left',
        baseline: 'middle',
      });

      els.push(`<g id="Legend Item: ${escapeXml(label)}">${markerEl}${textEl}</g>`);
      curX += itemWidths[idx];
    });
  } else {
    const maxItemW = Math.min(136, Math.max(84, ...itemWidths));
    const startX = side === 'left' ? 16 : Math.max(16, chartWidth - maxItemW - 8);
    const totalH = visibleItems.length * 22;
    let curY = Math.max(24, (chartHeight - totalH) / 2);
    if (align === 'start') {
      curY = 24;
    } else if (align === 'end') {
      curY = Math.max(24, chartHeight - totalH - 12);
    }

    visibleItems.forEach((it) => {
      const isActive = it.active !== false;
      const color = isActive ? it.color : inactiveColor;
      const label = opts.formatter ? opts.formatter(it) : it.label;
      const parsedMarker = parseSvgColor(color);
      const markerOpacityAttr =
        parsedMarker.opacity < 0.999 ? ` fill-opacity="${fmt(parsedMarker.opacity)}"` : '';

      let markerEl = '';
      if (shape === 'circle') {
        markerEl = `<circle id="Marker: ${escapeXml(label)}" cx="${fmt(startX + 5)}" cy="${fmt(curY)}" r="5" fill="${escapeXml(parsedMarker.color)}"${markerOpacityAttr} />`;
      } else if (shape === 'line') {
        markerEl = `<rect id="Marker: ${escapeXml(label)}" x="${fmt(startX)}" y="${fmt(curY - 1.5)}" width="12" height="3" rx="1.5" fill="${escapeXml(parsedMarker.color)}"${markerOpacityAttr} />`;
      } else {
        const rx = shape === 'rounded' ? 3 : 0;
        markerEl = `<rect id="Marker: ${escapeXml(label)}" x="${fmt(startX)}" y="${fmt(curY - 5)}" width="10" height="10" rx="${rx}" fill="${escapeXml(parsedMarker.color)}"${markerOpacityAttr} />`;
      }

      const textEl = svgTextElement({
        id: `Label: ${escapeXml(label)}`,
        x: startX + 16,
        y: curY,
        text: label,
        font: `${fontWeight} ${fontSize}px ${fontFamily}`,
        fill: isActive ? textColor : inactiveColor,
        align: 'left',
        baseline: 'middle',
      });

      els.push(`<g id="Legend Item: ${escapeXml(label)}">${markerEl}${textEl}</g>`);
      curY += 22;
    });
  }

  return `<g id="Legend">\n    ${els.join('\n    ')}\n  </g>`;
}

/**
 * 빈 데이터 상태(Empty State)를 피그마 호환 `<g id="Empty State">` 벡터 그룹으로 변환합니다.
 */
export function buildSvgEmptyStateGroup(
  options: boolean | string | EmptyStateOptions | undefined,
  width: number,
  height: number,
  padding: Padding,
  chartKind: EmptyStateChartKind = 'cartesian',
  defaultFont?: string,
  defaultSubFont?: string
): string {
  const norm = normalizeEmptyStateOptions(options);
  if (!norm.enabled || width <= 0 || height <= 0) return '';

  const plotLeft = padding.left;
  const plotRight = Math.max(plotLeft + 20, width - padding.right);
  const plotTop = padding.top;
  const plotBottom = Math.max(plotTop + 20, height - padding.bottom);
  const plotW = plotRight - plotLeft;
  const plotH = plotBottom - plotTop;
  const centerX = plotLeft + plotW / 2;
  const centerY = plotTop + plotH / 2;

  const els: string[] = [];

  if (norm.showGrid && plotW >= 40 && plotH >= 40) {
    const parsedGuide = parseSvgColor(norm.guideColor);
    if (chartKind === 'cartesian') {
      const lineOp = fmt(parsedGuide.opacity * 0.55);
      const lineCount = 4;
      for (let i = 0; i < lineCount; i++) {
        const y = Math.round(plotTop + plotH * (i / lineCount)) + 0.5;
        els.push(
          `<line id="Empty Guide Line (${i})" x1="${fmt(plotLeft)}" y1="${fmt(y)}" x2="${fmt(plotRight)}" y2="${fmt(y)}" stroke="${escapeXml(parsedGuide.color)}" stroke-opacity="${lineOp}" stroke-width="1" stroke-dasharray="4 4" />`
        );
      }
      const baseY = Math.round(plotBottom) + 0.5;
      els.push(
        `<line id="Empty Guide Baseline" x1="${fmt(plotLeft)}" y1="${fmt(baseY)}" x2="${fmt(plotRight)}" y2="${fmt(baseY)}" stroke="${escapeXml(parsedGuide.color)}" stroke-opacity="${fmt(parsedGuide.opacity * 0.75)}" stroke-width="1" />`
      );
    } else if (chartKind === 'circular') {
      const radius = Math.max(24, Math.min(plotW, plotH) * 0.36);
      els.push(
        `<circle id="Empty Guide Ring" cx="${fmt(centerX)}" cy="${fmt(centerY)}" r="${fmt(radius)}" fill="none" stroke="${escapeXml(parsedGuide.color)}" stroke-opacity="${fmt(parsedGuide.opacity * 0.5)}" stroke-width="1.5" stroke-dasharray="5 5" />`
      );
    } else if (chartKind === 'funnel') {
      const ratios = [0.76, 0.54, 0.34];
      const barH = Math.min(26, Math.max(14, (plotH - 24) / 4));
      const gap = 8;
      const totalH = ratios.length * barH + (ratios.length - 1) * gap;
      const startY = centerY - totalH / 2;
      for (let i = 0; i < ratios.length; i++) {
        const bw = plotW * ratios[i];
        const bx = centerX - bw / 2;
        const by = startY + i * (barH + gap);
        els.push(
          `<rect id="Empty Guide Stage (${i + 1})" x="${fmt(bx)}" y="${fmt(by)}" width="${fmt(bw)}" height="${fmt(barH)}" rx="6" ry="6" fill="none" stroke="${escapeXml(parsedGuide.color)}" stroke-opacity="${fmt(parsedGuide.opacity * 0.45)}" stroke-width="1" stroke-dasharray="4 4" />`
        );
      }
    } else if (chartKind === 'radar') {
      const radius = Math.max(24, Math.min(plotW, plotH) * 0.36);
      const sides = 6;
      const ringOp = fmt(parsedGuide.opacity * 0.45);
      for (let lv = 1; lv <= 3; lv++) {
        const r = (radius * lv) / 3;
        const pts: string[] = [];
        for (let i = 0; i < sides; i++) {
          const angle = -Math.PI / 2 + (i * Math.PI * 2) / sides;
          pts.push(`${fmt(centerX + Math.cos(angle) * r)},${fmt(centerY + Math.sin(angle) * r)}`);
        }
        els.push(
          `<polygon id="Empty Guide Web (${lv})" points="${pts.join(' ')}" fill="none" stroke="${escapeXml(parsedGuide.color)}" stroke-opacity="${ringOp}" stroke-width="1" stroke-dasharray="4 4" />`
        );
      }
      const spokeOp = fmt(parsedGuide.opacity * 0.32);
      for (let i = 0; i < sides; i++) {
        const angle = -Math.PI / 2 + (i * Math.PI * 2) / sides;
        els.push(
          `<line id="Empty Guide Spoke (${i + 1})" x1="${fmt(centerX)}" y1="${fmt(centerY)}" x2="${fmt(centerX + Math.cos(angle) * radius)}" y2="${fmt(centerY + Math.sin(angle) * radius)}" stroke="${escapeXml(parsedGuide.color)}" stroke-opacity="${spokeOp}" stroke-width="1" />`
        );
      }
    }
  }

  const mainFont = norm.font || defaultFont || '600 13px Pretendard, Inter, sans-serif';
  const subFont = norm.subtextFont || defaultSubFont || '400 11px Pretendard, Inter, sans-serif';
  const hasSub = Boolean(norm.subtext);

  els.push(
    svgTextElement({
      id: 'Empty State Title',
      x: centerX,
      y: hasSub ? centerY - 9 : centerY,
      text: norm.text,
      font: mainFont,
      fill: norm.color,
      align: 'center',
      baseline: 'middle',
    })
  );

  if (hasSub) {
    els.push(
      svgTextElement({
        id: 'Empty State Subtitle',
        x: centerX,
        y: centerY + 11,
        text: norm.subtext,
        font: subFont,
        fill: norm.subtextColor,
        align: 'center',
        baseline: 'middle',
      })
    );
  }

  return `<g id="Empty State">\n    ${els.join('\n    ')}\n  </g>`;
}

/**
 * 최종 SVG 루트 문서를 조립하여 반환합니다.
 */
export function wrapSvgDocument(params: {
  width: number;
  height: number;
  defs: string[];
  body: string[];
  backgroundColor?: string;
  backgroundRadius?: number;
}): string {
  const { width, height, defs, body, backgroundColor, backgroundRadius = 0 } = params;
  const defsBlock = defs.length > 0 ? `\n  <defs>\n    ${defs.join('\n    ')}\n  </defs>` : '';

  let bgBlock = '';
  if (backgroundColor && backgroundColor !== 'transparent' && backgroundColor !== 'none') {
    const parsedBg = parseSvgColor(backgroundColor);
    const rxAttr = backgroundRadius > 0 ? ` rx="${fmt(backgroundRadius)}" ry="${fmt(backgroundRadius)}"` : '';
    const opAttr = parsedBg.opacity < 0.999 ? ` fill-opacity="${fmt(parsedBg.opacity)}"` : '';
    bgBlock = `\n  <rect id="Chart Background" x="0" y="0" width="${fmt(width)}" height="${fmt(height)}"${rxAttr} fill="${escapeXml(parsedBg.color)}"${opAttr} />`;
  }

  const contentBlock = body.filter(Boolean).join('\n  ');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${fmt(width)}" height="${fmt(height)}" viewBox="0 0 ${fmt(width)} ${fmt(height)}" fill="none">${defsBlock}${bgBlock}\n  ${contentBlock}\n</svg>`;
}
