/**
 * @fileoverview 파이/도넛 시리즈 렌더러 (PieSeries)
 * 
 * 파이 및 도넛 조각의 아크(Arc) 기하학 연산,
 * 디자이너 친화적 여백(padAngle), 호버 팝아웃(Explode) 인터랙션,
 * 외곽 가이드라인 라벨 및 도넛 중앙 요약 텍스트 렌더링을 전담합니다.
 */

import {
  DataItem,
  Padding,
  PieStyleOptions,
  PieLabelOptions,
  PieCenterContentOptions,
  PieSliceGeometry,
} from '../types';
import {
  buildSvgPieSlicePathData,
  escapeXml,
  fmt,
  parseSvgColor,
  svgTextElement,
} from '../utils/svg';
import { resolveColor as resolveTokenColor } from '../utils/tokens';

/** 기본 모던 컬러 팔레트 */
export const DEFAULT_PALETTE = [
  '#6366F1', // Indigo
  '#06B6D4', // Cyan
  '#10B981', // Emerald
  '#F59E0B', // Amber
  '#EC4899', // Pink
  '#8B5CF6', // Purple
  '#3B82F6', // Blue
  '#14B8A6', // Teal
];

export class PieSeries {
  private styleOptions: PieStyleOptions;
  private labelOptions?: PieLabelOptions;
  private centerOptions?: PieCenterContentOptions;

  constructor(
    styleOptions?: PieStyleOptions,
    labelOptions?: PieLabelOptions,
    centerOptions?: PieCenterContentOptions
  ) {
    this.styleOptions = {
      innerRadiusRatio: 0,
      cornerRadius: 0,
      hoverExplode: 8,
      ...styleOptions,
    };
    this.labelOptions = {
      visible: true,
      position: 'outside',
      ...labelOptions,
    };
    this.centerOptions = centerOptions;
  }

  /**
   * 데이터 항목의 채우기 색상을 결정합니다.
   */
  public resolveSliceColor(item: DataItem, index: number): string {
    if (item.color) return resolveTokenColor(item.color);
    if (typeof this.styleOptions.colors === 'function') {
      return resolveTokenColor(this.styleOptions.colors(item, index));
    }
    if (Array.isArray(this.styleOptions.colors) && this.styleOptions.colors.length > 0) {
      return resolveTokenColor(this.styleOptions.colors[index % this.styleOptions.colors.length]);
    }
    return DEFAULT_PALETTE[index % DEFAULT_PALETTE.length];
  }

  /**
   * 데이터와 컨테이너 크기로부터 각 파이 조각의 각도와 위치를 연산합니다.
   */
  calculateSlices(
    data: DataItem[],
    width: number,
    height: number,
    padding: Padding
  ): PieSliceGeometry[] {
    if (data.length === 0 && !(this.styleOptions.maxValue && this.styleOptions.maxValue > 0)) {
      return [];
    }

    const safeVal = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, v) : 0);
    const dataTotal = data.reduce((sum, item) => sum + safeVal(item.value), 0);
    const configuredMax =
      this.styleOptions.maxValue ??
      (this.styleOptions.trackColor && dataTotal < 100 ? 100 : undefined);
    const baseTotal =
      configuredMax !== undefined && configuredMax > 0
        ? Math.max(dataTotal, configuredMax)
        : dataTotal;
    if (baseTotal <= 0) return [];

    const remainingValue = Math.max(0, baseTotal - dataTotal);
    const rawTrackColor =
      this.styleOptions.trackColor ??
      (configuredMax !== undefined && configuredMax > 0 ? 'var(--surface-low)' : undefined);
    const hasTrackSlice =
      remainingValue > baseTotal * 0.0005 &&
      Boolean(rawTrackColor) &&
      rawTrackColor !== 'transparent' &&
      rawTrackColor !== 'none';

    const availableWidth = width - padding.left - padding.right;
    const availableHeight = height - padding.top - padding.bottom;
    const cx = padding.left + availableWidth / 2;
    const cy = padding.top + availableHeight / 2;

    // 외곽 라벨 영역 공간을 고려한 반응형 최대 반지름 설정
    const minDim = Math.min(availableWidth, availableHeight);
    const isOutsideLabel = this.labelOptions?.position === 'outside' && this.labelOptions.visible;
    const labelMargin = isOutsideLabel ? (minDim < 280 ? 22 : 35) : 10;
    const maxRadius = Math.max(20, minDim / 2 - labelMargin);

    const innerRatio = Math.max(0, Math.min(0.85, this.styleOptions.innerRadiusRatio ?? 0));
    const innerRadius = maxRadius * innerRatio;
    const outerRadius = maxRadius;

    // 12시 방향(-PI/2)에서 시작
    // 내부 구멍이 없는 순수 파이 차트(innerRatio === 0)는 기본적으로 조각 간격(padAngle)을 0으로 설정하여 빈틈을 방지합니다.
    let currentAngle = -Math.PI / 2;
    const useSliceGap = this.styleOptions.sliceGap !== undefined;
    const rawSliceGap =
      useSliceGap && typeof this.styleOptions.sliceGap === 'number' && Number.isFinite(this.styleOptions.sliceGap)
        ? Math.max(0, this.styleOptions.sliceGap)
        : 0;
    const defaultPadAngle = innerRatio > 0.001 ? 0.02 : 0;
    const rawPadAngle = this.styleOptions.padAngle ?? defaultPadAngle;
    const activeSliceCount = data.filter((item) => safeVal(item.value) > 0).length;
    const segmentCount = activeSliceCount + (hasTrackSlice ? 1 : 0);
    const effectiveSliceGap = useSliceGap && segmentCount > 1 ? rawSliceGap : 0;
    const padAngle = !useSliceGap && segmentCount > 1 ? Math.max(0, rawPadAngle) : 0;
    const slices: PieSliceGeometry[] = [];

    const computeArcAngles = (rawStart: number, sweepAngle: number) => {
      const midAngle = rawStart + sweepAngle / 2;
      if (sweepAngle <= 0) {
        return {
          startAngle: rawStart,
          endAngle: rawStart,
          midAngle,
          innerStartAngle: undefined as number | undefined,
          innerEndAngle: undefined as number | undefined,
          innerArcRadius: undefined as number | undefined,
        };
      }

      if (effectiveSliceGap > 0) {
        // 평행 직선 간격(px): 외곽과 내부 아크에 반지름에 반비례하는 arcsin 각도 오프셋을 적용
        const maxHalfGap = outerRadius * Math.sin(Math.min(Math.PI / 2, sweepAngle / 2)) * 0.9;
        const halfGap = Math.min(effectiveSliceGap / 2, maxHalfGap);
        const outerOffset = Math.asin(Math.min(1, halfGap / outerRadius));
        const startAngle = rawStart + outerOffset;
        const endAngle = rawStart + sweepAngle - outerOffset;

        let innerArcRadius: number;
        let innerStartAngle: number;
        let innerEndAngle: number;

        if (sweepAngle < Math.PI) {
          const meetRadius = halfGap / Math.sin(sweepAngle / 2);
          if (innerRadius <= meetRadius) {
            // 조각이 좁거나 순수 파이여서 두 평행 경계선이 내부 원 이전에 교차하는 경우 교점으로 수렴
            innerArcRadius = Math.min(meetRadius, outerRadius * 0.98);
            innerStartAngle = midAngle;
            innerEndAngle = midAngle;
          } else {
            const innerOffset = Math.asin(Math.min(1, halfGap / innerRadius));
            innerArcRadius = innerRadius;
            innerStartAngle = rawStart + innerOffset;
            innerEndAngle = rawStart + sweepAngle - innerOffset;
          }
        } else {
          innerArcRadius = Math.max(innerRadius, halfGap);
          const innerOffset = Math.asin(Math.min(1, halfGap / innerArcRadius));
          innerStartAngle = rawStart + innerOffset;
          innerEndAngle = rawStart + sweepAngle - innerOffset;
        }

        return {
          startAngle,
          endAngle,
          midAngle,
          innerStartAngle,
          innerEndAngle,
          innerArcRadius,
        };
      }

      const slicePad = Math.min(padAngle, sweepAngle * 0.8);
      return {
        startAngle: rawStart + slicePad / 2,
        endAngle: rawStart + sweepAngle - slicePad / 2,
        midAngle,
        innerStartAngle: undefined as number | undefined,
        innerEndAngle: undefined as number | undefined,
        innerArcRadius: undefined as number | undefined,
      };
    };

    data.forEach((item, index) => {
      const val = safeVal(item.value);
      const percentage = val / baseTotal;
      const sweepAngle = percentage * 2 * Math.PI;
      const arc = computeArcAngles(currentAngle, sweepAngle);

      // 색상 결정
      const color = this.resolveSliceColor(item, index);

      slices.push({
        startAngle: arc.startAngle,
        endAngle: arc.endAngle,
        midAngle: arc.midAngle,
        innerStartAngle: arc.innerStartAngle,
        innerEndAngle: arc.innerEndAngle,
        innerArcRadius: arc.innerArcRadius,
        innerRadius,
        outerRadius,
        percentage,
        cx,
        cy,
        color,
        item,
        index,
      });

      currentAngle += sweepAngle;
    });

    if (hasTrackSlice && rawTrackColor) {
      const trackPercentage = remainingValue / baseTotal;
      const trackSweepAngle = trackPercentage * 2 * Math.PI;
      const trackArc = computeArcAngles(currentAngle, trackSweepAngle);

      slices.push({
        startAngle: trackArc.startAngle,
        endAngle: trackArc.endAngle,
        midAngle: trackArc.midAngle,
        innerStartAngle: trackArc.innerStartAngle,
        innerEndAngle: trackArc.innerEndAngle,
        innerArcRadius: trackArc.innerArcRadius,
        innerRadius,
        outerRadius,
        percentage: trackPercentage,
        cx,
        cy,
        color: resolveTokenColor(rawTrackColor),
        item: {
          label: 'Track',
          value: Number(remainingValue.toFixed(2)),
        },
        index: data.length,
        isTrack: true,
      });
    }

    return slices;
  }

  /**
   * 데이터 레이어: 전체 파이/도넛 조각 및 라벨 렌더링
   * 
   * @param hoverState 현재 호버된 조각 인덱스(`number | null`) 또는 조각별 호버 진행률 배열(`number[]`, 0.0 ~ 1.0)
   * @param progress 최초 등장 애니메이션 진행률 (0.0 ~ 1.0, 기본값: 1)
   */
  render(
    ctx: CanvasRenderingContext2D,
    slices: PieSliceGeometry[],
    hoverState: number | null | number[],
    progress: number = 1,
    selectedIndex: number | null = null,
    dimOpacity: number = 0.28
  ): void {
    if (slices.length === 0) return;

    ctx.save();

    const clampedProgress = Math.max(0, Math.min(1, progress));
    // 12시 방향(-PI/2)부터 시계 방향으로 360도 회전하며 펼쳐지는 최대 각도
    const maxSweepAngle = -Math.PI / 2 + clampedProgress * Math.PI * 2;
    // 반지름도 85% -> 100%로 부드럽게 확장
    const radiusScale = progress >= 1 ? 1 : 0.85 + 0.15 * progress;

    const resolveHoverRatio = (index: number): number => {
      if (progress < 1 || slices[index]?.isTrack) return 0;
      if (Array.isArray(hoverState)) return hoverState[index] ?? 0;
      return hoverState === index ? 1 : 0;
    };

    const resolveSliceAlpha = (index: number): number => {
      if (selectedIndex === null || slices[index]?.isTrack) return 1;
      return index === selectedIndex ? 1 : dimOpacity;
    };

    // 1. 일반 조각들을 먼저 그리고, 호버/선택 중인 조각은 가장 위에 그려 그림자/경계선이 가려지지 않게 처리
    const activeIndices: number[] = [];

    slices.forEach((slice, i) => {
      if (progress < 1 && slice.startAngle >= maxSweepAngle) return;

      const hoverRatio = resolveHoverRatio(i);
      if (hoverRatio > 0.01 || i === selectedIndex) {
        activeIndices.push(i);
        return;
      }

      const animatedInnerEnd =
        slice.innerEndAngle !== undefined ? Math.min(slice.innerEndAngle, maxSweepAngle) : undefined;
      const animatedInnerStart =
        slice.innerStartAngle !== undefined && animatedInnerEnd !== undefined
          ? Math.min(slice.innerStartAngle, animatedInnerEnd)
          : slice.innerStartAngle;

      const animatedSlice: PieSliceGeometry =
        progress >= 1
          ? slice
          : {
              ...slice,
              endAngle: Math.min(slice.endAngle, maxSweepAngle),
              innerStartAngle: animatedInnerStart,
              innerEndAngle: animatedInnerEnd,
              innerRadius: slice.innerRadius * radiusScale,
              innerArcRadius:
                slice.innerArcRadius !== undefined ? slice.innerArcRadius * radiusScale : undefined,
              outerRadius: slice.outerRadius * radiusScale,
            };

      const alpha = resolveSliceAlpha(i);
      if (alpha < 0.999) {
        ctx.save();
        ctx.globalAlpha = alpha;
        this.drawSingleSlice(ctx, animatedSlice, 0);
        ctx.restore();
      } else {
        this.drawSingleSlice(ctx, animatedSlice, 0);
      }
    });

    // 호버/선택 중인 조각들을 최상단에 렌더링
    for (const idx of activeIndices) {
      const alpha = resolveSliceAlpha(idx);
      const ratio =
        idx === selectedIndex ? Math.max(resolveHoverRatio(idx), progress >= 1 ? 1 : 0) : resolveHoverRatio(idx);
      if (alpha < 0.999) {
        ctx.save();
        ctx.globalAlpha = alpha;
        this.drawSingleSlice(ctx, slices[idx], ratio);
        ctx.restore();
      } else {
        this.drawSingleSlice(ctx, slices[idx], ratio);
      }
    }

    const textAlpha = progress >= 1 ? 1 : Math.max(0, Math.min(1, (progress - 0.55) / 0.45));

    if (textAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = textAlpha;

      // 2. 도넛 중앙 텍스트 렌더링 (innerRadius가 있을 때)
      if (slices[0] && slices[0].innerRadius > 15) {
        this.drawCenterContent(ctx, slices);
      }

      // 3. 데이터 라벨 렌더링 (호버 오프셋 동기화)
      if (this.labelOptions?.visible) {
        this.drawLabels(ctx, slices, resolveHoverRatio);
      }

      ctx.restore();
    }

    ctx.restore();
  }

  /**
   * 단일 파이/도넛 조각 그리기 (연속적인 호버 Explode 진행률 및 스케일/글로우 지원)
   * 
   * @param hoverInput `boolean` 또는 `0.0 ~ 1.0` 사이의 호버 애니메이션 진행률
   */
  drawSingleSlice(
    ctx: CanvasRenderingContext2D,
    slice: PieSliceGeometry,
    hoverInput: boolean | number = 0
  ): void {
    const { startAngle, endAngle, innerRadius, outerRadius, midAngle, cx, cy, color } = slice;
    if (endAngle <= startAngle) return;

    const hoverRatio =
      typeof hoverInput === 'boolean' ? (hoverInput ? 1 : 0) : Math.max(0, Math.min(1.2, hoverInput));

    // 호버 시 중심에서 바깥쪽으로 이동할 오프셋 벡터 및 외곽 반지름 확장 계산
    const explodeDist = (this.styleOptions.hoverExplode ?? 10) * hoverRatio;
    const offsetX = Math.cos(midAngle) * explodeDist;
    const offsetY = Math.sin(midAngle) * explodeDist;
    const currentOuterRadius = outerRadius + 4 * hoverRatio;

    const currentCx = cx + offsetX;
    const currentCy = cy + offsetY;

    ctx.save();

    // 호버 정도에 비례하는 부드러운 글로우 드롭섀도우 효과
    if (hoverRatio > 0.02) {
      ctx.shadowColor = color;
      ctx.shadowBlur = 16 * hoverRatio;
      ctx.shadowOffsetX = offsetX * 0.35;
      ctx.shadowOffsetY = offsetY * 0.35;
    }

    const effectiveInnerRadius = slice.innerArcRadius ?? innerRadius;
    const innerStart = slice.innerStartAngle ?? startAngle;
    const innerEnd = slice.innerEndAngle ?? endAngle;

    ctx.beginPath();

    if (effectiveInnerRadius <= 0) {
      // 1. 순수 파이 차트 (부채꼴)
      ctx.moveTo(currentCx, currentCy);
      ctx.arc(currentCx, currentCy, currentOuterRadius, startAngle, endAngle, false);
      ctx.closePath();
    } else if (innerEnd <= innerStart + 0.0001) {
      // 2. 평행 간격(sliceGap)에서 좁은 조각의 양 변이 내부 교점으로 수렴하는 형태
      const innerMid = (innerStart + innerEnd) / 2;
      ctx.arc(currentCx, currentCy, currentOuterRadius, startAngle, endAngle, false);
      ctx.lineTo(
        currentCx + Math.cos(innerMid) * effectiveInnerRadius,
        currentCy + Math.sin(innerMid) * effectiveInnerRadius
      );
      ctx.closePath();
    } else {
      // 3. 도넛 차트 (도넛 링 형태: 외곽 아크 -> 안쪽 역방향 아크)
      ctx.arc(currentCx, currentCy, currentOuterRadius, startAngle, endAngle, false);
      ctx.arc(currentCx, currentCy, effectiveInnerRadius, innerEnd, innerStart, true);
      ctx.closePath();
    }

    ctx.fillStyle = color;
    ctx.fill();

    // 그림자가 테두리에는 중복 적용되지 않도록 초기화
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;

    // 기본 테두리 또는 호버 하이라이트 테두리
    const border = this.styleOptions.border;
    const hasSliceGap =
      this.styleOptions.sliceGap !== undefined
        ? this.styleOptions.sliceGap > 0.0005
        : (this.styleOptions.padAngle ?? (innerRadius > 0 ? 0.02 : 0)) > 0.0005;
    if (hoverRatio > 0.05) {
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.65 * Math.min(1, hoverRatio)})`;
      ctx.lineWidth = 1.5 * Math.min(1, hoverRatio);
      ctx.stroke();
    } else if (border && border.width && border.width > 0) {
      ctx.strokeStyle = border.color || '#151C2C';
      ctx.lineWidth = border.width;
      ctx.stroke();
    } else if (!hasSliceGap) {
      // 조각 간격이 0일 때 인접 조각 사이의 안티앨리어싱 미세 실금(Seam)을 메우기 위한 동색 미세 테두리
      ctx.strokeStyle = color;
      ctx.lineWidth = 0.6;
      ctx.lineJoin = 'round';
      ctx.stroke();
    }

    ctx.restore();
  }

  /**
   * 도넛 차트 중앙 요약 텍스트 렌더링
   */
  private drawCenterContent(
    ctx: CanvasRenderingContext2D,
    slices: PieSliceGeometry[]
  ): void {
    const first = slices[0];
    if (!first) return;
    const { cx, cy, innerRadius } = first;
    const opts = this.centerOptions;

    // 커스텀 렌더러가 지정된 경우
    if (opts?.renderCustom) {
      opts.renderCustom(ctx, { cx, cy, innerRadius });
      return;
    }

    const data = slices.filter((s) => !s.isTrack).map((s) => s.item);
    const total = data.reduce(
      (sum, item) => sum + (typeof item.value === 'number' && Number.isFinite(item.value) ? Math.max(0, item.value) : 0),
      0
    );
    const configuredMax =
      this.styleOptions.maxValue ??
      (this.styleOptions.trackColor && total < 100 ? 100 : undefined);
    const defaultTitle =
      configuredMax && configuredMax > 0
        ? `${Math.round((total / Math.max(total, configuredMax)) * 100)}%`
        : total.toLocaleString();

    const titleText =
      typeof opts?.title === 'function'
        ? opts.title(data, total)
        : opts?.title || defaultTitle;

    const subtitleText =
      typeof opts?.subtitle === 'function'
        ? opts.subtitle(data, total)
        : opts?.subtitle || 'Total';

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // 메인 타이틀 (큰 숫자)
    ctx.font = opts?.titleFont || '700 20px Pretendard, -apple-system, sans-serif';
    ctx.fillStyle = resolveTokenColor(opts?.titleColor || '#FFFFFF');
    ctx.fillText(titleText, cx, cy - 8);

    // 하단 서브타이틀
    ctx.font = opts?.subtitleFont || '500 11px Pretendard, -apple-system, sans-serif';
    ctx.fillStyle = resolveTokenColor(opts?.subtitleColor || '#94A3B8');
    ctx.fillText(subtitleText, cx, cy + 14);

    ctx.restore();
  }

  /**
   * 라벨 옵션(`formatter` 또는 `format` 프리셋)에 따라 조각 라벨 문자열을 생성합니다.
   */
  private formatLabelText(item: DataItem, percentage: number): string {
    const opts = this.labelOptions;
    if (opts?.formatter) {
      return opts.formatter(item, percentage);
    }
    const pctText = `${(percentage * 100).toFixed(0)}%`;
    const valText =
      typeof item.value === 'number' && Number.isFinite(item.value)
        ? item.value.toLocaleString()
        : String(item.value ?? 0);

    switch (opts?.format) {
      case 'percent':
        return pctText;
      case 'value':
        return valText;
      case 'label-value':
        return `${item.label} ${valText}`;
      case 'label':
        return item.label;
      case 'label-percent':
      default:
        return `${item.label} ${pctText}`;
    }
  }

  /**
   * `position: 'inside'` 라벨의 중심 반지름 위치를 계산합니다.
   * 순수 파이 차트는 중심부 밀집을 피하기 위해 기본 `0.62`, 도넛 차트는 링 중앙(`0.5`)을 사용합니다.
   */
  private resolveInsideLabelRadius(innerRadius: number, outerRadius: number): number {
    const customRatio = this.labelOptions?.insideRadiusRatio;
    if (typeof customRatio === 'number' && Number.isFinite(customRatio)) {
      const clamped = Math.max(0.15, Math.min(0.9, customRatio));
      return innerRadius + (outerRadius - innerRadius) * clamped;
    }
    if (innerRadius <= 0.5) {
      return outerRadius * 0.62;
    }
    return (innerRadius + outerRadius) / 2;
  }

  /**
   * 데이터 라벨 및 리더 라인(Leader Line) 렌더링
   */
  private drawLabels(
    ctx: CanvasRenderingContext2D,
    slices: PieSliceGeometry[],
    resolveHoverRatio?: (index: number) => number
  ): void {
    const opts = this.labelOptions!;
    if (opts.position === 'none') return;
    const minPct =
      typeof opts.minPercentage === 'number' && Number.isFinite(opts.minPercentage)
        ? Math.max(0, opts.minPercentage)
        : 0.04;

    ctx.save();
    ctx.font = opts.font || '600 11px Pretendard, -apple-system, sans-serif';

    slices.forEach((slice, idx) => {
      // 배경 트랙 조각이거나 최소 비율 미만의 너무 작은 조각은 라벨 겹침 방지를 위해 스킵
      if (slice.isTrack || slice.percentage < minPct) return;

      const hoverRatio = resolveHoverRatio ? resolveHoverRatio(idx) : 0;
      const explodeDist = (this.styleOptions.hoverExplode ?? 10) * hoverRatio;
      const offsetX = Math.cos(slice.midAngle) * explodeDist;
      const offsetY = Math.sin(slice.midAngle) * explodeDist;

      const { midAngle, innerRadius, item, percentage } = slice;
      const outerRadius = slice.outerRadius + 4 * hoverRatio;
      const cx = slice.cx + offsetX;
      const cy = slice.cy + offsetY;

      const text = this.formatLabelText(item, percentage);

      if (opts.position === 'inside') {
        // 1. 조각 내부 라벨
        const baseR = this.resolveInsideLabelRadius(innerRadius, outerRadius);
        const insideOffset =
          typeof opts.offset === 'number' && Number.isFinite(opts.offset) ? opts.offset - 4 : 0;
        const r = Math.max(innerRadius + 4, Math.min(outerRadius - 4, baseR + insideOffset));
        const lx = cx + Math.cos(midAngle) * r;
        const ly = cy + Math.sin(midAngle) * r;

        ctx.fillStyle = resolveTokenColor(opts.color || '#FFFFFF');
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, lx, ly);
      } else {
        // 2. 바깥쪽 가이드라인(Leader line) 라벨
        const labelOffset =
          typeof opts.offset === 'number' && Number.isFinite(opts.offset) ? Math.max(0, opts.offset) : 4;
        const lineStartRadius = outerRadius + 4;
        const lineBreakRadius = outerRadius + 10 + labelOffset;

        const x0 = cx + Math.cos(midAngle) * lineStartRadius;
        const y0 = cy + Math.sin(midAngle) * lineStartRadius;

        const x1 = cx + Math.cos(midAngle) * lineBreakRadius;
        const y1 = cy + Math.sin(midAngle) * lineBreakRadius;

        const isRightSide = Math.cos(midAngle) >= 0;
        const x2 = x1 + (isRightSide ? 10 + Math.round(labelOffset * 0.5) : -(10 + Math.round(labelOffset * 0.5)));
        const y2 = y1;

        // 리더 라인 그리기
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.4)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();

        // 텍스트 그리기
        ctx.fillStyle = resolveTokenColor(opts.color || '#CBD5E1');
        ctx.textAlign = isRightSide ? 'left' : 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, x2 + (isRightSide ? 4 : -4), y2);
      }
    });

    ctx.restore();
  }

  /**
   * 피그마(`figma.createNodeFromSvg`) 호환 파이/도넛 조각, 중앙 텍스트, 리더라인 라벨 SVG 벡터 그룹을 생성합니다.
   */
  public toSvgElements(
    slices: PieSliceGeometry[],
    selectedIndex: number | null = null,
    dimOpacity: number = 0.28
  ): string {
    if (slices.length === 0) return '';

    const sliceEls: string[] = [];
    const labelEls: string[] = [];
    const border = this.styleOptions.border;
    const hasInnerHole = (slices[0]?.innerRadius ?? 0) > 0.5;
    const hasSliceGap =
      this.styleOptions.sliceGap !== undefined
        ? this.styleOptions.sliceGap > 0.0005
        : (this.styleOptions.padAngle ?? (hasInnerHole ? 0.02 : 0)) > 0.0005;
    let customStrokeAttr = '';
    if (border && border.width && border.width > 0) {
      const parsedBorder = parseSvgColor(border.color || '#151C2C');
      customStrokeAttr = ` stroke="${escapeXml(parsedBorder.color)}" stroke-width="${fmt(border.width)}"`;
    }

    slices.forEach((slice, idx) => {
      const isSelected = selectedIndex !== null && idx === selectedIndex && !slice.isTrack;
      const explodeDist = isSelected ? (this.styleOptions.hoverExplode ?? 8) : 0;
      const effCx = slice.cx + Math.cos(slice.midAngle) * explodeDist;
      const effCy = slice.cy + Math.sin(slice.midAngle) * explodeDist;

      const pathD = buildSvgPieSlicePathData(
        effCx,
        effCy,
        slice.innerArcRadius ?? slice.innerRadius,
        slice.outerRadius,
        slice.startAngle,
        slice.endAngle,
        slice.innerStartAngle,
        slice.innerEndAngle
      );
      if (!pathD) return;
      const parsedFill = parseSvgColor(slice.color);
      const selAlpha = selectedIndex !== null && !slice.isTrack && idx !== selectedIndex ? dimOpacity : 1;
      const totalOpacity = parsedFill.opacity * selAlpha;
      const fillOpacityAttr =
        totalOpacity < 0.999 ? ` fill-opacity="${fmt(totalOpacity)}"` : '';
      const pctText = `${(slice.percentage * 100).toFixed(1)}%`;
      // 조각 간격이 0이고 별도 border가 없을 때는 조각 경계 안티앨리어싱 실금을 막기 위해 0.5px 동색 stroke 부여
      const sliceStrokeAttr =
        customStrokeAttr ||
        (!hasSliceGap && totalOpacity >= 0.999
          ? ` stroke="${escapeXml(parsedFill.color)}" stroke-width="0.5" stroke-linejoin="round"`
          : '');
      const sliceId = slice.isTrack
        ? `Slice: Track (${pctText})`
        : `Slice: ${escapeXml(slice.item.label)} (${pctText})`;
      sliceEls.push(
        `<path id="${sliceId}" d="${pathD}" fill="${escapeXml(parsedFill.color)}"${fillOpacityAttr}${sliceStrokeAttr} />`
      );
    });

    const groups: string[] = [];
    if (sliceEls.length > 0) {
      groups.push(`<g id="Pie Slices">\n    ${sliceEls.join('\n    ')}\n  </g>`);
    }

    // 도넛 중앙 텍스트
    if (slices[0] && slices[0].innerRadius > 15) {
      const { cx, cy } = slices[0];
      const data = slices.filter((s) => !s.isTrack).map((s) => s.item);
      const total = data.reduce(
      (sum, item) => sum + (typeof item.value === 'number' && Number.isFinite(item.value) ? Math.max(0, item.value) : 0),
      0
    );
      const opts = this.centerOptions;
      const configuredMax =
        this.styleOptions.maxValue ??
        (this.styleOptions.trackColor && total < 100 ? 100 : undefined);
      const defaultTitle =
        configuredMax && configuredMax > 0
          ? `${Math.round((total / Math.max(total, configuredMax)) * 100)}%`
          : total.toLocaleString();

      const titleText =
        typeof opts?.title === 'function'
          ? opts.title(data, total)
          : opts?.title !== undefined
            ? opts.title
            : defaultTitle;

      const subtitleText =
        typeof opts?.subtitle === 'function'
          ? opts.subtitle(data, total)
          : opts?.subtitle !== undefined
            ? opts.subtitle
            : 'Total';

      const centerEls: string[] = [];
      if (titleText) {
        centerEls.push(
          svgTextElement({
            id: 'Center Title',
            x: cx,
            y: cy - 8,
            text: titleText,
            font: opts?.titleFont || '700 20px Pretendard, sans-serif',
            fill: opts?.titleColor || '#FFFFFF',
            align: 'center',
            baseline: 'middle',
          })
        );
      }
      if (subtitleText) {
        centerEls.push(
          svgTextElement({
            id: 'Center Subtitle',
            x: cx,
            y: cy + 14,
            text: subtitleText,
            font: opts?.subtitleFont || '500 11px Pretendard, sans-serif',
            fill: opts?.subtitleColor || '#94A3B8',
            align: 'center',
            baseline: 'middle',
          })
        );
      }
      if (centerEls.length > 0) {
        groups.push(`<g id="Donut Center">\n    ${centerEls.join('\n    ')}\n  </g>`);
      }
    }

    // 데이터 라벨 및 리더 라인
    const lOpts = this.labelOptions;
    if (lOpts?.visible && lOpts.position !== 'none') {
      const font = lOpts.font || '600 11px Pretendard, sans-serif';
      const minPct =
        typeof lOpts.minPercentage === 'number' && Number.isFinite(lOpts.minPercentage)
          ? Math.max(0, lOpts.minPercentage)
          : 0.04;
      slices.forEach((slice) => {
        if (slice.isTrack || slice.percentage < minPct) return;
        const { midAngle, innerRadius, outerRadius, cx, cy, item, percentage } = slice;
        const text = this.formatLabelText(item, percentage);

        if (lOpts.position === 'inside') {
          const baseR = this.resolveInsideLabelRadius(innerRadius, outerRadius);
          const insideOffset =
            typeof lOpts.offset === 'number' && Number.isFinite(lOpts.offset) ? lOpts.offset - 4 : 0;
          const r = Math.max(innerRadius + 4, Math.min(outerRadius - 4, baseR + insideOffset));
          const lx = cx + Math.cos(midAngle) * r;
          const ly = cy + Math.sin(midAngle) * r;
          labelEls.push(
            svgTextElement({
              id: `Label: ${item.label}`,
              x: lx,
              y: ly,
              text,
              font,
              fill: lOpts.color || '#FFFFFF',
              align: 'center',
              baseline: 'middle',
            })
          );
        } else {
          const labelOffset =
            typeof lOpts.offset === 'number' && Number.isFinite(lOpts.offset) ? Math.max(0, lOpts.offset) : 4;
          const lineStartRadius = outerRadius + 4;
          const lineBreakRadius = outerRadius + 10 + labelOffset;
          const x0 = cx + Math.cos(midAngle) * lineStartRadius;
          const y0 = cy + Math.sin(midAngle) * lineStartRadius;
          const x1 = cx + Math.cos(midAngle) * lineBreakRadius;
          const y1 = cy + Math.sin(midAngle) * lineBreakRadius;
          const isRightSide = Math.cos(midAngle) >= 0;
          const x2 = x1 + (isRightSide ? 10 + Math.round(labelOffset * 0.5) : -(10 + Math.round(labelOffset * 0.5)));
          const y2 = y1;

          const parsedLeader = parseSvgColor(lOpts.color || '#676C75');
          const leaderPath = `<path id="Leader: ${escapeXml(item.label)}" d="M ${fmt(x0)} ${fmt(y0)} L ${fmt(x1)} ${fmt(y1)} L ${fmt(x2)} ${fmt(y2)}" fill="none" stroke="${escapeXml(parsedLeader.color)}" stroke-opacity="0.4" stroke-width="1" />`;
          const textEl = svgTextElement({
            id: `Label: ${item.label}`,
            x: x2 + (isRightSide ? 4 : -4),
            y: y2,
            text,
            font,
            fill: lOpts.color || '#CBD5E1',
            align: isRightSide ? 'left' : 'right',
            baseline: 'middle',
          });
          labelEls.push(`<g id="Slice Label: ${escapeXml(item.label)}">${leaderPath}${textEl}</g>`);
        }
      });

      if (labelEls.length > 0) {
        groups.push(`<g id="Pie Labels">\n    ${labelEls.join('\n    ')}\n  </g>`);
      }
    }

    return groups.join('\n  ');
  }
}
