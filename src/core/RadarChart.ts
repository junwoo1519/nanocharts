/**
 * @fileoverview 방사형(Radar / Spider) 차트 메인 클래스 (RadarChart)
 *
 * nanocharts의 방사형(거미줄) 차트 최상위 오케스트레이터입니다.
 *
 * [주요 특징]
 * 1. 단일 시리즈(`data`) 및 다중 시리즈 비교(`series` + `xLabels`) 모두 지원
 * 2. 다각형(`'polygon'`) / 동심원(`'circle'`) 격자 및 직선(`'linear'`) / 부드러운 곡선(`'smooth'`) 전환
 * 3. 3단 멀티 레이어 Canvas(`background` 격자, `series` 다각형, `interaction` 호버 강조)로 60fps 보장
 * 4. 각도·거리 기반 정밀 히트 테스팅, 통합/단일 툴팁, 클릭 선택/디밍, 범례 토글, 빈 상태 및 Figma SVG 추출 지원
 */

import type {
  ChartSelectionState,
  DataItem,
  HighlightOptions,
  LegendItem,
  Padding,
  RadarChartOptions,
  RadarPointGeometry,
  SvgExportOptions,
  TooltipEntry,
} from '../types';
import { LayerManager } from './LayerManager';
import { EventEmitter } from './EventEmitter';
import { Animator } from './Animator';
import { Tooltip } from '../components/Tooltip';
import { Legend } from '../components/Legend';
import { EmptyState, normalizeEmptyStateOptions } from '../components/EmptyState';
import {
  NormalizedRadarSeries,
  RadarLayoutGeometry,
  RadarSeries,
} from '../series/RadarSeries';
import { buildSvgEmptyStateGroup, buildSvgLegendGroup, wrapSvgDocument } from '../utils/svg';
import { normalizeResponsiveOptions, resolveContainerDimensions } from '../utils/responsive';
import { buildCssFontString, resolveColor } from '../utils/tokens';
import { normalizeSelectionOptions } from '../utils/selection';

/**
 * RadarChart 이벤트 맵 (IDE 자동완성 및 페이로드 타입 추론용)
 */
export interface RadarChartEventMap {
  hover: {
    item: DataItem;
    index: number;
    axisLabel: string;
    seriesKey?: string | null;
    point: RadarPointGeometry;
  } | null;
  click: {
    item: DataItem;
    index: number;
    axisLabel: string;
    seriesKey?: string | null;
    point: RadarPointGeometry;
  };
  select: {
    item: DataItem;
    index: number;
    axisLabel: string;
    seriesKey?: string | null;
    point: RadarPointGeometry;
  } | null;
  resize: { width: number; height: number; isCompact: boolean };
  legendToggle: { item: LegendItem; active: boolean };
}

export class RadarChart extends EventEmitter<RadarChartEventMap> {
  private container: HTMLElement;
  private options: RadarChartOptions;
  private layerManager: LayerManager;
  private tooltip: Tooltip;
  private legend: Legend;
  private radarSeries: RadarSeries;

  private width: number = 0;
  private height: number = 0;
  private padding: Padding;

  private axisLabels: string[] = [];
  private allNormalizedSeries: NormalizedRadarSeries[] = [];
  private activeSeries: NormalizedRadarSeries[] = [];
  private layout: RadarLayoutGeometry | null = null;

  private resizeObserver: ResizeObserver | null = null;
  private animator: Animator = new Animator();
  private hasRenderedOnce: boolean = false;

  private hoveredAxisIndex: number | null = null;
  private hoveredSeriesKey: string | null = null;
  private hoveredLegendKey: string | null = null;
  private selectedIndex: number | null = null;
  private selectedSeriesKey: string | null = null;

  constructor(container: string | HTMLElement, options: RadarChartOptions) {
    super();

    if (typeof window === 'undefined' || typeof document === 'undefined') {
      throw new Error('[nanocharts] RadarChart can only be initialized in a browser environment.');
    }

    const el =
      typeof container === 'string' ? document.querySelector<HTMLElement>(container) : container;
    if (!el) {
      throw new Error(`Invalid container element or selector: ${container}`);
    }
    this.container = el;
    this.options = { ...options };

    const initSel = normalizeSelectionOptions(options.selection);
    this.selectedIndex = initSel.selectedIndex;
    this.selectedSeriesKey = initSel.selectedSeriesKey;

    this.padding = {
      top: 24,
      right: 24,
      bottom: 24,
      left: 24,
      ...options.padding,
    };

    this.layerManager = new LayerManager(this.container);
    this.tooltip = new Tooltip(this.container, options.tooltip);

    const defaultFont = this.resolveDefaultFont();
    this.radarSeries = new RadarSeries(
      options.radar,
      options.points,
      options.labels,
      defaultFont
    );

    const hasMultiSeries = Boolean(options.series && options.series.length > 0);
    this.legend = new Legend(
      this.container,
      this.resolveLegendOptions(options.legend),
      {
        onToggle: (item, active) => {
          this.hoveredAxisIndex = null;
          this.hoveredSeriesKey = null;
          this.tooltip.hide();
          this.emit('legendToggle', { item, active });
          this.render(true);
        },
        onHover: (legendItem) => {
          this.hoveredLegendKey = legendItem?.key ?? null;
          this.renderSeriesOnly();
        },
      },
      hasMultiSeries
    );

    this.normalizeDatasets();
    this.syncLegend();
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
              1.25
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

    const initialDims = resolveContainerDimensions(this.container, this.options.responsive, 1.25);
    if (initialDims.width > 0 && initialDims.height > 0) {
      this.resize(initialDims.width, initialDims.height);
    }
  }

  private resolveDefaultFont(): string | undefined {
    if (!this.options.font) return undefined;
    return buildCssFontString(
      this.options.font,
      this.options.font.size ?? 11,
      this.options.font.weight ?? 600
    );
  }

  private isMultiSeriesMode(): boolean {
    return Boolean(this.options.series && this.options.series.length > 0);
  }

  private resolveLegendOptions(legendOpt?: RadarChartOptions['legend']) {
    const fontFields = this.options.font
      ? {
          fontFamily: this.options.font.family,
          fontSize: this.options.font.size ? this.options.font.size + 1 : undefined,
          fontWeight: this.options.font.weight,
        }
      : {};
    if (typeof legendOpt === 'boolean') {
      return {
        visible: legendOpt,
        position: 'bottom' as const,
        align: 'center' as const,
        markerShape: 'circle' as const,
        ...fontFields,
      };
    }
    return {
      position: 'bottom' as const,
      align: 'center' as const,
      markerShape: 'circle' as const,
      ...fontFields,
      ...legendOpt,
    };
  }

  /**
   * 단일 `data` 또는 다중 `series` 입력을 일관된 `axisLabels`와 `allNormalizedSeries`로 정규화합니다.
   */
  private normalizeDatasets(): void {
    const baseFillOpacity = this.options.radar?.fillOpacity ?? 0.22;
    const baseLineWidth = this.options.radar?.lineWidth ?? 2;
    const baseShowPoints = this.options.points?.visible !== false;

    if (this.options.series && this.options.series.length > 0) {
      const maxLen = Math.max(
        this.options.xLabels?.length || 0,
        ...this.options.series.map((s) => (Array.isArray(s.data) ? s.data.length : 0))
      );

      const labels: string[] = [];
      for (let i = 0; i < maxLen; i++) {
        let lbl = this.options.xLabels?.[i];
        if (!lbl) {
          for (const s of this.options.series) {
            const raw = s.data?.[i];
            if (raw && typeof raw === 'object' && raw.label) {
              lbl = raw.label;
              break;
            }
          }
        }
        labels.push(lbl || `항목 ${i + 1}`);
      }
      this.axisLabels = labels;

      this.allNormalizedSeries = this.options.series.map((s, idx) => {
        const key = String(s.id ?? s.name ?? `series-${idx}`);
        const color = this.radarSeries.resolveSeriesColor(idx, s.color);
        const fillColor = s.fillColor ? resolveColor(s.fillColor) : color;
        const fillOpacity =
          typeof s.fillOpacity === 'number' && Number.isFinite(s.fillOpacity)
            ? Math.max(0, Math.min(1, s.fillOpacity))
            : Math.max(0, Math.min(1, baseFillOpacity));
        const lineWidth =
          typeof s.lineWidth === 'number' && Number.isFinite(s.lineWidth)
            ? Math.max(0.5, s.lineWidth)
            : Math.max(0.5, baseLineWidth);

        const items: DataItem[] = [];
        for (let i = 0; i < maxLen; i++) {
          const raw = s.data?.[i];
          if (typeof raw === 'number') {
            items.push({ label: labels[i], value: Number.isFinite(raw) ? raw : 0 });
          } else if (raw && typeof raw === 'object') {
            items.push({
              ...raw,
              label: raw.label || labels[i],
              value: Number.isFinite(raw.value) ? raw.value : 0,
            });
          } else {
            items.push({ label: labels[i], value: 0 });
          }
        }

        return {
          key,
          name: s.name || `Series ${idx + 1}`,
          data: items,
          color,
          fillColor,
          fillOpacity,
          lineWidth,
          dash: s.dash,
          showPoints: s.showPoints ?? baseShowPoints,
        };
      });
    } else {
      const rawData = this.options.data || [];
      this.axisLabels = rawData.map((d, i) => d.label || this.options.xLabels?.[i] || `항목 ${i + 1}`);
      if (rawData.length === 0) {
        this.allNormalizedSeries = [];
        return;
      }

      const color = this.radarSeries.resolveSeriesColor(0, rawData[0]?.color);
      this.allNormalizedSeries = [
        {
          key: 'default',
          name: rawData[0]?.category || '데이터',
          data: rawData.map((d, i) => ({
            ...d,
            label: this.axisLabels[i],
            value: Number.isFinite(d.value) ? d.value : 0,
          })),
          color,
          fillColor: color,
          fillOpacity: Math.max(0, Math.min(1, baseFillOpacity)),
          lineWidth: Math.max(0.5, baseLineWidth),
          showPoints: baseShowPoints,
        },
      ];
    }
  }

  private syncLegend(): void {
    const items: LegendItem[] = this.allNormalizedSeries.map((s) => ({
      key: s.key,
      label: s.name,
      color: s.color,
    }));
    this.legend.setItems(items);
  }

  private getActiveSeriesList(): NormalizedRadarSeries[] {
    if (!this.isMultiSeriesMode()) {
      return this.allNormalizedSeries.filter((s) => this.legend.isKeyActive(s.key));
    }
    return this.allNormalizedSeries.filter((s) => this.legend.isKeyActive(s.key));
  }

  public getEffectivePadding(targetW?: number, targetH?: number): Padding {
    const w = targetW || this.width || 560;
    const h = targetH || this.height || 400;
    const reserved = this.legend.getReservedPadding();
    const wScale = Math.max(0.65, Math.min(1.0, ((w - 200) / (600 - 200)) * 0.35 + 0.65));
    const hScale = Math.max(0.65, Math.min(1.0, ((h - 160) / (380 - 160)) * 0.35 + 0.65));
    const padScale = Math.min(wScale, hScale);
    return {
      top: Math.round(this.padding.top * padScale) + (reserved.top ?? 0),
      right: Math.round(this.padding.right * padScale) + (reserved.right ?? 0),
      bottom: Math.round(this.padding.bottom * padScale) + (reserved.bottom ?? 0),
      left: Math.round(this.padding.left * padScale) + (reserved.left ?? 0),
    };
  }

  public resize(width: number, height: number): void {
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
      return;
    }
    this.width = width;
    this.height = height;
    this.layerManager.resize(width, height);

    const resp = normalizeResponsiveOptions(this.options.responsive, 1.25);
    const isCompact = resp.enabled && width < resp.compactBreakpoint;
    if (resp.onResize) {
      resp.onResize(width, height, isCompact);
    }
    this.emit('resize', { width, height, isCompact });

    const shouldAnimate = !this.hasRenderedOnce;
    this.hasRenderedOnce = true;
    this.render(shouldAnimate);
  }

  private getActiveSelectionState(): {
    selectedIndex: number | null;
    selectedSeriesKey: string | null;
    dimOpacity: number;
  } {
    const selOpts = normalizeSelectionOptions(this.options.selection);
    const validIndex =
      this.selectedIndex !== null &&
      this.selectedIndex >= 0 &&
      this.selectedIndex < this.axisLabels.length
        ? this.selectedIndex
        : null;
    const validSeriesKey =
      this.selectedSeriesKey !== null &&
      this.activeSeries.some((s) => s.key === this.selectedSeriesKey)
        ? this.selectedSeriesKey
        : null;
    return {
      selectedIndex: validIndex,
      selectedSeriesKey: validSeriesKey,
      dimOpacity: selOpts.dimOpacity,
    };
  }

  public render(animate: boolean = false): void {
    if (this.width <= 0 || this.height <= 0) return;

    this.activeSeries = this.getActiveSeriesList();
    const effPadding = this.getEffectivePadding(this.width, this.height);

    if (
      (this.axisLabels.length === 0 || this.activeSeries.length === 0) &&
      normalizeEmptyStateOptions(this.options.emptyState).enabled
    ) {
      this.animator.cancel();
      this.layout = null;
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
        effPadding,
        'radar',
        emptyFont,
        emptySubFont
      );
      return;
    }

    if (this.axisLabels.length === 0 || this.activeSeries.length === 0) {
      this.animator.cancel();
      this.layout = null;
      this.layerManager.clear('background');
      this.layerManager.clear('series');
      this.layerManager.clear('interaction');
      return;
    }

    // 1. 배경 거미줄 격자 및 축 라벨(정적 레이어) 먼저 1회 렌더링
    const fullLayout = this.radarSeries.calculateLayout(
      this.activeSeries,
      this.axisLabels,
      this.width,
      this.height,
      effPadding,
      1
    );
    const bgCtx = this.layerManager.getContext('background');
    this.layerManager.clear('background');
    this.radarSeries.renderBackground(bgCtx, fullLayout);

    const seriesCtx = this.layerManager.getContext('series');
    const selState = this.getActiveSelectionState();

    // 2. 시리즈 다각형 렌더링 (애니메이션 또는 즉시)
    if (animate && this.options.animation !== false) {
      this.layerManager.clear('interaction');
      this.animator.start(this.options.animation, (progress) => {
        const frameLayout = this.radarSeries.calculateLayout(
          this.activeSeries,
          this.axisLabels,
          this.width,
          this.height,
          effPadding,
          progress
        );
        this.layout = frameLayout;
        this.layerManager.clear('series');
        this.radarSeries.renderSeries(seriesCtx, frameLayout, {
          hoveredLegendKey: this.hoveredLegendKey,
          selectedIndex: selState.selectedIndex,
          selectedSeriesKey: selState.selectedSeriesKey,
          dimOpacity: selState.dimOpacity,
          animationProgress: progress,
        });
        if (progress >= 1) {
          this.layout = fullLayout;
          this.renderInteractionLayer();
        }
      });
    } else {
      this.animator.cancel();
      this.layout = fullLayout;
      this.layerManager.clear('series');
      this.radarSeries.renderSeries(seriesCtx, fullLayout, {
        hoveredLegendKey: this.hoveredLegendKey,
        selectedIndex: selState.selectedIndex,
        selectedSeriesKey: selState.selectedSeriesKey,
        dimOpacity: selState.dimOpacity,
        animationProgress: 1,
      });
      this.renderInteractionLayer();
    }
  }

  private renderSeriesOnly(): void {
    if (!this.layout) return;
    const seriesCtx = this.layerManager.getContext('series');
    const selState = this.getActiveSelectionState();
    this.layerManager.clear('series');
    this.radarSeries.renderSeries(seriesCtx, this.layout, {
      hoveredLegendKey: this.hoveredLegendKey,
      selectedIndex: selState.selectedIndex,
      selectedSeriesKey: selState.selectedSeriesKey,
      dimOpacity: selState.dimOpacity,
      animationProgress: 1,
    });
  }

  private renderInteractionLayer(): void {
    this.layerManager.clear('interaction');
    if (!this.layout || this.hoveredAxisIndex === null) return;
    const interactionCtx = this.layerManager.getContext('interaction');
    this.radarSeries.renderInteraction(
      interactionCtx,
      this.layout,
      this.hoveredAxisIndex,
      this.hoveredSeriesKey
    );
  }

  /**
   * 중심에서 바깥으로 확장되는 애니메이션을 처음부터 다시 재생합니다.
   */
  public replayAnimation(): void {
    this.render(true);
  }

  private setupInteractions(): void {
    const interactionCanvas = this.layerManager.getCanvas('interaction');

    interactionCanvas.addEventListener('mousemove', (e) => {
      const rect = interactionCanvas.getBoundingClientRect();
      this.handleHover(e.clientX - rect.left, e.clientY - rect.top);
    });

    interactionCanvas.addEventListener('click', (e) => {
      const rect = interactionCanvas.getBoundingClientRect();
      this.handleClick(e.clientX - rect.left, e.clientY - rect.top);
    });

    interactionCanvas.addEventListener('mouseleave', (e) => {
      if (this.tooltip.isInteractive() && this.tooltip.contains(e.relatedTarget)) {
        return;
      }
      if (this.hoveredAxisIndex !== null || this.hoveredSeriesKey !== null) {
        this.hoveredAxisIndex = null;
        this.hoveredSeriesKey = null;
        this.renderInteractionLayer();
        this.emit('hover', null);
      }
      this.legend.setHoveredKey(null);
      this.tooltip.hide();
    });

    const onTouch = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const touch = e.touches[0];
      const rect = interactionCanvas.getBoundingClientRect();
      this.handleHover(touch.clientX - rect.left, touch.clientY - rect.top);
    };
    interactionCanvas.addEventListener('touchstart', onTouch, { passive: true });
    interactionCanvas.addEventListener('touchmove', onTouch, { passive: true });
  }

  /**
   * 마우스 좌표로부터 가장 가까운 축(axisIndex)과 시리즈(seriesKey)를 검출합니다.
   */
  private hitTest(
    mouseX: number,
    mouseY: number
  ): { axisIndex: number; seriesKey: string; point: RadarPointGeometry } | null {
    if (!this.layout || this.layout.series.length === 0 || this.layout.axisCount === 0) {
      return null;
    }

    const { cx, cy, maxRadius, angles, series } = this.layout;
    const dx = mouseX - cx;
    const dy = mouseY - cy;
    const distFromCenter = Math.sqrt(dx * dx + dy * dy);
    if (distFromCenter > maxRadius + 28) {
      return null;
    }

    // 1순위: 실제 꼭짓점 포인트에 직접 근접한 경우 (반경 16px 이내)
    let closestPt: RadarPointGeometry | null = null;
    let minPtDist = 16;
    for (const s of series) {
      for (const pt of s.points) {
        const d = Math.hypot(mouseX - pt.x, mouseY - pt.y);
        if (d < minPtDist) {
          minPtDist = d;
          closestPt = pt;
        }
      }
    }
    if (closestPt) {
      return {
        axisIndex: closestPt.axisIndex,
        seriesKey: closestPt.seriesKey,
        point: closestPt,
      };
    }

    // 2순위: 방사 영역 내부라면 각도로 가장 가까운 축 선택 후, 그 축 위에서 가장 가까운 시리즈 선택
    const mouseAngle = Math.atan2(dy, dx);
    let bestAxis = 0;
    let minAngleDiff = Infinity;
    for (let i = 0; i < angles.length; i++) {
      let diff = Math.abs(mouseAngle - angles[i]);
      if (diff > Math.PI) diff = Math.PI * 2 - diff;
      if (diff < minAngleDiff) {
        minAngleDiff = diff;
        bestAxis = i;
      }
    }

    let bestPt: RadarPointGeometry | null = null;
    let bestDist = Infinity;
    for (const s of series) {
      const pt = s.points[bestAxis];
      if (!pt) continue;
      const d = Math.hypot(mouseX - pt.x, mouseY - pt.y);
      if (d < bestDist) {
        bestDist = d;
        bestPt = pt;
      }
    }

    if (!bestPt) return null;
    return {
      axisIndex: bestAxis,
      seriesKey: bestPt.seriesKey,
      point: bestPt,
    };
  }

  private showRadarTooltip(axisIndex: number, primarySeriesKey: string | null): void {
    if (!this.layout || axisIndex < 0 || axisIndex >= this.layout.axisCount) return;

    const { series, axisLabels } = this.layout;
    const axisLabel = axisLabels[axisIndex];
    const primarySeries =
      series.find((s) => s.key === primarySeriesKey) || series[0];
    const anchorPt = primarySeries?.points[axisIndex];
    if (!anchorPt) return;

    const useShared = series.length > 1 && this.options.tooltip?.shared !== false;
    if (useShared) {
      const entries: TooltipEntry[] = series
        .map((s) => {
          const pt = s.points[axisIndex];
          if (!pt) return null;
          return {
            seriesKey: s.key,
            seriesName: s.name,
            color: s.color,
            value: pt.value,
            item: pt.item,
            highlighted: primarySeriesKey === s.key,
          };
        })
        .filter((e): e is NonNullable<typeof e> => e !== null);

      this.tooltip.showMulti(anchorPt.x, anchorPt.y, axisLabel, entries, axisIndex);
    } else {
      this.tooltip.show(
        anchorPt.x,
        anchorPt.y,
        {
          ...anchorPt.item,
          label: series.length > 1 ? `${primarySeries.name} · ${axisLabel}` : axisLabel,
        },
        axisIndex
      );
    }
  }

  private handleHover(mouseX: number, mouseY: number): void {
    const hit = this.hitTest(mouseX, mouseY);
    if (hit) {
      const changed =
        this.hoveredAxisIndex !== hit.axisIndex || this.hoveredSeriesKey !== hit.seriesKey;
      if (changed) {
        this.hoveredAxisIndex = hit.axisIndex;
        this.hoveredSeriesKey = hit.seriesKey;
        this.renderInteractionLayer();
        if (this.isMultiSeriesMode()) {
          this.legend.setHoveredKey(hit.seriesKey);
        }
        this.emit('hover', {
          item: hit.point.item,
          index: hit.axisIndex,
          axisLabel: hit.point.axisLabel,
          seriesKey: this.isMultiSeriesMode() ? hit.seriesKey : null,
          point: hit.point,
        });
      }
      this.showRadarTooltip(hit.axisIndex, hit.seriesKey);
    } else if (this.hoveredAxisIndex !== null || this.hoveredSeriesKey !== null) {
      this.hoveredAxisIndex = null;
      this.hoveredSeriesKey = null;
      this.renderInteractionLayer();
      this.legend.setHoveredKey(null);
      this.tooltip.hide();
      this.emit('hover', null);
    }
  }

  private handleClick(mouseX: number, mouseY: number): void {
    const selOpts = normalizeSelectionOptions(this.options.selection);
    const hit = this.hitTest(mouseX, mouseY);
    if (!hit) {
      if (selOpts.enabled && (this.selectedIndex !== null || this.selectedSeriesKey !== null)) {
        this.setSelected(null);
      }
      return;
    }

    const nextSeriesKey = this.isMultiSeriesMode() ? hit.seriesKey : null;
    this.emit('click', {
      item: hit.point.item,
      index: hit.axisIndex,
      axisLabel: hit.point.axisLabel,
      seriesKey: nextSeriesKey,
      point: hit.point,
    });

    if (selOpts.enabled) {
      const isSame =
        this.selectedIndex === hit.axisIndex && this.selectedSeriesKey === nextSeriesKey;
      if (selOpts.toggle && isSame) {
        this.setSelected(null);
      } else {
        this.setSelected(hit.axisIndex, nextSeriesKey);
      }
    }
  }

  /**
   * 선택 상태(선택 꼭짓점·시리즈 강조 + 비선택 디밍)를 프로그래매틱하게 설정하거나 해제(`null`)합니다.
   */
  public setSelected(index: number | null, seriesKey?: string | null): void {
    const selOpts = normalizeSelectionOptions(this.options.selection);
    if (
      index === null ||
      !Number.isFinite(index) ||
      index < 0 ||
      index >= this.axisLabels.length ||
      !this.layout ||
      this.layout.series.length === 0
    ) {
      const changed = this.selectedIndex !== null || this.selectedSeriesKey !== null;
      this.selectedIndex = null;
      this.selectedSeriesKey = null;
      if (changed) {
        this.renderSeriesOnly();
        this.emit('select', null);
        selOpts.onChange?.(null);
      }
      return;
    }

    const idx = Math.floor(index);
    const resolvedSeriesKey = this.isMultiSeriesMode()
      ? seriesKey !== undefined
        ? seriesKey
        : null
      : null;

    this.selectedIndex = idx;
    this.selectedSeriesKey = resolvedSeriesKey;
    this.renderSeriesOnly();

    const targetSeries =
      this.layout.series.find((s) => s.key === resolvedSeriesKey) || this.layout.series[0];
    const targetPt = targetSeries?.points[idx];
    if (targetPt) {
      this.emit('select', {
        item: targetPt.item,
        index: idx,
        axisLabel: targetPt.axisLabel,
        seriesKey: resolvedSeriesKey,
        point: targetPt,
      });
      selOpts.onChange?.({
        index: idx,
        item: targetPt.item,
        seriesKey: resolvedSeriesKey,
      });
    }
  }

  /**
   * 현재 선택된 축/시리즈 상태를 반환합니다.
   */
  public getSelected(): ChartSelectionState | null {
    if (
      this.selectedIndex === null ||
      !this.layout ||
      this.selectedIndex < 0 ||
      this.selectedIndex >= this.layout.axisCount ||
      this.layout.series.length === 0
    ) {
      return null;
    }
    const targetSeries =
      this.layout.series.find((s) => s.key === this.selectedSeriesKey) || this.layout.series[0];
    const pt = targetSeries?.points[this.selectedIndex];
    if (!pt) return null;
    return {
      index: this.selectedIndex,
      item: pt.item,
      seriesKey: this.selectedSeriesKey,
    };
  }

  /**
   * 외부에서 특정 축 인덱스를 프로그래매틱하게 하이라이트합니다 (`syncChartHighlights` 호환).
   */
  public highlight(index: number | null, options?: HighlightOptions): void {
    if (
      index === null ||
      !Number.isFinite(index) ||
      !this.layout ||
      index < 0 ||
      index >= this.layout.axisCount
    ) {
      if (this.hoveredAxisIndex !== null || this.hoveredSeriesKey !== null) {
        this.hoveredAxisIndex = null;
        this.hoveredSeriesKey = null;
        this.renderInteractionLayer();
      }
      this.legend.setHoveredKey(null);
      this.tooltip.hide();
      return;
    }

    const idx = Math.floor(index);
    const sKey = options?.seriesKey ?? null;
    this.hoveredAxisIndex = idx;
    this.hoveredSeriesKey = sKey;
    this.renderInteractionLayer();
    if (sKey && this.isMultiSeriesMode()) {
      this.legend.setHoveredKey(sKey);
    }
    if (options?.showTooltip) {
      this.showRadarTooltip(idx, sKey);
    }
  }

  /**
   * 프로그래매틱 하이라이트를 해제합니다.
   */
  public clearHighlight(): void {
    this.highlight(null);
  }

  public update(options: Partial<RadarChartOptions>): void {
    const hasNewData = Boolean(options.data || options.series || options.xLabels);
    if (options.data !== undefined) this.options.data = options.data;
    if (options.series !== undefined) this.options.series = options.series;
    if (options.xLabels !== undefined) this.options.xLabels = options.xLabels;
    if (options.animation !== undefined) this.options.animation = options.animation;
    if (options.font !== undefined) this.options.font = { ...this.options.font, ...options.font };
    if (options.responsive !== undefined) this.options.responsive = options.responsive;
    if (options.padding) this.padding = { ...this.padding, ...options.padding };

    if (options.radar) {
      this.options.radar = {
        ...this.options.radar,
        ...options.radar,
        grid: options.radar.grid
          ? { ...this.options.radar?.grid, ...options.radar.grid }
          : this.options.radar?.grid,
        axisLabels: options.radar.axisLabels
          ? { ...this.options.radar?.axisLabels, ...options.radar.axisLabels }
          : this.options.radar?.axisLabels,
        tickLabels: options.radar.tickLabels
          ? { ...this.options.radar?.tickLabels, ...options.radar.tickLabels }
          : this.options.radar?.tickLabels,
      };
    }
    if (options.points) {
      this.options.points = { ...this.options.points, ...options.points };
    }
    if (options.labels) {
      this.options.labels = { ...this.options.labels, ...options.labels };
    }

    this.radarSeries.updateOptions(
      this.options.radar,
      this.options.points,
      this.options.labels,
      this.resolveDefaultFont()
    );

    if (options.legend !== undefined || options.font !== undefined || hasNewData) {
      if (options.legend !== undefined) this.options.legend = options.legend;
      this.legend.updateOptions(
        this.resolveLegendOptions(this.options.legend),
        this.isMultiSeriesMode()
      );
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

    if (options.emptyState !== undefined) {
      this.options.emptyState = options.emptyState;
    }

    this.normalizeDatasets();
    if (hasNewData || options.radar || options.legend !== undefined) {
      this.syncLegend();
    }

    this.render(hasNewData);
  }

  /**
   * 현재 방사형 차트를 피그마(`figma.createNodeFromSvg`)에서 레이어별로 편집 가능한 순수 벡터(SVG) 문자열로 추출합니다.
   */
  public toSVG(exportOptions?: SvgExportOptions): string {
    const svgW = exportOptions?.width || this.width || 560;
    const svgH = exportOptions?.height || this.height || 420;

    const activeSeries = this.getActiveSeriesList();
    const effPadding = this.getEffectivePadding(svgW, svgH);
    const body: string[] = [];

    if (
      (this.axisLabels.length === 0 || activeSeries.length === 0) &&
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
        effPadding,
        'radar',
        emptyFont,
        emptySubFont
      );
      if (emptySvg) body.push(emptySvg);
    } else if (this.axisLabels.length > 0 && activeSeries.length > 0) {
      const exportLayout = this.radarSeries.calculateLayout(
        activeSeries,
        this.axisLabels,
        svgW,
        svgH,
        effPadding,
        1
      );
      const selState = this.getActiveSelectionState();
      const radarSvg = this.radarSeries.toSvgElements(exportLayout, {
        includeGrid: exportOptions?.includeGrid !== false,
        selectedIndex: selState.selectedIndex,
        selectedSeriesKey: selState.selectedSeriesKey,
        dimOpacity: selState.dimOpacity,
      });
      if (radarSvg) body.push(radarSvg);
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
      defs: [],
      body,
      backgroundColor: exportOptions?.backgroundColor,
      backgroundRadius: exportOptions?.backgroundRadius,
    });
  }

  public destroy(): void {
    this.animator.cancel();
    this.resizeObserver?.disconnect();
    this.layerManager.destroy();
    this.tooltip.destroy();
    this.legend.destroy();
    this.clear();
  }
}
