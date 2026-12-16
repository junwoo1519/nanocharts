/**
 * @fileoverview 메인 바 차트 클래스 (BarChart)
 * 
 * nanocharts의 최상위 오케스트레이터입니다.
 * 
 * [주요 책임]
 * 1. 3중 Canvas 레이어 라이프사이클 및 ResizeObserver 자동 반응형 관리
 * 2. LinearScale(Y축 수치), BandScale(X축 이산형) 스케일 계산 및 동기화
 * 3. 렌더 파이프라인 조율 (Background -> Data Series -> Interaction)
 * 4. 마우스 인터랙션: O(1) 초고속 호버 하이라이트 & 툴팁 제어
 * 5. 대용량 인터랙션: 마우스 휠 줌(Zoom) 및 마우스 드래그 팬(Pan) 지원
 */

import type {
  BarChartOptions,
  ChartSelectionState,
  DataItem,
  HighlightOptions,
  LegendItem,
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
import { Axis, applyYAxisDomain, normalizeAxisTitle } from '../components/Axis';
import { Tooltip } from '../components/Tooltip';
import { Legend } from '../components/Legend';
import { BarSeries, BarGeometry, NormalizedBarSeries } from '../series/BarSeries';
import { DEFAULT_PALETTE } from '../series/PieSeries';
import {
  buildSvgAnnotationsGroup,
  buildSvgAxesGroups,
  buildSvgEmptyStateGroup,
  buildSvgGridGroup,
  buildSvgLegendGroup,
  wrapSvgDocument,
} from '../utils/svg';
import {
  computeResponsivePadding,
  normalizeResponsiveOptions,
  resolveContainerDimensions,
} from '../utils/responsive';
import { buildCssFontString } from '../utils/tokens';
import { normalizeSelectionOptions, SeriesSelectionSnapshot } from '../utils/selection';

/**
 * BarChart 이벤트 맵 (IDE 자동완성 및 페이로드 타입 추론용)
 */
export interface BarChartEventMap {
  hover: {
    item: DataItem;
    index: number;
    seriesKey?: string | null;
    geometry: BarGeometry;
  } | null;
  click: {
    item: DataItem;
    index: number;
    seriesKey?: string | null;
    geometry: BarGeometry;
  };
  select: {
    item: DataItem;
    index: number;
    seriesKey?: string | null;
    geometry: BarGeometry;
  } | null;
  resize: { width: number; height: number; isCompact: boolean };
  legendToggle: { item: LegendItem; active: boolean };
}

export class BarChart extends EventEmitter<BarChartEventMap> {
  /** 차트가 마운트될 부모 DOM 엘리먼트 */
  private container: HTMLElement;
  /** 사용자 설정 옵션 객체 */
  private options: BarChartOptions;
  /** 3중 캔버스 레이어 관리자 */
  private layerManager: LayerManager;
  /** 부동형 툴팁 컴포넌트 */
  private tooltip: Tooltip;
  /** 범례 컴포넌트 */
  private legend: Legend;
  /** 바 렌더링 시리즈 모듈 */
  private barSeries: BarSeries;

  /** 범례 필터링이 반영된 현재 활성 데이터 (단일 시리즈 또는 X축 슬롯 라벨 기준) */
  private activeData: DataItem[] = [];
  /** 정규화된 전체 다중 시리즈 목록 */
  private allNormalizedSeries: NormalizedBarSeries[] = [];
  /** 범례 필터링이 반영된 활성 다중 시리즈 목록 */
  private activeSeries: NormalizedBarSeries[] = [];
  /** 현재 호버 중인 범례 키 */
  private hoveredLegendKey: string | null = null;
  /** 다중 시리즈에서 현재 마우스가 직접 가리키는 개별 시리즈 키 */
  private hoveredSeriesKey: string | null = null;

  /** X축 밴드 스케일 */
  private xScale: BandScale;
  /** Y축 선형 수치 스케일 */
  private yScale: LinearScale;

  /** 차트 컨테이너 가로 크기 (px) */
  private width: number = 0;
  /** 차트 컨테이너 세로 크기 (px) */
  private height: number = 0;
  /** 플롯 영역 상하좌우 여백 */
  private padding: Padding;

  /** 컨테이너 크기 변경 감지 옵저버 */
  private resizeObserver: ResizeObserver | null = null;
  /** 애니메이션 엔진 인스턴스 */
  private animator: Animator = new Animator();
  /** 최초 1회 마운트 애니메이션 실행 여부 */
  private hasRenderedOnce: boolean = false;
  /** 현재 마우스가 올라가 있는 데이터 항목 인덱스 */
  private hoveredIndex: number | null = null;
  /** 현재 클릭 선택된 데이터 항목 인덱스 */
  private selectedIndex: number | null = null;
  /** 다중 시리즈에서 현재 클릭 선택된 시리즈 키 */
  private selectedSeriesKey: string | null = null;

  // 드래그 팬(Pan) 내부 상태 변수
  private isDragging: boolean = false;
  private dragMoved: boolean = false;
  private dragStartClientX: number = 0;
  private dragStartClientY: number = 0;
  private dragStartX: number = 0;
  private dragStartView: [number, number] = [0, 0];
  private boundMouseUp: () => void;

  /**
   * BarChart 인스턴스를 생성하고 초기화합니다.
   * 
   * @param container DOM 선택자 문자열(예: '#my-chart') 또는 HTMLElement 객체
   * @param options 차트 옵션 설정
   */
  constructor(container: string | HTMLElement, options: BarChartOptions) {
    super();

    if (typeof window === 'undefined' || typeof document === 'undefined') {
      throw new Error('[nanocharts] BarChart can only be initialized in a browser environment.');
    }

    const el = typeof container === 'string' ? document.querySelector<HTMLElement>(container) : container;
    if (!el) {
      throw new Error(`Invalid container element or selector: ${container}`);
    }
    this.container = el;
    this.options = { ...options };

    this.padding = {
      top: 30,
      right: 20,
      bottom: 40,
      left: 50,
      ...options.padding,
    };

    this.layerManager = new LayerManager(this.container);
    this.tooltip = new Tooltip(this.container, options.tooltip);
    const defaultLabelFont = options.font
      ? buildCssFontString(options.font, options.font.size ?? 11, options.font.weight ?? 600)
      : undefined;
    this.barSeries = new BarSeries(
      options.bar,
      defaultLabelFont ? { font: defaultLabelFont, ...options.labels } : options.labels
    );
    const hasMultiSeries = Boolean(options.series && options.series.length > 0);
    const legendOpts =
      typeof options.legend === 'boolean'
        ? {
            visible: options.legend,
            fontFamily: options.font?.family,
            fontSize: options.font?.size ? options.font.size + 1 : undefined,
            fontWeight: options.font?.weight,
          }
        : options.legend || options.font
          ? {
              fontFamily: options.font?.family,
              fontSize: options.font?.size ? options.font.size + 1 : undefined,
              fontWeight: options.font?.weight,
              ...options.legend,
            }
          : undefined;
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
          this.renderHoverState();
        },
      },
      hasMultiSeries
    );

    const initSelection = normalizeSelectionOptions(options.selection);
    this.selectedIndex = initSelection.selectedIndex;
    this.selectedSeriesKey = initSelection.selectedSeriesKey;

    this.xScale = new BandScale();
    this.yScale = new LinearScale();

    this.boundMouseUp = () => {
      this.isDragging = false;
    };

    this.syncLegend();
    this.initScales();
    this.setupInteractions();

    // 부모 컨테이너 크기 변화를 실시간 감지하여 자동 리사이징 & 리렌더링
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

    // 컨테이너가 레이아웃 크기를 가지고 있거나 반응형 자동 높이 계산이 가능한 경우 즉시 첫 렌더링 수행
    const initialDims = resolveContainerDimensions(this.container, this.options.responsive, 1.6);
    if (initialDims.width > 0 && initialDims.height > 0) {
      this.resize(initialDims.width, initialDims.height);
    }
  }

  /**
   * 현재 차트가 다중 시리즈(Multi-Series) 모드인지 여부를 반환합니다.
   */
  private isMultiSeries(): boolean {
    return Boolean(this.options.series && this.options.series.length > 0);
  }

  /**
   * 다중 시리즈 옵션을 내부 표준 구조(`NormalizedBarSeries[]`)로 정규화합니다.
   */
  private normalizeMultiSeries(): NormalizedBarSeries[] {
    const rawSeries = this.options.series || [];
    if (rawSeries.length === 0) return [];

    const maxLen = Math.max(0, ...rawSeries.map((s) => s.data.length));
    const xLabels = this.options.xLabels;

    return rawSeries.map((s, sIdx) => {
      const key = s.id || s.name || `series-${sIdx}`;
      const defaultColor = DEFAULT_PALETTE[sIdx % DEFAULT_PALETTE.length];
      const color = s.color ?? defaultColor;

      const items: DataItem[] = [];
      for (let i = 0; i < maxLen; i++) {
        const rawItem = s.data[i];
        const fallbackLabel = xLabels?.[i] ?? (typeof rawItem === 'object' && rawItem?.label ? rawItem.label : `#${i + 1}`);
        if (typeof rawItem === 'number') {
          items.push({
            id: `${key}-${i}`,
            label: fallbackLabel,
            value: rawItem,
            category: s.name,
          });
        } else if (rawItem) {
          items.push({
            ...rawItem,
            label: xLabels?.[i] ?? rawItem.label ?? fallbackLabel,
            category: rawItem.category ?? s.name,
          });
        } else {
          items.push({
            id: `${key}-${i}`,
            label: fallbackLabel,
            value: 0,
            category: s.name,
          });
        }
      }

      const sampleItem = items[0] || { label: s.name, value: 0 };
      const swatchColor = this.barSeries.resolveSwatchColor(sampleItem, 0, color);

      return {
        key,
        name: s.name,
        items,
        color,
        border: s.border,
        swatchColor,
      };
    });
  }

  /**
   * 데이터 항목에서 범례 식별 키를 추출합니다.
   */
  private getItemLegendKey(item: DataItem, fallbackIndex: number): string {
    if (item.category) return item.category;
    return String(item.id ?? item.label ?? fallbackIndex);
  }

  /**
   * 데이터 및 스타일 옵션으로부터 범례 항목을 구성하고 동기화합니다.
   */
  private syncLegend(): void {
    if (this.isMultiSeries()) {
      this.allNormalizedSeries = this.normalizeMultiSeries();
      const items: LegendItem[] = this.allNormalizedSeries.map((s) => ({
        key: s.key,
        label: s.name,
        color: s.swatchColor,
      }));
      this.legend.setItems(items);
      return;
    }

    this.allNormalizedSeries = [];
    const rawData = this.options.data || [];
    const hasCategory = rawData.some((d) => Boolean(d.category));
    const items: LegendItem[] = [];

    if (hasCategory) {
      const seen = new Map<string, { item: DataItem; index: number }>();
      rawData.forEach((item, idx) => {
        const key = item.category || item.label;
        if (!seen.has(key)) {
          seen.set(key, { item, index: idx });
        }
      });

      const colors = Array.from(seen.values()).map(({ item, index }) =>
        this.barSeries.resolveSwatchColor(item, index)
      );
      const allSameColor = colors.length > 1 && colors.every((c) => c === colors[0]);

      let catIdx = 0;
      for (const [key, { item, index }] of seen.entries()) {
        const color = allSameColor
          ? DEFAULT_PALETTE[catIdx % DEFAULT_PALETTE.length]
          : this.barSeries.resolveSwatchColor(item, index);
        items.push({ key, label: key, color });
        catIdx++;
      }
    } else {
      rawData.forEach((item, idx) => {
        const key = this.getItemLegendKey(item, idx);
        items.push({
          key,
          label: item.label,
          color: this.barSeries.resolveSwatchColor(item, idx),
          value: item.value,
        });
      });
    }

    this.legend.setItems(items);
  }

  private isHorizontal(): boolean {
    return this.barSeries.isHorizontal();
  }

  private getSelectionSnapshot(): SeriesSelectionSnapshot | null {
    if (this.selectedIndex === null || this.selectedIndex < 0 || this.selectedIndex >= this.activeData.length) {
      return null;
    }
    const selOpts = normalizeSelectionOptions(this.options.selection);
    return {
      index: this.selectedIndex,
      seriesKey: this.selectedSeriesKey,
      dimOpacity: selOpts.dimOpacity,
    };
  }

  public getEffectivePadding(targetW?: number, targetH?: number): Padding {
    const horizontal = this.isHorizontal();
    const w = targetW || this.width;
    const h = targetH || this.height;
    const reserved = this.legend.getReservedPadding();
    const responsiveBase = computeResponsivePadding({
      basePadding: this.padding,
      userPadding: this.options.padding,
      width: w,
      height: h,
      yScale: horizontal ? undefined : this.yScale,
      yAxis: horizontal ? undefined : this.options.yAxis,
      legend: this.options.legend,
      responsive: this.options.responsive,
    });

    let leftPad = responsiveBase.left + (reserved.left ?? 0);
    let rightPad = responsiveBase.right + (reserved.right ?? 0);

    if (horizontal) {
      // 가로형: 좌측 카테고리 라벨 폭에 맞춰 left 여백 자동 확보
      if (this.options.padding?.left === undefined && this.options.xAxis?.visible !== false && this.activeData.length > 0) {
        let maxEstW = 0;
        const sampleCount = Math.min(this.activeData.length, 40);
        for (let i = 0; i < sampleCount; i++) {
          const raw = this.activeData[i]?.label ?? '';
          const txt = this.options.xAxis?.formatter ? this.options.xAxis.formatter(raw) : raw;
          let est = 0;
          for (let c = 0; c < txt.length; c++) {
            est += txt.charCodeAt(c) > 127 ? 10.5 : 6.4;
          }
          if (est > maxEstW) maxEstW = est;
        }
        const labelOffset = this.options.xAxis?.labelOffset ?? 8;
        const autoLeft = Math.max(48, Math.min(Math.round(Math.max(240, w) * 0.34), Math.ceil(maxEstW + labelOffset + 12)));
        leftPad = autoLeft + (reserved.left ?? 0);
      }

      // 가로형: 바 끝단 바깥쪽 라벨(top-outside) 표시 시 우측 잘림 방지 여유 확보
      const labelPos = this.options.labels?.position || 'top-outside';
      if (
        this.options.padding?.right === undefined &&
        this.options.labels?.visible &&
        labelPos === 'top-outside'
      ) {
        rightPad = Math.max(rightPad, 44 + (reserved.right ?? 0));
      }
    }

    const hasTopTitle = Boolean(
      normalizeAxisTitle(horizontal ? this.options.xAxis?.title : this.options.yAxis?.title)
    );
    const hasBottomTitle = Boolean(
      normalizeAxisTitle(horizontal ? this.options.yAxis?.title : this.options.xAxis?.title)
    );
    const topWithLegend = responsiveBase.top + (reserved.top ?? 0);
    return {
      top: hasTopTitle ? Math.max(topWithLegend, (reserved.top ?? 0) + 28) : topWithLegend,
      right: rightPad,
      bottom: responsiveBase.bottom + (reserved.bottom ?? 0) + (hasBottomTitle ? 16 : 0),
      left: leftPad,
    };
  }

  private syncScaleRanges(): void {
    if (this.width <= 0 || this.height <= 0) return;
    const eff = this.getEffectivePadding();
    if (this.isHorizontal()) {
      this.xScale.range([eff.top, Math.max(eff.top + 20, this.height - eff.bottom)]);
      this.yScale.range([eff.left, Math.max(eff.left + 20, this.width - eff.right)]);
    } else {
      this.xScale.range([eff.left, Math.max(eff.left + 20, this.width - eff.right)]);
      this.yScale.range([Math.max(eff.top + 20, this.height - eff.bottom), eff.top]);
    }
  }

  /**
   * 데이터 기반으로 X/Y 스케일의 도메인을 초기화합니다.
   */
  private initScales(): void {
    if (this.isMultiSeries()) {
      if (this.allNormalizedSeries.length === 0) {
        this.allNormalizedSeries = this.normalizeMultiSeries();
      }
      this.activeSeries = this.allNormalizedSeries.filter((s) => this.legend.isKeyActive(s.key));

      const refSeries = this.activeSeries[0] || this.allNormalizedSeries[0];
      this.activeData = refSeries ? refSeries.items : [];
      const slotCount = this.activeData.length;
      this.xScale.setDomainCount(slotCount);

      const mode = this.barSeries.getMode();
      if (mode === 'percent') {
        let hasNegative = false;
        for (const s of this.activeSeries) {
          if (s.items.some((it) => it.value < 0)) {
            hasNegative = true;
            break;
          }
        }
        const pctMin = hasNegative ? -100 : 0;
        const pctMax = 100;
        const yAxisOpt = this.options.yAxis;
        applyYAxisDomain(this.yScale, pctMin, pctMax, {
          ...yAxisOpt,
          min: yAxisOpt?.min ?? pctMin,
          max: yAxisOpt?.max ?? pctMax,
        });
        return;
      }

      let maxVal = 0;
      let minVal = 0;

      if (mode === 'stacked') {
        for (let i = 0; i < slotCount; i++) {
          let posSum = 0;
          let negSum = 0;
          for (const s of this.activeSeries) {
            const raw = s.items[i]?.value;
            const v = typeof raw === 'number' && Number.isFinite(raw) ? raw : 0;
            if (v >= 0) posSum += v;
            else negSum += v;
          }
          if (posSum > maxVal) maxVal = posSum;
          if (negSum < minVal) minVal = negSum;
        }
      } else {
        for (const s of this.activeSeries) {
          for (const d of s.items) {
            if (typeof d.value !== 'number' || !Number.isFinite(d.value)) continue;
            if (d.value > maxVal) maxVal = d.value;
            if (d.value < minVal) minVal = d.value;
          }
        }
      }

      const annBounds = collectAnnotationYBounds(this.options.annotations);
      if (annBounds.hasBounds) {
        if (annBounds.max > maxVal) maxVal = annBounds.max;
        if (annBounds.min < minVal) minVal = annBounds.min;
      }

      if (maxVal === 0 && minVal === 0) {
        maxVal = 100;
      }

      applyYAxisDomain(this.yScale, minVal, maxVal, this.options.yAxis);
      return;
    }

    this.activeSeries = [];
    const rawData = this.options.data || [];
    this.activeData = rawData.filter((item, idx) =>
      this.legend.isKeyActive(this.getItemLegendKey(item, idx))
    );
    const data = this.activeData;
    this.xScale.setDomainCount(data.length);

    let maxVal = 0;
    let minVal = 0;
    for (const d of data) {
      if (typeof d.value !== 'number' || !Number.isFinite(d.value)) continue;
      if (d.value > maxVal) maxVal = d.value;
      if (d.value < minVal) minVal = d.value;
    }

    const annBounds = collectAnnotationYBounds(this.options.annotations);
    if (annBounds.hasBounds) {
      if (annBounds.max > maxVal) maxVal = annBounds.max;
      if (annBounds.min < minVal) minVal = annBounds.min;
    }

    if (maxVal === 0 && minVal === 0) {
      maxVal = 100;
    }

    // Y축 범위 계산 (min/max 고정 또는 상/하단 10% 여유 패딩 + nice 확장)
    applyYAxisDomain(this.yScale, minVal, maxVal, this.options.yAxis);
  }

  /**
   * 차트 크기를 재설정하고 모든 레이어를 다시 그립니다.
   */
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

  /**
   * 차트의 모든 레이어(Background, Series, Interaction)를 순차적으로 렌더링합니다.
   * 
   * @param animate `true` 전달 시 설정된 애니메이션 옵션에 따라 성장(Grow) 애니메이션을 재생합니다.
   */
  public render(animate: boolean = false): void {
    if (this.width <= 0 || this.height <= 0) return;

    const effPadding = this.getEffectivePadding();
    const isMulti = this.isMultiSeries();
    const horizontal = this.isHorizontal();
    const isEmpty = isMulti
      ? this.activeSeries.length === 0 || this.activeData.length === 0
      : this.activeData.length === 0;

    // 0. 빈 데이터 상태(Empty State) 선언적 렌더링
    if (isEmpty && normalizeEmptyStateOptions(this.options.emptyState).enabled) {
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
        this.layerManager.getContext('background'),
        this.options.emptyState,
        this.width,
        this.height,
        effPadding,
        'cartesian',
        emptyFont,
        emptySubFont
      );
      return;
    }

    // 1. Background 레이어: 격자선 및 축 렌더링 (애니메이션 중에도 1회만 고정 렌더링)
    const bgCtx = this.layerManager.getContext('background');
    this.layerManager.clear('background');
    const axisFont = this.options.font ? buildCssFontString(this.options.font, 11, 500) : undefined;
    const annotationFont = this.options.font
      ? buildCssFontString(this.options.font, this.options.font.size ?? 11, 600)
      : undefined;
    const xAxisOpt = axisFont ? { font: axisFont, ...this.options.xAxis } : this.options.xAxis;
    const yAxisOpt = axisFont ? { font: axisFont, ...this.options.yAxis } : this.options.yAxis;

    Grid.render(
      bgCtx,
      this.options.grid,
      this.yScale,
      this.width,
      effPadding,
      this.xScale,
      this.height,
      this.options.yAxis?.tickCount,
      horizontal
    );
    Annotations.render(
      bgCtx,
      this.options.annotations,
      'behind',
      this.yScale,
      this.xScale,
      this.activeData,
      this.width,
      this.height,
      effPadding,
      annotationFont,
      horizontal
    );
    if (horizontal) {
      Axis.renderCategoryYAxis(bgCtx, xAxisOpt, this.xScale, this.activeData, effPadding);
      Axis.renderValueXAxis(bgCtx, yAxisOpt, this.yScale, this.height, effPadding);
    } else {
      Axis.renderYAxis(bgCtx, yAxisOpt, this.yScale, effPadding);
      Axis.renderXAxis(bgCtx, xAxisOpt, this.xScale, this.activeData, this.height, effPadding);
    }

    const seriesCtx = this.layerManager.getContext('series');
    const selectionSnapshot = this.getSelectionSnapshot();

    // 2. Series 레이어: 애니메이션 또는 즉시 렌더링
    if (animate && this.options.animation !== false) {
      this.layerManager.clear('interaction');
      this.animator.start(this.options.animation, (progress) => {
        this.layerManager.clear('series');
        if (isMulti) {
          this.barSeries.renderMulti(
            seriesCtx,
            this.activeSeries,
            this.xScale,
            this.yScale,
            progress,
            selectionSnapshot
          );
        } else {
          this.barSeries.render(
            seriesCtx,
            this.activeData,
            this.xScale,
            this.yScale,
            progress,
            selectionSnapshot
          );
        }
        Annotations.render(
          seriesCtx,
          this.options.annotations,
          'front',
          this.yScale,
          this.xScale,
          this.activeData,
          this.width,
          this.height,
          effPadding,
          annotationFont,
          horizontal
        );
        if (progress >= 1) {
          this.renderHoverState();
        }
      });
    } else {
      this.animator.cancel();
      this.layerManager.clear('series');
      if (isMulti) {
        this.barSeries.renderMulti(
          seriesCtx,
          this.activeSeries,
          this.xScale,
          this.yScale,
          1,
          selectionSnapshot
        );
      } else {
        this.barSeries.render(
          seriesCtx,
          this.activeData,
          this.xScale,
          this.yScale,
          1,
          selectionSnapshot
        );
      }
      Annotations.render(
        seriesCtx,
        this.options.annotations,
        'front',
        this.yScale,
        this.xScale,
        this.activeData,
        this.width,
        this.height,
        effPadding,
        annotationFont,
        horizontal
      );
      this.renderHoverState();
    }
  }

  /**
   * 현재 차트 데이터에 대해 성장(Grow) 애니메이션을 처음부터 다시 재생합니다.
   */
  public replayAnimation(): void {
    this.render(true);
  }

  /**
   * 마우스 이벤트(호버, 클릭, 드래그 팬, 휠 줌) 리스너를 설정합니다.
   */
  private setupInteractions(): void {
    const interactionCanvas = this.layerManager.getCanvas('interaction');

    // 마우스 이동 (호버 & 툴팁 감지)
    interactionCanvas.addEventListener('mousemove', (e) => {
      const rect = interactionCanvas.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;

      if (this.isDragging) {
        if (Math.hypot(e.clientX - this.dragStartClientX, e.clientY - this.dragStartClientY) > 4) {
          this.dragMoved = true;
        }
        this.handlePan(this.isHorizontal() ? mouseY : mouseX);
        return;
      }

      this.handleHover(mouseX, mouseY);
    });

    // 클릭 이벤트 및 클릭 선택(Selection) 처리
    interactionCanvas.addEventListener('click', (e) => {
      if (this.dragMoved) {
        this.dragMoved = false;
        return;
      }
      const rect = interactionCanvas.getBoundingClientRect();
      this.handleClick(e.clientX - rect.left, e.clientY - rect.top);
    });

    // 캔버스 밖으로 마우스가 나갔을 때
    interactionCanvas.addEventListener('mouseleave', (e) => {
      if (this.tooltip.isInteractive() && this.tooltip.contains(e.relatedTarget)) {
        return;
      }
      const hadHover = this.hoveredIndex !== null || this.hoveredSeriesKey !== null;
      this.hoveredIndex = null;
      this.hoveredSeriesKey = null;
      this.legend.setHoveredKey(null);
      interactionCanvas.style.cursor = '';
      this.layerManager.clear('interaction');
      this.tooltip.hide();
      this.isDragging = false;
      if (hadHover) this.emit('hover', null);
    });

    // 드래그 좌우 스크롤 (Pan)
    if (this.options.pan?.enabled !== false) {
      interactionCanvas.addEventListener('mousedown', (e) => {
        if (e.button !== 0) return; // 마우스 좌클릭만 처리
        this.isDragging = true;
        this.dragMoved = false;
        this.dragStartClientX = e.clientX;
        this.dragStartClientY = e.clientY;
        const rect = interactionCanvas.getBoundingClientRect();
        this.dragStartX = this.isHorizontal() ? e.clientY - rect.top : e.clientX - rect.left;
        this.dragStartView = this.xScale.getViewport();
      });

      window.addEventListener('mouseup', this.boundMouseUp);
    }

    // 마우스 휠 줌 (Zoom)
    if (this.options.zoom?.enabled !== false) {
      interactionCanvas.addEventListener('wheel', (e) => {
        e.preventDefault();
        this.handleZoom(e);
      }, { passive: false });
    }

    // 모바일/태블릿 터치 인터랙션 지원 (터치 호버 툴팁 & 스와이프 팬)
    interactionCanvas.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches.length !== 1) return;
        const touch = e.touches[0];
        const rect = interactionCanvas.getBoundingClientRect();
        const tx = touch.clientX - rect.left;
        const ty = touch.clientY - rect.top;
        this.dragStartX = this.isHorizontal() ? ty : tx;
        this.dragStartView = this.xScale.getViewport();
        this.handleHover(tx, ty);
      },
      { passive: true }
    );

    interactionCanvas.addEventListener(
      'touchmove',
      (e) => {
        if (e.touches.length !== 1) return;
        const touch = e.touches[0];
        const rect = interactionCanvas.getBoundingClientRect();
        const tx = touch.clientX - rect.left;
        const ty = touch.clientY - rect.top;
        const [vStart, vEnd] = this.xScale.getViewport();
        const isZoomedIn = vStart > 0 || vEnd < Math.max(0, this.activeData.length - 1);
        if (isZoomedIn && this.options.pan?.enabled !== false) {
          this.handlePan(this.isHorizontal() ? ty : tx);
        } else {
          this.handleHover(tx, ty);
        }
      },
      { passive: true }
    );
  }

  /**
   * 마우스 위치로부터 O(1)로 호버 대상을 찾아내고 하이라이트 및 툴팁을 표시합니다.
   */
  private handleHover(mouseX: number, mouseY: number): void {
    const effPadding = this.getEffectivePadding();
    const plotTop = effPadding.top;
    const plotBottom = this.height - effPadding.bottom;
    const plotLeft = effPadding.left;
    const plotRight = this.width - effPadding.right;

    // 플롯 영역 밖이면 호버 해제
    if (mouseX < plotLeft || mouseX > plotRight || mouseY < plotTop || mouseY > plotBottom) {
      if (this.hoveredIndex !== null || this.hoveredSeriesKey !== null) {
        this.hoveredIndex = null;
        this.hoveredSeriesKey = null;
        this.legend.setHoveredKey(null);
        this.layerManager.clear('interaction');
        this.tooltip.hide();
      }
      return;
    }

    const horizontal = this.isHorizontal();

    // O(1) 초고속 인덱스 역산!
    const index = this.xScale.invert(horizontal ? mouseY : mouseX);
    const slotItem = this.activeData[index];

    if (!slotItem) {
      if (this.hoveredIndex !== null || this.hoveredSeriesKey !== null) {
        this.hoveredIndex = null;
        this.hoveredSeriesKey = null;
        this.legend.setHoveredKey(null);
        this.layerManager.clear('interaction');
        this.tooltip.hide();
      }
      return;
    }

    // 다중 시리즈(Grouped / Stacked / Percent) 호버 판정
    if (this.isMultiSeries()) {
      const geoms = this.barSeries.getMultiBarGeometriesAtSlot(
        index,
        this.activeSeries,
        this.xScale,
        this.yScale,
        1
      );
      if (geoms.length === 0) return;

      const minX = Math.min(...geoms.map((g) => g.x));
      const maxX = Math.max(...geoms.map((g) => g.x + g.width));
      const minY = Math.min(...geoms.map((g) => g.y));
      const maxY = Math.max(...geoms.map((g) => g.y + g.height));

      const outsideSlot = horizontal ? mouseY < minY || mouseY > maxY : mouseX < minX || mouseX > maxX;
      if (outsideSlot) {
        if (this.hoveredIndex !== null || this.hoveredSeriesKey !== null) {
          this.hoveredIndex = null;
          this.hoveredSeriesKey = null;
          this.legend.setHoveredKey(null);
          this.layerManager.clear('interaction');
          this.tooltip.hide();
        }
        return;
      }

      const isStacked = this.barSeries.getMode() !== 'grouped';
      let hitGeom: BarGeometry | undefined;
      if (isStacked) {
        hitGeom = geoms.find(
          (g) => mouseX >= g.x && mouseX <= g.x + g.width && mouseY >= g.y && mouseY <= g.y + g.height
        );
      } else if (horizontal) {
        hitGeom = geoms.find((g) => mouseY >= g.y && mouseY <= g.y + g.height);
      } else {
        hitGeom = geoms.find((g) => mouseX >= g.x && mouseX <= g.x + g.width);
      }

      const newSeriesKey = hitGeom?.seriesKey ?? null;
      if (this.hoveredIndex !== index || this.hoveredSeriesKey !== newSeriesKey) {
        this.hoveredIndex = index;
        this.hoveredSeriesKey = newSeriesKey;
        this.legend.setHoveredKey(newSeriesKey);
        this.renderHoverState(hitGeom);
        this.emit('hover', {
          item: hitGeom?.item ?? slotItem,
          index,
          seriesKey: newSeriesKey,
          geometry: hitGeom ?? geoms[0],
        });
      }

      const topY = minY;
      const centerX = (minX + maxX) / 2;
      const centerY = (minY + maxY) / 2;
      const tipX = horizontal
        ? hitGeom && !isStacked
          ? hitGeom.x + hitGeom.width
          : maxX
        : hitGeom && !isStacked
          ? hitGeom.x + hitGeom.width / 2
          : centerX;
      const tipY = horizontal
        ? hitGeom && !isStacked
          ? hitGeom.y + hitGeom.height / 2
          : centerY
        : hitGeom && !isStacked
          ? hitGeom.y
          : topY;

      if (this.options.tooltip?.shared === false && hitGeom) {
        this.tooltip.show(
          horizontal ? hitGeom.x + hitGeom.width : hitGeom.x + hitGeom.width / 2,
          horizontal ? hitGeom.y + hitGeom.height / 2 : hitGeom.y,
          hitGeom.item,
          index
        );
      } else {
        const entries: TooltipEntry[] = geoms.map((g) => ({
          seriesKey: g.seriesKey || '',
          seriesName: g.seriesName || g.item.label,
          color: g.swatchColor || '#6366F1',
          value: g.item.value,
          percentage: g.percentage,
          item: g.item,
          highlighted: g.seriesKey === newSeriesKey,
        }));
        const totalSum = geoms.reduce((acc, g) => acc + g.item.value, 0);
        const showTotal = this.barSeries.getMode() === 'stacked' && geoms.length > 1;
        this.tooltip.showMulti(
          tipX,
          tipY,
          slotItem.label,
          entries,
          index,
          showTotal ? '합계 (Total)' : undefined,
          showTotal ? totalSum.toLocaleString() : undefined
        );
      }
      return;
    }

    const geom = this.barSeries.getBarGeometry(slotItem, index, this.xScale, this.yScale);

    // 마우스가 바의 두께 범위(얇은 바의 경우 최소 12px 히트 영역 보장) 안에 위치하는지 판정
    const isInsideBar = horizontal
      ? (() => {
          const hitPad = geom.height < 12 ? (12 - geom.height) / 2 : 0;
          return mouseY >= geom.y - hitPad && mouseY <= geom.y + geom.height + hitPad;
        })()
      : (() => {
          const hitPad = geom.width < 12 ? (12 - geom.width) / 2 : 0;
          return mouseX >= geom.x - hitPad && mouseX <= geom.x + geom.width + hitPad;
        })();

    if (isInsideBar) {
      if (this.hoveredIndex !== index) {
        this.hoveredIndex = index;
        this.legend.setHoveredKey(this.getItemLegendKey(slotItem, index));
        this.renderHoverState(geom);
        this.emit('hover', { item: slotItem, index, geometry: geom });
      }
      if (horizontal) {
        const anchorX = slotItem.value < 0 ? geom.x : geom.x + geom.width;
        this.tooltip.show(anchorX, geom.y + geom.height / 2, slotItem, index);
      } else {
        this.tooltip.show(geom.x + geom.width / 2, geom.y, slotItem, index);
      }
    } else {
      if (this.hoveredIndex !== null) {
        this.hoveredIndex = null;
        this.legend.setHoveredKey(null);
        this.layerManager.clear('interaction');
        this.tooltip.hide();
        this.emit('hover', null);
      }
    }
  }

  /**
   * 호버된 바 또는 호버된 범례 그룹의 바들을 인터랙션 레이어에 하이라이트 렌더링
   */
  private renderHoverState(specificGeom?: BarGeometry): void {
    this.layerManager.clear('interaction');
    const ctx = this.layerManager.getContext('interaction');

    if (this.isMultiSeries()) {
      if (this.hoveredIndex !== null) {
        const geoms = this.barSeries.getMultiBarGeometriesAtSlot(
          this.hoveredIndex,
          this.activeSeries,
          this.xScale,
          this.yScale,
          1
        );
        if (specificGeom) {
          this.barSeries.renderHighlight(ctx, specificGeom);
        } else if (this.hoveredSeriesKey) {
          const target = geoms.find((g) => g.seriesKey === this.hoveredSeriesKey);
          if (target) this.barSeries.renderHighlight(ctx, target);
        } else {
          for (const g of geoms) {
            this.barSeries.renderHighlight(ctx, g);
          }
        }
        return;
      }

      if (this.hoveredLegendKey !== null) {
        const [start, end] = this.xScale.getViewport();
        for (let i = start; i <= end; i++) {
          const geoms = this.barSeries.getMultiBarGeometriesAtSlot(
            i,
            this.activeSeries,
            this.xScale,
            this.yScale,
            1
          );
          for (const g of geoms) {
            if (g.seriesKey === this.hoveredLegendKey) {
              this.barSeries.renderHighlight(ctx, g);
            }
          }
        }
      }
      return;
    }

    if (this.hoveredIndex !== null) {
      const item = this.activeData[this.hoveredIndex];
      if (!item) return;

      const geom = specificGeom || this.barSeries.getBarGeometry(item, this.hoveredIndex, this.xScale, this.yScale);
      this.barSeries.renderHighlight(ctx, geom);
      return;
    }

    if (this.hoveredLegendKey !== null) {
      const [start, end] = this.xScale.getViewport();
      for (let i = start; i <= end; i++) {
        const item = this.activeData[i];
        if (!item) continue;
        if (this.getItemLegendKey(item, i) === this.hoveredLegendKey) {
          const geom = this.barSeries.getBarGeometry(item, i, this.xScale, this.yScale);
          this.barSeries.renderHighlight(ctx, geom);
        }
      }
    }
  }

  /**
   * 클릭 좌표로부터 대상 바를 판별해 `click` 이벤트를 발행하고 `selection` 활성화 시 선택 상태를 토글합니다.
   */
  private handleClick(mouseX: number, mouseY: number): void {
    const effPadding = this.getEffectivePadding();
    const plotTop = effPadding.top;
    const plotBottom = this.height - effPadding.bottom;
    const plotLeft = effPadding.left;
    const plotRight = this.width - effPadding.right;
    const selOpts = normalizeSelectionOptions(this.options.selection);

    if (mouseX < plotLeft || mouseX > plotRight || mouseY < plotTop || mouseY > plotBottom) {
      if (selOpts.enabled && this.selectedIndex !== null) {
        this.setSelected(null);
      }
      return;
    }

    const horizontal = this.isHorizontal();
    const index = this.xScale.invert(horizontal ? mouseY : mouseX);
    const slotItem = this.activeData[index];

    if (!slotItem) {
      if (selOpts.enabled && this.selectedIndex !== null) {
        this.setSelected(null);
      }
      return;
    }

    if (this.isMultiSeries()) {
      const geoms = this.barSeries.getMultiBarGeometriesAtSlot(
        index,
        this.activeSeries,
        this.xScale,
        this.yScale,
        1
      );
      if (geoms.length === 0) return;

      const minX = Math.min(...geoms.map((g) => g.x));
      const maxX = Math.max(...geoms.map((g) => g.x + g.width));
      const minY = Math.min(...geoms.map((g) => g.y));
      const maxY = Math.max(...geoms.map((g) => g.y + g.height));
      const outsideSlot = horizontal ? mouseY < minY || mouseY > maxY : mouseX < minX || mouseX > maxX;
      if (outsideSlot) {
        if (selOpts.enabled && this.selectedIndex !== null) {
          this.setSelected(null);
        }
        return;
      }

      const isStacked = this.barSeries.getMode() !== 'grouped';
      const hitGeom = isStacked
        ? geoms.find(
            (g) => mouseX >= g.x && mouseX <= g.x + g.width && mouseY >= g.y && mouseY <= g.y + g.height
          )
        : horizontal
          ? geoms.find((g) => mouseY >= g.y && mouseY <= g.y + g.height)
          : geoms.find((g) => mouseX >= g.x && mouseX <= g.x + g.width);

      const targetGeom = hitGeom ?? geoms[0];
      const seriesKey = hitGeom?.seriesKey ?? null;
      this.emit('click', {
        item: targetGeom.item,
        index,
        seriesKey,
        geometry: targetGeom,
      });

      if (selOpts.enabled) {
        const isSame = this.selectedIndex === index && this.selectedSeriesKey === seriesKey;
        if (selOpts.toggle && isSame) {
          this.setSelected(null);
        } else {
          this.setSelected(index, seriesKey);
        }
      }
      return;
    }

    const geom = this.barSeries.getBarGeometry(slotItem, index, this.xScale, this.yScale);
    const isInsideBar = horizontal
      ? (() => {
          const hitPad = geom.height < 12 ? (12 - geom.height) / 2 : 0;
          return mouseY >= geom.y - hitPad && mouseY <= geom.y + geom.height + hitPad;
        })()
      : (() => {
          const hitPad = geom.width < 12 ? (12 - geom.width) / 2 : 0;
          return mouseX >= geom.x - hitPad && mouseX <= geom.x + geom.width + hitPad;
        })();

    if (!isInsideBar) {
      if (selOpts.enabled && this.selectedIndex !== null) {
        this.setSelected(null);
      }
      return;
    }

    this.emit('click', { item: slotItem, index, geometry: geom });
    if (selOpts.enabled) {
      if (selOpts.toggle && this.selectedIndex === index) {
        this.setSelected(null);
      } else {
        this.setSelected(index);
      }
    }
  }

  /**
   * 선택 상태(강조 항목 + 비선택 디밍)를 프로그래매틱하게 설정하거나 해제(`null`)합니다.
   */
  public setSelected(index: number | null, seriesKey: string | null = null): void {
    const selOpts = normalizeSelectionOptions(this.options.selection);

    if (index === null || !Number.isFinite(index) || index < 0 || index >= this.activeData.length) {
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

    const normalizedIndex = Math.floor(index);
    const normalizedSeriesKey = this.isMultiSeries() ? seriesKey : null;
    this.selectedIndex = normalizedIndex;
    this.selectedSeriesKey = normalizedSeriesKey;
    this.render(false);

    const slotItem = this.activeData[normalizedIndex];
    if (!slotItem) return;

    if (this.isMultiSeries()) {
      const geoms = this.barSeries.getMultiBarGeometriesAtSlot(
        normalizedIndex,
        this.activeSeries,
        this.xScale,
        this.yScale,
        1
      );
      const targetGeom =
        (normalizedSeriesKey ? geoms.find((g) => g.seriesKey === normalizedSeriesKey) : undefined) ??
        geoms[0];
      if (!targetGeom) return;
      this.emit('select', {
        item: targetGeom.item,
        index: normalizedIndex,
        seriesKey: normalizedSeriesKey,
        geometry: targetGeom,
      });
      selOpts.onChange?.({
        index: normalizedIndex,
        item: targetGeom.item,
        seriesKey: normalizedSeriesKey,
      });
    } else {
      const geom = this.barSeries.getBarGeometry(slotItem, normalizedIndex, this.xScale, this.yScale);
      this.emit('select', { item: slotItem, index: normalizedIndex, geometry: geom });
      selOpts.onChange?.({ index: normalizedIndex, item: slotItem, seriesKey: null });
    }
  }

  /**
   * 현재 클릭 선택된 항목 상태를 반환합니다.
   */
  public getSelected(): ChartSelectionState | null {
    if (this.selectedIndex === null || this.selectedIndex < 0 || this.selectedIndex >= this.activeData.length) {
      return null;
    }
    const slotItem = this.activeData[this.selectedIndex];
    if (!slotItem) return null;
    if (this.isMultiSeries() && this.selectedSeriesKey) {
      const targetSeries = this.activeSeries.find((s) => s.key === this.selectedSeriesKey);
      const item = targetSeries?.items[this.selectedIndex] ?? slotItem;
      return { index: this.selectedIndex, item, seriesKey: this.selectedSeriesKey };
    }
    return { index: this.selectedIndex, item: slotItem, seriesKey: null };
  }

  /**
   * 외부에서 특정 인덱스의 바를 인터랙션 레이어에 프로그래매틱하게 하이라이트합니다.
   * 다중 차트 호버 동기화 시 무한 루프를 방지하기 위해 `'hover'` 이벤트는 재발행하지 않습니다.
   */
  public highlight(index: number | null, options?: HighlightOptions): void {
    if (index === null || !Number.isFinite(index) || index < 0 || index >= this.activeData.length) {
      this.hoveredIndex = null;
      this.hoveredSeriesKey = null;
      this.legend.setHoveredKey(null);
      this.layerManager.clear('interaction');
      this.tooltip.hide();
      return;
    }

    const idx = Math.floor(index);
    const slotItem = this.activeData[idx];
    if (!slotItem) return;

    this.hoveredIndex = idx;
    this.hoveredSeriesKey = this.isMultiSeries() ? (options?.seriesKey ?? null) : null;

    if (this.isMultiSeries()) {
      const geoms = this.barSeries.getMultiBarGeometriesAtSlot(
        idx,
        this.activeSeries,
        this.xScale,
        this.yScale,
        1
      );
      const targetGeom = this.hoveredSeriesKey
        ? geoms.find((g) => g.seriesKey === this.hoveredSeriesKey)
        : undefined;
      this.legend.setHoveredKey(this.hoveredSeriesKey);
      this.renderHoverState(targetGeom);

      if (options?.showTooltip && geoms.length > 0) {
        const horizontal = this.isHorizontal();
        const minX = Math.min(...geoms.map((g) => g.x));
        const maxX = Math.max(...geoms.map((g) => g.x + g.width));
        const minY = Math.min(...geoms.map((g) => g.y));
        const maxY = Math.max(...geoms.map((g) => g.y + g.height));
        const entries: TooltipEntry[] = geoms.map((g) => ({
          seriesKey: g.seriesKey || '',
          seriesName: g.seriesName || g.item.label,
          color: g.swatchColor || '#6366F1',
          value: g.item.value,
          percentage: g.percentage,
          item: g.item,
          highlighted: g.seriesKey === this.hoveredSeriesKey,
        }));
        const totalSum = geoms.reduce((acc, g) => acc + g.item.value, 0);
        const showTotal = this.barSeries.getMode() === 'stacked' && geoms.length > 1;
        this.tooltip.showMulti(
          horizontal ? maxX : (minX + maxX) / 2,
          horizontal ? (minY + maxY) / 2 : minY,
          slotItem.label,
          entries,
          idx,
          showTotal ? '합계 (Total)' : undefined,
          showTotal ? totalSum.toLocaleString() : undefined
        );
      }
      return;
    }

    const geom = this.barSeries.getBarGeometry(slotItem, idx, this.xScale, this.yScale);
    this.legend.setHoveredKey(this.getItemLegendKey(slotItem, idx));
    this.renderHoverState(geom);
    if (options?.showTooltip) {
      if (this.isHorizontal()) {
        const anchorX = slotItem.value < 0 ? geom.x : geom.x + geom.width;
        this.tooltip.show(anchorX, geom.y + geom.height / 2, slotItem, idx);
      } else {
        this.tooltip.show(geom.x + geom.width / 2, geom.y, slotItem, idx);
      }
    }
  }

  /**
   * 프로그래매틱 하이라이트를 해제합니다.
   */
  public clearHighlight(): void {
    this.highlight(null);
  }

  /**
   * 마우스 드래그 이동 거리에 따라 뷰포트 윈도우를 좌우로 이동(Pan)합니다.
   */
  private handlePan(currentMouseX: number): void {
    const deltaX = currentMouseX - this.dragStartX;
    const step = this.xScale.step();
    if (step <= 0) return;

    const deltaIndex = Math.round(-deltaX / step);
    const [origStart, origEnd] = this.dragStartView;
    const visibleCount = origEnd - origStart;
    const totalCount = this.activeData.length;

    let newStart = origStart + deltaIndex;
    let newEnd = newStart + visibleCount;

    // 경계 범위 보정
    if (newStart < 0) {
      newStart = 0;
      newEnd = visibleCount;
    }
    if (newEnd >= totalCount) {
      newEnd = totalCount - 1;
      newStart = Math.max(0, newEnd - visibleCount);
    }

    this.xScale.setViewport(newStart, newEnd);
    this.render();
  }

  /**
   * 마우스 휠 이벤트 시 커서 위치를 중심으로 뷰포트를 확대/축소(Zoom)합니다.
   */
  private handleZoom(e: WheelEvent): void {
    const [start, end] = this.xScale.getViewport();
    const currentCount = end - start + 1;
    const minPoints = this.options.zoom?.minPoints ?? 5;
    const totalCount = this.activeData.length;
    if (totalCount === 0) return;

    // 휠 아래: 줌아웃(1.15배 확대), 휠 위: 줌인(0.85배 축소)
    const zoomFactor = e.deltaY > 0 ? 1.15 : 0.85;
    let newCount = Math.round(currentCount * zoomFactor);
    newCount = Math.max(Math.min(minPoints, totalCount), Math.min(totalCount, newCount));

    if (newCount === currentCount) return;

    // 마우스 커서의 상대적 위치 비율을 계산하여 커서 위치 중심으로 줌
    const effPadding = this.getEffectivePadding();
    const rect = this.layerManager.getCanvas('interaction').getBoundingClientRect();
    let mouseRatio: number;
    if (this.isHorizontal()) {
      const mouseY = e.clientY - rect.top;
      const plotHeight = Math.max(1, this.height - effPadding.top - effPadding.bottom);
      mouseRatio = Math.max(0, Math.min(1, (mouseY - effPadding.top) / plotHeight));
    } else {
      const mouseX = e.clientX - rect.left;
      const plotWidth = Math.max(1, this.width - effPadding.left - effPadding.right);
      mouseRatio = Math.max(0, Math.min(1, (mouseX - effPadding.left) / plotWidth));
    }

    const change = newCount - currentCount;
    let newStart = Math.round(start - change * mouseRatio);
    let newEnd = newStart + newCount - 1;

    if (newStart < 0) {
      newStart = 0;
      newEnd = Math.min(totalCount - 1, newCount - 1);
    }
    if (newEnd >= totalCount) {
      newEnd = totalCount - 1;
      newStart = Math.max(0, newEnd - newCount + 1);
    }

    this.xScale.setViewport(newStart, newEnd);
    this.render();
  }

  /**
   * 런타임에 차트의 데이터 및 옵션을 동적으로 갱신하고 다시 그립니다.
   */
  public update(options: Partial<BarChartOptions>): void {
    const hasNewData = Boolean(options.data || options.series || options.xLabels);
    const hasModeChange = Boolean(
      options.bar &&
        (options.bar.mode !== undefined ||
          options.bar.stacked !== undefined ||
          options.bar.orientation !== undefined)
    );

    if (options.data !== undefined) {
      this.options.data = options.data;
    }
    if (options.series !== undefined) {
      this.options.series = options.series;
    }
    if (options.xLabels !== undefined) {
      this.options.xLabels = options.xLabels;
    }
    if (options.animation !== undefined) {
      this.options.animation = options.animation;
    }
    if (options.font !== undefined) {
      this.options.font = { ...this.options.font, ...options.font };
    }
    if (options.responsive !== undefined) {
      this.options.responsive = options.responsive;
    }
    if (options.bar || options.labels || options.font) {
      if (options.bar) this.options.bar = { ...this.options.bar, ...options.bar };
      if (options.labels) this.options.labels = { ...this.options.labels, ...options.labels };
      const defaultLabelFont = this.options.font
        ? buildCssFontString(this.options.font, this.options.font.size ?? 11, this.options.font.weight ?? 600)
        : undefined;
      this.barSeries = new BarSeries(
        this.options.bar,
        defaultLabelFont ? { font: defaultLabelFont, ...this.options.labels } : this.options.labels
      );
    }
    if (options.legend !== undefined || options.font !== undefined) {
      if (options.legend !== undefined) this.options.legend = options.legend;
      const nextLegendOpts =
        typeof this.options.legend === 'boolean'
          ? {
              visible: this.options.legend,
              fontFamily: this.options.font?.family,
              fontSize: this.options.font?.size ? this.options.font.size + 1 : undefined,
              fontWeight: this.options.font?.weight,
            }
          : this.options.legend || this.options.font
            ? {
                fontFamily: this.options.font?.family,
                fontSize: this.options.font?.size ? this.options.font.size + 1 : undefined,
                fontWeight: this.options.font?.weight,
                ...this.options.legend,
              }
            : undefined;
      this.legend.updateOptions(nextLegendOpts, this.isMultiSeries());
    }
    if (options.tooltip !== undefined) {
      this.options.tooltip = { ...this.options.tooltip, ...options.tooltip };
      this.tooltip.updateOptions(this.options.tooltip);
    }
    if (options.selection !== undefined) {
      this.options.selection = options.selection;
      const nextSel = normalizeSelectionOptions(options.selection);
      if (typeof options.selection === 'object' && options.selection !== null) {
        if ('selectedIndex' in options.selection) {
          this.selectedIndex = nextSel.selectedIndex;
        }
        if ('selectedSeriesKey' in options.selection) {
          this.selectedSeriesKey = nextSel.selectedSeriesKey;
        }
      } else if (options.selection === false) {
        this.selectedIndex = null;
        this.selectedSeriesKey = null;
      }
    }
    if (options.annotations !== undefined) {
      this.options.annotations = options.annotations;
    }
    if (options.emptyState !== undefined) {
      this.options.emptyState = options.emptyState;
    }
    if (options.grid) this.options.grid = options.grid;
    if (options.xAxis) this.options.xAxis = options.xAxis;
    if (options.yAxis) this.options.yAxis = options.yAxis;
    if (hasNewData || options.bar || options.legend !== undefined) {
      this.syncLegend();
    }
    if (
      hasNewData ||
      hasModeChange ||
      options.legend !== undefined ||
      options.annotations !== undefined ||
      options.yAxis !== undefined
    ) {
      this.initScales();
    }
    if (options.padding) {
      this.padding = { ...this.padding, ...options.padding };
    }

    this.syncScaleRanges();

    this.render(hasNewData || hasModeChange);
  }

  /**
   * 줌/팬 상태를 초기화하여 전체 데이터를 한 화면에 표시합니다.
   */
  public resetZoom(): void {
    this.xScale.setViewport(0, Math.max(0, this.activeData.length - 1));
    this.render(false);
  }

  /**
   * 현재 차트를 피그마(`figma.createNodeFromSvg`)에서 레이어별로 편집 가능한 순수 벡터(SVG) 문자열로 추출합니다.
   * 
   * @param exportOptions 추출 크기, 배경색, 범례/그리드 포함 여부 설정
   * @returns 표준 SVG XML 문자열
   */
  public toSVG(exportOptions?: SvgExportOptions): string {
    const svgW = Math.max(120, exportOptions?.width || this.width || 640);
    const svgH = Math.max(120, exportOptions?.height || this.height || 400);
    const effPadding = this.getEffectivePadding(svgW, svgH);
    const horizontal = this.isHorizontal();

    if (horizontal) {
      this.xScale.range([effPadding.top, Math.max(effPadding.top + 20, svgH - effPadding.bottom)]);
      this.yScale.range([effPadding.left, Math.max(effPadding.left + 20, svgW - effPadding.right)]);
    } else {
      this.xScale.range([effPadding.left, Math.max(effPadding.left + 20, svgW - effPadding.right)]);
      this.yScale.range([Math.max(effPadding.top + 20, svgH - effPadding.bottom), effPadding.top]);
    }

    const defs: string[] = [];
    const body: string[] = [];
    const isEmpty = this.isMultiSeries()
      ? this.activeSeries.length === 0 || this.activeData.length === 0
      : this.activeData.length === 0;

    if (isEmpty && normalizeEmptyStateOptions(this.options.emptyState).enabled) {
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
        effPadding,
        'cartesian',
        emptyFont,
        emptySubFont
      );
      if (emptySvg) body.push(emptySvg);

      if (exportOptions?.includeLegend !== false && this.legend.isVisible()) {
        const legendSvg = buildSvgLegendGroup(
          this.legend.getItems(),
          this.legend.getOptions(),
          svgW,
          svgH
        );
        if (legendSvg) body.push(legendSvg);
      }

      this.syncScaleRanges();
      return wrapSvgDocument({
        width: svgW,
        height: svgH,
        defs,
        body,
        backgroundColor: exportOptions?.backgroundColor,
        backgroundRadius: exportOptions?.backgroundRadius,
      });
    }

    const axisFont = this.options.font ? buildCssFontString(this.options.font, 11, 500) : undefined;
    const annotationFont = this.options.font
      ? buildCssFontString(this.options.font, this.options.font.size ?? 11, 600)
      : undefined;
    const xAxisOpt = axisFont ? { font: axisFont, ...this.options.xAxis } : this.options.xAxis;
    const yAxisOpt = axisFont ? { font: axisFont, ...this.options.yAxis } : this.options.yAxis;

    if (exportOptions?.includeGrid !== false) {
      const gridSvg = buildSvgGridGroup(
        this.options.grid,
        this.yScale,
        svgW,
        effPadding,
        this.xScale,
        svgH,
        this.options.yAxis?.tickCount,
        horizontal
      );
      if (gridSvg) body.push(gridSvg);
    }

    if (exportOptions?.includeAnnotations !== false) {
      const backAnnSvg = buildSvgAnnotationsGroup(
        this.options.annotations,
        'behind',
        this.yScale,
        this.xScale,
        this.activeData,
        svgW,
        svgH,
        effPadding,
        annotationFont,
        horizontal
      );
      if (backAnnSvg) body.push(backAnnSvg);
    }

    const axesSvg = buildSvgAxesGroups(
      xAxisOpt,
      yAxisOpt,
      this.xScale,
      this.yScale,
      this.activeData,
      svgH,
      effPadding,
      horizontal
    );
    if (axesSvg) body.push(axesSvg);

    const barsSvg = this.barSeries.toSvgElements(
      this.activeData,
      this.activeSeries,
      this.isMultiSeries(),
      this.xScale,
      this.yScale,
      defs,
      this.getSelectionSnapshot()
    );
    if (barsSvg) body.push(barsSvg);

    if (exportOptions?.includeAnnotations !== false) {
      const frontAnnSvg = buildSvgAnnotationsGroup(
        this.options.annotations,
        'front',
        this.yScale,
        this.xScale,
        this.activeData,
        svgW,
        svgH,
        effPadding,
        annotationFont,
        horizontal
      );
      if (frontAnnSvg) body.push(frontAnnSvg);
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

    // 원래 캔버스 스케일 범위 복원
    this.syncScaleRanges();

    return wrapSvgDocument({
      width: svgW,
      height: svgH,
      defs,
      body,
      backgroundColor: exportOptions?.backgroundColor,
      backgroundRadius: exportOptions?.backgroundRadius,
    });
  }

  /**
   * 차트 인스턴스를 파괴하고 ResizeObserver 및 DOM 캔버스 자원을 해제합니다.
   */
  public destroy(): void {
    this.animator.cancel();
    if (typeof window !== 'undefined') {
      window.removeEventListener('mouseup', this.boundMouseUp);
    }
    this.resizeObserver?.disconnect();
    this.layerManager.destroy();
    this.tooltip.destroy();
    this.legend.destroy();
    this.clear();
  }
}
