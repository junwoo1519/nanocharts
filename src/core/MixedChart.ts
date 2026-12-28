/**
 * @fileoverview 통합 직교 좌표계 차트 메인 클래스 (Chart)
 *
 * Bar, Line, Area 시리즈를 하나의 `series` 배열에서 자유롭게 조합하고
 * 좌측(`yAxis`, `yAxisIndex: 0`) 및 우측(`rightYAxis`, `yAxisIndex: 1`) 듀얼 Y축을 지원하는
 * nanocharts의 통합 차트 오케스트레이터입니다.
 *
 * [주요 지원 조합]
 * - Bar + Line (매출 막대 + 성장률/이동평균 선, 파레토 차트)
 * - Stacked Bar + Line (누적 막대 + 합계/목표 달성률 선)
 * - Grouped Bar + Line (비교 막대 + 증감률 선)
 * - Area + Line (영역 + 기준/전년 동기 선)
 * - Dual-Axis Line + Line (서로 다른 단위의 이중 선 차트)
 */

import type {
  AreaStyleOptions,
  AxisOptions,
  ChartFontOptions,
  ChartOptions,
  ChartSelectionState,
  ChartSeriesType,
  ColorStyle,
  DataItem,
  DataLabelOptions,
  HighlightOptions,
  LegendItem,
  LinePointGeometry,
  LinePointStyleOptions,
  LineStyleOptions,
  Padding,
  SvgExportOptions,
  TooltipEntry,
} from '../types';
import { LayerManager } from './LayerManager';
import { EventEmitter } from './EventEmitter';
import { Animator } from './Animator';
import { LinearScale } from '../scale/LinearScale';
import { BandScale } from '../scale/BandScale';
import { Grid } from '../components/Grid';
import { Annotations, collectAnnotationYBounds } from '../components/Annotations';
import { EmptyState, normalizeEmptyStateOptions } from '../components/EmptyState';
import {
  Axis,
  applyYAxisDomain,
  normalizeAxisTickCount,
  normalizeAxisTitle,
} from '../components/Axis';
import { Tooltip } from '../components/Tooltip';
import { Legend } from '../components/Legend';
import { BarGeometry, BarSeries, NormalizedBarSeries } from '../series/BarSeries';
import { LineSeries } from '../series/LineSeries';
import { DEFAULT_PALETTE } from '../series/PieSeries';
import {
  buildSvgAnnotationsGroup,
  buildSvgAxesGroups,
  buildSvgEmptyStateGroup,
  buildSvgGridGroup,
  buildSvgLegendGroup,
  buildSvgRightYAxisGroup,
  wrapSvgDocument,
} from '../utils/svg';
import {
  computeResponsivePadding,
  normalizeResponsiveOptions,
  resolveContainerDimensions,
} from '../utils/responsive';
import { buildCssFontString, resolveColor } from '../utils/tokens';
import { normalizeSelectionOptions, SeriesSelectionSnapshot } from '../utils/selection';

/**
 * 내부 정규화된 통합 차트 시리즈 구조
 */
interface NormalizedMixedSeries {
  key: string;
  name: string;
  type: ChartSeriesType;
  yAxisIndex: 0 | 1;
  items: DataItem[];
  swatchColor: string;
  barSeries?: NormalizedBarSeries;
  lineRenderer?: LineSeries;
}

/**
 * Chart (통합 직교 좌표계 차트) 이벤트 맵
 */
export interface ChartEventMap {
  hover: {
    item: DataItem;
    index: number;
    seriesKey?: string | null;
    seriesType?: ChartSeriesType;
    geometry?: BarGeometry;
    point?: LinePointGeometry;
  } | null;
  click: {
    item: DataItem;
    index: number;
    seriesKey?: string | null;
    seriesType?: ChartSeriesType;
    geometry?: BarGeometry;
    point?: LinePointGeometry;
  };
  select: {
    item: DataItem;
    index: number;
    seriesKey?: string | null;
    seriesType?: ChartSeriesType;
    geometry?: BarGeometry;
    point?: LinePointGeometry;
  } | null;
  resize: { width: number; height: number; isCompact: boolean };
  legendToggle: { item: LegendItem; active: boolean };
}

export class Chart extends EventEmitter<ChartEventMap> {
  private container: HTMLElement;
  private options: ChartOptions;
  private layerManager: LayerManager;
  private tooltip: Tooltip;
  private legend: Legend;
  private barSeries: BarSeries;
  private defaultLineSeries: LineSeries;

  private slotData: DataItem[] = [];
  private allSeries: NormalizedMixedSeries[] = [];
  private activeSeries: NormalizedMixedSeries[] = [];

  private xScale: BandScale;
  private yScale: LinearScale;
  private rightYScale: LinearScale;

  private width: number = 0;
  private height: number = 0;
  private padding: Padding;

  private resizeObserver: ResizeObserver | null = null;
  private animator: Animator = new Animator();
  private hasRenderedOnce: boolean = false;

  private hoveredIndex: number | null = null;
  private hoveredSeriesKey: string | null = null;
  private hoveredLegendKey: string | null = null;
  private selectedIndex: number | null = null;
  private selectedSeriesKey: string | null = null;

  // 드래그 팬(Pan) 상태
  private isDragging: boolean = false;
  private dragMoved: boolean = false;
  private dragStartClientX: number = 0;
  private dragStartClientY: number = 0;
  private dragStartX: number = 0;
  private dragStartView: [number, number] = [0, 0];
  private boundMouseUp: () => void;

  constructor(container: string | HTMLElement, options: ChartOptions) {
    super();

    if (typeof window === 'undefined' || typeof document === 'undefined') {
      throw new Error('[nanocharts] Chart can only be initialized in a browser environment.');
    }

    const el =
      typeof container === 'string' ? document.querySelector<HTMLElement>(container) : container;
    if (!el) {
      throw new Error(`Invalid container element or selector: ${container}`);
    }
    this.container = el;
    this.options = { ...options };

    this.padding = {
      top: 30,
      right: 24,
      bottom: 40,
      left: 50,
      ...options.padding,
    };

    const initSel = normalizeSelectionOptions(options.selection);
    this.selectedIndex = initSel.selectedIndex;
    this.selectedSeriesKey = initSel.selectedSeriesKey;

    this.layerManager = new LayerManager(this.container);
    this.tooltip = new Tooltip(this.container, options.tooltip);

    this.barSeries = new BarSeries(
      { ...options.bar, orientation: 'vertical' },
      this.resolveTypeLabelOptions('bar')
    );
    this.defaultLineSeries = new LineSeries(
      options.line,
      { visible: false, ...options.area },
      options.points,
      this.resolveTypeLabelOptions('line'),
      options.crosshair,
      600
    );

    const legendOpts = this.resolveLegendOptions(options.legend);
    this.legend = new Legend(
      this.container,
      legendOpts,
      {
        onToggle: (item, active) => {
          this.hoveredIndex = null;
          this.hoveredSeriesKey = null;
          this.tooltip.hide();
          this.initScales();
          this.syncScaleRanges();
          this.emit('legendToggle', { item, active });
          this.render(true);
        },
        onHover: (legendItem) => {
          this.hoveredLegendKey = legendItem?.key ?? null;
          this.render(false);
        },
      },
      true
    );

    this.xScale = new BandScale();
    this.yScale = new LinearScale();
    this.rightYScale = new LinearScale();

    this.boundMouseUp = () => {
      this.isDragging = false;
    };

    this.normalizeDatasets();
    this.syncLegend();
    this.initScales();
    this.setupInteractions();

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const rawW = Math.round(entry.contentRect.width);
          const rawH = Math.round(entry.contentRect.height);
          if (rawW > 0) {
            const { height } = resolveContainerDimensions(
              this.container,
              this.options.responsive,
              1.6
            );
            const effectiveH = rawH > 10 ? rawH : height;
            if (rawW !== this.width || effectiveH !== this.height) {
              this.resize(rawW, effectiveH);
            }
          }
        }
      });
      this.resizeObserver.observe(this.container);
    }

    const initialDims = resolveContainerDimensions(this.container, this.options.responsive, 1.6);
    if (initialDims.width > 0 && initialDims.height > 0) {
      this.resize(initialDims.width, initialDims.height);
    }
  }

  private resolveLabelFont(overrideFont?: ChartFontOptions): string | undefined {
    const merged: ChartFontOptions | undefined =
      this.options.font || overrideFont
        ? { ...this.options.font, ...overrideFont }
        : undefined;
    if (!merged) return undefined;
    return buildCssFontString(merged, merged.size ?? 11, merged.weight ?? 600);
  }

  private normalizeLabelOption(opt?: boolean | DataLabelOptions): DataLabelOptions | undefined {
    if (opt === undefined) return undefined;
    if (typeof opt === 'boolean') return { visible: opt };
    return opt;
  }

  /**
   * 차트 전역 `font`/`labels` → 타입별 `barFont`/`barLabels` 또는 `lineFont`/`lineLabels` →
   * 개별 시리즈 `series.font`/`series.labels` 순으로 라벨·폰트 옵션을 계층 병합합니다.
   */
  private resolveTypeLabelOptions(
    kind: 'bar' | 'line',
    seriesLabels?: boolean | DataLabelOptions,
    seriesFont?: ChartFontOptions
  ): DataLabelOptions | undefined {
    const typeFont = kind === 'bar' ? this.options.barFont : this.options.lineFont;
    const typeLabelOpt = this.normalizeLabelOption(
      kind === 'bar' ? this.options.barLabels : this.options.lineLabels
    );
    const itemLabelOpt = this.normalizeLabelOption(seriesLabels);

    const effectiveFontOpt: ChartFontOptions | undefined =
      this.options.font || typeFont || seriesFont
        ? { ...this.options.font, ...typeFont, ...seriesFont }
        : undefined;
    const fallbackFont = effectiveFontOpt
      ? buildCssFontString(effectiveFontOpt, effectiveFontOpt.size ?? 11, effectiveFontOpt.weight ?? 600)
      : undefined;

    if (!this.options.labels && !typeLabelOpt && !itemLabelOpt && !fallbackFont) {
      return undefined;
    }

    // 개별/타입 폰트가 명시된 경우 하위 단계의 labels.font보다 우선하되, 명시적 itemLabelOpt.font가 있으면 최우선
    const merged: DataLabelOptions = {
      ...(fallbackFont ? { font: fallbackFont } : {}),
      ...this.options.labels,
      ...(typeFont ? { font: this.resolveLabelFont(typeFont) } : {}),
      ...typeLabelOpt,
      ...(seriesFont ? { font: this.resolveLabelFont({ ...typeFont, ...seriesFont }) } : {}),
      ...itemLabelOpt,
    };

    if (seriesLabels === false) {
      merged.visible = false;
    } else if (
      (typeLabelOpt && typeLabelOpt.visible === undefined && this.options.labels?.visible === undefined) ||
      (itemLabelOpt && itemLabelOpt.visible === undefined && merged.visible === undefined)
    ) {
      // barLabels / lineLabels / series.labels 객체를 명시적으로 전달했는데 visible이 미지정이면 기본 활성화
      merged.visible = true;
    }

    return merged;
  }

  private resolveAxisFont(): string | undefined {
    if (!this.options.font) return undefined;
    return buildCssFontString(
      this.options.font,
      this.options.font.size ?? 11,
      this.options.font.weight ?? 500
    );
  }

  private resolveLegendOptions(legendOpt?: ChartOptions['legend']) {
    const fontFields = this.options.font
      ? {
          fontFamily: this.options.font.family,
          fontSize: this.options.font.size ? this.options.font.size + 1 : undefined,
          fontWeight: this.options.font.weight,
        }
      : {};
    if (typeof legendOpt === 'boolean') {
      return { visible: legendOpt, ...fontFields };
    }
    return {
      ...fontFields,
      ...legendOpt,
    };
  }

  private resolveSwatchColor(colorOpt: ChartOptions['series'][number]['color'], fallbackIdx: number): string {
    const fallback = DEFAULT_PALETTE[fallbackIdx % DEFAULT_PALETTE.length];
    if (!colorOpt) return resolveColor(fallback);
    if (typeof colorOpt === 'string') return resolveColor(colorOpt);
    if (typeof colorOpt === 'object' && 'from' in colorOpt) return resolveColor(colorOpt.from);
    return resolveColor(fallback);
  }

  private normalizeDatasets(): void {
    const rawSeries = this.options.series || [];
    const maxLen = Math.max(
      this.options.xLabels?.length || 0,
      ...rawSeries.map((s) => (Array.isArray(s.data) ? s.data.length : 0)),
      0
    );

    const slotLabels: string[] = [];
    for (let i = 0; i < maxLen; i++) {
      let lbl = this.options.xLabels?.[i];
      if (!lbl) {
        for (const s of rawSeries) {
          const raw = s.data?.[i];
          if (raw && typeof raw === 'object' && raw.label) {
            lbl = raw.label;
            break;
          }
        }
      }
      slotLabels.push(lbl || `${i + 1}`);
    }

    this.slotData = slotLabels.map((label, i) => ({ id: i, label, value: 0 }));

    this.allSeries = rawSeries.map((s, idx) => {
      const type: ChartSeriesType = s.type || 'bar';
      const yAxisIndex: 0 | 1 = s.yAxisIndex === 1 ? 1 : 0;
      const key = String(s.id ?? s.name ?? `series-${idx}`);
      const swatchColor = this.resolveSwatchColor(s.color, idx);

      const items: DataItem[] = [];
      for (let i = 0; i < maxLen; i++) {
        const raw = s.data?.[i];
        if (typeof raw === 'number') {
          items.push({ id: i, label: slotLabels[i], value: raw });
        } else if (raw && typeof raw === 'object') {
          items.push({ ...raw, label: raw.label || slotLabels[i] });
        } else {
          items.push({ id: i, label: slotLabels[i], value: NaN });
        }
      }

      if (type === 'bar') {
        const barSeriesLabelOpts =
          s.labels !== undefined || s.font !== undefined
            ? this.resolveTypeLabelOptions('bar', s.labels, s.font)
            : undefined;
        const barSeriesItem: NormalizedBarSeries = {
          key,
          name: s.name || `Series ${idx + 1}`,
          items,
          color: s.color ?? swatchColor,
          border: s.border,
          labels: barSeriesLabelOpts,
          swatchColor,
        };
        return {
          key,
          name: barSeriesItem.name,
          type,
          yAxisIndex,
          items,
          swatchColor,
          barSeries: barSeriesItem,
        };
      }

      const lineColor: ColorStyle =
        typeof s.color === 'string' || (typeof s.color === 'object' && s.color !== null)
          ? (s.color as ColorStyle)
          : swatchColor;

      const lineOpts: LineStyleOptions = {
        ...this.options.line,
        color: lineColor,
        ...(s.width !== undefined ? { width: s.width } : {}),
        ...(s.curve !== undefined ? { curve: s.curve } : {}),
        ...(s.dash !== undefined ? { dash: s.dash } : {}),
      };

      let areaOpts: AreaStyleOptions;
      if (typeof s.area === 'boolean') {
        areaOpts = { ...this.options.area, visible: s.area };
      } else if (s.area && typeof s.area === 'object') {
        areaOpts = { ...this.options.area, visible: true, ...s.area };
      } else {
        areaOpts = {
          ...this.options.area,
          visible: type === 'area',
        };
      }

      const ptOpts: LinePointStyleOptions = {
        ...this.options.points,
        ...s.points,
      };

      const seriesLineLabelOpts = this.resolveTypeLabelOptions('line', s.labels, s.font);

      const lineRenderer = new LineSeries(
        lineOpts,
        areaOpts,
        ptOpts,
        seriesLineLabelOpts,
        this.options.crosshair,
        600
      );

      return {
        key,
        name: s.name || `Series ${idx + 1}`,
        type,
        yAxisIndex,
        items,
        swatchColor,
        lineRenderer,
      };
    });
  }

  private syncLegend(): void {
    const items: LegendItem[] = this.allSeries.map((s) => ({
      key: s.key,
      label: s.name,
      color: s.swatchColor,
    }));
    this.legend.setItems(items);
  }

  private hasRightYAxis(): boolean {
    if (this.options.rightYAxis?.visible === false) return false;
    if (this.options.rightYAxis?.visible === true) return true;
    return this.activeSeries.some((s) => s.yAxisIndex === 1);
  }

  private computeAxisMinMax(axisIndex: 0 | 1): { min: number; max: number; hasData: boolean } {
    const targetSeries = this.activeSeries.filter((s) => s.yAxisIndex === axisIndex);
    if (targetSeries.length === 0) {
      return { min: 0, max: 100, hasData: false };
    }

    let minVal = Infinity;
    let maxVal = -Infinity;
    const barMode = this.barSeries.getMode();
    const barTargets = targetSeries.filter((s) => s.type === 'bar');
    const lineTargets = targetSeries.filter((s) => s.type !== 'bar');

    if (barTargets.length > 0 && barMode !== 'grouped') {
      if (barMode === 'percent') {
        minVal = 0;
        maxVal = 100;
        for (let i = 0; i < this.slotData.length; i++) {
          for (const s of barTargets) {
            const v = s.items[i]?.value;
            if (typeof v === 'number' && Number.isFinite(v) && v < 0) {
              minVal = -100;
            }
          }
        }
      } else {
        for (let i = 0; i < this.slotData.length; i++) {
          let posSum = 0;
          let negSum = 0;
          for (const s of barTargets) {
            const v = s.items[i]?.value;
            if (typeof v === 'number' && Number.isFinite(v)) {
              if (v >= 0) posSum += v;
              else negSum += v;
            }
          }
          if (posSum > maxVal) maxVal = posSum;
          if (negSum < minVal) minVal = negSum;
        }
      }
    } else {
      for (const s of barTargets) {
        for (const item of s.items) {
          if (typeof item.value === 'number' && Number.isFinite(item.value)) {
            if (item.value < minVal) minVal = item.value;
            if (item.value > maxVal) maxVal = item.value;
          }
        }
      }
    }

    for (const s of lineTargets) {
      for (const item of s.items) {
        if (typeof item.value === 'number' && Number.isFinite(item.value)) {
          if (item.value < minVal) minVal = item.value;
          if (item.value > maxVal) maxVal = item.value;
        }
      }
    }

    if (axisIndex === 0) {
      const annBounds = collectAnnotationYBounds(this.options.annotations);
      if (annBounds) {
        if (annBounds.min < minVal) minVal = annBounds.min;
        if (annBounds.max > maxVal) maxVal = annBounds.max;
      }
    }

    if (!Number.isFinite(minVal) || !Number.isFinite(maxVal)) {
      return { min: 0, max: 100, hasData: false };
    }
    if (minVal === 0 && maxVal === 0) {
      maxVal = 100;
    }
    return { min: minVal, max: maxVal, hasData: true };
  }

  private initScales(): void {
    this.activeSeries = this.allSeries.filter((s) => this.legend.isKeyActive(s.key));
    const slotCount = this.slotData.length;
    this.xScale.setDomainCount(slotCount);

    const leftBounds = this.computeAxisMinMax(0);
    applyYAxisDomain(this.yScale, leftBounds.min, leftBounds.max, this.options.yAxis);

    const leftTickCount = normalizeAxisTickCount(this.options.yAxis?.tickCount, 5);
    const rightAxisOpt: AxisOptions | undefined = this.options.rightYAxis
      ? { tickCount: leftTickCount, ...this.options.rightYAxis }
      : { tickCount: leftTickCount };
    const rightBounds = this.computeAxisMinMax(1);
    applyYAxisDomain(this.rightYScale, rightBounds.min, rightBounds.max, rightAxisOpt);
  }

  public getEffectivePadding(targetW?: number, targetH?: number): Padding {
    const w = targetW || this.width || 640;
    const h = targetH || this.height || 400;
    const base = computeResponsivePadding({
      basePadding: this.padding,
      userPadding: this.options.padding,
      width: w,
      height: h,
      yScale: this.yScale,
      yAxis: this.options.yAxis,
      legend: this.options.legend,
      responsive: this.options.responsive,
    });
    const reserved = this.legend.getReservedPadding();
    const hasLeftTitle = Boolean(normalizeAxisTitle(this.options.yAxis?.title));
    const hasRightAxis = this.hasRightYAxis();
    const hasRightTitle = Boolean(hasRightAxis && normalizeAxisTitle(this.options.rightYAxis?.title));
    const hasXTitle = Boolean(normalizeAxisTitle(this.options.xAxis?.title));

    let extraRight = 0;
    if (hasRightAxis && this.options.padding?.right === undefined) {
      const tickCount = normalizeAxisTickCount(
        this.options.rightYAxis?.tickCount ?? this.options.yAxis?.tickCount,
        5
      );
      const ticks = this.rightYScale.ticks(tickCount);
      let maxLen = 0;
      for (const t of ticks) {
        const str = this.options.rightYAxis?.formatter
          ? this.options.rightYAxis.formatter(t)
          : t.toLocaleString();
        if (str.length > maxLen) maxLen = str.length;
      }
      const labelOffset = this.options.rightYAxis?.labelOffset ?? 8;
      const estimatedRight = Math.ceil(maxLen * 6.6 + labelOffset + 10);
      extraRight = Math.max(40, Math.min(Math.round(w * 0.24), estimatedRight)) - base.right;
      if (extraRight < 0) extraRight = 0;
    }

    const baseTop = Math.max(base.top, hasLeftTitle || hasRightTitle ? 26 : 0);
    const baseBottom = base.bottom + (hasXTitle && this.options.padding?.bottom === undefined ? 16 : 0);

    return {
      top: baseTop + (reserved.top ?? 0),
      right: base.right + extraRight + (reserved.right ?? 0),
      bottom: baseBottom + (reserved.bottom ?? 0),
      left: base.left + (reserved.left ?? 0),
    };
  }

  private syncScaleRanges(targetW?: number, targetH?: number): void {
    const w = targetW || this.width;
    const h = targetH || this.height;
    if (w <= 0 || h <= 0) return;

    const eff = this.getEffectivePadding(w, h);
    const plotRight = Math.max(eff.left + 20, w - eff.right);
    const plotBottom = Math.max(eff.top + 20, h - eff.bottom);

    this.xScale.range([eff.left, plotRight]);
    this.yScale.range([plotBottom, eff.top]);
    this.rightYScale.range([plotBottom, eff.top]);
  }

  public resize(width: number, height: number): void {
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
      return;
    }
    this.width = width;
    this.height = height;
    this.layerManager.resize(width, height);
    this.syncScaleRanges();

    const resp = normalizeResponsiveOptions(this.options.responsive, 1.6);
    const isCompact = resp.enabled && width < resp.compactBreakpoint;
    if (resp.onResize) {
      resp.onResize(width, height, isCompact);
    }
    this.emit('resize', { width, height, isCompact });

    const shouldAnimate = !this.hasRenderedOnce;
    this.hasRenderedOnce = true;
    this.render(shouldAnimate);
  }

  private renderBackgroundLayer(eff: Padding): void {
    const bgCtx = this.layerManager.getContext('background');
    this.layerManager.clear('background');

    const axisFont = this.resolveAxisFont();
    const yAxisOpts = axisFont ? { font: axisFont, ...this.options.yAxis } : this.options.yAxis;
    const xAxisOpts = axisFont ? { font: axisFont, ...this.options.xAxis } : this.options.xAxis;
    const rightYAxisOpts = axisFont
      ? {
          tickCount: normalizeAxisTickCount(this.options.yAxis?.tickCount, 5),
          font: axisFont,
          ...this.options.rightYAxis,
        }
      : {
          tickCount: normalizeAxisTickCount(this.options.yAxis?.tickCount, 5),
          ...this.options.rightYAxis,
        };

    Grid.render(
      bgCtx,
      this.options.grid,
      this.yScale,
      this.width,
      eff,
      this.xScale,
      this.height,
      this.options.yAxis?.tickCount
    );
    Annotations.render(
      bgCtx,
      this.options.annotations,
      'behind',
      this.yScale,
      this.xScale,
      this.slotData,
      this.width,
      this.height,
      eff,
      this.resolveLabelFont()
    );
    Axis.renderYAxis(bgCtx, yAxisOpts, this.yScale, eff);
    if (this.hasRightYAxis()) {
      Axis.renderRightYAxis(bgCtx, rightYAxisOpts, this.rightYScale, this.width, eff);
    }
    Axis.renderXAxis(bgCtx, xAxisOpts, this.xScale, this.slotData, this.height, eff);
  }

  private renderSeriesFrame(eff: Padding, progress: number): void {
    const seriesCtx = this.layerManager.getContext('series');
    this.layerManager.clear('series');

    const selOpts = normalizeSelectionOptions(this.options.selection);
    const barSelection: SeriesSelectionSnapshot | null =
      this.selectedIndex !== null
        ? {
            index: this.selectedIndex,
            seriesKey: this.selectedSeriesKey,
            dimOpacity: selOpts.dimOpacity,
          }
        : null;

    // 1. Bar 시리즈 먼저 렌더링 (좌측 축 / 우측 축 분리 지원)
    const leftBars = this.activeSeries
      .filter((s) => s.type === 'bar' && s.yAxisIndex === 0 && s.barSeries)
      .map((s) => s.barSeries as NormalizedBarSeries);
    const rightBars = this.activeSeries
      .filter((s) => s.type === 'bar' && s.yAxisIndex === 1 && s.barSeries)
      .map((s) => s.barSeries as NormalizedBarSeries);

    const renderBarGroup = (bars: NormalizedBarSeries[], scale: LinearScale) => {
      if (bars.length === 0) return;
      if (this.hoveredLegendKey !== null) {
        const matched = bars.filter((b) => b.key === this.hoveredLegendKey);
        const others = bars.filter((b) => b.key !== this.hoveredLegendKey);
        if (others.length > 0 && matched.length > 0) {
          seriesCtx.save();
          seriesCtx.globalAlpha = 0.22;
          this.barSeries.renderMulti(seriesCtx, bars, this.xScale, scale, progress, barSelection);
          seriesCtx.restore();
          // 강조 시리즈는 선명하게 덧그리기
          const [start, end] = this.xScale.getViewport();
          for (let i = start; i <= end; i++) {
            const geoms = this.barSeries.getMultiBarGeometriesAtSlot(i, bars, this.xScale, scale, progress);
            for (const g of geoms) {
              if (g.seriesKey === this.hoveredLegendKey) {
                this.barSeries.renderHighlight(seriesCtx, g);
              }
            }
          }
          return;
        }
      }
      this.barSeries.renderMulti(seriesCtx, bars, this.xScale, scale, progress, barSelection);
    };

    renderBarGroup(leftBars, this.yScale);
    renderBarGroup(rightBars, this.rightYScale);

    // 2. Area 시리즈 → Line 시리즈 순서대로 위에 렌더링
    const areaAndLineSeries = [
      ...this.activeSeries.filter((s) => s.type === 'area'),
      ...this.activeSeries.filter((s) => s.type === 'line'),
    ];

    for (const s of areaAndLineSeries) {
      if (!s.lineRenderer) continue;
      const targetScale = s.yAxisIndex === 1 ? this.rightYScale : this.yScale;
      let alpha = 1;
      if (this.hoveredLegendKey !== null && s.key !== this.hoveredLegendKey) {
        alpha = Math.min(alpha, 0.22);
      }
      if (
        this.selectedIndex !== null &&
        this.selectedSeriesKey !== null &&
        s.key !== this.selectedSeriesKey
      ) {
        alpha = Math.min(alpha, selOpts.dimOpacity);
      }
      s.lineRenderer.render(
        seriesCtx,
        s.items,
        this.xScale,
        targetScale,
        eff,
        this.width,
        this.height,
        progress,
        undefined,
        undefined,
        alpha
      );
    }

    // 3. 전경 어노테이션
    Annotations.render(
      seriesCtx,
      this.options.annotations,
      'front',
      this.yScale,
      this.xScale,
      this.slotData,
      this.width,
      this.height,
      eff,
      this.resolveLabelFont()
    );
  }

  public render(animate: boolean = false): void {
    if (this.width <= 0 || this.height <= 0) return;

    this.activeSeries = this.allSeries.filter((s) => this.legend.isKeyActive(s.key));
    this.syncScaleRanges();
    const eff = this.getEffectivePadding();

    if (
      (this.slotData.length === 0 || this.activeSeries.length === 0) &&
      normalizeEmptyStateOptions(this.options.emptyState).enabled
    ) {
      this.animator.cancel();
      this.layerManager.clear('background');
      this.layerManager.clear('series');
      this.layerManager.clear('interaction');
      this.tooltip.hide();
      const emptyFont = this.options.font
        ? buildCssFontString(this.options.font, (this.options.font.size ?? 11) + 2, 600)
        : undefined;
      const emptySubFont = this.options.font
        ? buildCssFontString(this.options.font, this.options.font.size ?? 11, 400)
        : undefined;
      EmptyState.render(
        this.layerManager.getContext('series'),
        this.options.emptyState,
        this.width,
        this.height,
        eff,
        'cartesian',
        emptyFont,
        emptySubFont
      );
      return;
    }

    this.renderBackgroundLayer(eff);

    if (animate && this.options.animation !== false) {
      this.layerManager.clear('interaction');
      this.animator.start(this.options.animation, (progress) => {
        this.renderSeriesFrame(eff, progress);
        if (progress >= 1) {
          this.renderInteractionLayer();
        }
      });
    } else {
      this.animator.cancel();
      this.renderSeriesFrame(eff, 1);
      this.renderInteractionLayer();
    }
  }

  private renderInteractionLayer(): void {
    this.layerManager.clear('interaction');
    if (this.hoveredIndex === null || this.hoveredIndex < 0 || this.hoveredIndex >= this.slotData.length) {
      return;
    }

    const ctx = this.layerManager.getContext('interaction');
    const eff = this.getEffectivePadding();
    const idx = this.hoveredIndex;

    // 1. Bar 하이라이트
    const leftBars = this.activeSeries
      .filter((s) => s.type === 'bar' && s.yAxisIndex === 0 && s.barSeries)
      .map((s) => s.barSeries as NormalizedBarSeries);
    const rightBars = this.activeSeries
      .filter((s) => s.type === 'bar' && s.yAxisIndex === 1 && s.barSeries)
      .map((s) => s.barSeries as NormalizedBarSeries);

    for (const [bars, scale] of [
      [leftBars, this.yScale] as const,
      [rightBars, this.rightYScale] as const,
    ]) {
      if (bars.length === 0) continue;
      const geoms = this.barSeries.getMultiBarGeometriesAtSlot(idx, bars, this.xScale, scale, 1);
      for (const g of geoms) {
        if (this.hoveredSeriesKey === null || g.seriesKey === this.hoveredSeriesKey) {
          this.barSeries.renderHighlight(ctx, g);
        }
      }
    }

    // 2. 크로스헤어 + Line/Area 포인트 강조
    const lineSeriesList = this.activeSeries.filter((s) => s.type !== 'bar' && s.lineRenderer);
    let primaryPt: LinePointGeometry | null = null;
    for (const s of lineSeriesList) {
      const item = s.items[idx];
      if (!item || !Number.isFinite(item.value)) continue;
      const scale = s.yAxisIndex === 1 ? this.rightYScale : this.yScale;
      const pt = s.lineRenderer!.getPointGeometry(item, idx, this.xScale, scale);
      if (!primaryPt || s.key === this.hoveredSeriesKey) {
        primaryPt = pt;
      }
    }

    if (primaryPt) {
      this.defaultLineSeries.renderCrosshair(ctx, primaryPt.x, primaryPt.y, eff, this.width, this.height);
    }

    for (const s of lineSeriesList) {
      const item = s.items[idx];
      if (!item || !Number.isFinite(item.value)) continue;
      const scale = s.yAxisIndex === 1 ? this.rightYScale : this.yScale;
      const pt = s.lineRenderer!.getPointGeometry(item, idx, this.xScale, scale);
      s.lineRenderer!.renderMarkerHighlight(ctx, pt);
    }
  }

  public replayAnimation(): void {
    this.render(true);
  }

  public resetZoom(): void {
    if (this.slotData.length === 0) return;
    this.xScale.setViewport(0, this.slotData.length - 1);
    this.render(false);
  }

  private setupInteractions(): void {
    const interactionCanvas = this.layerManager.getCanvas('interaction');

    interactionCanvas.addEventListener('mousemove', (e) => {
      const rect = interactionCanvas.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;

      if (this.isDragging) {
        if (
          Math.abs(e.clientX - this.dragStartClientX) > 4 ||
          Math.abs(e.clientY - this.dragStartClientY) > 4
        ) {
          this.dragMoved = true;
        }
        this.handlePan(mouseX);
        return;
      }

      this.handleHover(mouseX, mouseY);
    });

    interactionCanvas.addEventListener('mousedown', (e) => {
      if (this.options.pan?.enabled === false) return;
      if (e.button !== 0) return;
      const rect = interactionCanvas.getBoundingClientRect();
      this.isDragging = true;
      this.dragMoved = false;
      this.dragStartClientX = e.clientX;
      this.dragStartClientY = e.clientY;
      this.dragStartX = e.clientX - rect.left;
      this.dragStartView = this.xScale.getViewport();
    });

    window.addEventListener('mouseup', this.boundMouseUp);

    interactionCanvas.addEventListener('click', (e) => {
      if (this.dragMoved) {
        this.dragMoved = false;
        return;
      }
      const rect = interactionCanvas.getBoundingClientRect();
      this.handleClick(e.clientX - rect.left, e.clientY - rect.top);
    });

    interactionCanvas.addEventListener('mouseleave', (e) => {
      if (this.tooltip.isInteractive() && this.tooltip.contains(e.relatedTarget)) {
        return;
      }
      if (this.hoveredIndex !== null || this.hoveredSeriesKey !== null) {
        this.hoveredIndex = null;
        this.hoveredSeriesKey = null;
        this.renderInteractionLayer();
        this.emit('hover', null);
      }
      this.legend.setHoveredKey(null);
      this.tooltip.hide();
    });

    interactionCanvas.addEventListener(
      'wheel',
      (e) => {
        if (this.options.zoom?.enabled === false) return;
        e.preventDefault();
        const rect = interactionCanvas.getBoundingClientRect();
        this.handleZoom(e.deltaY, e.clientX - rect.left);
      },
      { passive: false }
    );

    const onTouch = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const touch = e.touches[0];
      const rect = interactionCanvas.getBoundingClientRect();
      this.handleHover(touch.clientX - rect.left, touch.clientY - rect.top);
    };
    interactionCanvas.addEventListener('touchstart', onTouch, { passive: true });
    interactionCanvas.addEventListener('touchmove', onTouch, { passive: true });
  }

  private findClosestSeriesAtSlot(
    slotIndex: number,
    mouseX: number,
    mouseY: number
  ): {
    series: NormalizedMixedSeries;
    item: DataItem;
    geometry?: BarGeometry;
    point?: LinePointGeometry;
    anchorX: number;
    anchorY: number;
  } | null {
    if (this.activeSeries.length === 0 || slotIndex < 0 || slotIndex >= this.slotData.length) {
      return null;
    }

    let bestDist = Infinity;
    let bestMatch: {
      series: NormalizedMixedSeries;
      item: DataItem;
      geometry?: BarGeometry;
      point?: LinePointGeometry;
      anchorX: number;
      anchorY: number;
    } | null = null;

    // 1. 라인/영역 포인트 우선 근접 검사
    for (const s of this.activeSeries) {
      if (s.type === 'bar' || !s.lineRenderer) continue;
      const item = s.items[slotIndex];
      if (!item || !Number.isFinite(item.value)) continue;
      const scale = s.yAxisIndex === 1 ? this.rightYScale : this.yScale;
      const pt = s.lineRenderer.getPointGeometry(item, slotIndex, this.xScale, scale);
      const d = Math.abs(mouseY - pt.y);
      if (d < bestDist) {
        bestDist = d;
        bestMatch = {
          series: s,
          item,
          point: pt,
          anchorX: pt.x,
          anchorY: pt.y,
        };
      }
    }

    // 2. 바 영역 직접 적중 검사
    const leftBars = this.activeSeries
      .filter((s) => s.type === 'bar' && s.yAxisIndex === 0 && s.barSeries)
      .map((s) => s.barSeries as NormalizedBarSeries);
    const rightBars = this.activeSeries
      .filter((s) => s.type === 'bar' && s.yAxisIndex === 1 && s.barSeries)
      .map((s) => s.barSeries as NormalizedBarSeries);

    for (const [bars, scale] of [
      [leftBars, this.yScale] as const,
      [rightBars, this.rightYScale] as const,
    ]) {
      if (bars.length === 0) continue;
      const geoms = this.barSeries.getMultiBarGeometriesAtSlot(slotIndex, bars, this.xScale, scale, 1);
      for (const g of geoms) {
        const hitPad = g.width < 12 ? (12 - g.width) / 2 : 0;
        const inBar =
          mouseX >= g.x - hitPad &&
          mouseX <= g.x + g.width + hitPad &&
          mouseY >= g.y &&
          mouseY <= g.y + g.height;
        const s = this.activeSeries.find((item) => item.key === g.seriesKey);
        if (!s) continue;
        if (inBar && bestDist > 14) {
          return {
            series: s,
            item: g.item,
            geometry: g,
            anchorX: g.x + g.width / 2,
            anchorY: g.y,
          };
        }
        const centerDist = Math.abs(mouseY - (g.y + g.height / 2));
        if (!bestMatch || centerDist < bestDist) {
          bestDist = centerDist;
          bestMatch = {
            series: s,
            item: g.item,
            geometry: g,
            anchorX: g.x + g.width / 2,
            anchorY: g.y,
          };
        }
      }
    }

    return bestMatch;
  }

  private showSlotTooltip(slotIndex: number, primarySeriesKey: string | null, anchorX: number, anchorY: number): void {
    const slotLabel = this.slotData[slotIndex]?.label ?? `${slotIndex + 1}`;
    const entries: TooltipEntry[] = this.activeSeries
      .map((s) => {
        const item = s.items[slotIndex];
        if (!item) return null;
        return {
          seriesKey: s.key,
          seriesName: s.name,
          color: s.swatchColor,
          value: item.value,
          item,
          highlighted: primarySeriesKey === s.key,
        };
      })
      .filter((e): e is NonNullable<typeof e> => e !== null);

    if (entries.length === 0) return;

    if (entries.length === 1 || this.options.tooltip?.shared === false) {
      const target =
        entries.find((e) => e.seriesKey === primarySeriesKey) || entries[0];
      this.tooltip.show(anchorX, anchorY, target.item, slotIndex);
    } else {
      this.tooltip.showMulti(anchorX, anchorY, slotLabel, entries, slotIndex);
    }
  }

  private handleHover(mouseX: number, mouseY: number): void {
    const eff = this.getEffectivePadding();
    const inPlot =
      mouseX >= eff.left &&
      mouseX <= this.width - eff.right &&
      mouseY >= eff.top &&
      mouseY <= this.height - eff.bottom;

    if (!inPlot || this.slotData.length === 0 || this.activeSeries.length === 0) {
      if (this.hoveredIndex !== null) {
        this.hoveredIndex = null;
        this.hoveredSeriesKey = null;
        this.renderInteractionLayer();
        this.legend.setHoveredKey(null);
        this.tooltip.hide();
        this.emit('hover', null);
      }
      return;
    }

    const slotIndex = this.xScale.invert(mouseX);
    if (slotIndex < 0 || slotIndex >= this.slotData.length) return;

    const match = this.findClosestSeriesAtSlot(slotIndex, mouseX, mouseY);
    if (!match) return;

    const changed =
      this.hoveredIndex !== slotIndex || this.hoveredSeriesKey !== match.series.key;
    if (changed) {
      this.hoveredIndex = slotIndex;
      this.hoveredSeriesKey = match.series.key;
      this.renderInteractionLayer();
      this.legend.setHoveredKey(match.series.key);
      this.emit('hover', {
        item: match.item,
        index: slotIndex,
        seriesKey: match.series.key,
        seriesType: match.series.type,
        geometry: match.geometry,
        point: match.point,
      });
    }

    this.showSlotTooltip(slotIndex, match.series.key, match.anchorX, match.anchorY);
  }

  private handleClick(mouseX: number, mouseY: number): void {
    const selOpts = normalizeSelectionOptions(this.options.selection);
    const eff = this.getEffectivePadding();
    const inPlot =
      mouseX >= eff.left &&
      mouseX <= this.width - eff.right &&
      mouseY >= eff.top &&
      mouseY <= this.height - eff.bottom;

    if (!inPlot || this.slotData.length === 0) {
      if (selOpts.enabled && this.selectedIndex !== null) {
        this.setSelected(null);
      }
      return;
    }

    const slotIndex = this.xScale.invert(mouseX);
    const match = this.findClosestSeriesAtSlot(slotIndex, mouseX, mouseY);
    if (!match) {
      if (selOpts.enabled && this.selectedIndex !== null) {
        this.setSelected(null);
      }
      return;
    }

    this.emit('click', {
      item: match.item,
      index: slotIndex,
      seriesKey: match.series.key,
      seriesType: match.series.type,
      geometry: match.geometry,
      point: match.point,
    });

    if (selOpts.enabled) {
      const isSame =
        this.selectedIndex === slotIndex && this.selectedSeriesKey === match.series.key;
      if (selOpts.toggle && isSame) {
        this.setSelected(null);
      } else {
        this.setSelected(slotIndex, match.series.key);
      }
    }
  }

  private handleZoom(deltaY: number, mouseX: number): void {
    const totalCount = this.slotData.length;
    if (totalCount === 0) return;

    const minPoints = Math.min(totalCount, Math.max(2, this.options.zoom?.minPoints ?? 5));
    const [start, end] = this.xScale.getViewport();
    const visible = end - start + 1;

    const zoomFactor = deltaY > 0 ? 1.18 : 0.85;
    const nextVisible = Math.max(minPoints, Math.min(totalCount, Math.round(visible * zoomFactor)));
    if (nextVisible === visible) return;

    const [r0, r1] = this.xScale.range();
    const ratio = Math.max(0, Math.min(1, (mouseX - r0) / Math.max(1, r1 - r0)));
    const pivot = start + ratio * visible;
    let nextStart = Math.round(pivot - ratio * nextVisible);
    let nextEnd = nextStart + nextVisible - 1;

    if (nextStart < 0) {
      nextStart = 0;
      nextEnd = nextVisible - 1;
    } else if (nextEnd >= totalCount) {
      nextEnd = totalCount - 1;
      nextStart = Math.max(0, nextEnd - nextVisible + 1);
    }

    this.xScale.setViewport(nextStart, nextEnd);
    this.hoveredIndex = null;
    this.tooltip.hide();
    this.render(false);
  }

  private handlePan(mouseX: number): void {
    const totalCount = this.slotData.length;
    const step = this.xScale.step();
    if (totalCount === 0 || step <= 0) return;

    const dx = mouseX - this.dragStartX;
    const shift = Math.round(-dx / step);
    const [origStart, origEnd] = this.dragStartView;
    const span = origEnd - origStart;

    let nextStart = origStart + shift;
    if (nextStart < 0) nextStart = 0;
    if (nextStart + span >= totalCount) nextStart = Math.max(0, totalCount - 1 - span);
    const nextEnd = Math.min(totalCount - 1, nextStart + span);

    const [curStart, curEnd] = this.xScale.getViewport();
    if (nextStart !== curStart || nextEnd !== curEnd) {
      this.xScale.setViewport(nextStart, nextEnd);
      this.tooltip.hide();
      this.render(false);
    }
  }

  public setSelected(index: number | null, seriesKey?: string | null): void {
    const selOpts = normalizeSelectionOptions(this.options.selection);
    if (index === null || !Number.isFinite(index) || index < 0 || index >= this.slotData.length) {
      const changed = this.selectedIndex !== null || this.selectedSeriesKey !== null;
      this.selectedIndex = null;
      this.selectedSeriesKey = null;
      if (changed) {
        this.render(false);
        this.emit('select', null);
        selOpts.onChange?.(null);
      }
      return;
    }

    const idx = Math.floor(index);
    const sKey = seriesKey ?? null;
    this.selectedIndex = idx;
    this.selectedSeriesKey = sKey;
    this.render(false);

    const targetSeries =
      this.activeSeries.find((s) => s.key === sKey) || this.activeSeries[0];
    const item = targetSeries?.items[idx] || this.slotData[idx];
    if (item) {
      this.emit('select', {
        item,
        index: idx,
        seriesKey: sKey,
        seriesType: targetSeries?.type,
      });
      selOpts.onChange?.({ index: idx, item, seriesKey: sKey });
    }
  }

  public getSelected(): ChartSelectionState | null {
    if (this.selectedIndex === null || this.selectedIndex < 0 || this.selectedIndex >= this.slotData.length) {
      return null;
    }
    const targetSeries =
      this.activeSeries.find((s) => s.key === this.selectedSeriesKey) || this.activeSeries[0];
    const item = targetSeries?.items[this.selectedIndex] || this.slotData[this.selectedIndex];
    if (!item) return null;
    return {
      index: this.selectedIndex,
      item,
      seriesKey: this.selectedSeriesKey,
    };
  }

  public highlight(index: number | null, options?: HighlightOptions): void {
    if (index === null || !Number.isFinite(index) || index < 0 || index >= this.slotData.length) {
      if (this.hoveredIndex !== null || this.hoveredSeriesKey !== null) {
        this.hoveredIndex = null;
        this.hoveredSeriesKey = null;
        this.renderInteractionLayer();
      }
      this.legend.setHoveredKey(null);
      this.tooltip.hide();
      return;
    }

    const idx = Math.floor(index);
    const sKey = options?.seriesKey ?? null;
    this.hoveredIndex = idx;
    this.hoveredSeriesKey = sKey;
    this.renderInteractionLayer();
    if (sKey) this.legend.setHoveredKey(sKey);

    if (options?.showTooltip) {
      const x = this.xScale.scale(idx) + this.xScale.bandwidth() / 2;
      const eff = this.getEffectivePadding();
      this.showSlotTooltip(idx, sKey, x, eff.top + 20);
    }
  }

  public clearHighlight(): void {
    this.highlight(null);
  }

  public update(options: Partial<ChartOptions>): void {
    const hasNewData = Boolean(options.series || options.xLabels);
    if (options.series !== undefined) this.options.series = options.series;
    if (options.xLabels !== undefined) this.options.xLabels = options.xLabels;
    if (options.padding) this.padding = { ...this.padding, ...options.padding };
    if (options.font !== undefined) this.options.font = { ...this.options.font, ...options.font };
    if (options.responsive !== undefined) this.options.responsive = options.responsive;
    if (options.bar !== undefined) this.options.bar = { ...this.options.bar, ...options.bar };
    if (options.line !== undefined) this.options.line = { ...this.options.line, ...options.line };
    if (options.area !== undefined) this.options.area = { ...this.options.area, ...options.area };
    if (options.points !== undefined) this.options.points = { ...this.options.points, ...options.points };
    if (options.labels !== undefined) this.options.labels = { ...this.options.labels, ...options.labels };
    if (options.barLabels !== undefined) this.options.barLabels = options.barLabels;
    if (options.lineLabels !== undefined) this.options.lineLabels = options.lineLabels;
    if (options.barFont !== undefined) this.options.barFont = { ...this.options.barFont, ...options.barFont };
    if (options.lineFont !== undefined) this.options.lineFont = { ...this.options.lineFont, ...options.lineFont };
    if (options.crosshair !== undefined) this.options.crosshair = { ...this.options.crosshair, ...options.crosshair };
    if (options.grid !== undefined) this.options.grid = { ...this.options.grid, ...options.grid };
    if (options.annotations !== undefined) this.options.annotations = options.annotations;
    if (options.xAxis !== undefined) this.options.xAxis = { ...this.options.xAxis, ...options.xAxis };
    if (options.yAxis !== undefined) this.options.yAxis = { ...this.options.yAxis, ...options.yAxis };
    if (options.rightYAxis !== undefined) {
      this.options.rightYAxis = { ...this.options.rightYAxis, ...options.rightYAxis };
    }
    if (options.animation !== undefined) this.options.animation = options.animation;
    if (options.emptyState !== undefined) this.options.emptyState = options.emptyState;
    if (options.zoom !== undefined) this.options.zoom = { ...this.options.zoom, ...options.zoom };
    if (options.pan !== undefined) this.options.pan = { ...this.options.pan, ...options.pan };

    this.barSeries = new BarSeries(
      { ...this.options.bar, orientation: 'vertical' },
      this.resolveTypeLabelOptions('bar')
    );
    this.defaultLineSeries = new LineSeries(
      this.options.line,
      { visible: false, ...this.options.area },
      this.options.points,
      this.resolveTypeLabelOptions('line'),
      this.options.crosshair,
      600
    );

    if (options.legend !== undefined || options.font !== undefined) {
      if (options.legend !== undefined) this.options.legend = options.legend;
      this.legend.updateOptions(this.resolveLegendOptions(this.options.legend), true);
    }
    if (options.tooltip !== undefined) {
      this.options.tooltip = { ...this.options.tooltip, ...options.tooltip };
      this.tooltip.updateOptions(this.options.tooltip);
    }
    if (options.selection !== undefined) {
      this.options.selection = options.selection;
      const nextSel = normalizeSelectionOptions(options.selection);
      if (typeof options.selection === 'object' && options.selection !== null) {
        if ('selectedIndex' in options.selection) this.selectedIndex = nextSel.selectedIndex;
        if ('selectedSeriesKey' in options.selection) this.selectedSeriesKey = nextSel.selectedSeriesKey;
      } else if (options.selection === false) {
        this.selectedIndex = null;
        this.selectedSeriesKey = null;
      }
    }

    this.normalizeDatasets();
    this.syncLegend();
    this.initScales();
    this.syncScaleRanges();
    this.render(hasNewData);
  }

  /**
   * 현재 통합 차트(Bar + Line + Area + 좌/우 듀얼 Y축)를 Figma 호환 순수 벡터 SVG 문자열로 추출합니다.
   */
  public toSVG(exportOptions?: SvgExportOptions): string {
    const svgW = exportOptions?.width || this.width || 640;
    const svgH = exportOptions?.height || this.height || 400;

    this.activeSeries = this.allSeries.filter((s) => this.legend.isKeyActive(s.key));
    const eff = this.getEffectivePadding(svgW, svgH);
    const defs: string[] = [];
    const body: string[] = [];

    if (
      (this.slotData.length === 0 || this.activeSeries.length === 0) &&
      normalizeEmptyStateOptions(this.options.emptyState).enabled
    ) {
      const emptyFont = this.options.font
        ? buildCssFontString(this.options.font, (this.options.font.size ?? 11) + 2, 600)
        : undefined;
      const emptySubFont = this.options.font
        ? buildCssFontString(this.options.font, this.options.font.size ?? 11, 400)
        : undefined;
      const emptySvg = buildSvgEmptyStateGroup(
        this.options.emptyState,
        svgW,
        svgH,
        eff,
        'cartesian',
        emptyFont,
        emptySubFont
      );
      if (emptySvg) body.push(emptySvg);
    } else {
      const plotRight = Math.max(eff.left + 20, svgW - eff.right);
      const plotBottom = Math.max(eff.top + 20, svgH - eff.bottom);
      this.xScale.range([eff.left, plotRight]);
      this.yScale.range([plotBottom, eff.top]);
      this.rightYScale.range([plotBottom, eff.top]);

      if (exportOptions?.includeGrid !== false) {
        const gridSvg = buildSvgGridGroup(
          this.options.grid,
          this.yScale,
          svgW,
          eff,
          this.xScale,
          svgH,
          this.options.yAxis?.tickCount
        );
        if (gridSvg) body.push(gridSvg);
      }

      if (exportOptions?.includeAnnotations !== false) {
        const backAnn = buildSvgAnnotationsGroup(
          this.options.annotations,
          'behind',
          this.yScale,
          this.xScale,
          this.slotData,
          svgW,
          svgH,
          eff,
          this.resolveLabelFont()
        );
        if (backAnn) body.push(backAnn);
      }

      const axisFont = this.resolveAxisFont();
      const yAxisOpts = axisFont ? { font: axisFont, ...this.options.yAxis } : this.options.yAxis;
      const xAxisOpts = axisFont ? { font: axisFont, ...this.options.xAxis } : this.options.xAxis;
      const axesSvg = buildSvgAxesGroups(
        xAxisOpts,
        yAxisOpts,
        this.xScale,
        this.yScale,
        this.slotData,
        svgH,
        eff
      );
      if (axesSvg) body.push(axesSvg);

      if (this.hasRightYAxis()) {
        const rightYAxisOpts = axisFont
          ? {
              tickCount: normalizeAxisTickCount(this.options.yAxis?.tickCount, 5),
              font: axisFont,
              ...this.options.rightYAxis,
            }
          : {
              tickCount: normalizeAxisTickCount(this.options.yAxis?.tickCount, 5),
              ...this.options.rightYAxis,
            };
        const rightAxisSvg = buildSvgRightYAxisGroup(
          rightYAxisOpts,
          this.rightYScale,
          svgW,
          eff
        );
        if (rightAxisSvg) body.push(rightAxisSvg);
      }

      const selOpts = normalizeSelectionOptions(this.options.selection);
      const barSelection: SeriesSelectionSnapshot | null =
        this.selectedIndex !== null
          ? {
              index: this.selectedIndex,
              seriesKey: this.selectedSeriesKey,
              dimOpacity: selOpts.dimOpacity,
            }
          : null;

      // Bar SVG
      const leftBars = this.activeSeries
        .filter((s) => s.type === 'bar' && s.yAxisIndex === 0 && s.barSeries)
        .map((s) => s.barSeries as NormalizedBarSeries);
      const rightBars = this.activeSeries
        .filter((s) => s.type === 'bar' && s.yAxisIndex === 1 && s.barSeries)
        .map((s) => s.barSeries as NormalizedBarSeries);

      if (leftBars.length > 0) {
        const leftBarSvg = this.barSeries.toSvgElements(
          this.slotData,
          leftBars,
          true,
          this.xScale,
          this.yScale,
          defs,
          barSelection
        );
        if (leftBarSvg) body.push(leftBarSvg);
      }
      if (rightBars.length > 0) {
        const rightBarSvg = this.barSeries.toSvgElements(
          this.slotData,
          rightBars,
          true,
          this.xScale,
          this.rightYScale,
          defs,
          barSelection
        );
        if (rightBarSvg) body.push(rightBarSvg);
      }

      // Area & Line SVG
      const areaAndLine = [
        ...this.activeSeries.filter((s) => s.type === 'area'),
        ...this.activeSeries.filter((s) => s.type === 'line'),
      ];
      areaAndLine.forEach((s, idx) => {
        if (!s.lineRenderer) return;
        const scale = s.yAxisIndex === 1 ? this.rightYScale : this.yScale;
        const isDimmed =
          this.selectedIndex !== null &&
          this.selectedSeriesKey !== null &&
          s.key !== this.selectedSeriesKey;
        const lineSvg = s.lineRenderer.toSvgElements({
          seriesName: s.name,
          seriesIdSuffix: `mixed-${idx}`,
          data: s.items,
          xScale: this.xScale,
          yScale: scale,
          padding: eff,
          width: svgW,
          height: svgH,
          defs,
          seriesAlpha: isDimmed ? selOpts.dimOpacity : 1,
          selectedIndex:
            this.selectedIndex !== null &&
            (this.selectedSeriesKey === null || this.selectedSeriesKey === s.key)
              ? this.selectedIndex
              : null,
        });
        if (lineSvg) body.push(lineSvg);
      });

      if (exportOptions?.includeAnnotations !== false) {
        const frontAnn = buildSvgAnnotationsGroup(
          this.options.annotations,
          'front',
          this.yScale,
          this.xScale,
          this.slotData,
          svgW,
          svgH,
          eff,
          this.resolveLabelFont()
        );
        if (frontAnn) body.push(frontAnn);
      }

      // 원래 캔버스 스케일 범위 복원
      this.syncScaleRanges();
    }

    if (exportOptions?.includeLegend !== false && this.legend.isVisible()) {
      const legendSvg = buildSvgLegendGroup(
        this.legend.getItems(),
        this.legend.getOptions(),
        svgW,
        svgH
      );
      if (legendSvg) body.push(legendSvg);
    }

    return wrapSvgDocument({
      width: svgW,
      height: svgH,
      defs,
      body,
      backgroundColor: exportOptions?.backgroundColor,
      backgroundRadius: exportOptions?.backgroundRadius,
    });
  }

  public destroy(): void {
    this.animator.cancel();
    this.resizeObserver?.disconnect();
    window.removeEventListener('mouseup', this.boundMouseUp);
    this.layerManager.destroy();
    this.tooltip.destroy();
    this.legend.destroy();
    this.clear();
  }
}
