/**
 * @fileoverview 방사형(Radar / Spider) 차트 시리즈 렌더러 (RadarSeries)
 *
 * Canvas 2D 렌더링(배경 거미줄 격자, 다각형/곡선 영역, 꼭짓점 포인트, 축·눈금·데이터 라벨,
 * 호버 인터랙션 레이어) 및 Figma 호환 순수 벡터 SVG 직렬화를 담당합니다.
 */

import type {
  DataItem,
  LinePointStyleOptions,
  Padding,
  RadarLabelOptions,
  RadarPointGeometry,
  RadarSeriesGeometry,
  RadarStyleOptions,
} from '../types';
import { LinearScale } from '../scale/LinearScale';
import { resolveGridLineDash } from '../components/Grid';
import { DEFAULT_PALETTE } from './PieSeries';
import { resolveColor } from '../utils/tokens';
import { escapeXml, fmt, parseSvgColor, svgTextElement } from '../utils/svg';

/**
 * 정규화된 단일 방사형 시리즈 입력 모델
 */
export interface NormalizedRadarSeries {
  key: string;
  name: string;
  data: DataItem[];
  color: string;
  fillColor: string;
  fillOpacity: number;
  lineWidth: number;
  dash?: number[];
  showPoints: boolean;
}

/**
 * 계산된 방사형 차트 전체 레이아웃 기하 정보
 */
export interface RadarLayoutGeometry {
  cx: number;
  cy: number;
  maxRadius: number;
  axisCount: number;
  axisLabels: string[];
  angles: number[];
  levels: number;
  minValue: number;
  maxValue: number;
  series: RadarSeriesGeometry[];
}

export class RadarSeries {
  private radarOptions: RadarStyleOptions;
  private pointOptions: LinePointStyleOptions;
  private labelOptions: RadarLabelOptions;
  private defaultFont?: string;

  constructor(
    radarOptions?: RadarStyleOptions,
    pointOptions?: LinePointStyleOptions,
    labelOptions?: RadarLabelOptions,
    defaultFont?: string
  ) {
    this.radarOptions = radarOptions || {};
    this.pointOptions = pointOptions || {};
    this.labelOptions = labelOptions || {};
    this.defaultFont = defaultFont;
  }

  public updateOptions(
    radarOptions?: RadarStyleOptions,
    pointOptions?: LinePointStyleOptions,
    labelOptions?: RadarLabelOptions,
    defaultFont?: string
  ): void {
    if (radarOptions !== undefined) this.radarOptions = radarOptions;
    if (pointOptions !== undefined) this.pointOptions = pointOptions;
    if (labelOptions !== undefined) this.labelOptions = labelOptions;
    if (defaultFont !== undefined) this.defaultFont = defaultFont;
  }

  /**
   * 시리즈 인덱스에 해당하는 기본 팔레트 색상을 해석합니다.
   */
  public resolveSeriesColor(index: number, explicitColor?: string): string {
    if (explicitColor) return resolveColor(explicitColor);
    const palette =
      this.radarOptions.colors && this.radarOptions.colors.length > 0
        ? this.radarOptions.colors
        : DEFAULT_PALETTE;
    return resolveColor(palette[index % palette.length]);
  }

  /**
   * 동심 격자 단계 수(2 ~ 10)를 안전하게 클램핑합니다.
   */
  private getLevels(): number {
    const raw = this.radarOptions.levels ?? 5;
    if (!Number.isFinite(raw)) return 5;
    return Math.max(2, Math.min(10, Math.round(raw)));
  }

  /**
   * 첫 번째 축 시작 각도(라디안)를 반환합니다 (기본 -90도 = 12시 방향).
   */
  private getStartAngleRad(): number {
    const deg = this.radarOptions.startAngle ?? -90;
    const safeDeg = Number.isFinite(deg) ? deg : -90;
    return (safeDeg * Math.PI) / 180;
  }

  /**
   * 데이터와 컨테이너 치수로부터 중심점, 최대 반지름, 도메인(min/max), 시리즈 꼭짓점 좌표를 산출합니다.
   */
  public calculateLayout(
    seriesList: NormalizedRadarSeries[],
    axisLabels: string[],
    width: number,
    height: number,
    padding: Padding,
    animationProgress: number = 1
  ): RadarLayoutGeometry {
    const plotLeft = padding.left;
    const plotRight = Math.max(plotLeft + 20, width - padding.right);
    const plotTop = padding.top;
    const plotBottom = Math.max(plotTop + 20, height - padding.bottom);
    const plotW = plotRight - plotLeft;
    const plotH = plotBottom - plotTop;
    const cx = plotLeft + plotW / 2;
    const cy = plotTop + plotH / 2;

    const axisCount = axisLabels.length;
    const levels = this.getLevels();
    const startAngleRad = this.getStartAngleRad();

    const angles: number[] = [];
    for (let i = 0; i < axisCount; i++) {
      angles.push(startAngleRad + (i * Math.PI * 2) / Math.max(1, axisCount));
    }

    // 축 외곽 라벨이 잘리지 않도록 라벨 표시 여부와 길이에 비례한 안전 여유 반지름 확보
    const axisLabelVisible = this.radarOptions.axisLabels?.visible !== false;
    const axisLabelOffset = this.radarOptions.axisLabels?.offset ?? 14;
    const maxLabelChars = axisLabels.reduce((max, lbl) => Math.max(max, lbl.length), 0);
    const horizontalLabelReserve = axisLabelVisible
      ? Math.min(plotW * 0.24, Math.max(28, maxLabelChars * 6.5 + axisLabelOffset + 6))
      : 10;
    const verticalLabelReserve = axisLabelVisible ? Math.max(24, axisLabelOffset + 14) : 10;

    const availRadiusX = Math.max(16, plotW / 2 - horizontalLabelReserve);
    const availRadiusY = Math.max(16, plotH / 2 - verticalLabelReserve);
    const maxRadius = Math.max(16, Math.min(availRadiusX, availRadiusY));

    // 최소/최대 도메인 계산
    const minValue =
      typeof this.radarOptions.minValue === 'number' && Number.isFinite(this.radarOptions.minValue)
        ? this.radarOptions.minValue
        : 0;

    let maxValue: number;
    if (
      typeof this.radarOptions.maxValue === 'number' &&
      Number.isFinite(this.radarOptions.maxValue) &&
      this.radarOptions.maxValue > minValue
    ) {
      maxValue = this.radarOptions.maxValue;
    } else {
      let dataMax = minValue;
      for (const s of seriesList) {
        for (const item of s.data) {
          if (Number.isFinite(item.value) && item.value > dataMax) {
            dataMax = item.value;
          }
        }
      }
      if (dataMax <= minValue) {
        maxValue = minValue + 100;
      } else {
        const helperScale = new LinearScale().domain([minValue, dataMax]).nice(levels);
        const niceMax = helperScale.domain()[1];
        maxValue = Number.isFinite(niceMax) && niceMax > minValue ? niceMax : dataMax;
      }
    }

    const valueSpan = Math.max(1e-9, maxValue - minValue);
    const clampedProgress = Math.max(0, Math.min(1.15, animationProgress));

    const computedSeries: RadarSeriesGeometry[] = seriesList.map((s) => {
      const points: RadarPointGeometry[] = [];
      for (let i = 0; i < axisCount; i++) {
        const rawItem = s.data[i] || { label: axisLabels[i], value: minValue };
        const safeVal = Number.isFinite(rawItem.value) ? rawItem.value : minValue;
        const normalized = Math.max(0, Math.min(1, (safeVal - minValue) / valueSpan));
        const radius = normalized * maxRadius * clampedProgress;
        const angle = angles[i];
        const x = cx + Math.cos(angle) * radius;
        const y = cy + Math.sin(angle) * radius;

        points.push({
          x,
          y,
          angle,
          radius,
          value: safeVal,
          axisIndex: i,
          axisLabel: axisLabels[i],
          item: rawItem,
          seriesKey: s.key,
          seriesName: s.name,
          color: s.color,
        });
      }

      return {
        key: s.key,
        name: s.name,
        color: s.color,
        fillColor: s.fillColor,
        fillOpacity: s.fillOpacity,
        lineWidth: s.lineWidth,
        dash: s.dash,
        showPoints: s.showPoints,
        points,
      };
    });

    return {
      cx,
      cy,
      maxRadius,
      axisCount,
      axisLabels,
      angles,
      levels,
      minValue,
      maxValue,
      series: computedSeries,
    };
  }

  /**
   * 배경 거미줄 격자, 방사축선, 단계 수치 눈금, 외곽 카테고리 라벨을 `background` 레이어에 렌더링합니다.
   */
  public renderBackground(ctx: CanvasRenderingContext2D, layout: RadarLayoutGeometry): void {
    const { cx, cy, maxRadius, axisCount, axisLabels, angles, levels, minValue, maxValue } = layout;
    if (axisCount === 0 || maxRadius <= 0) return;

    const shape = this.radarOptions.shape || 'polygon';
    const gridOpt = this.radarOptions.grid || {};
    const axisLabelOpt = this.radarOptions.axisLabels || {};
    const tickLabelOpt = this.radarOptions.tickLabels || {};

    // 1. 배경 격자 및 교차 음영
    if (gridOpt.visible !== false) {
      ctx.save();

      // 1-1. 동심 교차 음영 채우기 (바깥 링부터 안쪽 링으로 채워 겹침 없이 깔끔하게 표현)
      if (gridOpt.alternateFill) {
        const altColor = resolveColor(gridOpt.alternateColor || 'rgba(148, 163, 184, 0.06)');
        for (let lv = levels; lv >= 1; lv--) {
          if (lv % 2 === 1) continue;
          const rOuter = (maxRadius * lv) / levels;
          const rInner = (maxRadius * (lv - 1)) / levels;

          ctx.save();
          ctx.beginPath();
          if (shape === 'circle' || axisCount < 3) {
            ctx.arc(cx, cy, rOuter, 0, Math.PI * 2, false);
            if (rInner > 0) {
              ctx.moveTo(cx + rInner, cy);
              ctx.arc(cx, cy, rInner, 0, Math.PI * 2, true);
            }
          } else {
            for (let i = 0; i < axisCount; i++) {
              const px = cx + Math.cos(angles[i]) * rOuter;
              const py = cy + Math.sin(angles[i]) * rOuter;
              if (i === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            ctx.closePath();
            if (rInner > 0) {
              for (let i = axisCount - 1; i >= 0; i--) {
                const px = cx + Math.cos(angles[i]) * rInner;
                const py = cy + Math.sin(angles[i]) * rInner;
                if (i === axisCount - 1) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
              }
              ctx.closePath();
            }
          }
          ctx.fillStyle = altColor;
          ctx.fill('evenodd');
          ctx.restore();
        }
      }

      // 1-2. 동심 격자선
      const gridColor = resolveColor(gridOpt.color || 'var(--outline)');
      const gridOpacity = gridOpt.opacity ?? 1;
      const gridDash = resolveGridLineDash(gridOpt, []);
      ctx.strokeStyle = gridColor;
      ctx.lineWidth = gridOpt.lineWidth ?? 1;
      ctx.globalAlpha = gridOpacity;
      ctx.setLineDash(gridDash);

      for (let lv = 1; lv <= levels; lv++) {
        const r = (maxRadius * lv) / levels;
        ctx.beginPath();
        if (shape === 'circle' || axisCount < 3) {
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
        } else {
          for (let i = 0; i < axisCount; i++) {
            const px = cx + Math.cos(angles[i]) * r;
            const py = cy + Math.sin(angles[i]) * r;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
        }
        ctx.stroke();
      }

      // 1-3. 중심 방사축선 (Spokes)
      if (gridOpt.spokesVisible !== false) {
        ctx.setLineDash([]);
        ctx.globalAlpha = gridOpacity * 0.85;
        for (let i = 0; i < axisCount; i++) {
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + Math.cos(angles[i]) * maxRadius, cy + Math.sin(angles[i]) * maxRadius);
          ctx.stroke();
        }
      }

      ctx.restore();
    }

    // 2. 단계 수치 눈금 라벨 (첫 번째 축 방향을 따라 표시)
    if (tickLabelOpt.visible !== false && maxRadius >= 40) {
      ctx.save();
      const tickFont =
        tickLabelOpt.font ||
        this.defaultFont?.replace(/\b\d+px/, '10px') ||
        '500 10px Pretendard, Inter, -apple-system, sans-serif';
      ctx.font = tickFont;
      ctx.fillStyle = resolveColor(tickLabelOpt.color || 'var(--on-surface-low)');
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';

      const refAngle = angles[0] ?? -Math.PI / 2;
      for (let lv = 1; lv <= levels; lv++) {
        const r = (maxRadius * lv) / levels;
        const val = minValue + ((maxValue - minValue) * lv) / levels;
        const formatted = tickLabelOpt.formatter
          ? tickLabelOpt.formatter(val)
          : Number.isInteger(val)
            ? val.toLocaleString()
            : Number(val.toFixed(1)).toLocaleString();
        const tx = cx + Math.cos(refAngle) * r + 5;
        const ty = cy + Math.sin(refAngle) * r;
        ctx.fillText(formatted, tx, ty);
      }
      ctx.restore();
    }

    // 3. 각 축 외곽 카테고리 라벨
    if (axisLabelOpt.visible !== false) {
      ctx.save();
      const axisFont =
        axisLabelOpt.font ||
        this.defaultFont ||
        '600 11px Pretendard, Inter, -apple-system, sans-serif';
      ctx.font = axisFont;
      ctx.fillStyle = resolveColor(axisLabelOpt.color || 'var(--on-surface-mid)');
      const offset = axisLabelOpt.offset ?? 14;

      for (let i = 0; i < axisCount; i++) {
        const angle = angles[i];
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const lx = cx + cos * (maxRadius + offset);
        const ly = cy + sin * (maxRadius + offset);
        const rawLabel = axisLabels[i];
        const label = axisLabelOpt.formatter ? axisLabelOpt.formatter(rawLabel, i) : rawLabel;

        ctx.textAlign = cos > 0.22 ? 'left' : cos < -0.22 ? 'right' : 'center';
        ctx.textBaseline = sin > 0.35 ? 'top' : sin < -0.35 ? 'bottom' : 'middle';
        ctx.fillText(label, lx, ly);
      }
      ctx.restore();
    }
  }

  /**
   * 닫힌 다각형 또는 부드러운 닫힌 카디널 스플라인 경로를 Canvas 2D 컨텍스트에 기록합니다.
   */
  private traceRadarPolygonPath(
    ctx: CanvasRenderingContext2D,
    points: RadarPointGeometry[],
    curve: 'linear' | 'smooth'
  ): void {
    const n = points.length;
    if (n === 0) return;

    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);

    if (n === 1) return;

    if (curve === 'smooth' && n >= 3) {
      const tension = 0.22;
      for (let i = 0; i < n; i++) {
        const p0 = points[(i - 1 + n) % n];
        const p1 = points[i];
        const p2 = points[(i + 1) % n];
        const p3 = points[(i + 2) % n];

        const cp1x = p1.x + (p2.x - p0.x) * tension;
        const cp1y = p1.y + (p2.y - p0.y) * tension;
        const cp2x = p2.x - (p3.x - p1.x) * tension;
        const cp2y = p2.y - (p3.y - p1.y) * tension;

        ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, p2.x, p2.y);
      }
    } else {
      for (let i = 1; i < n; i++) {
        ctx.lineTo(points[i].x, points[i].y);
      }
    }

    if (n >= 3) {
      ctx.closePath();
    }
  }

  /**
   * 방사형 다각형 시리즈(채우기, 외곽선, 꼭짓점 포인트, 데이터 수치 라벨)를 `series` 레이어에 렌더링합니다.
   */
  public renderSeries(
    ctx: CanvasRenderingContext2D,
    layout: RadarLayoutGeometry,
    options?: {
      hoveredLegendKey?: string | null;
      selectedIndex?: number | null;
      selectedSeriesKey?: string | null;
      dimOpacity?: number;
      animationProgress?: number;
    }
  ): void {
    const { series, cx, cy } = layout;
    if (series.length === 0) return;

    const curve = this.radarOptions.curve || 'linear';
    const hoveredLegendKey = options?.hoveredLegendKey ?? null;
    const selectedIndex = options?.selectedIndex ?? null;
    const selectedSeriesKey = options?.selectedSeriesKey ?? null;
    const dimOpacity = options?.dimOpacity ?? 0.28;
    const animationProgress = options?.animationProgress ?? 1;
    const isMulti = series.length > 1;

    const pointRadius = this.pointOptions.radius ?? 3.5;
    const pointBorderWidth = this.pointOptions.borderWidth ?? 2;

    // 1. 각 시리즈의 영역 채우기 + 외곽선 + 꼭짓점 포인트
    for (const s of series) {
      if (s.points.length === 0) continue;

      let seriesAlpha = 1;
      if (hoveredLegendKey !== null && s.key !== hoveredLegendKey) {
        seriesAlpha = Math.min(seriesAlpha, 0.22);
      }
      if (isMulti && selectedSeriesKey !== null && s.key !== selectedSeriesKey) {
        seriesAlpha = Math.min(seriesAlpha, dimOpacity);
      }

      const isEmphasized =
        (hoveredLegendKey !== null && s.key === hoveredLegendKey) ||
        (isMulti && selectedSeriesKey !== null && s.key === selectedSeriesKey);

      ctx.save();
      this.traceRadarPolygonPath(ctx, s.points, curve);

      // 채우기
      if (s.points.length >= 3 && s.fillOpacity > 0) {
        ctx.save();
        ctx.fillStyle = s.fillColor;
        ctx.globalAlpha = Math.min(1, s.fillOpacity * (isEmphasized ? 1.35 : 1) * seriesAlpha);
        ctx.fill();
        ctx.restore();
      }

      // 외곽선
      ctx.save();
      ctx.strokeStyle = s.color;
      ctx.lineWidth = isEmphasized ? s.lineWidth + 0.8 : s.lineWidth;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.globalAlpha = seriesAlpha;
      if (s.dash && s.dash.length > 0) {
        ctx.setLineDash(s.dash);
      }
      ctx.stroke();
      ctx.restore();

      // 꼭짓점 포인트 마커
      if (s.showPoints) {
        for (const pt of s.points) {
          const isSelectedPoint =
            selectedIndex !== null &&
            pt.axisIndex === selectedIndex &&
            (!isMulti || selectedSeriesKey === null || selectedSeriesKey === s.key);
          const pointAlpha =
            selectedIndex !== null && !isSelectedPoint
              ? Math.min(seriesAlpha, dimOpacity)
              : seriesAlpha;

          const fillCol =
            typeof this.pointOptions.fill === 'function'
              ? resolveColor(this.pointOptions.fill(pt.item, pt.axisIndex))
              : resolveColor(this.pointOptions.fill || '#FFFFFF');
          const strokeCol =
            typeof this.pointOptions.borderColor === 'function'
              ? resolveColor(this.pointOptions.borderColor(pt.item, pt.axisIndex))
              : this.pointOptions.borderColor
                ? resolveColor(this.pointOptions.borderColor)
                : s.color;

          const r = isSelectedPoint ? pointRadius + 1.5 : pointRadius;
          ctx.save();
          ctx.globalAlpha = pointAlpha;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
          ctx.fillStyle = fillCol;
          ctx.fill();
          ctx.lineWidth = isSelectedPoint ? pointBorderWidth + 0.5 : pointBorderWidth;
          ctx.strokeStyle = strokeCol;
          ctx.stroke();
          ctx.restore();
        }
      }

      ctx.restore();
    }

    // 2. 데이터 수치 라벨 (애니메이션 후반부에 부드럽게 페이드인)
    if (this.labelOptions.visible && animationProgress >= 0.7) {
      const fadeAlpha = Math.min(1, (animationProgress - 0.7) / 0.3);
      const offset = this.labelOptions.offset ?? 8;
      const font =
        this.labelOptions.font ||
        this.defaultFont ||
        '600 10px Pretendard, Inter, -apple-system, sans-serif';

      ctx.save();
      ctx.font = font;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      for (const s of series) {
        let seriesAlpha = fadeAlpha;
        if (hoveredLegendKey !== null && s.key !== hoveredLegendKey) {
          seriesAlpha *= 0.22;
        }
        if (isMulti && selectedSeriesKey !== null && s.key !== selectedSeriesKey) {
          seriesAlpha *= dimOpacity;
        }

        for (const pt of s.points) {
          const isSelectedPoint =
            selectedIndex !== null &&
            pt.axisIndex === selectedIndex &&
            (!isMulti || selectedSeriesKey === null || selectedSeriesKey === s.key);
          const alpha =
            selectedIndex !== null && !isSelectedPoint
              ? Math.min(seriesAlpha, dimOpacity * fadeAlpha)
              : seriesAlpha;

          const text = this.labelOptions.formatter
            ? this.labelOptions.formatter(pt.value, pt.item, pt.axisIndex)
            : pt.value.toLocaleString();
          const color =
            typeof this.labelOptions.color === 'function'
              ? resolveColor(this.labelOptions.color(pt.item, pt.axisIndex, s.key))
              : this.labelOptions.color
                ? resolveColor(this.labelOptions.color)
                : s.color;

          const dx = pt.x - cx;
          const dy = pt.y - cy;
          const dist = Math.sqrt(dx * dx + dy * dy);
          const dirX = dist > 0.001 ? dx / dist : Math.cos(pt.angle);
          const dirY = dist > 0.001 ? dy / dist : Math.sin(pt.angle);
          const lx = pt.x + dirX * (pointRadius + offset);
          const ly = pt.y + dirY * (pointRadius + offset);

          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.fillStyle = color;
          ctx.fillText(text, lx, ly);
          ctx.restore();
        }
      }
      ctx.restore();
    }
  }

  /**
   * 호버 상태의 방사 가이드선과 강조 포인트를 `interaction` 레이어에 렌더링합니다.
   */
  public renderInteraction(
    ctx: CanvasRenderingContext2D,
    layout: RadarLayoutGeometry,
    hoveredAxisIndex: number | null,
    hoveredSeriesKey: string | null = null
  ): void {
    if (hoveredAxisIndex === null || hoveredAxisIndex < 0 || hoveredAxisIndex >= layout.axisCount) {
      return;
    }

    const { cx, cy, maxRadius, angles, series } = layout;
    const angle = angles[hoveredAxisIndex];

    // 1. 호버된 축을 따라 은은한 가이드선 강조
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(angle) * maxRadius, cy + Math.sin(angle) * maxRadius);
    ctx.strokeStyle = resolveColor('var(--on-surface-mid)');
    ctx.globalAlpha = 0.4;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([3, 3]);
    ctx.stroke();
    ctx.restore();

    // 2. 해당 축의 각 시리즈 포인트 강조 링
    const hoverRadius = this.pointOptions.hoverRadius ?? 5.5;
    const borderWidth = this.pointOptions.borderWidth ?? 2;

    for (const s of series) {
      const pt = s.points[hoveredAxisIndex];
      if (!pt) continue;
      const isPrimary = hoveredSeriesKey === null || hoveredSeriesKey === s.key;
      const r = isPrimary ? hoverRadius : Math.max(4, hoverRadius - 1);

      ctx.save();
      // 외곽 소프트 글로우
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, r + 4, 0, Math.PI * 2);
      ctx.fillStyle = s.color;
      ctx.globalAlpha = isPrimary ? 0.22 : 0.12;
      ctx.fill();

      // 강조 포인트 원
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
      ctx.fillStyle =
        typeof this.pointOptions.fill === 'function'
          ? resolveColor(this.pointOptions.fill(pt.item, pt.axisIndex))
          : resolveColor(this.pointOptions.fill || '#FFFFFF');
      ctx.fill();
      ctx.lineWidth = borderWidth + 0.5;
      ctx.strokeStyle = s.color;
      ctx.stroke();
      ctx.restore();
    }
  }

  /**
   * 닫힌 방사형 다각형/곡선을 SVG `<path d="...">` 문자열로 변환합니다.
   */
  private buildSvgRadarPathData(points: RadarPointGeometry[], curve: 'linear' | 'smooth'): string {
    const n = points.length;
    if (n === 0) return '';
    if (n === 1) return `M ${fmt(points[0].x)} ${fmt(points[0].y)}`;

    const cmds: string[] = [`M ${fmt(points[0].x)} ${fmt(points[0].y)}`];

    if (curve === 'smooth' && n >= 3) {
      const tension = 0.22;
      for (let i = 0; i < n; i++) {
        const p0 = points[(i - 1 + n) % n];
        const p1 = points[i];
        const p2 = points[(i + 1) % n];
        const p3 = points[(i + 2) % n];

        const cp1x = p1.x + (p2.x - p0.x) * tension;
        const cp1y = p1.y + (p2.y - p0.y) * tension;
        const cp2x = p2.x - (p3.x - p1.x) * tension;
        const cp2y = p2.y - (p3.y - p1.y) * tension;

        cmds.push(
          `C ${fmt(cp1x)} ${fmt(cp1y)}, ${fmt(cp2x)} ${fmt(cp2y)}, ${fmt(p2.x)} ${fmt(p2.y)}`
        );
      }
      cmds.push('Z');
    } else {
      for (let i = 1; i < n; i++) {
        cmds.push(`L ${fmt(points[i].x)} ${fmt(points[i].y)}`);
      }
      if (n >= 3) cmds.push('Z');
    }

    return cmds.join(' ');
  }

  /**
   * 현재 방사형 차트를 피그마 호환 순수 벡터 SVG 그룹 문자열로 변환합니다.
   */
  public toSvgElements(
    layout: RadarLayoutGeometry,
    options?: {
      includeGrid?: boolean;
      selectedIndex?: number | null;
      selectedSeriesKey?: string | null;
      dimOpacity?: number;
    }
  ): string {
    const { cx, cy, maxRadius, axisCount, axisLabels, angles, levels, minValue, maxValue, series } =
      layout;
    if (axisCount === 0 || maxRadius <= 0) return '';

    const shape = this.radarOptions.shape || 'polygon';
    const curve = this.radarOptions.curve || 'linear';
    const gridOpt = this.radarOptions.grid || {};
    const axisLabelOpt = this.radarOptions.axisLabels || {};
    const tickLabelOpt = this.radarOptions.tickLabels || {};
    const includeGrid = options?.includeGrid !== false;
    const selectedIndex = options?.selectedIndex ?? null;
    const selectedSeriesKey = options?.selectedSeriesKey ?? null;
    const dimOpacity = options?.dimOpacity ?? 0.28;
    const isMulti = series.length > 1;

    const groups: string[] = [];

    // 1. 배경 거미줄 격자 (<g id="Radar Grid">)
    if (includeGrid && gridOpt.visible !== false) {
      const gridEls: string[] = [];

      if (gridOpt.alternateFill) {
        const parsedAlt = parseSvgColor(gridOpt.alternateColor || 'rgba(148, 163, 184, 0.06)');
        const altOpAttr = parsedAlt.opacity < 0.999 ? ` fill-opacity="${fmt(parsedAlt.opacity)}"` : '';
        for (let lv = levels; lv >= 1; lv--) {
          if (lv % 2 === 1) continue;
          const rOuter = (maxRadius * lv) / levels;
          const rInner = (maxRadius * (lv - 1)) / levels;

          if (shape === 'circle' || axisCount < 3) {
            const dParts = [
              `M ${fmt(cx + rOuter)} ${fmt(cy)}`,
              `A ${fmt(rOuter)} ${fmt(rOuter)} 0 1 0 ${fmt(cx - rOuter)} ${fmt(cy)}`,
              `A ${fmt(rOuter)} ${fmt(rOuter)} 0 1 0 ${fmt(cx + rOuter)} ${fmt(cy)}`,
              'Z',
            ];
            if (rInner > 0) {
              dParts.push(
                `M ${fmt(cx + rInner)} ${fmt(cy)}`,
                `A ${fmt(rInner)} ${fmt(rInner)} 0 1 1 ${fmt(cx - rInner)} ${fmt(cy)}`,
                `A ${fmt(rInner)} ${fmt(rInner)} 0 1 1 ${fmt(cx + rInner)} ${fmt(cy)}`,
                'Z'
              );
            }
            gridEls.push(
              `<path id="Radar Ring Band (${lv})" d="${dParts.join(' ')}" fill="${escapeXml(parsedAlt.color)}"${altOpAttr} fill-rule="evenodd" />`
            );
          } else {
            const outerPts: string[] = [];
            for (let i = 0; i < axisCount; i++) {
              outerPts.push(
                `${i === 0 ? 'M' : 'L'} ${fmt(cx + Math.cos(angles[i]) * rOuter)} ${fmt(cy + Math.sin(angles[i]) * rOuter)}`
              );
            }
            outerPts.push('Z');
            if (rInner > 0) {
              for (let i = axisCount - 1; i >= 0; i--) {
                outerPts.push(
                  `${i === axisCount - 1 ? 'M' : 'L'} ${fmt(cx + Math.cos(angles[i]) * rInner)} ${fmt(cy + Math.sin(angles[i]) * rInner)}`
                );
              }
              outerPts.push('Z');
            }
            gridEls.push(
              `<path id="Radar Polygon Band (${lv})" d="${outerPts.join(' ')}" fill="${escapeXml(parsedAlt.color)}"${altOpAttr} fill-rule="evenodd" />`
            );
          }
        }
      }

      const parsedGrid = parseSvgColor(gridOpt.color || 'var(--outline)');
      const totalGridOp = parsedGrid.opacity * (gridOpt.opacity ?? 1);
      const opAttr = totalGridOp < 0.999 ? ` stroke-opacity="${fmt(totalGridOp)}"` : '';
      const dash = resolveGridLineDash(gridOpt, []);
      const dashAttr = dash.length > 0 ? ` stroke-dasharray="${dash.join(' ')}"` : '';
      const lw = fmt(gridOpt.lineWidth ?? 1);

      for (let lv = 1; lv <= levels; lv++) {
        const r = (maxRadius * lv) / levels;
        if (shape === 'circle' || axisCount < 3) {
          gridEls.push(
            `<circle id="Radar Ring (${lv})" cx="${fmt(cx)}" cy="${fmt(cy)}" r="${fmt(r)}" fill="none" stroke="${escapeXml(parsedGrid.color)}"${opAttr} stroke-width="${lw}"${dashAttr} />`
          );
        } else {
          const pts = angles
            .map((a) => `${fmt(cx + Math.cos(a) * r)},${fmt(cy + Math.sin(a) * r)}`)
            .join(' ');
          gridEls.push(
            `<polygon id="Radar Web (${lv})" points="${pts}" fill="none" stroke="${escapeXml(parsedGrid.color)}"${opAttr} stroke-width="${lw}"${dashAttr} />`
          );
        }
      }

      if (gridOpt.spokesVisible !== false) {
        const spokeOp = totalGridOp * 0.85;
        const spokeOpAttr = spokeOp < 0.999 ? ` stroke-opacity="${fmt(spokeOp)}"` : '';
        for (let i = 0; i < axisCount; i++) {
          gridEls.push(
            `<line id="Radar Spoke: ${escapeXml(axisLabels[i])}" x1="${fmt(cx)}" y1="${fmt(cy)}" x2="${fmt(cx + Math.cos(angles[i]) * maxRadius)}" y2="${fmt(cy + Math.sin(angles[i]) * maxRadius)}" stroke="${escapeXml(parsedGrid.color)}"${spokeOpAttr} stroke-width="${lw}" />`
          );
        }
      }

      groups.push(`<g id="Radar Grid">\n    ${gridEls.join('\n    ')}\n  </g>`);
    }

    // 2. 단계 수치 눈금 (<g id="Radar Tick Labels">)
    if (tickLabelOpt.visible !== false && maxRadius >= 40) {
      const tickEls: string[] = [];
      const tickFont =
        tickLabelOpt.font ||
        this.defaultFont?.replace(/\b\d+px/, '10px') ||
        '500 10px Pretendard, Inter, sans-serif';
      const tickColor = tickLabelOpt.color || 'var(--on-surface-low)';
      const refAngle = angles[0] ?? -Math.PI / 2;

      for (let lv = 1; lv <= levels; lv++) {
        const r = (maxRadius * lv) / levels;
        const val = minValue + ((maxValue - minValue) * lv) / levels;
        const formatted = tickLabelOpt.formatter
          ? tickLabelOpt.formatter(val)
          : Number.isInteger(val)
            ? val.toLocaleString()
            : Number(val.toFixed(1)).toLocaleString();
        tickEls.push(
          svgTextElement({
            id: `Radar Tick (${formatted})`,
            x: cx + Math.cos(refAngle) * r + 5,
            y: cy + Math.sin(refAngle) * r,
            text: formatted,
            font: tickFont,
            fill: tickColor,
            align: 'left',
            baseline: 'middle',
          })
        );
      }
      groups.push(`<g id="Radar Tick Labels">\n    ${tickEls.join('\n    ')}\n  </g>`);
    }

    // 3. 각 축 외곽 카테고리 라벨 (<g id="Radar Axis Labels">)
    if (axisLabelOpt.visible !== false) {
      const axisEls: string[] = [];
      const axisFont =
        axisLabelOpt.font || this.defaultFont || '600 11px Pretendard, Inter, sans-serif';
      const axisColor = axisLabelOpt.color || 'var(--on-surface-mid)';
      const offset = axisLabelOpt.offset ?? 14;

      for (let i = 0; i < axisCount; i++) {
        const angle = angles[i];
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const lx = cx + cos * (maxRadius + offset);
        const ly = cy + sin * (maxRadius + offset);
        const rawLabel = axisLabels[i];
        const label = axisLabelOpt.formatter ? axisLabelOpt.formatter(rawLabel, i) : rawLabel;

        const align: 'left' | 'center' | 'right' =
          cos > 0.22 ? 'left' : cos < -0.22 ? 'right' : 'center';
        const baseline: 'top' | 'middle' | 'bottom' =
          sin > 0.35 ? 'top' : sin < -0.35 ? 'bottom' : 'middle';

        axisEls.push(
          svgTextElement({
            id: `Radar Axis: ${label}`,
            x: lx,
            y: ly,
            text: label,
            font: axisFont,
            fill: axisColor,
            align,
            baseline,
          })
        );
      }
      groups.push(`<g id="Radar Axis Labels">\n    ${axisEls.join('\n    ')}\n  </g>`);
    }

    // 4. 데이터 다각형 시리즈 (<g id="Radar Series">)
    const seriesGroupEls: string[] = [];
    const pointRadius = this.pointOptions.radius ?? 3.5;
    const pointBorderWidth = this.pointOptions.borderWidth ?? 2;

    for (const s of series) {
      if (s.points.length === 0) continue;
      const sEls: string[] = [];
      const isDimmedSeries = isMulti && selectedSeriesKey !== null && s.key !== selectedSeriesKey;
      const seriesAlpha = isDimmedSeries ? dimOpacity : 1;

      const d = this.buildSvgRadarPathData(s.points, curve);
      const parsedFill = parseSvgColor(s.fillColor);
      const parsedStroke = parseSvgColor(s.color);
      const fillOpacity = parsedFill.opacity * s.fillOpacity * seriesAlpha;
      const strokeOpacity = parsedStroke.opacity * seriesAlpha;
      const dashAttr = s.dash && s.dash.length > 0 ? ` stroke-dasharray="${s.dash.join(' ')}"` : '';

      const fillAttr =
        s.points.length >= 3 && fillOpacity > 0.001
          ? `fill="${escapeXml(parsedFill.color)}" fill-opacity="${fmt(fillOpacity)}"`
          : 'fill="none"';
      const strokeOpAttr =
        strokeOpacity < 0.999 ? ` stroke-opacity="${fmt(strokeOpacity)}"` : '';

      sEls.push(
        `<path id="Radar Area: ${escapeXml(s.name)}" d="${d}" ${fillAttr} stroke="${escapeXml(parsedStroke.color)}"${strokeOpAttr} stroke-width="${fmt(s.lineWidth)}" stroke-linejoin="round" stroke-linecap="round"${dashAttr} />`
      );

      if (s.showPoints) {
        for (const pt of s.points) {
          const isSelectedPoint =
            selectedIndex !== null &&
            pt.axisIndex === selectedIndex &&
            (!isMulti || selectedSeriesKey === null || selectedSeriesKey === s.key);
          const ptAlpha =
            selectedIndex !== null && !isSelectedPoint
              ? Math.min(seriesAlpha, dimOpacity)
              : seriesAlpha;

          const fillRaw =
            typeof this.pointOptions.fill === 'function'
              ? this.pointOptions.fill(pt.item, pt.axisIndex)
              : this.pointOptions.fill || '#FFFFFF';
          const strokeRaw =
            typeof this.pointOptions.borderColor === 'function'
              ? this.pointOptions.borderColor(pt.item, pt.axisIndex)
              : this.pointOptions.borderColor || s.color;

          const pFill = parseSvgColor(fillRaw);
          const pStroke = parseSvgColor(strokeRaw);
          const fOp = pFill.opacity * ptAlpha;
          const sOp = pStroke.opacity * ptAlpha;
          const r = isSelectedPoint ? pointRadius + 1.5 : pointRadius;

          sEls.push(
            `<circle id="Point: ${escapeXml(pt.axisLabel)}" cx="${fmt(pt.x)}" cy="${fmt(pt.y)}" r="${fmt(r)}" fill="${escapeXml(pFill.color)}"${fOp < 0.999 ? ` fill-opacity="${fmt(fOp)}"` : ''} stroke="${escapeXml(pStroke.color)}"${sOp < 0.999 ? ` stroke-opacity="${fmt(sOp)}"` : ''} stroke-width="${fmt(isSelectedPoint ? pointBorderWidth + 0.5 : pointBorderWidth)}" />`
          );
        }
      }

      seriesGroupEls.push(
        `<g id="Radar Series: ${escapeXml(s.name)}">\n      ${sEls.join('\n      ')}\n    </g>`
      );
    }

    if (seriesGroupEls.length > 0) {
      groups.push(`<g id="Radar Series">\n    ${seriesGroupEls.join('\n    ')}\n  </g>`);
    }

    // 5. 꼭짓점 데이터 수치 라벨 (<g id="Radar Value Labels">)
    if (this.labelOptions.visible) {
      const labelEls: string[] = [];
      const offset = this.labelOptions.offset ?? 8;
      const font =
        this.labelOptions.font || this.defaultFont || '600 10px Pretendard, Inter, sans-serif';

      for (const s of series) {
        const isDimmedSeries = isMulti && selectedSeriesKey !== null && s.key !== selectedSeriesKey;
        const seriesAlpha = isDimmedSeries ? dimOpacity : 1;

        for (const pt of s.points) {
          const isSelectedPoint =
            selectedIndex !== null &&
            pt.axisIndex === selectedIndex &&
            (!isMulti || selectedSeriesKey === null || selectedSeriesKey === s.key);
          const alpha =
            selectedIndex !== null && !isSelectedPoint
              ? Math.min(seriesAlpha, dimOpacity)
              : seriesAlpha;

          const text = this.labelOptions.formatter
            ? this.labelOptions.formatter(pt.value, pt.item, pt.axisIndex)
            : pt.value.toLocaleString();
          const rawColor =
            typeof this.labelOptions.color === 'function'
              ? this.labelOptions.color(pt.item, pt.axisIndex, s.key)
              : this.labelOptions.color || s.color;
          const parsedColor = parseSvgColor(rawColor);
          const combinedOp = parsedColor.opacity * alpha;

          const dx = pt.x - cx;
          const dy = pt.y - cy;
          const dist = Math.sqrt(dx * dx + dy * dy);
          const dirX = dist > 0.001 ? dx / dist : Math.cos(pt.angle);
          const dirY = dist > 0.001 ? dy / dist : Math.sin(pt.angle);
          const lx = pt.x + dirX * (pointRadius + offset);
          const ly = pt.y + dirY * (pointRadius + offset);

          const fillWithAlpha =
            combinedOp < 0.999 ? `${parsedColor.color}` : rawColor;
          let textTag = svgTextElement({
            id: `Value: ${s.name} - ${pt.axisLabel}`,
            x: lx,
            y: ly,
            text,
            font,
            fill: fillWithAlpha,
            align: 'center',
            baseline: 'middle',
          });
          if (combinedOp < 0.999 && !textTag.includes('fill-opacity=')) {
            textTag = textTag.replace('<text ', `<text fill-opacity="${fmt(combinedOp)}" `);
          }
          labelEls.push(textTag);
        }
      }

      if (labelEls.length > 0) {
        groups.push(`<g id="Radar Value Labels">\n    ${labelEls.join('\n    ')}\n  </g>`);
      }
    }

    return groups.join('\n  ');
  }
}
