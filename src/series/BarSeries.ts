/**
 * @fileoverview 바 시리즈 렌더러 (BarSeries)
 * 
 * 대용량 데이터 렌더링 최적화(뷰포트 컬링)와
 * 디자이너 커스텀(둥근 모서리, 그라데이션, 테두리, 데이터 라벨, 호버 하이라이트)을
 * 전담하는 핵심 렌더링 클래스입니다.
 */

import {
  BarStyleOptions,
  DataLabelOptions,
  DataItem,
  ColorStyle,
  ColorAccessor,
  BarBorderStyle,
  BorderRadius,
  BarGroupMode,
  BarOrientation,
} from '../types';
import { BandScale } from '../scale/BandScale';
import { LinearScale } from '../scale/LinearScale';
import { drawRoundedRect, createGradient } from '../utils/canvas';
import { resolveColor as resolveTokenColor } from '../utils/tokens';
import type { SeriesSelectionSnapshot } from '../utils/selection';
import {
  escapeXml,
  fmt,
  parseSvgColor,
  resolveSvgPaintAttrs,
  svgRoundedRectElement,
  svgTextElement,
} from '../utils/svg';

/**
 * 정규화된 다중 바 시리즈 내부 데이터 구조
 */
export interface NormalizedBarSeries {
  /** 시리즈 고유 식별 키 */
  key: string;
  /** 시리즈 표시 이름 */
  name: string;
  /** X축 슬롯별 데이터 배열 */
  items: DataItem[];
  /** 시리즈 색상 설정 */
  color?: ColorAccessor;
  /** 시리즈 외곽선 설정 */
  border?: BarBorderStyle | ((item: DataItem, index: number) => BarBorderStyle | undefined);
  /** 시리즈 개별 데이터 라벨 설정 오버라이드 (선택) */
  labels?: DataLabelOptions;
  /** 범례 및 툴팁용 대표 단색 */
  swatchColor: string;
}

/**
 * 계산된 바(Bar)의 화면 좌표 및 크기 메타데이터
 */
export interface BarGeometry {
  /** 바의 시작 X 좌표 (px) */
  x: number;
  /** 바의 상단 Y 좌표 (px) */
  y: number;
  /** 바의 가로 너비 (px) */
  width: number;
  /** 바의 세로 높이 (px, 항상 양수) */
  height: number;
  /** 원본 데이터 아이템 */
  item: DataItem;
  /** 원본 데이터 인덱스 (X축 슬롯 인덱스) */
  index: number;
  /** 다중 시리즈에서의 시리즈 고유 키 (선택) */
  seriesKey?: string;
  /** 다중 시리즈에서의 시리즈 이름 (선택) */
  seriesName?: string;
  /** 다중 시리즈에서의 시리즈 순서 인덱스 (선택) */
  seriesIndex?: number;
  /** 시리즈 전용 채우기 색상 오버라이드 (선택) */
  seriesColor?: ColorAccessor;
  /** 시리즈 전용 테두리 오버라이드 (선택) */
  seriesBorder?: BarBorderStyle | ((item: DataItem, index: number) => BarBorderStyle | undefined);
  /** 시리즈 전용 데이터 라벨 오버라이드 (선택) */
  seriesLabels?: DataLabelOptions;
  /** 스택 모드 등에서 개별 바에 적용할 모서리 둥글기 오버라이드 (선택) */
  borderRadiusOverride?: BorderRadius;
  /** 대표 단색 (툴팁/범례 연동용) */
  swatchColor?: string;
  /** 100% 누적 모드일 때의 비율 (0 ~ 100) */
  percentage?: number;
}

export class BarSeries {
  private barOptions: BarStyleOptions;
  private labelOptions?: DataLabelOptions;

  constructor(barOptions?: BarStyleOptions, labelOptions?: DataLabelOptions) {
    this.barOptions = {
      widthRatio: 0.65,
      groupGap: 0.12,
      borderRadius: [4, 4, 0, 0],
      fill: '#4F46E5', // 기본 색상: 인디고
      ...barOptions,
    };
    this.labelOptions = labelOptions;
  }

  /**
   * 현재 설정된 다중 시리즈 바 배치 모드를 반환합니다.
   */
  public getMode(): BarGroupMode {
    if (this.barOptions.stacked) return 'stacked';
    return this.barOptions.mode || 'grouped';
  }

  /**
   * 현재 설정된 바 진행 방향(`'vertical' | 'horizontal'`)을 반환합니다.
   */
  public getOrientation(): BarOrientation {
    return this.barOptions.orientation === 'horizontal' ? 'horizontal' : 'vertical';
  }

  /**
   * 가로형 바 차트 여부를 반환합니다.
   */
  public isHorizontal(): boolean {
    return this.barOptions.orientation === 'horizontal';
  }

  /**
   * 바 너비(가로형에서는 바 두께/높이)에 `minWidth` 및 `maxWidth` 제약을 적용합니다.
   */
  private clampBarWidth(width: number, maxAllowed: number): number {
    let w = width;
    if (typeof this.barOptions.maxWidth === 'number' && this.barOptions.maxWidth > 0) {
      w = Math.min(w, this.barOptions.maxWidth);
    }
    if (typeof this.barOptions.minWidth === 'number' && this.barOptions.minWidth > 0) {
      w = Math.max(w, Math.min(this.barOptions.minWidth, maxAllowed));
    }
    return Math.max(1, w);
  }

  /**
   * 진행 방향(세로/가로)과 음수 여부에 맞춰 `[tl, tr, 0, 0]` 형태 모서리 둥글기를
   * 바가 자라는 끝쪽 모서리로 자동 회전/반전합니다.
   */
  private resolveEffectiveRadius(
    radius: BorderRadius | undefined,
    isNegative: boolean,
    isHorizontal: boolean = false
  ): BorderRadius | undefined {
    if (!Array.isArray(radius) || radius.length < 4) return radius;
    const [tl, tr, br, bl] = radius;
    const isEndCapPattern = (tl > 0 || tr > 0) && br === 0 && bl === 0;
    if (!isEndCapPattern) return radius;

    if (isHorizontal) {
      return isNegative ? [tl, 0, 0, tr] : [0, tl, tr, 0];
    }
    return isNegative ? [0, 0, tr, tl] : radius;
  }

  /**
   * 단일 바의 기하학적 수치(X, Y, 너비, 높이)를 계산합니다.
   *
   * - 세로형(`vertical`): 양수는 기준선 위쪽, 음수는 아래쪽으로 생성
   * - 가로형(`horizontal`): 양수는 기준선 오른쪽, 음수는 왼쪽으로 생성
   *
   * @param progress 애니메이션 진행률 (0.0 ~ 1.0, 기본값: 1)
   */
  getBarGeometry(
    item: DataItem,
    index: number,
    xScale: BandScale,
    yScale: LinearScale,
    progress: number = 1
  ): BarGeometry {
    const horizontal = this.isHorizontal();
    const rawSlotStart = xScale.scale(index);
    const rawSlotSize = xScale.bandwidth();
    const ratio = Math.max(0.05, Math.min(1.0, this.barOptions.widthRatio ?? 0.65));

    const [dom0, dom1] = yScale.domain();
    const domMin = Math.min(dom0, dom1);
    const domMax = Math.max(dom0, dom1);
    const baselineVal = Math.max(domMin, Math.min(domMax, 0));
    const baseZero = yScale.scale(baselineVal);
    const safeValue = typeof item.value === 'number' && Number.isFinite(item.value) ? item.value : 0;
    const clampedValue = Math.max(domMin, Math.min(domMax, safeValue));
    const targetCoord = yScale.scale(clampedValue);
    const isPositive = clampedValue >= baselineVal;

    if (horizontal) {
      const height = this.clampBarWidth(rawSlotSize * ratio, rawSlotSize);
      const y = rawSlotStart + (rawSlotSize - height) / 2;
      const fullWidth = isPositive ? targetCoord - baseZero : baseZero - targetCoord;
      const width = Math.max(0, fullWidth * progress);
      const x = isPositive ? baseZero : baseZero - width;
      const borderRadiusOverride = this.resolveEffectiveRadius(
        this.barOptions.borderRadius,
        !isPositive,
        true
      );
      return { x, y, width, height, item, index, borderRadiusOverride };
    }

    // 세로형: 슬롯 내에서 바의 두께 비율 적용 및 가운데 정렬 (바 폭과 요소 간격 독립 유지)
    const width = this.clampBarWidth(rawSlotSize * ratio, rawSlotSize);
    const x = rawSlotStart + (rawSlotSize - width) / 2;
    const fullHeight = isPositive ? baseZero - targetCoord : targetCoord - baseZero;
    const height = Math.max(0, fullHeight * progress);
    const y = isPositive ? baseZero - height : baseZero;
    const borderRadiusOverride = !isPositive
      ? this.resolveEffectiveRadius(this.barOptions.borderRadius, true, false)
      : undefined;

    return { x, y, width, height, item, index, borderRadiusOverride };
  }

  /**
   * 다중 시리즈(Grouped / Stacked / Percent)의 특정 슬롯(`slotIndex`)에 속한 모든 바의 기하 정보를 계산합니다.
   */
  public getMultiBarGeometriesAtSlot(
    slotIndex: number,
    activeSeries: NormalizedBarSeries[],
    xScale: BandScale,
    yScale: LinearScale,
    progress: number = 1
  ): BarGeometry[] {
    const seriesCount = activeSeries.length;
    if (seriesCount === 0) return [];

    const horizontal = this.isHorizontal();
    const mode = this.getMode();
    const rawSlotStart = xScale.scale(slotIndex);
    const rawSlotSize = xScale.bandwidth();
    const ratio = Math.max(0.05, Math.min(1.0, this.barOptions.widthRatio ?? 0.65));
    const totalGroupThickness = rawSlotSize * ratio;

    const geometries: BarGeometry[] = [];

    const useBarGap =
      typeof this.barOptions.barGap === 'number' && Number.isFinite(this.barOptions.barGap);
    const rawBarGap = useBarGap ? Math.max(0, this.barOptions.barGap!) : 0;

    if (mode === 'grouped') {
      const [dom0, dom1] = yScale.domain();
      const domMin = Math.min(dom0, dom1);
      const domMax = Math.max(dom0, dom1);
      const baselineVal = Math.max(domMin, Math.min(domMax, 0));
      const baseZero = yScale.scale(baselineVal);
      let barThickness: number;
      let effectiveGap = 0;

      if (useBarGap && seriesCount > 1) {
        barThickness = this.clampBarWidth(totalGroupThickness / seriesCount, rawSlotSize / seriesCount);
        const maxGap = Math.max(0, (rawSlotSize - 2 - barThickness * seriesCount) / (seriesCount - 1));
        effectiveGap = Math.min(rawBarGap, maxGap);
      } else {
        const stepThickness = totalGroupThickness / seriesCount;
        const gapRatio = seriesCount > 1 ? Math.max(0, Math.min(0.5, this.barOptions.groupGap ?? 0.12)) : 0;
        barThickness = this.clampBarWidth(stepThickness * (1 - gapRatio), stepThickness);
        effectiveGap = seriesCount > 1 ? Math.max(0, stepThickness - barThickness) : 0;
      }

      const usedThickness = barThickness * seriesCount + effectiveGap * Math.max(0, seriesCount - 1);
      const alignedStart = rawSlotStart + (rawSlotSize - usedThickness) / 2;

      for (let s = 0; s < seriesCount; s++) {
        const series = activeSeries[s];
        const item = series.items[slotIndex];
        if (!item) continue;

        const slotPos = alignedStart + s * (barThickness + effectiveGap);
        const safeValue = typeof item.value === 'number' && Number.isFinite(item.value) ? item.value : 0;
        const clampedValue = Math.max(domMin, Math.min(domMax, safeValue));
        const targetCoord = yScale.scale(clampedValue);
        const isPositive = clampedValue >= baselineVal;

        if (horizontal) {
          const fullWidth = isPositive ? targetCoord - baseZero : baseZero - targetCoord;
          const width = Math.max(0, fullWidth * progress);
          const x = isPositive ? baseZero : baseZero - width;
          geometries.push({
            x,
            y: slotPos,
            width,
            height: barThickness,
            item,
            index: slotIndex,
            seriesKey: series.key,
            seriesName: series.name,
            seriesIndex: s,
            seriesColor: series.color,
            seriesBorder: series.border,
            seriesLabels: series.labels,
            swatchColor: series.swatchColor,
            borderRadiusOverride: this.resolveEffectiveRadius(
              this.barOptions.borderRadius,
              !isPositive,
              true
            ),
          });
        } else {
          const fullHeight = isPositive ? baseZero - targetCoord : targetCoord - baseZero;
          const height = Math.max(0, fullHeight * progress);
          const y = isPositive ? baseZero - height : baseZero;

          geometries.push({
            x: slotPos,
            y,
            width: barThickness,
            height,
            item,
            index: slotIndex,
            seriesKey: series.key,
            seriesName: series.name,
            seriesIndex: s,
            seriesColor: series.color,
            seriesBorder: series.border,
            seriesLabels: series.labels,
            swatchColor: series.swatchColor,
            borderRadiusOverride: !isPositive
              ? this.resolveEffectiveRadius(this.barOptions.borderRadius, true, false)
              : undefined,
          });
        }
      }
      return geometries;
    }

    const clampedStackThickness = this.clampBarWidth(totalGroupThickness, rawSlotSize);
    const clampedStackStart = rawSlotStart + (rawSlotSize - clampedStackThickness) / 2;

    // Stacked 또는 Percent(100% 누적) 모드
    let posTotal = 0;
    let negTotal = 0;
    let topPosSeriesIdx = -1;
    let bottomNegSeriesIdx = -1;

    for (let s = 0; s < seriesCount; s++) {
      const raw = activeSeries[s].items[slotIndex]?.value;
      const val = typeof raw === 'number' && Number.isFinite(raw) ? raw : 0;
      if (val > 0) {
        posTotal += val;
        topPosSeriesIdx = s;
      } else if (val < 0) {
        negTotal += Math.abs(val);
        bottomNegSeriesIdx = s;
      }
    }

    let posAcc = 0;
    let negAcc = 0;
    let posRenderedCount = 0;
    let negRenderedCount = 0;

    for (let s = 0; s < seriesCount; s++) {
      const series = activeSeries[s];
      const item = series.items[slotIndex];
      if (!item) continue;

      const rawVal = typeof item.value === 'number' && Number.isFinite(item.value) ? item.value : 0;
      const isPositive = rawVal >= 0;
      let effectiveVal = rawVal;
      let percentage: number | undefined;

      if (mode === 'percent') {
        if (isPositive) {
          percentage = posTotal > 0 ? (rawVal / posTotal) * 100 : 0;
          effectiveVal = percentage;
        } else {
          percentage = negTotal > 0 ? (Math.abs(rawVal) / negTotal) * 100 : 0;
          effectiveVal = -percentage;
        }
      }

      if (isPositive) {
        const startVal = posAcc * progress;
        const endVal = (posAcc + effectiveVal) * progress;
        posAcc += effectiveVal;
        const isTopCap = s === topPosSeriesIdx;

        if (horizontal) {
          const xLeft = yScale.scale(startVal);
          const xRight = yScale.scale(endVal);
          let width = Math.max(0, xRight - xLeft);
          let x = xLeft;

          if (effectiveVal > 0) {
            if (posRenderedCount > 0 && rawBarGap > 0 && width > 2) {
              const gapTrim = Math.min(rawBarGap, width - 2);
              x += gapTrim;
              width -= gapTrim;
            }
            posRenderedCount++;
          }

          geometries.push({
            x,
            y: clampedStackStart,
            width,
            height: clampedStackThickness,
            item,
            index: slotIndex,
            seriesKey: series.key,
            seriesName: series.name,
            seriesIndex: s,
            seriesColor: series.color,
            seriesBorder: series.border,
            seriesLabels: series.labels,
            swatchColor: series.swatchColor,
            borderRadiusOverride: isTopCap
              ? this.resolveEffectiveRadius(this.barOptions.borderRadius, false, true)
              : 0,
            percentage,
          });
        } else {
          const yBottom = yScale.scale(startVal);
          const yTop = yScale.scale(endVal);
          let height = Math.max(0, yBottom - yTop);
          const y = yTop;

          if (effectiveVal > 0) {
            if (posRenderedCount > 0 && rawBarGap > 0 && height > 2) {
              const gapTrim = Math.min(rawBarGap, height - 2);
              height -= gapTrim;
            }
            posRenderedCount++;
          }

          geometries.push({
            x: clampedStackStart,
            y,
            width: clampedStackThickness,
            height,
            item,
            index: slotIndex,
            seriesKey: series.key,
            seriesName: series.name,
            seriesIndex: s,
            seriesColor: series.color,
            seriesBorder: series.border,
            seriesLabels: series.labels,
            swatchColor: series.swatchColor,
            borderRadiusOverride: isTopCap ? this.barOptions.borderRadius : 0,
            percentage,
          });
        }
      } else {
        const startVal = negAcc * progress;
        const endVal = (negAcc + effectiveVal) * progress;
        negAcc += effectiveVal;
        const isBottomCap = s === bottomNegSeriesIdx;

        if (horizontal) {
          const xRight = yScale.scale(startVal);
          const xLeft = yScale.scale(endVal);
          let width = Math.max(0, xRight - xLeft);
          const x = xLeft;

          if (effectiveVal < 0) {
            if (negRenderedCount > 0 && rawBarGap > 0 && width > 2) {
              const gapTrim = Math.min(rawBarGap, width - 2);
              width -= gapTrim;
            }
            negRenderedCount++;
          }

          geometries.push({
            x,
            y: clampedStackStart,
            width,
            height: clampedStackThickness,
            item,
            index: slotIndex,
            seriesKey: series.key,
            seriesName: series.name,
            seriesIndex: s,
            seriesColor: series.color,
            seriesBorder: series.border,
            seriesLabels: series.labels,
            swatchColor: series.swatchColor,
            borderRadiusOverride: isBottomCap
              ? this.resolveEffectiveRadius(this.barOptions.borderRadius, true, true)
              : 0,
            percentage,
          });
        } else {
          const yTop = yScale.scale(startVal);
          const yBottom = yScale.scale(endVal);
          let height = Math.max(0, yBottom - yTop);
          let y = yTop;

          if (effectiveVal < 0) {
            if (negRenderedCount > 0 && rawBarGap > 0 && height > 2) {
              const gapTrim = Math.min(rawBarGap, height - 2);
              y += gapTrim;
              height -= gapTrim;
            }
            negRenderedCount++;
          }

          geometries.push({
            x: clampedStackStart,
            y,
            width: clampedStackThickness,
            height,
            item,
            index: slotIndex,
            seriesKey: series.key,
            seriesName: series.name,
            seriesIndex: s,
            seriesColor: series.color,
            seriesBorder: series.border,
            seriesLabels: series.labels,
            swatchColor: series.swatchColor,
            borderRadiusOverride: isBottomCap
              ? this.resolveEffectiveRadius(this.barOptions.borderRadius, true, false)
              : 0,
            percentage,
          });
        }
      }
    }

    return geometries;
  }

  /**
   * 시리즈 레이어에 현재 뷰포트 내의 모든 바를 일괄 렌더링합니다 (단일 시리즈).
   * 뷰포트 컬링을 적용하여 화면 밖의 데이터는 연산 및 그리기를 완전히 스킵합니다.
   * 
   * @param progress 애니메이션 진행률 (0.0 ~ 1.0, 기본값: 1)
   */
  private isGeomSelected(geom: BarGeometry, selection?: SeriesSelectionSnapshot | null): boolean {
    if (!selection) return true;
    if (geom.index !== selection.index) return false;
    if (selection.seriesKey && geom.seriesKey !== selection.seriesKey) return false;
    return true;
  }

  render(
    ctx: CanvasRenderingContext2D,
    data: DataItem[],
    xScale: BandScale,
    yScale: LinearScale,
    progress: number = 1,
    selection?: SeriesSelectionSnapshot | null
  ): void {
    const [start, end] = xScale.getViewport();
    if (data.length === 0 || start > end) return;

    ctx.save();

    const labelAlpha = progress >= 1 ? 1 : Math.max(0, Math.min(1, (progress - 0.55) / 0.45));

    for (let i = start; i <= end; i++) {
      const item = data[i];
      if (!item) continue;

      const geom = this.getBarGeometry(item, i, xScale, yScale, progress);
      const itemAlpha = selection && !this.isGeomSelected(geom, selection) ? selection.dimOpacity : 1;

      if (itemAlpha < 0.999) {
        ctx.save();
        ctx.globalAlpha = itemAlpha;
        this.drawSingleBar(ctx, geom);
        ctx.restore();
      } else {
        this.drawSingleBar(ctx, geom);
      }

      // 데이터 라벨 표시 옵션이 켜져 있는 경우 라벨 렌더링 (애니메이션 후반부에 페이드인)
      if (this.labelOptions?.visible && labelAlpha > 0.01) {
        ctx.save();
        ctx.globalAlpha = labelAlpha * itemAlpha;
        this.drawDataLabel(ctx, geom);
        ctx.restore();
      }
    }

    ctx.restore();
  }

  /**
   * 다중 시리즈(Grouped / Stacked / Percent) 바를 일괄 렌더링합니다.
   */
  public renderMulti(
    ctx: CanvasRenderingContext2D,
    activeSeries: NormalizedBarSeries[],
    xScale: BandScale,
    yScale: LinearScale,
    progress: number = 1,
    selection?: SeriesSelectionSnapshot | null
  ): void {
    const [start, end] = xScale.getViewport();
    if (activeSeries.length === 0 || start > end) return;

    ctx.save();
    const labelAlpha = progress >= 1 ? 1 : Math.max(0, Math.min(1, (progress - 0.55) / 0.45));
    const isStacked = this.getMode() !== 'grouped';
    const horizontal = this.isHorizontal();

    for (let i = start; i <= end; i++) {
      const geoms = this.getMultiBarGeometriesAtSlot(i, activeSeries, xScale, yScale, progress);
      for (let gIdx = 0; gIdx < geoms.length; gIdx++) {
        const geom = geoms[gIdx];
        const itemAlpha = selection && !this.isGeomSelected(geom, selection) ? selection.dimOpacity : 1;

        if (itemAlpha < 0.999) {
          ctx.save();
          ctx.globalAlpha = itemAlpha;
          this.drawSingleBar(ctx, geom);
          ctx.restore();
        } else {
          this.drawSingleBar(ctx, geom);
        }

        const effLabelOpts = this.resolveLabelOptions(geom);
        if (effLabelOpts?.visible && labelAlpha > 0.01) {
          // 스택 모드에서 top-outside 라벨이면 최끝단 바에만 그리거나 충분한 크기의 바 내부에 표시
          if (isStacked && (effLabelOpts.position || 'top-outside') === 'top-outside') {
            if (gIdx === geoms.length - 1) {
              ctx.save();
              ctx.globalAlpha = labelAlpha * itemAlpha;
              this.drawDataLabel(ctx, geom);
              ctx.restore();
            }
          } else if (!isStacked || (horizontal ? geom.width >= 24 : geom.height >= 15)) {
            ctx.save();
            ctx.globalAlpha = labelAlpha * itemAlpha;
            this.drawDataLabel(ctx, geom);
            ctx.restore();
          }
        }
      }
    }

    ctx.restore();
  }

  /**
   * 단일 바(Bar) 그리기 (모서리 둥글기, 채우기, 테두리)
   */
  private drawSingleBar(ctx: CanvasRenderingContext2D, geom: BarGeometry): void {
    const { x, y, width, height } = geom;
    if (width <= 0 || height <= 0) return;

    // 1. 둥근 모서리 경로 생성
    const radius = geom.borderRadiusOverride !== undefined ? geom.borderRadiusOverride : this.barOptions.borderRadius;
    drawRoundedRect(ctx, x, y, width, height, radius);

    // 2. 채우기 스타일 적용 (단색, 그라데이션, 조건부 콜백)
    ctx.fillStyle = this.resolveColor(ctx, geom);
    ctx.fill();

    // 3. 외곽 테두리(Border) 렌더링
    const border = this.resolveBorder(geom);
    if (border && border.width > 0) {
      ctx.strokeStyle = resolveTokenColor(border.color);
      ctx.lineWidth = border.width;
      if (border.dash) {
        ctx.setLineDash(border.dash);
      } else {
        ctx.setLineDash([]);
      }
      ctx.stroke();
    }
  }

  /**
   * 인터랙션 레이어: 마우스 호버된 특정 바에 하이라이트 효과를 부여합니다.
   */
  renderHighlight(
    ctx: CanvasRenderingContext2D,
    geom: BarGeometry
  ): void {
    const { x, y, width, height, item, index } = geom;
    if (width <= 0 || height <= 0) return;

    ctx.save();
    const radius = geom.borderRadiusOverride !== undefined ? geom.borderRadiusOverride : this.barOptions.borderRadius;
    drawRoundedRect(ctx, x, y, width, height, radius);

    const hoverOpt = this.barOptions.hover;

    // 다중 시리즈이거나 커스텀 색상이 지정된 경우 반투명 화이트 하이라이트로 원래 시리즈 색상을 보존
    if (hoverOpt?.fill && !geom.seriesColor) {
      const fillStyle = typeof hoverOpt.fill === 'function' ? hoverOpt.fill(item, index) : hoverOpt.fill;
      if (typeof fillStyle === 'string') {
        ctx.fillStyle = resolveTokenColor(fillStyle);
      } else {
        ctx.fillStyle = createGradient(ctx, x, y, width, height, fillStyle);
      }
      ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.fill();
    }

    // 호버 외곽 강조 테두리
    const hoverBorder = hoverOpt?.border || { color: 'rgba(255, 255, 255, 0.9)', width: 2 };
    ctx.strokeStyle = resolveTokenColor(hoverBorder.color);
    ctx.lineWidth = hoverBorder.width;
    if (hoverBorder.dash) ctx.setLineDash(hoverBorder.dash);
    ctx.stroke();

    ctx.restore();
  }

  /**
   * 개별 바에 적용할 최종 데이터 라벨 옵션을 계산합니다 (`seriesLabels`가 차트 공통 `labelOptions`를 덮어씀).
   */
  private resolveLabelOptions(geom: BarGeometry): DataLabelOptions | undefined {
    if (!geom.seriesLabels) return this.labelOptions;
    return {
      ...this.labelOptions,
      ...geom.seriesLabels,
    };
  }

  /**
   * 데이터 수치 라벨 렌더링 (다양한 위치 및 커스텀 포맷터 지원)
   */
  private drawDataLabel(ctx: CanvasRenderingContext2D, geom: BarGeometry): void {
    const { x, y, width, height, item, index } = geom;
    const opts = this.resolveLabelOptions(geom);
    if (!opts) return;
    const horizontal = this.isHorizontal();
    const pos = opts.position || 'top-outside';

    // 바 두께가 너무 좁아진 경우 텍스트 겹침 방지를 위해 스킵
    if (horizontal) {
      if (height < 11) return;
      if (pos.startsWith('inside') && width < 20) return;
    } else {
      if (width < 14) return;
    }

    // 개발자가 완전 커스텀 렌더러 함수를 지정한 경우 제어권 위임
    if (opts.renderCustom) {
      opts.renderCustom(ctx, { x, y, width, height, item, index });
      return;
    }

    const offset = opts.offset ?? 6;
    const font = opts.font || '600 11px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    const color = resolveTokenColor(
      typeof opts.color === 'function'
        ? opts.color(item, index)
        : opts.color || (pos.startsWith('inside') ? '#FFFFFF' : '#334155')
    );

    ctx.save();
    ctx.font = font;
    ctx.fillStyle = color;

    const safeValStr =
      typeof item.value === 'number' && Number.isFinite(item.value) ? item.value.toLocaleString() : '-';
    const text =
      geom.percentage !== undefined && this.getMode() === 'percent' && !opts.formatter
        ? `${geom.percentage.toFixed(0)}%`
        : opts.formatter
          ? opts.formatter(item.value, item, index)
          : safeValStr;

    const isNegative = typeof item.value === 'number' && item.value < 0;

    if (horizontal) {
      const centerY = y + height / 2;
      let labelX = x + width + offset;
      ctx.textBaseline = 'middle';

      switch (pos) {
        case 'top-outside':
          if (isNegative) {
            ctx.textAlign = 'right';
            labelX = x - offset;
          } else {
            ctx.textAlign = 'left';
            labelX = x + width + offset;
          }
          break;
        case 'inside-top':
          if (isNegative) {
            ctx.textAlign = 'left';
            labelX = x + offset;
          } else {
            ctx.textAlign = 'right';
            labelX = x + width - offset;
          }
          break;
        case 'inside-center':
          ctx.textAlign = 'center';
          labelX = x + width / 2;
          break;
        case 'inside-bottom':
          if (isNegative) {
            ctx.textAlign = 'right';
            labelX = x + width - offset;
          } else {
            ctx.textAlign = 'left';
            labelX = x + offset;
          }
          break;
        case 'bottom-outside':
          if (isNegative) {
            ctx.textAlign = 'left';
            labelX = x + width + offset;
          } else {
            ctx.textAlign = 'right';
            labelX = x - offset;
          }
          break;
        case 'none':
          ctx.restore();
          return;
      }

      ctx.fillText(text, labelX, centerY);
      ctx.restore();
      return;
    }

    ctx.textAlign = 'center';
    const centerX = x + width / 2;
    let labelY = y;

    // 디자이너가 요청한 다양한 라벨 배치 위치 계산 (음수 바의 경우 top-outside를 하단 바깥쪽으로 자동 배치)
    switch (pos) {
      case 'top-outside':
        if (isNegative) {
          ctx.textBaseline = 'top';
          labelY = y + height + offset;
        } else {
          ctx.textBaseline = 'bottom';
          labelY = y - offset;
        }
        break;
      case 'inside-top':
        ctx.textBaseline = 'top';
        labelY = y + offset;
        break;
      case 'inside-center':
        ctx.textBaseline = 'middle';
        labelY = y + height / 2;
        break;
      case 'inside-bottom':
        ctx.textBaseline = 'bottom';
        labelY = y + height - offset;
        break;
      case 'bottom-outside':
        ctx.textBaseline = 'top';
        labelY = y + height + offset;
        break;
      case 'none':
        ctx.restore();
        return;
    }

    ctx.fillText(text, centerX, labelY);
    ctx.restore();
  }

  /**
   * 범례(Legend) 아이콘 등에 표시할 대표 단색(Hex/RGB) 문자열을 반환합니다.
   */
  public resolveSwatchColor(item: DataItem, index: number, seriesColor?: ColorAccessor): string {
    let style: ColorStyle = item.color || '#4F46E5';
    if (item.color) {
      style = item.color;
    } else if (seriesColor) {
      style = typeof seriesColor === 'function' ? seriesColor(item, index) : seriesColor;
    } else if (typeof this.barOptions.fill === 'function') {
      style = this.barOptions.fill(item, index);
    } else if (this.barOptions.fill) {
      style = this.barOptions.fill;
    }
    const raw = typeof style === 'string' ? style : style.from;
    return resolveTokenColor(raw);
  }

  /**
   * 바의 원본 ColorStyle 객체(단색 문자열 또는 GradientConfig)를 반환합니다.
   */
  public resolveColorStyle(geom: BarGeometry): ColorStyle {
    const { item, index, seriesColor } = geom;
    if (item.color) return item.color;
    if (seriesColor) {
      return typeof seriesColor === 'function' ? seriesColor(item, index) : seriesColor;
    }
    if (typeof this.barOptions.fill === 'function') {
      return this.barOptions.fill(item, index);
    }
    return this.barOptions.fill || '#4F46E5';
  }

  /**
   * 바의 채우기 스타일(단색, 그라데이션, 함수 콜백)을 최종 캔버스 FillStyle로 변환
   */
  private resolveColor(
    ctx: CanvasRenderingContext2D,
    geom: BarGeometry
  ): string | CanvasGradient {
    const { x, y, width, height } = geom;
    const style = this.resolveColorStyle(geom);

    if (typeof style === 'string') {
      return resolveTokenColor(style);
    }

    return createGradient(ctx, x, y, width, height, style);
  }

  /**
   * 바의 테두리 옵션 계산
   */
  private resolveBorder(
    geom: BarGeometry
  ): BarBorderStyle | undefined {
    const { item, index, seriesBorder } = geom;
    if (seriesBorder) {
      return typeof seriesBorder === 'function' ? seriesBorder(item, index) : seriesBorder;
    }
    if (typeof this.barOptions.border === 'function') {
      return this.barOptions.border(item, index);
    }
    return this.barOptions.border;
  }

  /**
   * 피그마(`figma.createNodeFromSvg`) 호환 SVG 벡터 그룹(`<g id="Bars">`, `<g id="Data Labels">`)을 생성합니다.
   */
  public toSvgElements(
    data: DataItem[],
    activeSeries: NormalizedBarSeries[],
    isMulti: boolean,
    xScale: BandScale,
    yScale: LinearScale,
    defs: string[],
    selection?: SeriesSelectionSnapshot | null
  ): string {
    const [start, end] = xScale.getViewport();
    if (start > end) return '';

    const barEls: string[] = [];
    const labelEls: string[] = [];
    const isStacked = this.getMode() !== 'grouped';
    const horizontal = this.isHorizontal();

    const buildSingleGeomSvg = (geom: BarGeometry, gradSuffix: string, drawLabel: boolean) => {
      if (geom.width <= 0 || geom.height <= 0) return;

      const itemAlpha = selection && !this.isGeomSelected(geom, selection) ? selection.dimOpacity : 1;
      const style = this.resolveColorStyle(geom);
      const fillAttrs = resolveSvgPaintAttrs(
        'fill',
        style,
        defs,
        `bar-grad-${gradSuffix}`,
        geom.x,
        geom.y,
        geom.width,
        geom.height,
        itemAlpha
      );

      const border = this.resolveBorder(geom);
      let strokeAttrs = '';
      if (border && border.width > 0) {
        const parsedBorder = parseSvgColor(border.color);
        const borderOp = parsedBorder.opacity * itemAlpha;
        const borderOpAttr = borderOp < 0.999 ? ` stroke-opacity="${fmt(borderOp)}"` : '';
        const dashAttr = border.dash && border.dash.length > 0 ? ` stroke-dasharray="${border.dash.join(' ')}"` : '';
        strokeAttrs = `stroke="${escapeXml(parsedBorder.color)}"${borderOpAttr} stroke-width="${fmt(border.width)}"${dashAttr}`;
      }

      const radius =
        geom.borderRadiusOverride !== undefined ? geom.borderRadiusOverride : this.barOptions.borderRadius;
      const barId = geom.seriesName
        ? `Bar: ${geom.seriesName} - ${geom.item.label} (${geom.item.value})`
        : `Bar: ${geom.item.label} (${geom.item.value})`;

      const rectEl = svgRoundedRectElement({
        id: barId,
        x: geom.x,
        y: geom.y,
        width: geom.width,
        height: geom.height,
        radius,
        fillAttrs,
        strokeAttrs,
      });
      if (rectEl) barEls.push(rectEl);

      const effLabelOpts = this.resolveLabelOptions(geom);
      const pos = effLabelOpts?.position || 'top-outside';
      const hasRoomForLabel = horizontal
        ? geom.height >= 11 && (!pos.startsWith('inside') || geom.width >= 20)
        : geom.width >= 14;

      if (drawLabel && effLabelOpts?.visible && hasRoomForLabel) {
        if (pos !== 'none') {
          const offset = effLabelOpts.offset ?? 6;
          const font = effLabelOpts.font || '600 11px Pretendard, sans-serif';
          const color =
            typeof effLabelOpts.color === 'function'
              ? effLabelOpts.color(geom.item, geom.index)
              : effLabelOpts.color || (pos.startsWith('inside') ? '#FFFFFF' : '#94A3B8');

          const safeValStr =
            typeof geom.item.value === 'number' && Number.isFinite(geom.item.value)
              ? geom.item.value.toLocaleString()
              : '-';
          const text =
            geom.percentage !== undefined && this.getMode() === 'percent' && !effLabelOpts.formatter
              ? `${geom.percentage.toFixed(0)}%`
              : effLabelOpts.formatter
                ? effLabelOpts.formatter(geom.item.value, geom.item, geom.index)
                : safeValStr;

          const isNegative = typeof geom.item.value === 'number' && geom.item.value < 0;

          if (horizontal) {
            let labelX = geom.x + geom.width + offset;
            let align: 'left' | 'center' | 'right' = 'left';
            const centerY = geom.y + geom.height / 2;

            switch (pos) {
              case 'top-outside':
                if (isNegative) {
                  align = 'right';
                  labelX = geom.x - offset;
                } else {
                  align = 'left';
                  labelX = geom.x + geom.width + offset;
                }
                break;
              case 'inside-top':
                if (isNegative) {
                  align = 'left';
                  labelX = geom.x + offset;
                } else {
                  align = 'right';
                  labelX = geom.x + geom.width - offset;
                }
                break;
              case 'inside-center':
                align = 'center';
                labelX = geom.x + geom.width / 2;
                break;
              case 'inside-bottom':
                if (isNegative) {
                  align = 'right';
                  labelX = geom.x + geom.width - offset;
                } else {
                  align = 'left';
                  labelX = geom.x + offset;
                }
                break;
              case 'bottom-outside':
                if (isNegative) {
                  align = 'left';
                  labelX = geom.x + geom.width + offset;
                } else {
                  align = 'right';
                  labelX = geom.x - offset;
                }
                break;
            }

            labelEls.push(
              svgTextElement({
                id: `Label: ${geom.item.label} (${text})`,
                x: labelX,
                y: centerY,
                text,
                font,
                fill: color,
                align,
                baseline: 'middle',
              })
            );
          } else {
            const centerX = geom.x + geom.width / 2;
            let labelY = geom.y;
            let baseline: 'top' | 'middle' | 'bottom' = 'bottom';

            switch (pos) {
              case 'top-outside':
                if (isNegative) {
                  baseline = 'top';
                  labelY = geom.y + geom.height + offset;
                } else {
                  baseline = 'bottom';
                  labelY = geom.y - offset;
                }
                break;
              case 'inside-top':
                baseline = 'top';
                labelY = geom.y + offset;
                break;
              case 'inside-center':
                baseline = 'middle';
                labelY = geom.y + geom.height / 2;
                break;
              case 'inside-bottom':
                baseline = 'bottom';
                labelY = geom.y + geom.height - offset;
                break;
              case 'bottom-outside':
                baseline = 'top';
                labelY = geom.y + geom.height + offset;
                break;
            }

            labelEls.push(
              svgTextElement({
                id: `Label: ${geom.item.label} (${text})`,
                x: centerX,
                y: labelY,
                text,
                font,
                fill: color,
                align: 'center',
                baseline,
              })
            );
          }
        }
      }
    };

    if (isMulti) {
      for (let i = start; i <= end; i++) {
        const geoms = this.getMultiBarGeometriesAtSlot(i, activeSeries, xScale, yScale, 1);
        geoms.forEach((geom, gIdx) => {
          const shouldDrawLabel =
            isStacked && (this.labelOptions?.position || 'top-outside') === 'top-outside'
              ? gIdx === geoms.length - 1
              : !isStacked || (horizontal ? geom.width >= 24 : geom.height >= 15);
          buildSingleGeomSvg(geom, `${i}-${gIdx}`, shouldDrawLabel);
        });
      }
    } else {
      for (let i = start; i <= end; i++) {
        const item = data[i];
        if (!item) continue;
        const geom = this.getBarGeometry(item, i, xScale, yScale, 1);
        buildSingleGeomSvg(geom, `${i}`, true);
      }
    }

    const groups: string[] = [];
    if (barEls.length > 0) {
      groups.push(`<g id="Bars">\n    ${barEls.join('\n    ')}\n  </g>`);
    }
    if (labelEls.length > 0) {
      groups.push(`<g id="Data Labels">\n    ${labelEls.join('\n    ')}\n  </g>`);
    }
    return groups.join('\n  ');
  }
}
