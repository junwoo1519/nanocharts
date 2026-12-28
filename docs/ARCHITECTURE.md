# 아키텍처 명세서 (`docs/ARCHITECTURE.md`)

> **문서 목적:** `@ju9nu7/nanocharts` (`v1.0.1`)의 폴더 구조, 데이터에서 렌더링·인터랙션·SVG 추출로 이어지는 핵심 파이프라인, 내부 상태 관리 및 60fps 최적화 구조를 정리합니다.

---

## 1. 모듈 계층 및 폴더 구조

```
src/
├── index.ts                # Public Export 진입점
├── types/index.ts          # 전역 타입 및 인터페이스 단일 진실 원천(SSOT)
├── core/                   # 오케스트레이터 & 인프라 (MixedChart(Chart), Chart(BarChart), LineChart, PieChart, DonutChart, FunnelChart, RadarChart, LayerManager, Animator, EventEmitter)
├── scale/                  # 데이터 ↔ 픽셀 좌표 변환 엔진 (Scale, LinearScale, BandScale)
├── series/                 # 순수 Canvas 2D 도형 및 SVG 직렬화 렌더러 (BarSeries, LineSeries, PieSeries, FunnelSeries, RadarSeries)
├── components/             # 보조 시각화 및 DOM 인터랙션 컴포넌트 (Axis, Grid, Annotations, EmptyState, Tooltip, Legend)
└── utils/                  # 드로잉(canvas), 디자인 토큰(tokens), 반응형(responsive), 선택/동기화(selection), SVG 직렬화(svg)
```

---

## 2. 핵심 렌더링 & 인터랙션 파이프라인

```mermaid
flowchart LR
    A["Raw Data (data / series / xLabels)"] --> B["Normalization & Legend Filter"]
    B --> C["Scale & Geometry (BandScale / LinearScale / Slices / Stages)"]
    C --> D["3-Layer Canvas Render (Background / Series / Interaction)"]
    D --> E["Interaction (O(1) Invert / Polar / Ray-casting)"]
    C --> F["SVG Export (toSVG -> Figma Vector)"]
```

### 단계별 동작 흐름

1. **Raw Data → Normalization & Legend Filter**
   - `BarChart`·`LineChart`의 다중 시리즈(`series`)는 `normalizeMultiSeries()`에서 `maxLen` 기준으로 슬롯 길이를 맞추고 `number | DataItem`을 표준 `DataItem` 배열로 정규화합니다.
   - `Legend`의 `hiddenKeys` (`Set<string>`)를 기준으로 `activeData` 또는 `activeSeries`를 필터링합니다.
2. **Scale & Geometry 계산**
   - **직교 좌표계 차트 (`Chart`, `BarChart`, `LineChart`)**:
     - `BandScale`: `setDomainCount(slotCount)`와 `range([eff.left, width - eff.right])`로 카테고리 슬롯 및 뷰포트 윈도우(`[viewStart, viewEnd]`)를 관리합니다 (`BarChart`의 `bar.orientation: 'horizontal'`에서는 세로 `[eff.top, height - eff.bottom]`으로 자동 스왑).
     - `LinearScale`: `applyYAxisDomain()`으로 `yAxis.min`/`max` 고정 또는 상하 10% 여유 + `.nice(tickCount)` 도메인을 보정하고, `range([height - eff.bottom, eff.top])`로 수치 축 픽셀 매핑을 수행합니다 (`horizontal` 바 모드에서는 가로 `[eff.left, width - eff.right]`로 자동 스왑). `Chart`에서는 `yAxisIndex: 1` 시리즈가 존재하거나 `rightYAxis.visible: true`일 때 우측 보조 스케일(`rightYScale`)과 `Axis.renderRightYAxis()`를 함께 구동합니다. `yAxis.tickCount`는 `Axis`, `Grid`, `computeResponsivePadding`에 공통 전달되어 눈금과 격자선이 1:1 정렬됩니다.
     - `LineChart`의 `stacked: true` 모드에서는 `initScales()` 시점에 각 시리즈의 `baseValues[]`와 `stackedValues[]`를 사전 누적 계산합니다.
   - **비직교 좌표계 차트 (`PieChart`, `DonutChart`, `FunnelChart`, `RadarChart`)**:
     - `PieSeries.calculateSlices()`: 중심점 `(cx, cy)`, 반응형 반지름, 12시(`-PI/2`) 기준 시작/종료 각도, 잔여 `isTrack` 조각을 계산해 `this.slices`에 캐싱합니다.
     - `FunnelSeries.calculateStages()`: 진행 방향(`vertical`/`horizontal`)과 형태(`trapezoid`/`bar`)에 따라 4개 꼭짓점 다각형(`points`) 및 단계별/전체 전환율을 계산해 `this.stages`에 캐싱합니다.
     - `RadarSeries.calculateLayout()`: 축 라벨 여유 폭을 반영한 중심점 `(cx, cy)`·최대 반지름, `LinearScale.nice()` 기반 상한 도메인, 축 각도(`angles[]`) 및 시리즈별 꼭짓점 좌표를 계산합니다.
3. **3단 멀티 레이어 Canvas 렌더링 (`LayerManager`)**
   - **`background` (z-index: 1, `pointer-events: none`)**: `Grid.render()`, `Annotations.render(..., 'behind')`, `Axis.renderYAxis()`, `Axis.renderXAxis()` 및 `RadarSeries.renderBackground()`(거미줄 격자·방사축선·눈금·축 라벨)를 렌더링합니다. 애니메이션 프레임 중에는 다시 그리지 않고 1회만 고정 렌더링합니다.
   - **`series` (z-index: 2, `pointer-events: none`)**: `Animator`의 `progress (0 → 1)`에 따라 데이터 도형과 라벨, 그리고 `Annotations.render(..., 'front')`를 그립니다 (`Chart`는 `bar` → `area` → `line` 순서로 합성 렌더링).
     - `BarSeries`: 뷰포트 컬링(`[start, end]`) + 높이 성장(Grow) 애니메이션.
     - `LineSeries`: 좌→우 클리핑 와이프(Wipe) + 수직 상승 보간, 포인트 수가 `samplingThreshold`(`600`)를 초과하면 `downsampleLTTB()` 적용.
     - `PieSeries`: 360° 시계 방향 Sweep + 반지름 85%→100% 확장.
     - `FunnelSeries`: 단계 크기 확장 애니메이션.
     - `RadarSeries`: 중심에서 바깥으로 확장되는 방사형 다각형/곡선(`linear`/`smooth`) 확장 애니메이션.
   - **`interaction` (z-index: 3, `pointer-events: auto`)**: 유일하게 마우스/터치 이벤트를 수신하며, 호버 하이라이트와 크로스헤어·방사 가이드선만 독립적으로 지우고(`clear('interaction')`) 다시 그립니다.
4. **인터랙션 & 히트 테스팅**
   - `BarChart` / `LineChart`: `xScale.invert(mouseX)`로 $O(1)$ 슬롯 인덱스를 역산합니다. 다중 `LineChart`에서는 해당 슬롯의 활성 시리즈 중 `|pt.y - mouseY|`가 최소인 시리즈를 강조합니다.
   - `PieChart`: 중심점 기준 극좌표 `(distance, atan2)`로 조각을 판정하며, 호버 시 `hoverRatios[]`를 `requestAnimationFrame` Lerp(`smoothing = 0.22`)로 보간하여 부드러운 팝아웃(`series` 레이어 재렌더)을 구동합니다.
   - `FunnelChart`: `isPointInStage()`의 Ray-casting 다각형 내부 판정 알고리즘으로 호버 단계를 검출합니다.
   - `RadarChart`: 꼭짓점 근접 거리(`16px` 우선) 및 중심 기준 각도(`atan2`) 최단 축 탐색으로 축 인덱스 및 가장 가까운 시리즈를 검출하고 `interaction` 레이어에 방사 가이드선과 글로우 링을 렌더링합니다.
   - 모든 차트에서 호버 변경 시 `Legend.setHoveredKey()`, `Tooltip.show()`/`showMulti()`, `EventEmitter.emit('hover', ...)`가 양방향 동기화됩니다.
   - 모든 차트는 `click` / `select` 이벤트, `setSelected()` / `getSelected()`, `highlight()` / `clearHighlight()` 및 `syncChartHighlights()` 다중 차트 호버 동기화를 제공합니다. `BarChart`/`LineChart`는 드래그 팬(`> 4px`) 직후 오클릭을 자동 억제합니다.
5. **SVG 벡터 추출 (`toSVG`)**
   - 현재 활성 데이터와 `getEffectivePadding(svgW, svgH)`를 기준으로 `Grid`, `Annotations (Back)`, `Axes`, `Series`, `Annotations (Front)`, `Legend`의 SVG 그룹을 조합해 `wrapSvgDocument()`로 반환합니다. 활성 데이터가 비어 있고 `emptyState`가 활성화된 경우 `<g id="Empty State">` 벡터 그룹으로 자동 전환됩니다. `BarChart`/`LineChart`는 추출 직후 원래 캔버스 스케일 범위를 `syncScaleRanges()`로 복원합니다.

---

## 3. 상태 관리 및 성능 최적화 구조

### 3.1 인스턴스 내부 상태 (Stateful Orchestrator)

| 상태 그룹 | 주요 필드 | 갱신 시점 |
| :--- | :--- | :--- |
| **데이터 캐시** | `activeData`, `allNormalizedSeries`, `activeSeries`, `slices`, `stages` | `constructor`, `update()`, `Legend` 토글 시 |
| **뷰포트 & 크기** | `width`, `height`, `padding`, `xScale._viewStart/_viewEnd` | `ResizeObserver`, `resize()`, 휠 줌, 드래그 팬 |
| **인터랙션 상태** | `hoveredIndex`, `hoveredSeriesKey`, `hoveredLegendKey`, `selectedIndex`, `selectedSeriesKey`, `isDragging`, `hoverRatios[]` | 마우스/터치/클릭 이벤트, 범례 호버, `setSelected()`/`highlight()` |
| **애니메이션 제어** | `animator (rafId)`, `hoverRafId`, `hasRenderedOnce` | 최초 `resize()` 1회 자동 재생, `update()` 데이터/모드 변경 시, `replayAnimation()` |

### 3.2 렌더링 최적화 기법

- **레이어 격리**: 호버/크로스헤어 이동 시 `background`와 `series` 레이어를 건드리지 않고 `interaction` 레이어만 갱신합니다 (`PieChart`·`FunnelChart`는 조각 팝아웃/글로우 특성상 `series` 레이어 갱신).
- **뷰포트 컬링 (Viewport Culling)**: `BarSeries`와 `LineSeries`는 `xScale.getViewport()`의 `[start, end]` 구간만 순회합니다 (`LineSeries`는 경계 곡선 연속성을 위해 `start - 1` ~ `end + 1` 포함).
- **LTTB 다운샘플링 (`downsampleLTTB`)**: `LineSeries`에서 뷰포트 내 포인트가 `samplingThreshold`(기본 `600`)를 넘으면 삼각형 넓이 최대화 알고리즘으로 시각적 극값을 보존하며 포인트 수를 축소합니다.
- **High-DPI 버퍼 스케일링**: `LayerManager.resize()`에서 `canvas.width = Math.floor(width * dpr)`, `ctx.resetTransform(); ctx.scale(dpr, dpr)`로 Retina 해상도를 유지합니다.
- **리소스 해제 (`destroy`)**: 모든 차트 `destroy()`는 `animator.cancel()`, `resizeObserver?.disconnect()`, `window.removeEventListener('mouseup', ...)`, `layerManager.destroy()`, `tooltip.destroy()`, `legend.destroy()`, `EventEmitter.clear()`를 호출해 메모리 누수를 방지합니다.
