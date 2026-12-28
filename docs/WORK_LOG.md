# 작업 이력 로그 (`docs/WORK_LOG.md`)

> **문서 목적:** 서로 다른 AI 에이전트 세션이 이전 작업 맥락과 주의사항을 즉시 이어받고, 모든 변경 이력을 최신순으로 누적 기록하는 공용 Work Log입니다.

---

## 표준 기록 양식 (Template)

새 작업 완료 시 아래 양식을 복사하여 **`---` 구분선 바로 아래(최상단)**에 추가합니다.

```markdown
## [YYYY-MM-DD HH:mm] 한 줄 요약

- **변경된 파일 목록:**
  - 생성: `path/to/new-file`
  - 수정: `path/to/modified-file`
  - 삭제: `path/to/deleted-file` (없으면 생략)
- **주요 변경 내용 및 이유:**
  - 변경 사항 1
  - 변경 사항 2
- **관련 스펙 문서(`docs/`) 동기화 여부:** `동기화 완료 (대상 파일)` 또는 `해당 없음`
- **다음 세션 주의사항:** (필요 시 기재, 없으면 `없음`)
```

---

## [2026-12-28 17:52] 혼합 차트(`Chart`) 타입별·시리즈별 개별 라벨(`barLabels`/`lineLabels`/`series[].labels`) 및 개별 폰트(`barFont`/`lineFont`/`series[].font`) 커스터마이징 구현

- **변경된 파일 목록:**
  - 수정: `src/types/index.ts`, `src/series/BarSeries.ts`, `src/core/MixedChart.ts`, `figma-plugin/src/ui.template.html`, `figma-plugin/src/code.ts`, `demo/main.ts`, `docs/API.md`, `README.md`, `docs/WORK_LOG.md`
  - 재빌드: `dist/*`, `figma-plugin/dist/ui.html`, `figma-plugin/dist/code.js`, `figma-plugin/dist/version.json`
- **주요 변경 내용 및 이유:**
  - `src/types/index.ts`: `ChartOptions`에 `barLabels`, `lineLabels`, `barFont`, `lineFont` 옵션을, `ChartSeriesDataset`에 개별 `labels?: boolean | DataLabelOptions`, `font?: ChartFontOptions` 옵션을 추가함.
  - `src/series/BarSeries.ts`: `NormalizedBarSeries.labels` 및 `BarGeometry.seriesLabels`와 `resolveLabelOptions()` 병합 헬퍼를 도입하여 Canvas 2D(`renderMulti`/`drawDataLabel`) 및 SVG(`toSvgElements`) 모두에서 바 시리즈별 개별 라벨(표시 여부, 위치, 오프셋, 폰트, 색상, 포맷터)을 독립 렌더링하도록 확장함.
  - `src/core/MixedChart.ts`: `resolveTypeLabelOptions()` 계층 병합(전역 `font`/`labels` → 타입별 `barFont`/`barLabels` 또는 `lineFont`/`lineLabels` → 개별 `series[].font`/`series[].labels`)을 적용해 Bar·Line·Area가 각기 다른 라벨 위치·폰트·색상·포맷터로 렌더링되도록 구현하고 `update()` 동적 갱신을 연동함.
  - `figma-plugin/src/ui.template.html`, `figma-plugin/src/code.ts`: 섹션 04 Mixed 컨트롤에 `Bar 개별 라벨 · 폰트`(표시, 위치, 간격, 크기, 굵기)와 `Line · Area 개별 라벨 · 폰트`(표시, 위치, 간격, 크기, 굵기, 시리즈 색상 매칭) UI를 분리 추가하고, 프리뷰·코드 내보내기·Dev Mode 코드젠·저장 상태 복원을 모두 동기화함.
  - `demo/main.ts`, `docs/API.md`, `README.md`: 개별 라벨/폰트 사용 예제를 반영하고 `npm.cmd run build:figma` 및 스모크 테스트로 검증함.
- **관련 스펙 문서(`docs/`) 동기화 여부:** 동기화 완료 (`docs/API.md`, `README.md`)
- **다음 세션 주의사항:** 없음

---

## [2026-12-28 17:40] 통합 혼합 차트(`Chart`: Bar·Line·Area 조합 + 좌/우 듀얼 Y축) 구현 및 `v1.0.1` 문서 동기화

- **변경된 파일 목록:**
  - 생성: `src/core/MixedChart.ts`
  - 수정: `src/types/index.ts`, `src/components/Axis.ts`, `src/utils/svg.ts`, `src/index.ts`, `figma-plugin/src/ui.template.html`, `figma-plugin/src/code.ts`, `index.html`, `demo/main.ts`, `docs/API.md`, `docs/ARCHITECTURE.md`, `docs/DESIGN_SYSTEM.md`, `docs/EDGE_CASES.md`, `README.md`, `ANALYSIS.md`, `AGENTS.md`, `GEMINI.md`, `docs/WORK_LOG.md`
  - 재빌드: `dist/*`, `figma-plugin/dist/ui.html`, `figma-plugin/dist/code.js`, `figma-plugin/dist/version.json`
- **주요 변경 내용 및 이유:**
  - `src/types/index.ts`: `ChartSeriesType` (`'bar' | 'line' | 'area'`), `ChartSeriesDataset` (`type`, `yAxisIndex: 0 | 1` 포함), `ChartOptions` (`rightYAxis` 포함) 타입을 추가함.
  - `src/components/Axis.ts`, `src/utils/svg.ts`: 우측 보조 Y축 Canvas 2D 렌더러 `Axis.renderRightYAxis()` 및 순수 벡터 SVG 직렬화 유틸 `buildSvgRightYAxisGroup()` (`<g id="Right Y-Axis">`)을 구현함.
  - `src/core/MixedChart.ts`, `src/index.ts`: Bar + Line, Stacked Bar + Line, Grouped Bar + Line, Area + Line, Dual-Axis Line + Line을 단일 `series` 배열로 구성하는 통합 직교 좌표계 차트 `Chart` 및 `ChartEventMap`을 구현·내보내기함. 좌/우 듀얼 Y축 자동 스케일링 및 반응형 우측 여백 확보, `bar` → `area` → `line` 레이어 합성 렌더링, 바 하이라이트·크로스헤어·포인트 글로우 동시 인터랙션, 통합 툴팁, 범례 토글·호버, 클릭 선택(`selection`), 빈 상태(`emptyState`), 휠 줌·드래그 팬 및 `toSVG()`를 통합 지원함.
  - `figma-plugin/src/ui.template.html`, `figma-plugin/src/code.ts`: 차트 종류 탭에 `Mixed`를 추가하고 섹션 04에 조합 프리셋(`bar-line`, `stacked-bar-line`, `area-line`, `dual-line`), 라인 곡선, 우측 Y축 활성화·타이틀·접미사 컨트롤을 추가함. 프리뷰, 코드 내보내기(`Chart`), Dev Mode 코드젠, 상태 복원 및 `buildResponsiveFigmaLayout()`의 `Right Y-Axis` 우측 고정(`MAX`/`STRETCH`) 리사이즈 제약을 동기화함.
  - `index.html`, `demo/main.ts`: 로컬 데모에 `🔀 Mixed (Bar+Line)` 모드를 추가하고 `npm.cmd run build:figma` 및 Node.js 스모크 테스트로 빌드·SVG·플러그인 번들을 검증함.
  - `package.json` 버전(`1.0.1`)에 맞춰 전체 스펙·루트 문서의 버전 표기를 `v1.0.1`로 일괄 동기화함.
- **관련 스펙 문서(`docs/`) 동기화 여부:** 동기화 완료 (`docs/API.md`, `docs/ARCHITECTURE.md`, `docs/DESIGN_SYSTEM.md`, `docs/EDGE_CASES.md`, `README.md`, `ANALYSIS.md`, `AGENTS.md`, `GEMINI.md`)
- **다음 세션 주의사항:** 없음

---

## [2026-12-28 17:18] 방사형 차트(`RadarChart`) 구현 (Canvas · SVG · Figma 플러그인 · 데모 통합)

- **변경된 파일 목록:**
  - 생성: `src/series/RadarSeries.ts`, `src/core/RadarChart.ts`
  - 수정: `src/types/index.ts`, `src/components/EmptyState.ts`, `src/utils/svg.ts`, `src/index.ts`, `figma-plugin/src/ui.template.html`, `figma-plugin/src/code.ts`, `index.html`, `demo/main.ts`, `docs/API.md`, `docs/ARCHITECTURE.md`, `docs/EDGE_CASES.md`, `README.md`, `ANALYSIS.md`, `AGENTS.md`, `docs/WORK_LOG.md`
  - 재빌드: `dist/*`, `figma-plugin/dist/ui.html`, `figma-plugin/dist/code.js`, `figma-plugin/dist/version.json`
- **주요 변경 내용 및 이유:**
  - `src/types/index.ts`: `RadarChartOptions`, `RadarStyleOptions`, `RadarSeriesDataset`, `RadarGridOptions`, `RadarAxisLabelOptions`, `RadarTickLabelOptions`, `RadarLabelOptions`, `RadarPointGeometry`, `RadarSeriesGeometry`, `RadarShape`, `RadarCurveType` 타입 및 한국어 JSDoc을 추가함.
  - `src/series/RadarSeries.ts`: 다각형(`'polygon'`) 및 동심원(`'circle'`) 배경 격자, 방사축선(Spokes), 동심 교차 음영(`alternateFill`), 단계 눈금 라벨, 각도별 스마트 정렬 외곽 축 라벨, 직선(`'linear'`) 및 닫힌 카디널 스플라인(`'smooth'`) 다각형 채우기·외곽선·꼭짓점 포인트·데이터 수치 라벨, 호버 인터랙션 가이드선·강조 링, Figma 호환 순수 벡터 SVG 직렬화(`toSvgElements`)를 구현함.
  - `src/core/RadarChart.ts`, `src/index.ts`: 단일(`data`) 및 다중(`series` + `xLabels`) 방사형 차트 오케스트레이터 `RadarChart`를 구현함. 3단 `LayerManager`, 중심→외곽 확장 애니메이션, 꼭짓점/각도 기반 히트 테스팅, 단일/통합 툴팁, 범례 토글·호버 디밍, 클릭 선택(`selection`) 및 `setSelected()`/`getSelected()`/`highlight()`/`clearHighlight()`, 빈 상태(`emptyState`: `'radar'` 거미줄 가이드), 반응형 `ResizeObserver`, `toSVG()`, `destroy()`를 전 차트 공통 인터페이스로 통합함.
  - `src/components/EmptyState.ts`, `src/utils/svg.ts`: `EmptyStateChartKind`에 `'radar'`를 추가해 Canvas 2D 및 SVG에서 6각형 거미줄 빈 상태 가이드를 렌더링하도록 확장함.
  - `figma-plugin/src/ui.template.html`, `figma-plugin/src/code.ts`: 차트 종류 탭(3×2 그리드)에 `Radar` 버튼을 추가하고 섹션 04에 Radar 전용 컨트롤(격자 모양, 곡선, 단계 수, 영역 투명도, 외곽선 두께, 최대 기준값, 눈금/포인트/교차 음영 토글), 프리뷰, 코드 내보내기, Dev Mode 코드젠, 저장 상태 복원 및 `buildResponsiveFigmaLayout()` 중앙 `CENTER` 고정 제약을 동기화함.
  - `index.html`, `demo/main.ts`: 로컬 데모 페이지에 `🕸️ Radar` 모드와 격자 모양 전환 컨트롤을 추가하고, `npm.cmd run build:figma` 및 Node.js 스모크 테스트로 빌드·SVG·엣지 케이스·플러그인 번들을 검증함.
- **관련 스펙 문서(`docs/`) 동기화 여부:** 동기화 완료 (`docs/API.md`, `docs/ARCHITECTURE.md`, `docs/EDGE_CASES.md`, `README.md`, `ANALYSIS.md`, `AGENTS.md`)
- **다음 세션 주의사항:** 없음

---

## [2026-12-16 13:30] `v1.0.0` 메이저 버전 승격 및 전체 문서·Figma 플러그인 메타데이터 동기화

- **변경된 파일 목록:**
  - 수정: `package.json`, `package-lock.json`, `scripts/build-figma-plugin.mjs`, `figma-plugin/src/ui.template.html`, `README.md`, `ANALYSIS.md`, `AGENTS.md`, `GEMINI.md`, `docs/API.md`, `docs/ARCHITECTURE.md`, `docs/DESIGN_SYSTEM.md`, `docs/EDGE_CASES.md`, `docs/WORK_LOG.md`
  - 재빌드: `dist/*`, `figma-plugin/dist/ui.html`, `figma-plugin/dist/code.js`, `figma-plugin/dist/version.json`
- **주요 변경 내용 및 이유:**
  - `package.json` 및 `package-lock.json`의 패키지 버전을 `0.1.27`에서 정식 메이저 릴리스 버전 `1.0.0`으로 상향함.
  - `figma-plugin/src/ui.template.html`의 상단 스튜디오 배지(`v0.1.7 Studio` 하드코딩)를 `v1.0.0 Studio`로 갱신하고 `NANOCHARTS_BUILD_META.version`과 런타임 동기화되도록 보강함. `scripts/build-figma-plugin.mjs`와 `ui.template.html`의 기본 폴백 버전도 `1.0.0`으로 통일함.
  - 루트 문서(`README.md`, `ANALYSIS.md`, `AGENTS.md`, `GEMINI.md`)와 스펙 문서(`docs/API.md`, `docs/ARCHITECTURE.md`, `docs/DESIGN_SYSTEM.md`, `docs/EDGE_CASES.md`) 전체 8종의 버전 표기를 `v1.0.0`으로 일괄 동기화하고, `AGENTS.md`/`README.md`/`ANALYSIS.md`에 최근 추가된 모듈(`Annotations`, `EmptyState`, `selection`, 가로형 바, 축 확장, 툴팁 커스터마이징) 요약을 반영함.
  - `npm.cmd run build:figma` 및 `npm.cmd pack --dry-run`으로 `@ju9nu7/nanocharts@1.0.0` 라이브러리·Figma 플러그인 번들(`version.json`: `1.0.0`)과 배포 패키지 정합성을 검증함.
- **관련 스펙 문서(`docs/`) 동기화 여부:** 동기화 완료 (`docs/API.md`, `docs/ARCHITECTURE.md`, `docs/DESIGN_SYSTEM.md`, `docs/EDGE_CASES.md`, `README.md`, `ANALYSIS.md`, `AGENTS.md`, `GEMINI.md`)
- **다음 세션 주의사항:** git 커밋·푸시 및 `npm.cmd publish --access public` 정식 배포는 사용자 확인 후 실행해야 함.

---

## [2026-12-16 13:26] 빈 데이터 상태(`emptyState`) 선언적 렌더링 구현 (전체 5종 차트 · SVG · Figma 플러그인 통합)

- **변경된 파일 목록:**
  - 생성: `src/components/EmptyState.ts`
  - 수정: `src/types/index.ts`, `src/utils/svg.ts`, `src/index.ts`, `src/core/Chart.ts`, `src/core/LineChart.ts`, `src/core/PieChart.ts`, `src/core/FunnelChart.ts`, `figma-plugin/src/ui.template.html`, `figma-plugin/src/code.ts`, `docs/API.md`, `docs/ARCHITECTURE.md`, `docs/EDGE_CASES.md`, `docs/WORK_LOG.md`
  - 재빌드: `dist/*`, `figma-plugin/dist/ui.html`, `figma-plugin/dist/code.js`, `figma-plugin/dist/version.json`
- **주요 변경 내용 및 이유:**
  - `src/types/index.ts`, `src/components/EmptyState.ts`: 5종 차트 공통 `EmptyStateOptions` (`enabled`, `text`, `subtext`, `color`, `subtextColor`, `font`, `subtextFont`, `showGrid`, `guideColor`) 및 `boolean | string | EmptyStateOptions` 단축 문법을 추가하고, 차트 유형별(`cartesian` 격자, `circular` 원형 링, `funnel` 단계 가이드) 은은한 가이드 + 중앙 안내 문구 Canvas 2D 렌더러(`EmptyState.render`)를 구현함.
  - `src/utils/svg.ts`: `buildSvgEmptyStateGroup()`을 추가해 `<g id="Empty State">` 순수 벡터 SVG 직렬화를 지원함.
  - `src/core/Chart.ts`, `src/core/LineChart.ts`, `src/core/PieChart.ts` (`DonutChart` 상속), `src/core/FunnelChart.ts`: 빈 데이터(`[]`) 또는 범례 전체 비활성화 시 `emptyState` 활성화 상태이면 Canvas와 `toSVG()` 모두 빈 상태 화면을 선언적으로 렌더링하도록 연동함.
  - `figma-plugin/src/ui.template.html`, `figma-plugin/src/code.ts`: 섹션 05에 `빈 데이터 상태 (Empty State)` 컨트롤(활성화 토글, 메인/보조 문구, 가이드 배경, 빈 상태 미리보기)을 추가해 샘플 데이터를 지우지 않고도 빈 상태 디자인 시안을 즉시 미리보기·Figma 벡터 삽입할 수 있도록 구현하고, 코드 내보내기·Dev Mode 코드젠·저장 상태 복원·리사이즈 중앙 Pin 제약을 동기화함.
- **관련 스펙 문서(`docs/`) 동기화 여부:** 동기화 완료 (`docs/API.md`, `docs/ARCHITECTURE.md`, `docs/EDGE_CASES.md`)
- **다음 세션 주의사항:** 없음

---

## [2026-12-16 13:15] 클릭 선택(`click`/`select`) · 비선택 디밍 및 프로그래매틱 하이라이트 API 구현 (전체 5종 차트 · SVG · Figma 플러그인 통합)

- **변경된 파일 목록:**
  - 생성: `src/utils/selection.ts`
  - 수정: `src/types/index.ts`, `src/index.ts`, `src/series/BarSeries.ts`, `src/series/LineSeries.ts`, `src/series/PieSeries.ts`, `src/series/FunnelSeries.ts`, `src/core/Chart.ts`, `src/core/LineChart.ts`, `src/core/PieChart.ts`, `src/core/FunnelChart.ts`, `figma-plugin/src/ui.template.html`, `figma-plugin/src/code.ts`, `docs/API.md`, `docs/ARCHITECTURE.md`, `docs/EDGE_CASES.md`, `docs/WORK_LOG.md`
  - 재빌드: `dist/*`, `figma-plugin/dist/ui.html`, `figma-plugin/dist/code.js`, `figma-plugin/dist/version.json`
- **주요 변경 내용 및 이유:**
  - `src/types/index.ts`, `src/utils/selection.ts`: 5종 차트 공통 `SelectionOptions` (`enabled`, `dimOpacity`, `toggle`, `selectedIndex`, `selectedSeriesKey`, `onChange`), `ChartSelectionState`, `HighlightOptions`, `normalizeSelectionOptions()`, 다중 차트 호버 동기화 헬퍼 `syncChartHighlights()`를 추가함.
  - `src/series/BarSeries.ts`, `src/series/LineSeries.ts`, `src/series/PieSeries.ts`, `src/series/FunnelSeries.ts`: 선택된 항목 강조(파이/도넛 팝아웃, 라인 선택 포인트 링, 퍼널 하이라이트) 및 비선택 항목 디밍(`dimOpacity`)을 Canvas 2D와 `toSvgElements()` 양쪽에 반영함.
  - `src/core/Chart.ts`, `src/core/LineChart.ts`, `src/core/PieChart.ts` (`DonutChart` 상속), `src/core/FunnelChart.ts`: `click`·`select` 이벤트, `setSelected()`/`getSelected()`, `highlight()`/`clearHighlight()` 공개 메서드를 전 차트에 일관되게 추가하고 `BarChart`/`LineChart`에서 4px 초과 드래그 팬 직후 오클릭을 차단함.
  - `figma-plugin/src/ui.template.html`, `figma-plugin/src/code.ts`: 섹션 05에 `클릭 선택 · 항목 강조 (Selection)` UI(활성화 토글, 강조 인덱스, 비선택 투명도) 및 프리뷰 클릭→인덱스 양방향 연동을 추가하고 코드 내보내기, Dev Mode 코드젠, 저장 상태 복원을 동기화함.
- **관련 스펙 문서(`docs/`) 동기화 여부:** 동기화 완료 (`docs/API.md`, `docs/ARCHITECTURE.md`, `docs/EDGE_CASES.md`)
- **다음 세션 주의사항:** 없음

---

## [2026-12-16 09:46] 가로형 바 차트(`bar.orientation: 'horizontal'`) 구현 (Canvas · SVG · Figma 플러그인 통합)

- **변경된 파일 목록:**
  - 수정: `src/types/index.ts`, `src/components/Axis.ts`, `src/components/Grid.ts`, `src/components/Annotations.ts`, `src/utils/svg.ts`, `src/series/BarSeries.ts`, `src/core/Chart.ts`, `figma-plugin/src/ui.template.html`, `figma-plugin/src/code.ts`, `docs/API.md`, `docs/ARCHITECTURE.md`, `docs/EDGE_CASES.md`, `docs/WORK_LOG.md`
  - 재빌드: `dist/*`, `figma-plugin/dist/ui.html`, `figma-plugin/dist/code.js`, `figma-plugin/dist/version.json`
- **주요 변경 내용 및 이유:**
  - `src/types/index.ts`: `BarOrientation` (`'vertical' | 'horizontal'`) 타입을 추가하고 `BarStyleOptions.orientation` 옵션을 신설함.
  - `src/series/BarSeries.ts`: 가로형 바의 단일·다중(`grouped`/`stacked`/`percent`) 기하학 계산, `[tl, tr, 0, 0]` 끝단 모서리 둥글기의 우측/좌측 자동 회전(`resolveEffectiveRadius`), 음수 바 좌측 성장, 가로 방향 데이터 라벨 배치 및 `toSvgElements()` 벡터 직렬화를 구현함.
  - `src/components/Axis.ts`, `src/components/Grid.ts`, `src/components/Annotations.ts`, `src/utils/svg.ts`: 가로형 전용 좌측 카테고리 축(`Axis.renderCategoryYAxis`)·하단 수치 축(`Axis.renderValueXAxis`), 수직 수치 격자선·수평 카테고리 격자선, 어노테이션 축 방향 자동 전환 및 SVG 그룹(`buildSvgGridGroup`, `buildSvgAnnotationsGroup`, `buildSvgAxesGroups`)의 `horizontal` 모드를 구현함.
  - `src/core/Chart.ts`: `bar.orientation: 'horizontal'` 시 `BandScale`(세로) ↔ `LinearScale`(가로) 범위 스왑, 좌측 긴 카테고리 라벨·우측 수치 라벨 여백 자동 확보, 세로축 기반 호버 히트 테스팅·툴팁 앵커·상하 팬/줌, `update()` 동적 방향 전환 및 `toSVG()` 연동을 완료함.
  - `figma-plugin/src/ui.template.html`, `figma-plugin/src/code.ts`: 섹션 04(`Bar 도형 스타일`)에 `바 진행 방향 (Orientation)` 선택 UI를 추가하고 프리뷰, 여백 계산, 개발자 코드 내보내기, Dev Mode 코드젠, 저장 상태 복원을 모두 동기화함.
- **관련 스펙 문서(`docs/`) 동기화 여부:** 동기화 완료 (`docs/API.md`, `docs/ARCHITECTURE.md`, `docs/EDGE_CASES.md`)
- **다음 세션 주의사항:** 없음

---

## [2026-12-15 13:40] 축 범위 고정(`min`/`max`) · 눈금 수(`tickCount`) · 축 단위/타이틀(`title`) 확장 (Canvas · SVG · Figma 플러그인 통합)

- **변경된 파일 목록:**
  - 수정: `src/types/index.ts`, `src/components/Axis.ts`, `src/components/Grid.ts`, `src/utils/svg.ts`, `src/utils/responsive.ts`, `src/series/BarSeries.ts`, `src/core/Chart.ts`, `src/core/LineChart.ts`, `src/index.ts`, `figma-plugin/src/ui.template.html`, `figma-plugin/src/code.ts`, `docs/API.md`, `docs/ARCHITECTURE.md`, `docs/EDGE_CASES.md`, `docs/WORK_LOG.md`
  - 재빌드: `dist/*`, `figma-plugin/dist/ui.html`, `figma-plugin/dist/code.js`, `figma-plugin/dist/version.json`
- **주요 변경 내용 및 이유:**
  - `src/types/index.ts`: `AxisTitleOptions` 인터페이스를 신설하고 `AxisOptions`에 `min`, `max`, `tickCount`, `title` 옵션을 추가함.
  - `src/components/Axis.ts`, `src/components/Grid.ts`, `src/utils/responsive.ts`, `src/utils/svg.ts`: `applyYAxisDomain()`, `normalizeAxisTickCount()`, `normalizeAxisTitle()`를 구현하여 고정 하한/상한(`min`/`max`, 역전·동일값 안전 방어), 눈금 수(`tickCount`, Y축 눈금·수평 격자선·반응형 여백 1:1 정렬), Y축 최상단 수평 단위/타이틀 및 X축 하단 중앙 타이틀 렌더링을 Canvas 2D와 SVG(`buildSvgGridGroup`, `buildSvgAxesGroups`) 양쪽에 반영함.
  - `src/series/BarSeries.ts`: 0을 포함하지 않는 고정 Y축 범위(예: `[50, 200]`)에서 바가 X축 밖으로 넘치지 않도록 기준선(`baselineVal`)과 바 값을 도메인 내부로 안전 클램핑함.
  - `src/core/Chart.ts`, `src/core/LineChart.ts`: `initScales()`에서 `applyYAxisDomain()`을 적용하고, `getEffectivePadding()`에서 축 타이틀 여백을 자동 확보하며, `update({ yAxis })` 시 스케일을 즉시 재계산하도록 연동함.
  - `figma-plugin/src/ui.template.html`, `figma-plugin/src/code.ts`: 섹션 06에 `축 범위 · 눈금 · 단위 (Axis)` 컨트롤(Y축 Min/Max, 눈금 수 슬라이더, Y/X축 타이틀)을 추가하고 프리뷰, 코드 내보내기, Dev Mode 코드젠, 저장 상태 복원, 피그마 리사이즈 제약 조건(`Y-Axis Title` / `X-Axis Title` Pin)을 모두 동기화함.
- **관련 스펙 문서(`docs/`) 동기화 여부:** 동기화 완료 (`docs/API.md`, `docs/ARCHITECTURE.md`, `docs/EDGE_CASES.md`)
- **다음 세션 주의사항:** 없음

---

## [2026-12-15 10:38] 기준선 · 목표 구간 어노테이션(`annotations`) 기능 구현 (Canvas · SVG · Figma 플러그인 통합)

- **변경된 파일 목록:**
  - 생성: `src/components/Annotations.ts`
  - 수정: `src/types/index.ts`, `src/utils/svg.ts`, `src/core/Chart.ts`, `src/core/LineChart.ts`, `src/index.ts`, `figma-plugin/src/ui.template.html`, `figma-plugin/src/code.ts`, `docs/API.md`, `docs/ARCHITECTURE.md`, `docs/EDGE_CASES.md`, `docs/WORK_LOG.md`
  - 재빌드: `dist/*`, `figma-plugin/dist/ui.html`, `figma-plugin/dist/code.js`, `figma-plugin/dist/version.json`
- **주요 변경 내용 및 이유:**
  - `src/types/index.ts`: `AnnotationOptions`, `ReferenceLineAnnotation`, `ReferenceBandAnnotation`, `AnnotationLabelOptions`, `AnnotationStrokeStyle`, `AnnotationLabelAlign`, `AnnotationLayer` 타입을 추가하고 `BarChartOptions`, `LineChartOptions`에 `annotations` 옵션, `SvgExportOptions`에 `includeAnnotations` 옵션을 확장함.
  - `src/components/Annotations.ts`: 수평(Y축 목표선/평균선·정상 구간 밴드) 및 수직(X축 이벤트 시점 마커·프로모션 기간 밴드) 어노테이션의 Canvas 2D 렌더러(`Annotations.render`), Y축 도메인 자동 확장 유틸(`collectAnnotationYBounds`), 선 패턴 해석(`resolveAnnotationDash`), 줌/팬 뷰포트 클램핑 및 경계 자동 반전 라벨(선택적 Pill 배지 배경 포함) 렌더링을 구현함.
  - `src/utils/svg.ts`: `buildSvgAnnotationsGroup()`을 추가하여 Canvas 2D와 1:1 동일한 순수 벡터 SVG(`<g id="Annotations (Back)">`, `<g id="Annotations (Front)">`) 직렬화를 지원하고 디자인 토큰(`var(--token)`)을 해석하도록 구현함.
  - `src/core/Chart.ts`, `src/core/LineChart.ts`: `initScales()`에서 `collectAnnotationYBounds()`로 Y축 도메인을 자동 확장(`includeInDomain !== false`)하고, `render()`에서 `'behind'`는 `background` 레이어·`'front'`는 `series` 레이어 상단에 분리 렌더링하며, `update()` 및 `toSVG()`에도 완전 연동함.
  - `figma-plugin/src/ui.template.html`, `figma-plugin/src/code.ts`: 섹션 06(`그리드 · 기준선 · 목표 구간`)에 기준선(Y/X축, 값, 라벨, 패턴, 컬러 토큰) 및 목표 구간(From/To, 라벨, 컬러 토큰) 컨트롤을 추가하고 프리뷰, 개발자 코드 내보내기, Dev Mode 코드젠, 저장 상태 복원, 피그마 리사이즈 제약 조건(`STRETCH`/`SCALE`/라벨 배지 Pin)을 모두 동기화함.
- **관련 스펙 문서(`docs/`) 동기화 여부:** 동기화 완료 (`docs/API.md`, `docs/ARCHITECTURE.md`, `docs/EDGE_CASES.md`)
- **다음 세션 주의사항:** 없음

---

## [2026-11-26 12:00] 차트 코어 스케일·시리즈 엣지 케이스 및 Figma 플러그인 SVG·레이아웃·폰트 로드 방어 로직 보강

- **변경된 파일 목록:**
  - 수정: `src/scale/LinearScale.ts`, `src/utils/svg.ts`, `src/series/BarSeries.ts`, `src/series/LineSeries.ts`, `src/core/Chart.ts`, `src/core/LineChart.ts`, `src/core/PieChart.ts`, `figma-plugin/src/code.ts`, `docs/EDGE_CASES.md`, `docs/WORK_LOG.md`
  - 재빌드: `dist/*`, `figma-plugin/dist/ui.html`, `figma-plugin/dist/code.js`, `figma-plugin/dist/version.json`
- **주요 변경 내용 및 이유:**
  - `figma-plugin/src/code.ts`: `buildResponsiveFigmaLayout()`에서 `chartType === 'donut'`이 `CENTER` 제약 조건 분기에서 누락되어 도넛 차트 리사이즈 시 원형이 깨지고 중앙 텍스트가 2×2 Pin 프레임으로 분리되던 문제를 수정함. 또한 `prepareSvgAndExtractCornersForFigma()`의 정규식을 속성 순서에 무관하도록 개선하고, `ensureTextFontsLoadedInTreeAsync()`로 미설치 폰트 폴백(`Inter`/`Roboto`) 및 플러그인 종료 시 `setInterval` 타이머 해제를 추가함.
  - `src/series/LineSeries.ts`: `toSvgElements()`에서 `NaN`/`Infinity`/`undefined` 데이터 포인트를 필터링하지 않아 SVG 경로 오염 및 `toLocaleString()` 런타임 에러가 발생하던 문제를 수정하고, 포인트 `<circle>`의 `fill-opacity`/`stroke-opacity`를 반영함.
  - `src/scale/LinearScale.ts`: 극단적인 거대값/미소값(`±1e308`, `±1e-320`) 입력 시 `span` 오버플로우(`Infinity`) 및 `Math.pow(10, power)` 언더플로우(`0`)로 `NaN` 도메인이 생성되던 문제를 방어함.
  - `src/series/BarSeries.ts`: `BarStyleOptions`의 `minWidth`/`maxWidth` 제약을 단일·다중 바 기하 계산에 반영하고, 음수 바(`value < 0`)의 모서리 둥글기(`[0, 0, r, r]`) 자동 반전 및 `top-outside` 라벨 하단 자동 배치를 적용함.
  - `src/utils/svg.ts`: `buildSvgPieSlicePathData()`에서 단일 항목 100%(360° 원/도넛 링)일 때 내부 절단선 없이 닫힌 두 반원 아크 서브패스로 생성하도록 개선하고, `buildSvgLegendGroup()` 좌/우 범례의 `markerShape`('line'/'square')·`fill-opacity` 및 우측 경계 클램핑을 보강함.
  - `src/core/Chart.ts`, `src/core/LineChart.ts`, `src/core/PieChart.ts`: `toSVG()` 호출 시 최소 플롯 영역(`+20px`) 클램핑을 적용해 소형 해상도 추출 시 스케일 역전을 방지하고, `update()` 시 전역 `options.font`가 시리즈 및 범례에 일관되게 유지되도록 수정함.
- **관련 스펙 문서(`docs/`) 동기화 여부:** 동기화 완료 (`docs/EDGE_CASES.md`)
- **다음 세션 주의사항:** 없음

---

## [2026-11-26 11:50] 툴팁 커스터마이징 기능 전면 확장 (테마·스타일·Unstyled·부분 포맷터·DOM/헤드리스·배치/꼬리표/인터랙티브 + Figma 플러그인 연동)

- **변경된 파일 목록:**
  - 수정: `src/types/index.ts`, `src/components/Tooltip.ts`, `src/core/Chart.ts`, `src/core/LineChart.ts`, `src/core/PieChart.ts`, `src/core/FunnelChart.ts`, `figma-plugin/src/ui.template.html`, `figma-plugin/src/code.ts`, `docs/API.md`, `docs/WORK_LOG.md`
  - 재빌드: `dist/*`, `figma-plugin/dist/ui.html`, `figma-plugin/dist/code.js`, `figma-plugin/dist/version.json`
- **주요 변경 내용 및 이유:**
  - `TooltipOptions`에 `theme` (`'dark' | 'light'`), `unstyled`, `style` (`TooltipStyleOptions`, `resolveColor()` 기반 `var(--token)` 디자인 토큰 지원), `offset`, `placement` (`'auto' | 'top' | 'bottom' | 'left' | 'right'`), `arrow`, `interactive`, `titleFormatter`, `valueFormatter`, 헤드리스 `render` / `onHide` 옵션을 추가하고 `formatter` / `multiFormatter`가 `HTMLElement`도 반환할 수 있도록 확장함.
  - `Tooltip` 컴포넌트에 `updateOptions()`, `isInteractive()`, `contains()`, `data-theme`/`data-placement` 속성 및 타겟 추적형 말풍선 꼬리표(`arrow`) 렌더링을 구현함.
  - 5종 차트(`BarChart`, `LineChart`, `PieChart`, `DonutChart`, `FunnelChart`)의 `update()`에서 `options.tooltip` 동적 갱신을 연동하고, `interactive: true` 시 캔버스에서 툴팁으로 커서를 이동해도 툴팁이 닫히지 않도록 `mouseleave` 처리를 보강함.
  - Figma 플러그인 섹션 05에 `툴팁 스타일 (Tooltip)` 컨트롤(테마, 위치, 간격, 활성화, 꼬리표)을 추가하고 프리뷰·코드 내보내기·Dev Mode 코드젠·저장 상태 복원을 모두 동기화함.
- **관련 스펙 문서(`docs/`) 동기화 여부:** 동기화 완료 (`docs/API.md`)
- **다음 세션 주의사항:** 없음

---

## [2026-11-26 11:38] 전체 `.md` 문서 버전(`v0.1.21`)·기능 일괄 동기화 및 에이전트 문서 동기화 프로토콜 보강

- **변경된 파일 목록:**
  - 수정: `README.md`, `ANALYSIS.md`, `AGENTS.md`, `GEMINI.md`, `docs/API.md`, `docs/ARCHITECTURE.md`, `docs/DESIGN_SYSTEM.md`, `docs/EDGE_CASES.md`, `docs/WORK_LOG.md`
- **주요 변경 내용 및 이유:**
  - `package.json`(`0.1.21`)과 모든 `.md` 문서 상단 버전(`v0.1.16`) 간의 불일치를 해소하고 전체 8개 문서를 `v0.1.21`로 일괄 동기화함.
  - `README.md`, `ANALYSIS.md`, `AGENTS.md`, `docs/DESIGN_SYSTEM.md`, `docs/EDGE_CASES.md`에 누락되어 있던 `DonutChart` 분리, `bar.barGap`, `sliceGap`, `labels.offset`, `deploy:figma` 스크립트 안내를 반영함.
  - `AGENTS.md`와 `GEMINI.md`의 `[문서 동기화]` 강제 규칙에 `docs/*.md`뿐 아니라 루트 문서(`README.md`, `ANALYSIS.md`, `AGENTS.md`, `GEMINI.md`) 및 `package.json` 버전 변경 시 전체 `.md` 버전 표기 동기화를 명시하여 새 세션에서의 문서 누락을 방지함.
- **관련 스펙 문서(`docs/`) 동기화 여부:** 동기화 완료 (`docs/API.md`, `docs/ARCHITECTURE.md`, `docs/DESIGN_SYSTEM.md`, `docs/EDGE_CASES.md`, `README.md`, `ANALYSIS.md`, `AGENTS.md`, `GEMINI.md`)
- **다음 세션 주의사항:** `npm.cmd run deploy:figma`는 `figma-plugin/manifest.json`과 `figma-plugin/dist`만 커밋·푸시하므로 `.md` 및 `src/` 변경분은 별도로 `git add`/`commit`/`push` 해야 함.

---

## [2026-11-26 11:31] Figma 플러그인 사이드바 체크박스를 토글 스위치 UI로 교체

- **변경된 파일 목록:**
  - 수정: `figma-plugin/src/ui.template.html`, `docs/WORK_LOG.md`
  - 재빌드: `dist/*`, `figma-plugin/dist/ui.html`, `figma-plugin/dist/code.js`, `figma-plugin/dist/version.json`
- **주요 변경 내용 및 이유:**
  - 기존 기본 체크박스(`.checkbox-row`)를 좌측 라벨 + 우측 필형 토글 스위치(`appearance: none` + 슬라이딩 썸) 형태로 변경하여 ON/OFF 상태 가시성을 높임.
  - 활성화된 항목(`:has(input:checked)`)에 연한 블루 틴트 배경(`#F0F6FF`)과 테두리(`#BFDBFE`), 볼드 텍스트를 적용해 켜져 있는 옵션을 한눈에 구분할 수 있도록 개선함.
- **관련 스펙 문서(`docs/`) 동기화 여부:** 해당 없음 (플러그인 UI 컴포넌트 스타일 개선)
- **다음 세션 주의사항:** 없음

---

## [2026-11-26 11:27] Figma 플러그인 좌측 사이드바 목차(TOC) · 목적별 카드 위계 및 차트 유형별 시인성 개편

- **변경된 파일 목록:**
  - 수정: `figma-plugin/src/ui.template.html`, `docs/WORK_LOG.md`
  - 재빌드: `dist/*`, `figma-plugin/dist/ui.html`, `figma-plugin/dist/code.js`, `figma-plugin/dist/version.json`
- **주요 변경 내용 및 이유:**
  - 기존 플랫 화이트 배경 + 1px 구분선 위주의 좌측 사이드바에서 섹션 경계와 목적이 한눈에 구분되지 않던 시인성 문제를 개선함.
  - 좌측 패널 상단에 고정 목차 바(`.sidebar-toc`)를 신설하여 클릭 시 해당 섹션으로 즉시 스크롤·포커스 하이라이트 이동 및 스크롤 스파이(Scroll Spy) 활성 표시를 지원함. 차트 유형 전환 시 `그리드` 목차 자동 숨김 및 `04 {유형} 도형` 칩 라벨이 실시간 동기화됨.
  - `.sidebar-body` 배경을 뉴트럴 그레이(`#F3F4F6`)로 전환하고 각 섹션을 독립 화이트 카드(`.option-card`) + 번호 배지(`.section-num`) + 목적 설명(`.section-desc`) + 카테고리 태그(`.section-sub`) 구조로 개편함.
  - 현재 선택된 차트 유형 전용 설정인 섹션 04(`#sec-shape`)에 블루 틴트 강조(`.is-type-specific`)와 동적 제목·설명(`Bar 도형 스타일`, `Line · Area 스타일`, `Donut 도형 스타일`, `Pie 도형 스타일`, `Funnel 도형 스타일`)을 적용하여 유형별 옵션을 즉시 인지할 수 있게 함.
  - 각 섹션 헤더 클릭으로 접기/펼치기(Accordion) 및 헤더 우측 `모두 접기/모두 펼치기` 버튼을 추가하고, 다중 목적 섹션(05, 07) 내부에 소그룹 라벨(`.sub-group-label`)을 배치함.
- **관련 스펙 문서(`docs/`) 동기화 여부:** 해당 없음 (Figma 플러그인 UI 레이아웃·시인성 개선)
- **다음 세션 주의사항:** 없음

---

## [2026-11-26 10:59] 전체 차트 라벨 위치·라벨 간격 독립 옵션 분리 (`요소 간격`과의 결합 해제)

- **변경된 파일 목록:**
  - 수정: `src/types/index.ts`, `src/series/PieSeries.ts`, `src/series/FunnelSeries.ts`, `figma-plugin/src/ui.template.html`, `figma-plugin/src/code.ts`, `docs/API.md`, `docs/WORK_LOG.md`
  - 재빌드: `dist/*`, `figma-plugin/dist/ui.html`, `figma-plugin/dist/code.js`, `figma-plugin/dist/version.json`
- **주요 변경 내용 및 이유:**
  - 기존 Figma 플러그인에서 `BarChart`·`LineChart`의 `labels.offset`이 하단 `요소 간격 (gap-slider)`에 묶여 있던 결합을 완전히 해제함.
  - 라이브러리 `PieLabelOptions`와 `FunnelLabelOptions`에도 `offset?: number` (px) 옵션을 추가하고 `PieSeries` 및 `FunnelSeries`의 Canvas·SVG 렌더링에 반영함.
  - Figma 플러그인 섹션 05(`범례 · 라벨 & 타이포그래피`)에 전체 5종 차트 공통으로 동작하는 `라벨 위치 (#label-pos-select)`와 `라벨 간격 (#label-offset-slider, 0~28px)` 컨트롤을 신설하고, Donut/Pie의 `라벨 표시 형식`도 함께 통합 배치함.
  - `요소 간격 (gap-slider)`은 실제 바 간격(`barGap`)이 적용되는 다중 Bar 모드(`grouped`/`stacked`/`percent`)에서만 표시되도록 정리하고, 코드 내보내기·Dev Mode 코드젠(`code.ts`)·저장 상태 복원 로직을 모두 동기화함.
- **관련 스펙 문서(`docs/`) 동기화 여부:** 동기화 완료 (`docs/API.md`)
- **다음 세션 주의사항:** 없음

---

## [2026-11-26 10:53] `BarSeries` 바 폭(`widthRatio`)과 요소 간격(`barGap`) 독립 계산으로 개선

- **변경된 파일 목록:**
  - 수정: `src/series/BarSeries.ts`, `src/types/index.ts`, `docs/API.md`, `docs/WORK_LOG.md`
  - 재빌드: `dist/*`, `figma-plugin/dist/ui.html`, `figma-plugin/dist/code.js`, `figma-plugin/dist/version.json`
- **주요 변경 내용 및 이유:**
  - Grouped 바 차트에서 `barGap` 증가 시 `barWidth`가 줄어들고, 단일 바 차트에서 `barGap`이 `widthRatio`를 침범하던 간섭 문제를 해결함.
  - Grouped 모드에서 `barWidth`는 `widthRatio`로 독립 고정하고, `barGap`은 슬롯 여유 공간(`rawWidth - 2 - barWidth * seriesCount`) 내에서만 인접 그룹과 겹치지 않게 간격을 확장하도록 변경함.
  - 단일 바 모드(`getBarGeometry`)에서는 `barGap` 차감을 제거하여 `widthRatio`가 순수하게 바 폭만 제어하도록 분리함.
- **관련 스펙 문서(`docs/`) 동기화 여부:** 동기화 완료 (`docs/API.md`)
- **다음 세션 주의사항:** 없음

---

## [2026-11-26 10:49] Bar 차트 픽셀 요소 간격(`bar.barGap`) 구현 및 Figma 플러그인 `요소 간격` 슬라이더 연동 수정

- **변경된 파일 목록:**
  - 수정: `src/types/index.ts`, `src/series/BarSeries.ts`, `figma-plugin/src/ui.template.html`, `figma-plugin/src/code.ts`, `docs/API.md`, `docs/WORK_LOG.md`
  - 재빌드: `dist/*`, `figma-plugin/dist/ui.html`, `figma-plugin/dist/code.js`, `figma-plugin/dist/version.json`
- **주요 변경 내용 및 이유:**
  - 기존 Figma 플러그인의 `요소 간격 (gap-slider)` 값이 `BarChart`의 `bar` 옵션으로 전달되지 않고 `labels.offset`(4~12px 클램핑)에만 연결되어 있어 바 간격이 변하지 않던 문제를 원인 파악 후 수정함.
  - `BarStyleOptions.barGap?: number` (px 단위) 옵션을 추가하고 `BarSeries`의 `getBarGeometry()`(단일 바) 및 `getMultiBarGeometriesAtSlot()`(Grouped: 그룹 내 바 간 픽셀 간격, Stacked/Percent: 누적 세그먼트 간 세로 픽셀 간격, 최소 바 너비/높이 2px 안전 클램핑)에 적용함.
  - Figma 플러그인 `GAP_STEPS`에 `0px` 단계를 추가하고, `renderPreview()`·코드 내보내기·Dev Mode 코드젠(`code.ts`)에 `bar.barGap`을 동기화함.
- **관련 스펙 문서(`docs/`) 동기화 여부:** 동기화 완료 (`docs/API.md`)
- **다음 세션 주의사항:** 없음

---

## [2026-11-26 10:38] 도넛·파이 차트 라벨 내부 표시 및 커스텀 형식 옵션 추가 (`PieSeries` + Figma 플러그인)

- **변경된 파일 목록:**
  - 수정: `src/types/index.ts`, `src/series/PieSeries.ts`, `figma-plugin/src/ui.template.html`, `figma-plugin/src/code.ts`, `docs/API.md`, `docs/WORK_LOG.md`
  - 재빌드: `dist/*`, `figma-plugin/dist/ui.html`, `figma-plugin/dist/code.js`, `figma-plugin/dist/version.json`
- **주요 변경 내용 및 이유:**
  - `PieLabelOptions`에 `format` (`'label-percent' | 'percent' | 'value' | 'label-value' | 'label'`), `minPercentage` (기본 `0.04`), `insideRadiusRatio` (순수 파이 기본 `0.62` / 도넛 기본 `0.5`) 옵션을 추가하여 라벨 포맷과 차트 내부 라벨 배치를 세밀하게 커스텀할 수 있도록 확장함.
  - `PieSeries`의 Canvas(`drawLabels`) 및 SVG(`toSvgElements`) 렌더링에 `formatLabelText()`와 `resolveInsideLabelRadius()`를 통합 적용함.
  - Figma 플러그인(`figma-plugin/src/ui.template.html`, `figma-plugin/src/code.ts`)의 Donut/Pie 컨트롤에 `라벨 표시 위치`(`차트 바깥쪽 (Outside)` / `차트 조각 안쪽 (Inside)` / `숨김 (None)`) 및 `라벨 표시 형식` 5종 선택 UI를 추가하고, 프리뷰·코드 내보내기·Dev Mode 코드젠·저장 상태 복원에 모두 동기화함.
- **관련 스펙 문서(`docs/`) 동기화 여부:** 동기화 완료 (`docs/API.md`)
- **다음 세션 주의사항:** 없음

---

## [2026-11-26 10:01] `DonutChart` / `PieChart` 라이브러리 클래스 및 Figma 플러그인 UI 완전 분리

- **변경된 파일 목록:**
  - 생성: `src/core/DonutChart.ts`
  - 수정: `src/types/index.ts`, `src/index.ts`, `figma-plugin/src/ui.template.html`, `figma-plugin/src/code.ts`, `docs/API.md`, `docs/ARCHITECTURE.md`, `docs/WORK_LOG.md`
  - 재빌드: `dist/*`, `figma-plugin/dist/ui.html`, `figma-plugin/dist/code.js`, `figma-plugin/dist/version.json`
- **주요 변경 내용 및 이유:**
  - 라이브러리(`src/`)에 `PieChart`를 상속하고 기본 `innerRadiusRatio: 0.6` 및 전용 `donut` 옵션(`DonutStyleOptions`, `DonutChartOptions`, `DonutLabelOptions`, `DonutCenterContentOptions`, `DonutChartEventMap`)을 제공하는 독립 `DonutChart` 클래스를 추가하고 `src/index.ts`에서 공개 export함 (기존 `PieChart`의 `innerRadiusRatio` 사용 방식도 100% 하위 호환 유지).
  - Figma 플러그인(`figma-plugin/src/ui.template.html`) 상단 차트 유형 선택을 5개 탭(`Bar`, `Line`, `Donut`, `Pie`, `Funnel`)으로 분리함. `Donut` 선택 시 `DonutChart`와 내부 구멍 비율 슬라이더(`20%`~`80%`)·중앙 텍스트가 활성화되고, `Pie` 선택 시 `PieChart`(`innerRadiusRatio: 0`)로 동작하며 내부 구멍 비율 컨트롤을 숨김.
  - 개발자용 코드 내보내기(`ui.template.html`) 및 Dev Mode 코드 생성(`figma-plugin/src/code.ts`)이 `DonutChart` / `PieChart`를 각각 구분해 생성하도록 동기화하고, 기존 통합 버전(`chartType: 'pie'`, `holeRatio > 0`)으로 저장된 피그마 노드 재선택 시 자동으로 `Donut` 탭으로 복원되는 하위 호환 로직을 추가함.
- **관련 스펙 문서(`docs/`) 동기화 여부:** 동기화 완료 (`docs/API.md`, `docs/ARCHITECTURE.md`)
- **다음 세션 주의사항:** 없음

---

## [2026-11-26 09:55] Figma 플러그인 GUI 라이트 테마 포인트 컬러 블루(`#226CFF`) 적용

- **변경된 파일 목록:**
  - 수정: `figma-plugin/src/ui.template.html`, `docs/WORK_LOG.md`
  - 재빌드: `figma-plugin/dist/ui.html`, `figma-plugin/dist/code.js`, `figma-plugin/dist/version.json`
- **주요 변경 내용 및 이유:**
  - 화이트 배경(`#FFFFFF`) + 블랙 텍스트(`#111111`) 라이트 테마를 유지하면서, 포인트 컬러를 블루(`#226CFF`, 호버 `#1A56DB`)로 적용함.
  - 버전 배지, 섹션 번호, 슬라이더/체크박스/포커스 테두리, 활성 세그먼트·탭, 선택된 토큰 칩, 주요 CTA/코드 버튼, 리사이즈 핸들, `랜덤 생성` 버튼에 블루 포인트 컬러를 반영함.
- **관련 스펙 문서(`docs/`) 동기화 여부:** 해당 없음 (플러그인 GUI 포인트 컬러 조정)
- **다음 세션 주의사항:** 없음

---

## [2026-11-26 09:52] Figma 플러그인 GUI 화이트 배경 · 블랙 텍스트 모노크롬 라이트 테마 적용

- **변경된 파일 목록:**
  - 수정: `figma-plugin/src/ui.template.html`, `docs/WORK_LOG.md`
  - 재빌드: `figma-plugin/dist/ui.html`, `figma-plugin/dist/code.js`, `figma-plugin/dist/version.json`
- **주요 변경 내용 및 이유:**
  - 사용자 요청에 따라 Figma 플러그인 GUI를 심플한 화이트 배경(`#FFFFFF`, 프리뷰 스테이지 `#F5F5F7`)과 블랙 텍스트(`#111111`, 보조 `#3F3F46`/`#71717A`) 기반의 모노크롬 라이트 테마로 전환함.
  - 세그먼트 활성 상태, 주요 CTA 버튼, 체크박스·슬라이더, 선택 배지, 코드 내보내기 모달까지 모두 `#111111` / `#FFFFFF` / 뉴트럴 그레이 보더(`#E5E5E5`, `#D4D4D8`)로 통일함.
- **관련 스펙 문서(`docs/`) 동기화 여부:** 해당 없음 (플러그인 GUI 테마 조정)
- **다음 세션 주의사항:** 없음

---

## [2026-11-26 09:49] Figma 플러그인 GUI 텍스트 좌측 아이콘 제거 및 차콜·에메랄드 컬러 테마 개편

- **변경된 파일 목록:**
  - 수정: `figma-plugin/src/ui.template.html`, `docs/WORK_LOG.md`
  - 재빌드: `figma-plugin/dist/ui.html`, `figma-plugin/dist/code.js`, `figma-plugin/dist/version.json`
- **주요 변경 내용 및 이유:**
  - Figma 플러그인 GUI 패널(차트 유형 버튼, 프리셋/범례/변수 셀렉트, 반응형 크기 프리셋, 체크박스, 툴바 상태 배지, 푸터 안내·액션 버튼, 코드 내보내기 모달 및 동적 상태 텍스트)에서 텍스트 좌측에 들어가 있던 이모지/아이콘을 전면 제거하여 UI를 깔끔하게 정리함.
  - 기존 남색/파란색 계열(`#0B0F19`, `#111622`, `#182032`, `#226CFF`, `#3B82F6` 등)의 플러그인 UI 테마를 뉴트럴 차콜(`#111113`, `#17171A`, `#1F1F23`) 베이스 + 에메랄드/틸(`#10B981`, `#0D9488`, `#34D399`) 포인트 컬러 계열로 전면 교체함.
- **관련 스펙 문서(`docs/`) 동기화 여부:** 해당 없음 (플러그인 GUI 스타일 및 텍스트 정리)
- **다음 세션 주의사항:** 없음

---

## [2026-11-25 17:50] Figma 플러그인 Donut/Funnel 불필요 요소 간격 숨김 및 `code.ts` `sliceGap` 코드젠 동기화

- **변경된 파일 목록:**
  - 수정: `figma-plugin/src/ui.template.html`, `figma-plugin/src/code.ts`, `docs/WORK_LOG.md`
- **주요 변경 내용 및 이유:**
  - Donut(`pie`)·Funnel(`funnel`) 차트에서 렌더링에 영향을 주지 않는 하단 `요소 간격 (gap-slider)` 컨트롤을 숨기고, Bar·Line 차트에서만 표시되도록 `updateControlVisibility()`를 개선함.
  - `figma-plugin/src/code.ts`의 기본 상태 및 Dev Mode 코드 생성부에도 `pieGapMode` / `pieSliceGap` (`sliceGap` vs `padAngle`) 분기를 동기화함.
- **관련 스펙 문서(`docs/`) 동기화 여부:** 해당 없음 (플러그인 UI 및 코드젠 정리)
- **다음 세션 주의사항:** 없음

---

## [2026-11-25 17:45] 도넛/파이 차트 평행 픽셀 간격(`sliceGap`) 추가 및 Figma 플러그인·규칙 동기화

- **변경된 파일 목록:**
  - 수정: `src/types/index.ts`, `src/series/PieSeries.ts`, `src/utils/svg.ts`, `figma-plugin/src/ui.template.html`, `AGENTS.md`, `GEMINI.md`, `docs/API.md`, `docs/EDGE_CASES.md`, `docs/WORK_LOG.md`
- **주요 변경 내용 및 이유:**
  - 기존 각도 기반 여백(`padAngle`)이 외곽은 넓고 안쪽은 좁아지는 쐐기형 간격을 만드는 문제를 해결하기 위해, `PieStyleOptions.sliceGap?: number` (px 단위) 옵션을 하위 호환 형태로 추가함.
  - `PieSeries`의 `calculateSlices()`, `render()`, `drawSingleSlice()`, `toSvgElements()` 및 `svg.ts`의 `buildSvgPieSlicePathData()`에서 외곽/내부 아크에 `arcsin(halfGap / r)` 기반 평행 각도 오프셋을 분리 적용하고, 좁은 조각의 내부 교점 수렴 및 극소 조각 `halfGap` 클램핑 방어 로직을 구현함.
  - Figma 플러그인(`figma-plugin/src/ui.template.html`)의 Pie/Donut 컨트롤에 간격 방식(`일정 간격 (px · 평행)` / `각도 간격 (° · PadAngle)`) 선택과 동적 슬라이더, 프리뷰 매핑, 코드 Export, 상태 복원 로직을 반영함.
  - `AGENTS.md`와 `GEMINI.md`의 필수 프로토콜에 라이브러리 옵션/기능 변경 시 Figma 플러그인 UI 컨트롤도 함께 동기화하도록 강제 규칙을 추가함.
- **관련 스펙 문서(`docs/`) 동기화 여부:** 동기화 완료 (`docs/API.md`, `docs/EDGE_CASES.md`)
- **다음 세션 주의사항:** 없음

---

## [2026-11-25 14:35] 기존 문서 코드 싱크, `docs/` 핵심 스펙 문서 구축 및 Work Log 시스템 도입

- **변경된 파일 목록:**
  - 생성: `docs/API.md`, `docs/ARCHITECTURE.md`, `docs/DESIGN_SYSTEM.md`, `docs/EDGE_CASES.md`, `docs/WORK_LOG.md`, `GEMINI.md`
  - 수정: `README.md`, `AGENTS.md`, `ANALYSIS.md`
- **주요 변경 내용 및 이유:**
  - 실제 소스 코드(`src/`)와 `package.json`(`v0.1.16`)을 전수 분석하여 기존 마크다운 문서에서 미구현 로드맵·TODO·향후 계획 섹션(`AGENTS.md`의 Phase 3, `ANALYSIS.md`의 보완 포인트 및 로드맵 등)을 전면 삭제하고 현재 구현 스펙에 맞게 동기화함.
  - 라이브러리 공개 API, 3단 Canvas 아키텍처, 디자인 토큰/반응형/스타일 격리, 엣지 케이스 방어 로직을 `docs/` 하위 4개 핵심 스펙 문서로 체계화함.
  - 세션 간 컨텍스트 연속성을 위해 `docs/WORK_LOG.md` 표준 양식과 `GEMINI.md`·`AGENTS.md`의 3단계 강제 작업 프로토콜(시작 시 읽기 / 종료 시 기록 / 스펙 문서 동기화)을 구축함.
- **관련 스펙 문서(`docs/`) 동기화 여부:** 동기화 완료 (`docs/API.md`, `docs/ARCHITECTURE.md`, `docs/DESIGN_SYSTEM.md`, `docs/EDGE_CASES.md`)
- **다음 세션 주의사항:**
  - `src/types/index.ts`에 선언된 `BarStyleOptions.minWidth`/`maxWidth`, `BarStyleOptions.hover.brightness`, `PieStyleOptions.cornerRadius`, `AxisOptions.tickSize`는 현재 타입 선언만 존재하며 런타임 렌더링에는 미적용 상태임(`docs/API.md`에 명시됨). 추후 실제 구현 시 `docs/API.md`를 함께 갱신할 것.
