import type { ChartSelectionState, HighlightOptions, SelectionOptions } from '../types';

/**
 * 정규화된 선택(Selection) 설정 인터페이스
 */
export interface NormalizedSelectionOptions {
  enabled: boolean;
  dimOpacity: number;
  toggle: boolean;
  selectedIndex: number | null;
  selectedSeriesKey: string | null;
  onChange?: (selection: ChartSelectionState | null) => void;
}

/**
 * 시리즈 렌더러에 전달되는 선택·디밍 상태 스냅샷
 */
export interface SeriesSelectionSnapshot {
  index: number;
  seriesKey?: string | null;
  dimOpacity: number;
}

/**
 * 사용자 `selection` 옵션(`boolean | SelectionOptions`)을 안전하게 정규화합니다.
 */
export function normalizeSelectionOptions(
  opt?: boolean | SelectionOptions
): NormalizedSelectionOptions {
  if (!opt) {
    return {
      enabled: false,
      dimOpacity: 0.28,
      toggle: true,
      selectedIndex: null,
      selectedSeriesKey: null,
    };
  }
  if (opt === true) {
    return {
      enabled: true,
      dimOpacity: 0.28,
      toggle: true,
      selectedIndex: null,
      selectedSeriesKey: null,
    };
  }
  const rawDim = opt.dimOpacity;
  const dimOpacity =
    typeof rawDim === 'number' && Number.isFinite(rawDim)
      ? Math.max(0.05, Math.min(1, rawDim))
      : 0.28;
  const rawIndex = opt.selectedIndex;
  const selectedIndex =
    typeof rawIndex === 'number' && Number.isFinite(rawIndex) && rawIndex >= 0
      ? Math.floor(rawIndex)
      : null;

  return {
    enabled: opt.enabled !== false,
    dimOpacity,
    toggle: opt.toggle !== false,
    selectedIndex,
    selectedSeriesKey: opt.selectedSeriesKey ?? null,
    onChange: opt.onChange,
  };
}

/**
 * 여러 차트 인스턴스의 호버(크로스헤어/하이라이트)를 상호 동기화합니다.
 * 반환되는 해제 함수를 호출하면 모든 동기화 리스너가 정리됩니다.
 *
 * @example
 * ```ts
 * const unsync = syncChartHighlights([revenueChart, ordersChart]);
 * // 해제 시: unsync();
 * ```
 */
export function syncChartHighlights(
  charts: Array<{
    on(event: 'hover', handler: (payload: { index: number } | null) => void): () => void;
    highlight(index: number | null, options?: HighlightOptions): void;
  }>,
  options?: HighlightOptions
): () => void {
  const unsubscribers: Array<() => void> = [];

  for (let i = 0; i < charts.length; i++) {
    const source = charts[i];
    const unsub = source.on('hover', (payload) => {
      const targetIndex = payload ? payload.index : null;
      for (let j = 0; j < charts.length; j++) {
        if (j === i) continue;
        charts[j].highlight(targetIndex, options);
      }
    });
    unsubscribers.push(unsub);
  }

  return () => {
    for (const unsub of unsubscribers) {
      unsub();
    }
  };
}
