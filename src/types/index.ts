/**
 * @fileoverview nanocharts의 전역 타입 및 인터페이스 정의
 * 
 * 차트의 데이터 구조, 스타일링 설정, 컴포넌트 옵션 등
 * 라이브러리 전반에서 사용되는 모든 타입을 정의합니다.
 */

/**
 * 단일 데이터 포인트 인터페이스
 * 
 * @example
 * ```ts
 * const item: DataItem = {
 *   label: '1월',
 *   value: 120,
 *   color: '#6366F1', // 특정 바만 단독 색상 지정
 *   category: '매출'  // 임의의 커스텀 필드 추가 가능
 * };
 * ```
 */
export interface DataItem {
  /** 데이터 항목의 고유 식별자 (선택) */
  id?: string | number;
  /** X축 및 툴팁에 표시될 라벨 문자열 (필수) */
  label: string;
  /** 바의 높이가 될 수치값 (필수, 양수/음수/소수점 지원) */
  value: number;
  /** 이 항목에만 단독으로 적용할 개별 바 색상 (선택, Hex/RGB) */
  color?: string;
  /** 데이터 그룹/카테고리 분류명 (선택, 범례 그룹핑 및 필터링에 활용) */
  category?: string;
  /** 개발자가 툴팁이나 라벨 등에서 활용할 수 있는 임의의 추가 데이터 */
  [key: string]: unknown;
}

/**
 * 차트 내부 플롯 영역의 상하좌우 여백 (픽셀 단위)
 */
export type Padding = {
  /** 상단 여백 (기본값: 30) - 데이터 라벨 표시 공간 확보 */
  top: number;
  /** 우측 여백 (기본값: 20) */
  right: number;
  /** 하단 여백 (기본값: 40) - X축 라벨 표시 공간 확보 */
  bottom: number;
  /** 좌측 여백 (기본값: 50) - Y축 수치 눈금 표시 공간 확보 */
  left: number;
};

/**
 * 모서리 둥글기(Border Radius) 타입
 * - 숫자: 전체 4개 모서리에 동일한 반지름 적용 (예: 6)
 * - 4개 배열: [좌상단, 우상단, 우하단, 좌하단] 개별 적용 (예: [6, 6, 0, 0] -> 상단만 둥글게)
 */
export type BorderRadius = number | number[];

/**
 * 선형 그라데이션 설정 인터페이스
 * 
 * @example
 * ```ts
 * const gradient: GradientConfig = {
 *   type: 'linear',
 *   from: '#6366F1',
 *   to: '#9333EA',
 *   direction: 'vertical' // 상단에서 하단으로
 * };
 * ```
 */
export interface GradientConfig {
  type: 'linear';
  /** 시작 색상 */
  from: string;
  /** 종료 색상 */
  to: string;
  /** 그라데이션 방향 ('vertical': 세로 / 'horizontal': 가로, 기본값: 'vertical') */
  direction?: 'vertical' | 'horizontal';
}

/** 색상 표현 타입: 단색 문자열(Hex, RGB) 또는 그라데이션 객체 */
export type ColorStyle = string | GradientConfig;

/**
 * 색상 결정자(Accessor): 고정된 색상 스타일 또는 데이터 항목별로 동적 반환하는 함수
 * 
 * @example
 * ```ts
 * // 값에 따른 조건부 동적 색상
 * fill: (item, index) => item.value >= 80 ? '#10B981' : '#6366F1'
 * ```
 */
export type ColorAccessor = ColorStyle | ((item: DataItem, index: number) => ColorStyle);

/**
 * 바(Bar) 외곽 테두리 스타일
 */
export interface BarBorderStyle {
  /** 테두리 선 색상 */
  color: string;
  /** 테두리 선 두께 (픽셀) */
  width: number;
  /** 점선 스타일 배열 (예: [4, 2] -> 4px 선, 2px 빈칸) */
  dash?: number[];
}

/**
 * 데이터 수치 라벨이 위치할 기준점
 * - 'top-outside': 바 상단 바깥쪽 (기본 권장)
 * - 'inside-top': 바 내부 상단
 * - 'inside-center': 바 내부 정중앙
 * - 'inside-bottom': 바 내부 하단
 * - 'bottom-outside': X축 기준선 바로 아래
 * - 'none': 라벨 숨김
 */
export type LabelPosition =
  | 'top-outside'
  | 'inside-top'
  | 'inside-center'
  | 'inside-bottom'
  | 'bottom-outside'
  | 'none';

/**
 * 사용자가 Canvas에 직접 라벨을 그릴 때 전달받는 컨텍스트 정보
 */
export interface LabelCustomRenderContext {
  /** 바의 X 시작 좌표 */
  x: number;
  /** 바의 Y 시작 좌표 */
  y: number;
  /** 바의 너비 */
  width: number;
  /** 바의 높이 */
  height: number;
  /** 해당 데이터 아이템 원본 */
  item: DataItem;
  /** 데이터 인덱스 */
  index: number;
}

/**
 * 데이터 라벨 렌더링 옵션
 */
export interface DataLabelOptions {
  /** 라벨 표시 여부 (기본값: false) */
  visible?: boolean;
  /** 라벨 표시 위치 (기본값: 'top-outside') */
  position?: LabelPosition;
  /** 기준 위치로부터의 추가 오프셋 간격 (픽셀, 기본값: 6) */
  offset?: number;
  /** CSS 폰트 문자열 (예: '600 11px Pretendard, sans-serif') */
  font?: string;
  /** 라벨 글자 색상 (고정 문자열 또는 동적 콜백) */
  color?: string | ((item: DataItem, index: number) => string);
  /** 텍스트 포맷팅 함수 (예: (val) => `${val.toLocaleString()}건`) */
  formatter?: (value: number, item: DataItem, index: number) => string;
  /** 디자이너 커스텀용 캔버스 직접 렌더러 함수 */
  renderCustom?: (ctx: CanvasRenderingContext2D, context: LabelCustomRenderContext) => void;
}

/**
 * 바(Bar) 진행 방향
 * - `'vertical'`: 세로형 막대 차트 (기본값, X축=카테고리, Y축=수치)
 * - `'horizontal'`: 가로형 막대 차트 (Y축=카테고리, X축=수치)
 */
export type BarOrientation = 'vertical' | 'horizontal';

/**
 * 바(Bar) 배치 모드
 * - `'grouped'`: 다중 시리즈를 나란히 병렬 배치 (기본값)
 * - `'stacked'`: 다중 시리즈를 수직으로 누적 배치
 * - `'percent'`: 다중 시리즈를 100% 비율 기준으로 누적 배치
 */
export type BarGroupMode = 'grouped' | 'stacked' | 'percent';

/**
 * 다중 바 차트(Multi-Bar / Stacked Bar)용 개별 시리즈 데이터셋 인터페이스
 * 
 * @example
 * ```ts
 * const series: BarSeriesDataset[] = [
 *   { name: 'Frontend', data: [120, 150, 180, 210], color: '#6366F1' },
 *   { name: 'Backend', data: [90, 110, 140, 160], color: '#10B981' }
 * ];
 * ```
 */
export interface BarSeriesDataset {
  /** 시리즈 고유 식별 키 (미지정 시 `name` 사용) */
  id?: string;
  /** 범례 및 툴팁에 표시될 시리즈 이름 */
  name: string;
  /** 시리즈 수치 배열 (`number[]` 또는 `DataItem[]`) */
  data: (number | DataItem)[];
  /** 이 시리즈에 적용할 채우기 색상 (단색, 그라데이션, 또는 조건부 콜백) */
  color?: ColorAccessor;
  /** 이 시리즈에 적용할 외곽 테두리 스타일 */
  border?: BarBorderStyle | ((item: DataItem, index: number) => BarBorderStyle | undefined);
}

/**
 * 바(Bar) 형태 및 비주얼 스타일 옵션
 */
export interface BarStyleOptions {
  /** 바 진행 방향 ('vertical': 세로형(기본값) | 'horizontal': 가로형) */
  orientation?: BarOrientation;
  /** 다중 시리즈 배치 모드 ('grouped' | 'stacked' | 'percent', 기본값: 'grouped') */
  mode?: BarGroupMode;
  /** 누적(Stacked) 모드 단축 설정 (`true` 설정 시 `mode: 'stacked'`와 동일) */
  stacked?: boolean;
  /** 한 슬롯 내에서 바(또는 바 그룹 전체)가 차지하는 너비 비율 (0.1 ~ 1.0, 기본값: 0.65) */
  widthRatio?: number;
  /** 그룹형(grouped) 바 차트에서 같은 슬롯 내 개별 바 사이의 간격 비율 (0.0 ~ 0.5, 기본값: 0.12) */
  groupGap?: number;
  /**
   * 바 요소 사이의 픽셀 간격 (px, 선택)
   * - `grouped` 모드: `widthRatio`로 결정된 개별 바 폭을 유지한 채, 슬롯 여유 공간 내에서 바 사이 직선 간격(px)을 조절합니다 (`groupGap` 비율보다 우선 적용).
   * - `stacked` / `percent` 모드: 누적된 세그먼트 사이의 세로 간격(px)을 지정합니다.
   */
  barGap?: number;
  /** 바의 최대 허용 너비 (픽셀) */
  maxWidth?: number;
  /** 바의 최소 허용 너비 (픽셀) */
  minWidth?: number;
  /** 바 채우기 색상 (단색, 그라데이션, 또는 조건부 콜백) */
  fill?: ColorAccessor;
  /** 바 모서리 둥글기 (숫자 또는 [TL, TR, BR, BL] 배열) */
  borderRadius?: BorderRadius;
  /** 바 외곽 테두리 스타일 */
  border?: BarBorderStyle | ((item: DataItem, index: number) => BarBorderStyle | undefined);
  /** 마우스 호버 시 하이라이트 스타일 */
  hover?: {
    fill?: ColorAccessor;
    border?: BarBorderStyle;
    brightness?: number;
  };
}

/**
 * 차트 전역 폰트(타이포그래피) 설정 옵션
 */
export interface ChartFontOptions {
  /** 기본 폰트 패밀리 (예: `'Pretendard, Inter, sans-serif'`) */
  family?: string;
  /** 기본 폰트 크기 (px, 기본값: 11) */
  size?: number;
  /** 기본 폰트 두께 (예: `500`, `600`, `'bold'`) */
  weight?: number | string;
}

/**
 * 격자선 선 패턴 프리셋 타입
 * - `'solid'`: 실선
 * - `'dashed'`: 파선 ([5, 4])
 * - `'dotted'`: 점선 ([2, 3])
 */
export type GridStrokePattern = 'solid' | 'dashed' | 'dotted';

/**
 * 격자선(Grid) 단일 축 스타일
 */
export interface GridLineStyle {
  /** 표시 여부 (Y축 기본값: true, X축 기본값: false) */
  visible?: boolean;
  /** 선 색상 (기본값: '#F1F5F9') */
  color?: string;
  /** 선 불투명도 (0.0 ~ 1.0, 기본값: 1.0) */
  opacity?: number;
  /** 선 두께 (기본값: 1) */
  lineWidth?: number;
  /** 선 스타일 프리셋 ('solid' | 'dashed' | 'dotted') */
  style?: GridStrokePattern;
  /** 점선 간격 배열 (예: [3, 3], [] 지정 시 실선) */
  lineDash?: number[];
}

/**
 * 차트 플롯 영역 외곽 테두리 박스 스타일
 */
export interface GridBorderStyle {
  /** 플롯 외곽 박스 표시 여부 (기본값: false) */
  visible?: boolean;
  /** 테두리 색상 */
  color?: string;
  /** 테두리 선 두께 (px, 기본값: 1) */
  lineWidth?: number;
  /** 테두리 점선 패턴 배열 */
  lineDash?: number[];
  /** 테두리 모서리 둥글기 (px, 기본값: 0) */
  radius?: number;
}

/**
 * 격자 사이 줄무늬 배경(Alternate Band / Zebra Fill) 스타일
 */
export interface GridAlternateBandStyle {
  /** 줄무늬 배경 표시 여부 (기본값: false) */
  visible?: boolean;
  /** 짝수 밴드 채우기 색상 (예: `'rgba(148, 163, 184, 0.06)'`) */
  color?: string;
  /** 줄무늬 방향 ('horizontal': 가로 줄무늬, 'vertical': 세로 줄무늬, 기본값: 'horizontal') */
  direction?: 'horizontal' | 'vertical';
}

/** 배경 그리드 옵션 */
export interface GridOptions {
  /** 수직(X) 격자선 옵션 */
  x?: GridLineStyle;
  /** 수평(Y) 격자선 옵션 */
  y?: GridLineStyle;
  /** 차트 플롯 외곽 테두리 박스 옵션 */
  border?: GridBorderStyle;
  /** 격자 줄무늬 배경(Alternate Band) 옵션 */
  alternateBand?: GridAlternateBandStyle;
}

/**
 * 어노테이션 기준선 선 패턴 프리셋 (`'solid' | 'dashed' | 'dotted'`)
 */
export type AnnotationStrokeStyle = GridStrokePattern;

/**
 * 어노테이션 라벨 정렬 위치
 * - 수평(Y) 기준선/구간: `'start'`(좌측), `'center'`(중앙), `'end'`(우측, 기본값)
 * - 수직(X) 기준선/구간: `'start'`(상단, 기본값), `'center'`(중앙), `'end'`(하단)
 */
export type AnnotationLabelAlign = 'start' | 'center' | 'end';

/**
 * 어노테이션 렌더링 레이어 순서
 * - `'behind'`: 데이터 시리즈(바/라인) 뒤 (`background` 레이어)
 * - `'front'`: 데이터 시리즈(바/라인) 앞 (`series` 레이어 상단)
 */
export type AnnotationLayer = 'behind' | 'front';

/**
 * 어노테이션(기준선/목표 구간) 라벨 스타일 옵션
 */
export interface AnnotationLabelOptions {
  /** 표시할 텍스트 문자열 */
  text?: string;
  /** 라벨 정렬 위치 (`'start' | 'center' | 'end'`) */
  align?: AnnotationLabelAlign;
  /** 기준선/구간 경계로부터의 간격 오프셋 (px, 기본값: 6) */
  offset?: number;
  /** CSS 폰트 문자열 (미지정 시 차트 전역 `font` 계승) */
  font?: string;
  /** 라벨 텍스트 색상 (Hex/RGB/`var(--token)`, 미지정 시 기준선/구간 색상 사용) */
  color?: string;
  /** 라벨 배지(Pill) 배경 색상 (Hex/RGB/`var(--token)`, 지정 시 둥근 배경 박스 표시) */
  backgroundColor?: string;
  /** 라벨 배지 모서리 둥글기 (px, 기본값: 4) */
  borderRadius?: number;
  /** 라벨 배지 내부 여백 (px, 기본값: `{ x: 6, y: 2 }`) */
  padding?: {
    x?: number;
    y?: number;
  };
}

/**
 * 기준선(Reference Line) 어노테이션 옵션
 * - `axis: 'y'`(기본값): 수평 기준선 (KPI 목표선, 평균선 등, `value`는 Y축 수치)
 * - `axis: 'x'`: 수직 기준선 (이벤트·배포 시점 마커 등, `value`는 X축 인덱스 또는 X축 라벨 문자열)
 *
 * @example
 * ```ts
 * const targetLine: ReferenceLineAnnotation = {
 *   axis: 'y',
 *   value: 200,
 *   label: '목표 200',
 *   color: 'var(--red)',
 *   style: 'dashed',
 * };
 * ```
 */
export interface ReferenceLineAnnotation {
  /** 고유 식별자 (선택) */
  id?: string;
  /** 기준 축 (`'y'`: 수평 기준선, `'x'`: 수직 기준선, 기본값: `'y'`) */
  axis?: 'y' | 'x';
  /** 기준 위치 값 (`axis: 'y'` 숫자, `axis: 'x'` 인덱스 숫자 또는 X축 라벨 문자열) */
  value: number | string;
  /** 기준선 색상 (Hex/RGB/`var(--token)`, 기본값: `'#EF4444'`) */
  color?: string;
  /** 기준선 두께 (px, 기본값: 1.5) */
  lineWidth?: number;
  /** 기준선 불투명도 (0.0 ~ 1.0, 기본값: 1.0) */
  opacity?: number;
  /** 기준선 패턴 프리셋 (`'solid' | 'dashed' | 'dotted'`, 기본값: `'dashed'`) */
  style?: AnnotationStrokeStyle;
  /** 커스텀 점선 간격 배열 (예: `[6, 4]`, 지정 시 `style` 프리셋보다 우선) */
  lineDash?: number[];
  /** 라벨 텍스트 문자열 또는 상세 라벨 옵션 */
  label?: string | AnnotationLabelOptions;
  /** 렌더링 레이어 (`'front'`: 시리즈 위(기본값), `'behind'`: 시리즈 뒤) */
  layer?: AnnotationLayer;
  /**
   * `axis: 'y'` 기준선 값이 데이터 범위를 벗어날 때 Y축 도메인을 자동 확장할지 여부
   * (기본값: `true` — 목표선 등이 차트 상·하단 밖으로 잘리지 않도록 보장)
   */
  includeInDomain?: boolean;
}

/**
 * 목표/정상 구간 음영 밴드(Reference Band) 어노테이션 옵션
 * - `axis: 'y'`(기본값): 수평 음영 구간 (정상 SLA·목표 범위 등, `from`~`to`는 Y축 수치)
 * - `axis: 'x'`: 수직 음영 구간 (프로모션·이벤트 기간 등, `from`~`to`는 X축 인덱스 또는 라벨 문자열)
 *
 * @example
 * ```ts
 * const normalBand: ReferenceBandAnnotation = {
 *   axis: 'y',
 *   from: 100,
 *   to: 180,
 *   label: '목표 구간',
 *   color: 'var(--green)',
 *   opacity: 0.12,
 * };
 * ```
 */
export interface ReferenceBandAnnotation {
  /** 고유 식별자 (선택) */
  id?: string;
  /** 기준 축 (`'y'`: 수평 밴드, `'x'`: 수직 밴드, 기본값: `'y'`) */
  axis?: 'y' | 'x';
  /** 구간 시작 값 (`axis: 'y'` 숫자, `axis: 'x'` 인덱스 숫자 또는 X축 라벨 문자열) */
  from: number | string;
  /** 구간 종료 값 (`axis: 'y'` 숫자, `axis: 'x'` 인덱스 숫자 또는 X축 라벨 문자열) */
  to: number | string;
  /** 구간 채우기 색상 (Hex/RGB/`var(--token)`, 기본값: `'#10B981'`) */
  color?: string;
  /** 구간 채우기 불투명도 (0.0 ~ 1.0, 기본값: 0.12) */
  opacity?: number;
  /** 구간 외곽 테두리 선 색상 (선택) */
  borderColor?: string;
  /** 구간 외곽 테두리 두께 (px, 기본값: 0) */
  borderWidth?: number;
  /** 구간 외곽 테두리 선 패턴 (`'solid' | 'dashed' | 'dotted'`, 기본값: `'solid'`) */
  borderStyle?: AnnotationStrokeStyle;
  /** 라벨 텍스트 문자열 또는 상세 라벨 옵션 */
  label?: string | AnnotationLabelOptions;
  /** 렌더링 레이어 (`'behind'`: 시리즈 뒤(기본값), `'front'`: 시리즈 위) */
  layer?: AnnotationLayer;
  /**
   * `axis: 'y'` 구간 값이 데이터 범위를 벗어날 때 Y축 도메인을 자동 확장할지 여부
   * (기본값: `true`)
   */
  includeInDomain?: boolean;
}

/**
 * 차트 어노테이션(기준선 · 목표 구간 음영) 통합 옵션
 */
export interface AnnotationOptions {
  /** 기준선(Reference Line) 목록 */
  lines?: ReferenceLineAnnotation[];
  /** 목표/정상 구간(Reference Band) 목록 */
  bands?: ReferenceBandAnnotation[];
}

/**
 * 축 단위(Unit) 또는 타이틀(Title) 스타일 옵션
 */
export interface AxisTitleOptions {
  /** 표시할 축 단위 또는 타이틀 텍스트 (예: `'(만원)'`, `'매출액 (억원)'`, `'기간 (월)'`) */
  text: string;
  /** CSS 폰트 문자열 (미지정 시 축 라벨 폰트 계승) */
  font?: string;
  /** 글자 색상 (Hex/RGB/`var(--token)`, 미지정 시 축 `labelColor` 계승) */
  color?: string;
  /** 축/플롯 경계로부터의 추가 간격 오프셋 (px) */
  offset?: number;
}

/** 축(Axis) 옵션 (X축, Y축 공통) */
export interface AxisOptions {
  /** 축 및 레이블 표시 여부 (기본값: true) */
  visible?: boolean;
  /** 기준선 색상 */
  color?: string;
  /** 기준선 두께 (0이면 선 숨김) */
  lineWidth?: number;
  /** 눈금 틱 크기 */
  tickSize?: number;
  /** 라벨 폰트 */
  font?: string;
  /** 라벨 글자 색상 */
  labelColor?: string;
  /** 축선과 라벨 텍스트 사이의 간격 */
  labelOffset?: number;
  /** 라벨 값 포맷터 함수 */
  formatter?: (value: string | number) => string;
  /**
   * Y축 수치 도메인 최솟값 고정 (선택, `yAxis` 전용)
   * - 지정 시 자동 산출/nice 확장을 덮어쓰고 정확한 하한으로 고정합니다.
   */
  min?: number;
  /**
   * Y축 수치 도메인 최댓값 고정 (선택, `yAxis` 전용)
   * - 지정 시 자동 산출/nice 확장을 덮어쓰고 정확한 상한으로 고정합니다.
   */
  max?: number;
  /**
   * 목표 눈금 개수 (선택, 기본값: `5`)
   * - `yAxis`: Y축 눈금 및 수평 격자선(`Grid`) 간격 계산에 함께 적용됩니다 (`2 ~ 20` 범위로 안전 클램핑).
   * - `xAxis`: 뷰포트 내 표시할 최대 X축 라벨 개수 힌트로 동작합니다.
   */
  tickCount?: number;
  /**
   * 축 단위(Unit) 또는 타이틀(Title) 표기 (문자열 또는 `AxisTitleOptions`)
   * - `yAxis`: Y축 최상단 위에 수평 배치 (예: `'(만원)'`, `'(%)'`)
   * - `xAxis`: X축 라벨 하단 중앙 배치 (예: `'월별'`)
   */
  title?: string | AxisTitleOptions;
}

/**
 * 다중 시리즈(Multi-Series) 툴팁에 전달되는 개별 시리즈 항목 정보
 */
export interface TooltipEntry {
  /** 시리즈 고유 식별 키 */
  seriesKey: string;
  /** 시리즈 이름 */
  seriesName: string;
  /** 시리즈 마커 색상 */
  color: string;
  /** 해당 X축 위치의 수치값 */
  value: number;
  /** 누적(Percent) 모드 등에서의 비중 (0 ~ 100, 선택) */
  percentage?: number;
  /** 원본 데이터 아이템 */
  item: DataItem;
  /** 현재 마우스가 직접 올라간 강조 시리즈 여부 */
  highlighted?: boolean;
}

/** 툴팁 테마 프리셋 */
export type TooltipTheme = 'dark' | 'light';

/** 툴팁 배치 방향 (`'auto'`는 공간에 따라 상/하 자동 반전) */
export type TooltipPlacement = 'auto' | 'top' | 'bottom' | 'left' | 'right';

/**
 * 툴팁 외형 커스텀 스타일 옵션 (디자인 토큰 `var(--token)` 문자열 지원)
 */
export interface TooltipStyleOptions {
  /** 배경색 (예: `'#FFFFFF'`, `'rgba(15, 23, 42, 0.92)'`, `'var(--surface-ultra-low)'`) */
  background?: string;
  /** 기본 텍스트 색상 */
  color?: string;
  /** 제목(헤더) 텍스트 색상 */
  titleColor?: string;
  /** 수치(값) 텍스트 색상 */
  valueColor?: string;
  /** 보조 텍스트(퍼센트·푸터 라벨) 색상 */
  mutedColor?: string;
  /** 테두리 색상 */
  borderColor?: string;
  /** 테두리 두께 (px, 기본값: 1) */
  borderWidth?: number;
  /** 모서리 둥글기 (px 또는 CSS 문자열, 예: `8`, `'12px'`) */
  borderRadius?: number | string;
  /** 내부 여백 (px 또는 CSS padding 문자열, 예: `'10px 14px'`) */
  padding?: number | string;
  /** 그림자 (`box-shadow` CSS 문자열 또는 `'none'`) */
  shadow?: string;
  /** 배경 블러 (예: `'blur(8px)'` 또는 `'none'`) */
  backdropFilter?: string;
  /** 폰트 패밀리 */
  fontFamily?: string;
  /** 기본 글자 크기 (px, 기본값: 12) */
  fontSize?: number;
  /** 최대 너비 (px 또는 CSS 문자열, 지정 시 자동 줄바꿈 허용) */
  maxWidth?: number | string;
  /** 최소 너비 (px 또는 CSS 문자열) */
  minWidth?: number | string;
  /** CSS `z-index` (기본값: 9999) */
  zIndex?: number;
}

/**
 * 헤드리스/외부 컴포넌트 커스텀 툴팁(`render`)에 전달되는 컨텍스트 정보
 */
export interface TooltipRenderContext {
  /** 툴팁 표시 모드 (`'single'`: 단일 항목, `'multi'`: 다중 시리즈 통합) */
  mode: 'single' | 'multi';
  /** 앵커 X 좌표 (컨테이너 기준 px) */
  x: number;
  /** 앵커 Y 좌표 (컨테이너 기준 px) */
  y: number;
  /** 표시 제목 (단일 모드: `item.label`, 다중 모드: X축 슬롯 라벨) */
  title: string;
  /** 데이터 인덱스 */
  index: number;
  /** 단일 모드 원본 데이터 항목 */
  item?: DataItem;
  /** 다중 모드 시리즈 항목 배열 */
  entries?: TooltipEntry[];
  /** 하단 요약 라벨 (예: `'합계'`) */
  footerLabel?: string;
  /** 하단 요약 값 */
  footerValue?: string;
  /** 내장 툴팁 루트 DOM 엘리먼트 */
  element: HTMLElement;
  /** 차트 컨테이너 DOM 엘리먼트 */
  container: HTMLElement;
}

/** 툴팁(Tooltip) 옵션 */
export interface TooltipOptions {
  /** 툴팁 활성화 여부 (기본값: true) */
  enabled?: boolean;
  /** 다중 시리즈 차트에서 같은 X축 슬롯의 모든 시리즈 값을 하나의 통합 툴팁에 표시할지 여부 (기본값: true) */
  shared?: boolean;
  /** 툴팁 테마 프리셋 (`'dark'` | `'light'`, 기본값: `'dark'`) */
  theme?: TooltipTheme;
  /**
   * `true` 설정 시 시각적 인라인 스타일(배경·글자색·패딩·테두리·그림자 등)을 제거하고
   * 위치/표시용 최소 스타일만 유지합니다. `className`이나 Tailwind CSS로 `!important` 없이 커스텀할 때 사용합니다.
   */
  unstyled?: boolean;
  /** 툴팁 외형 선언적 스타일 오버라이드 (디자인 토큰 `var(--token)` 지원) */
  style?: TooltipStyleOptions;
  /** 커스텀 CSS 클래스명 */
  className?: string;
  /** 타겟 기준점과 툴팁 사이의 간격 (px, 기본값: 12) */
  offset?: number;
  /** 툴팁 배치 방향 (`'auto'` | `'top'` | `'bottom'` | `'left'` | `'right'`, 기본값: `'auto'`) */
  placement?: TooltipPlacement;
  /** 말풍선 꼬리표(화살표) 표시 여부 (기본값: false) */
  arrow?: boolean;
  /** `true` 설정 시 `pointer-events: auto`로 전환하여 툴팁 내부 버튼/링크 클릭을 허용합니다 (기본값: false) */
  interactive?: boolean;
  /** 기본 레이아웃을 유지하면서 제목(헤더) 텍스트만 커스텀하는 포맷터 */
  titleFormatter?: (title: string, index: number, item?: DataItem) => string;
  /** 기본 레이아웃을 유지하면서 수치 값 텍스트만 커스텀하는 포맷터 */
  valueFormatter?: (value: number, item: DataItem, seriesName?: string) => string;
  /** 단일 시리즈 툴팁 내용 커스텀 포맷터 (HTML 문자열 또는 `HTMLElement` 반환 가능) */
  formatter?: (item: DataItem, index: number) => string | HTMLElement;
  /** 다중 시리즈 통합 툴팁 내용 커스텀 포맷터 (HTML 문자열 또는 `HTMLElement` 반환 가능) */
  multiFormatter?: (title: string, entries: TooltipEntry[], index: number) => string | HTMLElement;
  /**
   * 헤드리스/외부 컴포넌트 커스텀 렌더러 (React Portal, Vue 컴포넌트 등 외부 툴팁 연동용)
   * 지정 시 내장 DOM 툴팁을 숨기고 매 호버 갱신마다 컨텍스트를 전달합니다.
   */
  render?: (context: TooltipRenderContext) => void;
  /** 헤드리스/외부 툴팁 숨김 콜백 (`render`와 함께 사용) */
  onHide?: () => void;
}

/**
 * 범례(Legend) 배치 위치 (상좌/상중/상우, 하좌/하중/하우, 좌상/좌중/좌하, 우상/우중/우하 12방향 지원)
 * - `'top'` / `'top-left'` / `'top-center'` / `'top-right'`: 상단 좌/중/우
 * - `'bottom'` / `'bottom-left'` / `'bottom-center'` / `'bottom-right'`: 하단 좌/중/우
 * - `'left'` / `'left-top'` / `'left-middle'` / `'left-center'` / `'left-bottom'`: 좌측 상/중/하
 * - `'right'` / `'right-top'` / `'right-middle'` / `'right-center'` / `'right-bottom'`: 우측 상/중/하
 */
export type LegendPosition =
  | 'top'
  | 'bottom'
  | 'left'
  | 'right'
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right'
  | 'left-top'
  | 'left-middle'
  | 'left-center'
  | 'left-bottom'
  | 'right-top'
  | 'right-middle'
  | 'right-center'
  | 'right-bottom';

/**
 * 범례(Legend) 정렬 방식
 */
export type LegendAlign = 'start' | 'center' | 'end';

/**
 * 범례(Legend) 마커 아이콘 형태
 * - `'circle'`: 원형
 * - `'rounded'`: 둥근 사각형 (기본값)
 * - `'square'`: 직각 사각형
 * - `'line'`: 선형
 */
export type LegendMarkerShape = 'circle' | 'rounded' | 'square' | 'line';

/**
 * 단일 범례 항목 인터페이스
 */
export interface LegendItem {
  /** 범례 항목의 고유 식별 키 (예: 카테고리명 또는 항목 라벨/ID) */
  key: string;
  /** 화면에 표시될 범례 텍스트 */
  label: string;
  /** 마커 아이콘 색상 (Hex/RGB 문자열) */
  color: string;
  /** 관련 수치 합계 또는 대푯값 (선택) */
  value?: number;
  /** 현재 활성화(표시) 상태 여부 (기본값: true) */
  active?: boolean;
}

/**
 * 범례(Legend) 컴포넌트 옵션
 * 
 * @example
 * ```ts
 * const legend: LegendOptions = {
 *   visible: true,
 *   position: 'top',
 *   align: 'end',
 *   markerShape: 'rounded',
 *   interactive: true
 * };
 * ```
 */
export interface LegendOptions {
  /** 범례 표시 여부 (기본값: true) */
  visible?: boolean;
  /** 범례 배치 위치 ('top' | 'bottom' | 'left' | 'right', 기본값: 'top') */
  position?: LegendPosition;
  /** 범례 정렬 방식 ('start' | 'center' | 'end', 기본값: 'end') */
  align?: LegendAlign;
  /** 마커 아이콘 도형 형태 ('circle' | 'rounded' | 'square' | 'line', 기본값: 'rounded') */
  markerShape?: LegendMarkerShape;
  /** 범례 항목 클릭 시 데이터 토글(표시/숨김) 활성화 여부 (기본값: true) */
  interactive?: boolean;
  /** 글자 크기 (px, 기본값: 12) */
  fontSize?: number;
  /** 폰트 패밀리 (예: `'Pretendard, Inter, sans-serif'`) */
  fontFamily?: string;
  /** 폰트 두께 (예: `500`, `600`, `'bold'`) */
  fontWeight?: number | string;
  /** 활성 항목 글자 색상 (기본값: '#E2E8F0') */
  textColor?: string;
  /** 비활성(숨김) 항목 글자 색상 (기본값: '#64748B') */
  inactiveColor?: string;
  /** 자동 추출 시 표시할 최대 범례 개수 (기본값: 12) */
  maxItems?: number;
  /** 수동으로 지정할 커스텀 범례 아이템 목록 (미지정 시 데이터/카테고리에서 자동 추출) */
  items?: LegendItem[];
  /** 범례 텍스트 커스텀 포맷터 */
  formatter?: (item: LegendItem) => string;
  /** 범례 항목 클릭 시 호출되는 콜백 */
  onClick?: (item: LegendItem, active: boolean) => void;
  /** 범례 항목 마우스 호버/이탈 시 호출되는 콜백 */
  onHover?: (item: LegendItem | null) => void;
}

/**
 * 내장 애니메이션 이징(가감속) 함수 타입
 * - `'linear'`: 일정한 속도로 진행
 * - `'easeOutCubic'`: 부드럽게 감속하며 마무리
 * - `'easeOutQuart'`: 빠르고 세련되게 감속 (기본값)
 * - `'easeOutExpo'`: 초반에 역동적으로 치고 나가며 감속
 * - `'easeOutBack'`: 목표치를 살짝 넘어섰다가 탄성 있게 안착
 */
export type EasingType =
  | 'linear'
  | 'easeOutCubic'
  | 'easeOutQuart'
  | 'easeOutExpo'
  | 'easeOutBack';

/**
 * 차트 렌더링 애니메이션 옵션
 * 
 * @example
 * ```ts
 * const animation: AnimationOptions = {
 *   enabled: true,
 *   duration: 700,
 *   easing: 'easeOutQuart'
 * };
 * ```
 */
export interface AnimationOptions {
  /** 애니메이션 활성화 여부 (기본값: true) */
  enabled?: boolean;
  /** 애니메이션 재생 시간 (밀리초 단위, 기본값: 650) */
  duration?: number;
  /** 이징 프리셋 이름 또는 커스텀 이징 함수 `(t: number) => number` (기본값: 'easeOutQuart') */
  easing?: EasingType | ((t: number) => number);
  /** 애니메이션 완료 시 호출되는 콜백 */
  onComplete?: () => void;
}

/**
 * 반응형(Responsive) 레이아웃 및 브레이크포인트 자동 보정 옵션
 *
 * @example
 * ```ts
 * const responsive: ResponsiveOptions = {
 *   enabled: true,
 *   aspectRatio: 1.6, // 가로:세로 16:10 비율 자동 유지
 *   minHeight: 220,
 *   compactBreakpoint: 480
 * };
 * ```
 */
export interface ResponsiveOptions {
  /** 반응형 여백/크기 자동 보정 활성화 여부 (기본값: true) */
  enabled?: boolean;
  /**
   * 컨테이너에 명시적 CSS `height`가 없거나 비율 고정 모드를 원할 때 적용할 가로/세로 비율
   * (예: `1.6` = 16:10 비율, `2.0` = 2:1 와이드 비율)
   */
  aspectRatio?: number;
  /** 자동 높이 산출 시 보장할 최소 높이 (px, 기본값: 200) */
  minHeight?: number;
  /** 자동 높이 산출 시 제한할 최대 높이 (px) */
  maxHeight?: number;
  /** 모바일/컴팩트 모드로 전환할 기준 가로 너비 (px, 기본값: 480) */
  compactBreakpoint?: number;
  /** 컨테이너 리사이즈 시 호출되는 콜백 */
  onResize?: (width: number, height: number, isCompact: boolean) => void;
}

/**
 * 차트 선택 상태(Selected State) 페이로드
 */
export interface ChartSelectionState {
  /** 선택된 데이터 인덱스 (활성 데이터 기준) */
  index: number;
  /** 선택된 데이터 아이템 */
  item: DataItem;
  /** 다중 시리즈 차트에서 선택된 시리즈 키 (단일 시리즈/파이/도넛/퍼널에서는 `null`) */
  seriesKey?: string | null;
}

/**
 * 클릭 선택(Selection) 및 비선택 항목 디밍(Dimming) 옵션 (5종 차트 공통)
 *
 * @example
 * ```ts
 * selection: {
 *   enabled: true,
 *   dimOpacity: 0.28,
 *   toggle: true,
 *   selectedIndex: 2,
 * }
 * ```
 */
export interface SelectionOptions {
  /** 클릭 선택 활성화 여부 (기본값: `false`, 객체 전달 시 기본 `true`, `click` 이벤트는 항상 발행) */
  enabled?: boolean;
  /** 선택 상태일 때 비선택 항목에 적용할 불투명도 (0.05 ~ 1.0, 기본값: `0.28`) */
  dimOpacity?: number;
  /** 이미 선택된 항목을 다시 클릭할 때 선택을 해제할지 여부 (기본값: `true`) */
  toggle?: boolean;
  /** 초기 선택 인덱스 (선택, `0` 이상 지정 시 초기 렌더링 및 `toSVG()`에서도 해당 항목 강조) */
  selectedIndex?: number | null;
  /** 다중 시리즈 차트(`BarChart`, `LineChart`)에서 특정 시리즈까지 한정 선택할 키 (선택) */
  selectedSeriesKey?: string | null;
  /** 선택 항목 변경 시 호출되는 콜백 (`chart.on('select', ...)`와 함께 호출) */
  onChange?: (selection: ChartSelectionState | null) => void;
}

/**
 * 빈 데이터 상태(Empty State) 선언적 렌더링 옵션 (5종 차트 공통)
 * - 데이터가 비어 있거나(`[]`) 범례 토글로 모든 항목이 숨겨졌을 때 차트 내부에 안내 문구와 가이드 배경을 표시합니다.
 *
 * @example
 * ```ts
 * emptyState: {
 *   text: '표시할 데이터가 없습니다',
 *   subtext: '필터 조건을 변경해 보세요',
 *   showGrid: true,
 * }
 * ```
 */
export interface EmptyStateOptions {
  /** 빈 상태 안내 표시 여부 (기본값: `true` — `emptyState: true` / 문자열 / 객체 전달 시 활성화) */
  enabled?: boolean;
  /** 중앙 메인 안내 문구 (기본값: `'표시할 데이터가 없습니다'`) */
  text?: string;
  /** 메인 문구 하단 보조 안내 문구 (선택) */
  subtext?: string;
  /** 메인 안내 문구 색상 (Hex/RGB/`var(--token)`, 기본값: `'var(--on-surface)'`) */
  color?: string;
  /** 보조 안내 문구 색상 (Hex/RGB/`var(--token)`, 기본값: `'var(--on-surface-mid)'`) */
  subtextColor?: string;
  /** 메인 안내 문구 CSS 폰트 문자열 (미지정 시 차트 전역 `font` 계승) */
  font?: string;
  /** 보조 안내 문구 CSS 폰트 문자열 */
  subtextFont?: string;
  /** 빈 상태에서도 은은한 가이드 격자/링/단계를 함께 표시할지 여부 (기본값: `true`) */
  showGrid?: boolean;
  /** 가이드 선/도형 색상 (Hex/RGB/`var(--token)`, 기본값: `'var(--outline)'`) */
  guideColor?: string;
}

/**
 * 프로그래매틱 하이라이트(`chart.highlight(...)`) 옵션
 */
export interface HighlightOptions {
  /** 다중 시리즈 차트에서 강조할 특정 시리즈 키 (선택) */
  seriesKey?: string | null;
  /** 프로그래매틱 하이라이트 시 툴팁도 함께 표시할지 여부 (기본값: `false` — 다중 차트 동기화 시 툴팁 충돌 방지) */
  showTooltip?: boolean;
}

/**
 * BarChart 전체 초기화 옵션
 */
export interface BarChartOptions {
  /** 단일 시리즈 데이터 배열 (`series`를 사용할 경우 생략 가능) */
  data?: DataItem[];
  /** 다중 시리즈(Grouped / Stacked Bar) 데이터셋 배열 */
  series?: BarSeriesDataset[];
  /** 다중 시리즈에서 숫자 배열(`number[]`)을 사용할 때 지정할 X축 라벨 목록 */
  xLabels?: string[];
  /** 차트 내부 여백 설정 */
  padding?: Partial<Padding>;
  /** 차트 전역 폰트(패밀리, 크기, 두께) 설정 */
  font?: ChartFontOptions;
  /** 반응형 레이아웃 및 자동 여백/비율 설정 (`true`/`false` 또는 상세 설정 객체, 기본값: true) */
  responsive?: boolean | ResponsiveOptions;
  /** 바 스타일 옵션 */
  bar?: BarStyleOptions;
  /** 데이터 수치 라벨 옵션 */
  labels?: DataLabelOptions;
  /** 배경 격자선 옵션 */
  grid?: GridOptions;
  /** 기준선 · 목표 구간 어노테이션 옵션 */
  annotations?: AnnotationOptions;
  /** X축 옵션 */
  xAxis?: AxisOptions;
  /** Y축 옵션 */
  yAxis?: AxisOptions;
  /** 툴팁 옵션 */
  tooltip?: TooltipOptions;
  /** 범례(Legend) 표시 및 데이터 토글 옵션 (`true`/`false` 또는 상세 설정 객체) */
  legend?: boolean | LegendOptions;
  /** 렌더링 애니메이션 옵션 (`false` 전달 시 즉시 렌더링, 기본값: 활성화) */
  animation?: boolean | AnimationOptions;
  /** 클릭 선택 및 비선택 항목 디밍 옵션 (`true` 또는 상세 설정 객체) */
  selection?: boolean | SelectionOptions;
  /** 빈 데이터 상태 선언적 렌더링 옵션 (`true`, 안내 문구 문자열, 또는 상세 설정 객체) */
  emptyState?: boolean | string | EmptyStateOptions;
  /** 마우스 휠 줌 옵션 */
  zoom?: {
    /** 줌 활성화 여부 (기본값: true) */
    enabled?: boolean;
    /** 최대로 확대했을 때 화면에 보일 최소 데이터 개수 (기본값: 5) */
    minPoints?: number;
  };
  /** 마우스 드래그 좌우 스크롤(팬) 옵션 */
  pan?: {
    /** 팬 활성화 여부 (기본값: true) */
    enabled?: boolean;
  };
}

// ==========================================
// 🥧 Pie / Donut Chart Types
// ==========================================

/**
 * 계산된 단일 파이/도넛 조각의 기하 정보
 */
export interface PieSliceGeometry {
  /** 시작 각도 (라디안) */
  startAngle: number;
  /** 종료 각도 (라디안) */
  endAngle: number;
  /** 중심 각도 (라디안, 라벨 및 explode 오프셋 계산용) */
  midAngle: number;
  /** 내부 반지름 (px) */
  innerRadius: number;
  /** 외부 반지름 (px) */
  outerRadius: number;
  /** 전체 값 중 해당 조각이 차지하는 비율 (0 ~ 1) */
  percentage: number;
  /** 중심점 X */
  cx: number;
  /** 중심점 Y */
  cy: number;
  /** 해당 조각의 채우기 색상 */
  color: string;
  /** 원본 데이터 아이템 */
  item: DataItem;
  /** 원본 데이터 인덱스 */
  index: number;
  /** 잔여 비율을 채우는 배경 트랙 조각 여부 (`true`인 경우 호버/툴팁/라벨 제외) */
  isTrack?: boolean;
  /** 평행 간격(`sliceGap`) 적용 시 내부 아크 시작 각도 (라디안, 미지정 시 `startAngle` 사용) */
  innerStartAngle?: number;
  /** 평행 간격(`sliceGap`) 적용 시 내부 아크 종료 각도 (라디안, 미지정 시 `endAngle` 사용) */
  innerEndAngle?: number;
  /** 평행 간격(`sliceGap`) 적용 시 좁은 조각의 내부 교점 보정 반지름 (px, 미지정 시 `innerRadius` 사용) */
  innerArcRadius?: number;
}

/**
 * 파이/도넛 스타일 옵션
 */
export interface PieStyleOptions {
  /**
   * 도넛 차트 내부 구멍의 반지름 비율 (0.0 ~ 0.9, 기본값: 0 - 파이 차트)
   * 예: 0.6으로 설정하면 가운데가 뚫린 세련된 도넛 차트가 됩니다.
   */
  innerRadiusRatio?: number;
  /**
   * 전체 100%(360도) 기준이 되는 목표 최대값 (선택)
   * - 미지정 시: 전달된 `data` 값들의 합계(`total`)를 100%로 계산합니다 (기본 동작).
   * - 지정 시 (예: `maxValue: 100`): 각 데이터가 `item.value / maxValue` 비율만큼만 영역을 차지하고,
   *   남는 비율(예: 데이터 합이 56이면 나머지 44%)은 `trackColor`(배경 트랙 색상)로 채웁니다.
   *
   * @example
   * ```ts
   * pie: {
   *   innerRadiusRatio: 0.65,
   *   maxValue: 100,
   *   trackColor: 'var(--surface-low)' // 데이터 합이 56이면 나머지 44%를 배경색으로 채움
   * }
   * ```
   */
  maxValue?: number;
  /**
   * `maxValue` 대비 데이터가 채우지 못한 나머지 빈 영역을 채울 배경 트랙 색상 (선택)
   * - CSS 변수(`'var(--surface-low)'`, `'var(--outline-lower)'`) 또는 Hex/RGB 색상 지원
   * - `maxValue`를 생략하고 `trackColor`만 지정한 경우, 데이터 합계가 100 미만이면 자동으로 `maxValue: 100` 기준으로 동작합니다.
   * - 기본값: `'var(--surface-low)'` (`'transparent'` 또는 `'none'` 지정 시 빈 영역 미표시)
   */
  trackColor?: string;
  /** 조각들 사이의 빈 여백 각도 (라디안, 기본값: 도넛 0.02 / 파이 0) */
  padAngle?: number;
  /**
   * 조각들 사이의 일정한 평행 픽셀 간격 (px, 선택)
   * - 지정 시 안쪽(innerRadius)과 바깥쪽(outerRadius)이 동일한 직선 폭(px)으로 평행하게 분리됩니다.
   * - `sliceGap`이 지정되면(`undefined`가 아닌 경우) 각도 기반 `padAngle`보다 우선 적용됩니다.
   * - 미지정 시 기존 `padAngle` 동작을 유지합니다.
   */
  sliceGap?: number;
  /** 파이 조각 외곽 모서리 둥글기 (px, 기본값: 0) */
  cornerRadius?: number;
  /** 조각별 기본 컬러 팔레트 (기본 모던 색상 8종 내장) */
  colors?: string[] | ((item: DataItem, index: number) => string);
  /** 마우스 호버 시 중심에서 밖으로 살짝 튀어나오는 픽셀 거리 (기본값: 8) */
  hoverExplode?: number;
  /** 외곽 테두리 스타일 */
  border?: {
    color?: string;
    width?: number;
  };
}

/**
 * 파이/도넛 내장 데이터 라벨 표시 형식 프리셋
 * - `'label-percent'`: 이름 + 비율 (예: `1월 24%`, 기본값)
 * - `'percent'`: 비율만 (예: `24%`)
 * - `'value'`: 수치만 (예: `120`)
 * - `'label-value'`: 이름 + 수치 (예: `1월 120`)
 * - `'label'`: 이름만 (예: `1월`)
 */
export type PieLabelFormat = 'label-percent' | 'percent' | 'value' | 'label-value' | 'label';

/**
 * 파이 데이터 라벨 옵션
 */
export interface PieLabelOptions {
  /** 라벨 표시 여부 (기본값: true) */
  visible?: boolean;
  /** 라벨 위치 ('outside': 바깥쪽 가이드선, 'inside': 조각 내부, 'none': 숨김) */
  position?: 'outside' | 'inside' | 'none';
  /** 도형(조각)과 라벨 사이의 간격 오프셋 (px, 기본값: 4) */
  offset?: number;
  /** 내장 라벨 표시 형식 프리셋 (`formatter` 미지정 시 적용, 기본값: `'label-percent'`) */
  format?: PieLabelFormat;
  /** 라벨을 표시할 최소 조각 비율 (0 ~ 1, 기본값: `0.04` = 4%) */
  minPercentage?: number;
  /** `position: 'inside'`일 때 내부~외부 반지름 사이 배치 비율 (0.15 ~ 0.9, 미지정 시 파이 `0.62` / 도넛 `0.5`) */
  insideRadiusRatio?: number;
  /** 폰트 스타일 */
  font?: string;
  /** 글자 색상 */
  color?: string;
  /** 텍스트 포맷터 (지정 시 `format` 프리셋보다 우선 적용) */
  formatter?: (item: DataItem, percentage: number) => string;
}

/**
 * 도넛 차트 중앙에 표시할 텍스트 옵션
 */
export interface PieCenterContentOptions {
  /** 중앙 메인 타이틀/숫자 (예: 'Total' 또는 '1,240건') */
  title?: string | ((data: DataItem[], total: number) => string);
  /** 타이틀 폰트 */
  titleFont?: string;
  /** 타이틀 색상 */
  titleColor?: string;
  /** 하단 서브타이틀 텍스트 */
  subtitle?: string | ((data: DataItem[], total: number) => string);
  /** 서브타이틀 폰트 */
  subtitleFont?: string;
  /** 서브타이틀 색상 */
  subtitleColor?: string;
  /** 완전 커스텀 렌더러 함수 */
  renderCustom?: (ctx: CanvasRenderingContext2D, center: { cx: number; cy: number; innerRadius: number }) => void;
}

/**
 * PieChart 초기화 옵션
 */
export interface PieChartOptions {
  /** 차트에 바인딩할 데이터 배열 */
  data: DataItem[];
  /** 차트 내부 여백 설정 */
  padding?: Partial<Padding>;
  /** 차트 전역 폰트(패밀리, 크기, 두께) 설정 */
  font?: ChartFontOptions;
  /** 반응형 레이아웃 및 자동 여백/비율 설정 (`true`/`false` 또는 상세 설정 객체, 기본값: true) */
  responsive?: boolean | ResponsiveOptions;
  /** 파이 형태 및 색상 스타일 */
  pie?: PieStyleOptions;
  /** 데이터 라벨 옵션 */
  labels?: PieLabelOptions;
  /** 중앙 텍스트 옵션 (도넛 형태 사용 시) */
  center?: PieCenterContentOptions;
  /** 툴팁 옵션 */
  tooltip?: TooltipOptions;
  /** 범례(Legend) 표시 및 데이터 토글 옵션 (`true`/`false` 또는 상세 설정 객체) */
  legend?: boolean | LegendOptions;
  /** 렌더링 애니메이션 옵션 (`false` 전달 시 즉시 렌더링, 기본값: 활성화) */
  animation?: boolean | AnimationOptions;
  /** 클릭 선택 및 비선택 항목 디밍 옵션 (`true` 또는 상세 설정 객체) */
  selection?: boolean | SelectionOptions;
  /** 빈 데이터 상태 선언적 렌더링 옵션 (`true`, 안내 문구 문자열, 또는 상세 설정 객체) */
  emptyState?: boolean | string | EmptyStateOptions;
}

/**
 * 도넛 차트 스타일 옵션 (`PieStyleOptions` 확장, 기본 `innerRadiusRatio: 0.6`)
 */
export interface DonutStyleOptions extends PieStyleOptions {
  /**
   * 도넛 차트 내부 구멍의 반지름 비율 (0.1 ~ 0.85, 기본값: 0.6)
   */
  innerRadiusRatio?: number;
}

/**
 * 도넛 차트 데이터 라벨 옵션
 */
export type DonutLabelOptions = PieLabelOptions;

/**
 * 도넛 차트 중앙 요약 텍스트 옵션
 */
export type DonutCenterContentOptions = PieCenterContentOptions;

/**
 * DonutChart 초기화 옵션
 */
export interface DonutChartOptions {
  /** 차트에 바인딩할 데이터 배열 */
  data: DataItem[];
  /** 차트 내부 여백 설정 */
  padding?: Partial<Padding>;
  /** 차트 전역 폰트(패밀리, 크기, 두께) 설정 */
  font?: ChartFontOptions;
  /** 반응형 레이아웃 및 자동 여백/비율 설정 (`true`/`false` 또는 상세 설정 객체, 기본값: true) */
  responsive?: boolean | ResponsiveOptions;
  /** 도넛 형태 및 색상 스타일 (기본 `innerRadiusRatio: 0.6`) */
  donut?: DonutStyleOptions;
  /** `donut`의 하위 호환 별칭 (미지정 시 `donut` 옵션 사용) */
  pie?: PieStyleOptions;
  /** 데이터 라벨 옵션 */
  labels?: DonutLabelOptions;
  /** 도넛 차트 중앙 텍스트 옵션 */
  center?: DonutCenterContentOptions;
  /** 툴팁 옵션 */
  tooltip?: TooltipOptions;
  /** 범례(Legend) 표시 및 데이터 토글 옵션 (`true`/`false` 또는 상세 설정 객체) */
  legend?: boolean | LegendOptions;
  /** 렌더링 애니메이션 옵션 (`false` 전달 시 즉시 렌더링, 기본값: 활성화) */
  animation?: boolean | AnimationOptions;
  /** 클릭 선택 및 비선택 항목 디밍 옵션 (`true` 또는 상세 설정 객체) */
  selection?: boolean | SelectionOptions;
  /** 빈 데이터 상태 선언적 렌더링 옵션 (`true`, 안내 문구 문자열, 또는 상세 설정 객체) */
  emptyState?: boolean | string | EmptyStateOptions;
}

// ==========================================
// 📈 Line / Area Chart Types
// ==========================================

/**
 * 라인 보간(곡선) 방식
 * - `'linear'`: 데이터 포인트를 직선으로 연결
 * - `'smooth'`: 부드러운 3차 베지에 곡선(Spline)으로 연결
 * - `'step'`: 계단형(수평 이동 후 수직 이동)으로 연결
 */
export type LineCurveType = 'linear' | 'smooth' | 'step';

/**
 * 계산된 단일 라인 데이터 포인트의 화면 좌표 및 메타데이터
 */
export interface LinePointGeometry {
  /** 포인트의 캔버스 X 좌표 (px) */
  x: number;
  /** 포인트의 캔버스 Y 좌표 (px) */
  y: number;
  /** 원본 데이터 아이템 */
  item: DataItem;
  /** 원본 데이터 배열 상의 인덱스 */
  index: number;
}

/**
 * 선(Line) 스타일 옵션
 * 
 * @example
 * ```ts
 * const line: LineStyleOptions = {
 *   color: '#6366F1',
 *   width: 2.5,
 *   curve: 'smooth',
 *   tension: 0.35
 * };
 * ```
 */
export interface LineStyleOptions {
  /** 선 색상 (단색 Hex/RGB 또는 그라데이션 설정, 기본값: '#6366F1') */
  color?: ColorStyle;
  /** 선 두께 (픽셀 단위, 기본값: 2.5) */
  width?: number;
  /** 선 보간 형태 ('linear' | 'smooth' | 'step', 기본값: 'smooth') */
  curve?: LineCurveType;
  /** 'smooth' 곡선일 때의 곡률 텐션 (0.0 ~ 1.0, 기본값: 0.35) */
  tension?: number;
  /** 점선 패턴 배열 (예: [6, 4]) */
  dash?: number[];
}

/**
 * 라인 하단 영역(Area) 채우기 스타일 옵션
 * 
 * @example
 * ```ts
 * const area: AreaStyleOptions = {
 *   visible: true,
 *   fill: {
 *     type: 'linear',
 *     from: 'rgba(99, 102, 241, 0.45)',
 *     to: 'rgba(99, 102, 241, 0.0)',
 *     direction: 'vertical'
 *   }
 * };
 * ```
 */
export interface AreaStyleOptions {
  /** 영역 채우기 활성화 여부 (기본값: true) */
  visible?: boolean;
  /** 채우기 색상 또는 그라데이션 (미지정 시 선 색상 기반 반투명 그라데이션 자동 적용) */
  fill?: ColorStyle;
  /** 전체 채우기 영역의 투명도 (0.0 ~ 1.0, 기본값: 1.0) */
  opacity?: number;
  /** 그라데이션 상단(시작점) 불투명도 (0.0 ~ 1.0, 기본값: 0.42) */
  topOpacity?: number;
  /** 그라데이션 하단(끝점) 불투명도 (0.0 ~ 1.0, 기본값: 0.02) */
  bottomOpacity?: number;
  /** 그라데이션 상단 채도(Saturation, 0 ~ 100%, 미지정 시 원본 선 색상 채도 사용) */
  topSaturation?: number;
  /** 그라데이션 하단 채도(Saturation, 0 ~ 100%, 미지정 시 상단 채도와 동일) */
  bottomSaturation?: number;
  /** 원본 선 색상 대비 채도 증감치 (-100 ~ +100) */
  saturationDelta?: number;
  /** 그라데이션 상단 명도(Lightness, 0 ~ 100%, 미지정 시 원본 선 색상 명도 사용) */
  topLightness?: number;
  /** 그라데이션 하단 명도(Lightness, 0 ~ 100%, 미지정 시 상단 명도와 동일) */
  bottomLightness?: number;
  /** 원본 선 색상 대비 명도 증감치 (-100 ~ +100) */
  lightnessDelta?: number;
}

/**
 * 데이터 포인트 마커(점) 스타일 옵션
 */
export interface LinePointStyleOptions {
  /** 평상시 포인트 마커 표시 여부 (데이터가 많을 경우 false로 두면 깔끔하며 호버 시에만 표시 가능, 기본값: true) */
  visible?: boolean;
  /** 기본 포인트 원 반지름 (px, 기본값: 4) */
  radius?: number;
  /** 호버 시 확대될 포인트 원 반지름 (px, 기본값: 6) */
  hoverRadius?: number;
  /** 포인트 내부 채우기 색상 (기본값: '#0B0F19' 다크 배경색 또는 흰색) */
  fill?: string | ((item: DataItem, index: number) => string);
  /** 포인트 외곽 테두리 색상 (미지정 시 선 색상 자동 계승) */
  borderColor?: string | ((item: DataItem, index: number) => string);
  /** 포인트 외곽 테두리 두께 (px, 기본값: 2) */
  borderWidth?: number;
}

/**
 * 마우스 호버 시 표시되는 십자선(Crosshair) 가이드 옵션
 */
export interface CrosshairOptions {
  /** 크로스헤어 활성화 여부 (기본값: true) */
  enabled?: boolean;
  /** 수직 가이드선 표시 여부 (기본값: true) */
  vertical?: boolean;
  /** 수평 가이드선 표시 여부 (기본값: false) */
  horizontal?: boolean;
  /** 가이드선 색상 (기본값: 'rgba(148, 163, 184, 0.45)') */
  color?: string;
  /** 가이드선 두께 (px, 기본값: 1) */
  width?: number;
  /** 점선 스타일 배열 (기본값: [4, 4]) */
  dash?: number[];
}

/**
 * 다중 라인/영역 차트(Multi-Line / Stacked Area)용 개별 시리즈 데이터셋 인터페이스
 * 
 * @example
 * ```ts
 * const series: LineSeriesDataset[] = [
 *   { name: '모바일 트래픽', data: [140, 230, 195, 290], color: '#6366F1' },
 *   { name: '데스크톱 트래픽', data: [95, 130, 160, 185], color: '#22D3EE', dash: [6, 4] }
 * ];
 * ```
 */
export interface LineSeriesDataset {
  /** 시리즈 고유 식별 키 (미지정 시 `name` 사용) */
  id?: string;
  /** 범례 및 툴팁에 표시될 시리즈 이름 */
  name: string;
  /** 시리즈 수치 배열 (`number[]` 또는 `DataItem[]`) */
  data: (number | DataItem)[];
  /** 선 색상 (단색 또는 그라데이션) */
  color?: ColorStyle;
  /** 선 두께 (px) */
  width?: number;
  /** 선 보간 형태 ('linear' | 'smooth' | 'step') */
  curve?: LineCurveType;
  /** 점선 패턴 배열 (예: [6, 4]) */
  dash?: number[];
  /** 하단 영역(Area) 채우기 설정 (`boolean` 또는 상세 설정 객체) */
  area?: boolean | AreaStyleOptions;
  /** 포인트 마커 스타일 설정 */
  points?: LinePointStyleOptions;
}

/**
 * LineChart (및 AreaChart) 전체 초기화 옵션
 */
export interface LineChartOptions {
  /** 단일 시리즈 데이터 배열 (`series`를 사용할 경우 생략 가능) */
  data?: DataItem[];
  /** 다중 라인/영역 시리즈 데이터셋 배열 */
  series?: LineSeriesDataset[];
  /** 다중 시리즈에서 숫자 배열(`number[]`)을 사용할 때 지정할 X축 라벨 목록 */
  xLabels?: string[];
  /** 다중 시리즈 누적(Stacked Line / Stacked Area) 모드 활성화 여부 (기본값: false) */
  stacked?: boolean;
  /** 차트 내부 여백 설정 */
  padding?: Partial<Padding>;
  /** 차트 전역 폰트(패밀리, 크기, 두께) 설정 */
  font?: ChartFontOptions;
  /** 반응형 레이아웃 및 자동 여백/비율 설정 (`true`/`false` 또는 상세 설정 객체, 기본값: true) */
  responsive?: boolean | ResponsiveOptions;
  /** 선(Line) 스타일 옵션 */
  line?: LineStyleOptions;
  /** 영역(Area) 채우기 스타일 옵션 */
  area?: AreaStyleOptions;
  /** 데이터 포인트(마커) 옵션 */
  points?: LinePointStyleOptions;
  /** 데이터 수치 라벨 옵션 */
  labels?: DataLabelOptions;
  /** 호버 크로스헤어(십자 가이드선) 옵션 */
  crosshair?: CrosshairOptions;
  /** 배경 격자선 옵션 */
  grid?: GridOptions;
  /** 기준선 · 목표 구간 어노테이션 옵션 */
  annotations?: AnnotationOptions;
  /** X축 옵션 */
  xAxis?: AxisOptions;
  /** Y축 옵션 */
  yAxis?: AxisOptions;
  /** 툴팁 옵션 */
  tooltip?: TooltipOptions;
  /** 범례(Legend) 표시 및 데이터 토글 옵션 (`true`/`false` 또는 상세 설정 객체) */
  legend?: boolean | LegendOptions;
  /** 렌더링 애니메이션 옵션 (`false` 전달 시 즉시 렌더링, 기본값: 활성화) */
  animation?: boolean | AnimationOptions;
  /** 클릭 선택 및 비선택 항목 디밍 옵션 (`true` 또는 상세 설정 객체) */
  selection?: boolean | SelectionOptions;
  /** 빈 데이터 상태 선언적 렌더링 옵션 (`true`, 안내 문구 문자열, 또는 상세 설정 객체) */
  emptyState?: boolean | string | EmptyStateOptions;
  /**
   * 대용량 데이터 렌더링 최적화를 위한 LTTB 다운샘플링 임계치
   * - 화면 내 포인트 개수가 `samplingThreshold`를 초과하면 시각적 형태를 보존하면서 샘플링하여 60fps를 보장합니다.
   * - 기본값: 600 (0 또는 false 설정 시 비활성화)
   */
  samplingThreshold?: number | false;
  /** 마우스 휠 줌 옵션 */
  zoom?: {
    /** 줌 활성화 여부 (기본값: true) */
    enabled?: boolean;
    /** 최대로 확대했을 때 화면에 보일 최소 데이터 개수 (기본값: 5) */
    minPoints?: number;
  };
  /** 마우스 드래그 좌우 스크롤(팬) 옵션 */
  pan?: {
    /** 팬 활성화 여부 (기본값: true) */
    enabled?: boolean;
  };
}

// ==========================================
// 🎨 SVG / Figma Vector Export Types
// ==========================================

/**
 * 피그마(`figma.createNodeFromSvg`) 및 일러스트레이터 호환 순수 벡터(SVG) 추출 옵션
 */
export interface SvgExportOptions {
  /** 추출할 SVG 가로 크기 (px, 미지정 시 현재 차트 컨테이너 너비 사용) */
  width?: number;
  /** 추출할 SVG 세로 크기 (px, 미지정 시 현재 차트 컨테이너 높이 사용) */
  height?: number;
  /** 배경 채우기 색상 (예: `'#151C2C'`, 미지정 또는 `'transparent'` 시 투명 배경) */
  backgroundColor?: string;
  /** 배경 사각형 모서리 둥글기 (px, 기본값: 0) */
  backgroundRadius?: number;
  /** 범례(Legend)를 SVG 벡터 레이어에 포함할지 여부 (기본값: true) */
  includeLegend?: boolean;
  /** 배경 격자선(Grid)을 SVG 벡터 레이어에 포함할지 여부 (기본값: true) */
  includeGrid?: boolean;
  /** 기준선 · 목표 구간 어노테이션(Annotations)을 SVG 벡터 레이어에 포함할지 여부 (기본값: true) */
  includeAnnotations?: boolean;
}

// ==========================================
// 🔻 Funnel Chart Types
// ==========================================

/**
 * 퍼널(Funnel) 차트 진행 방향
 * - `'vertical'`: 상단에서 하단으로 좁아지는 세로형 퍼널 (기본값)
 * - `'horizontal'`: 좌측에서 우측으로 좁아지는 가로형 퍼널
 */
export type FunnelDirection = 'vertical' | 'horizontal';

/**
 * 퍼널(Funnel) 단계 도형 형태
 * - `'trapezoid'`: 다음 단계의 폭과 부드럽게 사다리꼴로 연결되는 형태 (기본값)
 * - `'bar'`: 각 단계가 독립된 둥근 사각형 바로 중앙 정렬되는 형태
 */
export type FunnelShape = 'trapezoid' | 'bar';

/**
 * 계산된 단일 퍼널 단계(Stage)의 기하학 정보
 */
export interface FunnelStageGeometry {
  /** 단계 인덱스 (0부터 시작) */
  index: number;
  /** 원본 데이터 아이템 */
  item: DataItem;
  /** 채우기 색상 */
  color: string;
  /** 다각형 꼭짓점 좌표 배열 (시계 방향 4개 점: `[{x, y}, ...]`) */
  points: { x: number; y: number }[];
  /** 바운딩 박스 시작 X */
  x: number;
  /** 바운딩 박스 시작 Y */
  y: number;
  /** 바운딩 박스 가로 폭 */
  width: number;
  /** 바운딩 박스 세로 높이 */
  height: number;
  /** 중심점 X */
  cx: number;
  /** 중심점 Y */
  cy: number;
  /** 최초(1단계) 값 대비 비율 (0.0 ~ 1.0) */
  overallRatio: number;
  /** 직전 단계 값 대비 전환율 (0.0 ~ 1.0, 첫 단계는 1.0) */
  stepConversionRate: number;
}

/**
 * 퍼널 차트 도형 및 전환율 표시 스타일 옵션
 */
export interface FunnelStyleOptions {
  /** 퍼널 진행 방향 ('vertical': 상->하, 'horizontal': 좌->우, 기본값: 'vertical') */
  direction?: FunnelDirection;
  /** 퍼널 단계 모양 ('trapezoid': 사다리꼴 연결, 'bar': 단계별 바, 기본값: 'trapezoid') */
  shape?: FunnelShape;
  /** 단계 사이의 간격 (px, 기본값: 4) */
  gap?: number;
  /** 'bar' 형태일 때 모서리 둥글기 (px, 기본값: 6) */
  borderRadius?: number;
  /** 가장 작은 단계가 유지할 최소 크기 비율 (0.08 ~ 0.5, 기본값: 0.16) */
  minSizeRatio?: number;
  /** 마지막 단계의 끝부분 폭을 그 단계 자체 비율로 유지할지('pinch': 뾰족하게, 'flat': 평평하게, 기본값: 'flat') */
  neckStyle?: 'flat' | 'pinch';
  /** 단계별 컬러 팔레트 */
  colors?: string[] | ((item: DataItem, index: number) => string);
  /** 단계 간 전환율(%) 배지 표시 여부 (기본값: true) */
  showConversion?: boolean;
  /** 전환율 계산 기준 ('previous': 직전 단계 대비 %, 'first': 첫 단계 대비 %, 기본값: 'previous') */
  conversionBase?: 'previous' | 'first';
  /** 외곽 테두리 스타일 */
  border?: {
    color?: string;
    width?: number;
  };
}

/**
 * 퍼널 데이터 라벨 옵션
 */
export interface FunnelLabelOptions {
  /** 라벨 표시 여부 (기본값: true) */
  visible?: boolean;
  /** 라벨 위치 ('inside': 도형 중앙, 'outside': 바깥쪽 측면, 'none': 숨김, 기본값: 'inside') */
  position?: 'inside' | 'outside' | 'none';
  /** `position: 'outside'`일 때 도형과 라벨 사이의 간격 오프셋 (px, 기본값: 10) */
  offset?: number;
  /** 폰트 스타일 */
  font?: string;
  /** 글자 색상 */
  color?: string;
  /** 커스텀 라벨 포맷터 */
  formatter?: (item: DataItem, stage: FunnelStageGeometry) => string;
}

/**
 * FunnelChart 전체 초기화 옵션
 */
export interface FunnelChartOptions {
  /** 퍼널 단계별 데이터 배열 */
  data: DataItem[];
  /** 차트 내부 여백 설정 */
  padding?: Partial<Padding>;
  /** 차트 전역 폰트(패밀리, 크기, 두께) 설정 */
  font?: ChartFontOptions;
  /** 반응형 레이아웃 및 자동 여백/비율 설정 (기본값: true) */
  responsive?: boolean | ResponsiveOptions;
  /** 퍼널 도형 및 진행 방향 스타일 옵션 */
  funnel?: FunnelStyleOptions;
  /** 단계 라벨 옵션 */
  labels?: FunnelLabelOptions;
  /** 툴팁 옵션 */
  tooltip?: TooltipOptions;
  /** 범례(Legend) 표시 및 데이터 토글 옵션 */
  legend?: boolean | LegendOptions;
  /** 렌더링 애니메이션 옵션 */
  animation?: boolean | AnimationOptions;
  /** 클릭 선택 및 비선택 항목 디밍 옵션 (`true` 또는 상세 설정 객체) */
  selection?: boolean | SelectionOptions;
  /** 빈 데이터 상태 선언적 렌더링 옵션 (`true`, 안내 문구 문자열, 또는 상세 설정 객체) */
  emptyState?: boolean | string | EmptyStateOptions;
}

// ==========================================
// 🕸️ Radar (Spider / Web) Chart Types
// ==========================================

/**
 * 방사형(Radar) 차트 배경 격자 형태
 * - `'polygon'`: 꼭짓점 수에 맞춘 동심 다각형 거미줄 (기본값)
 * - `'circle'`: 동심원 형태 격자
 */
export type RadarShape = 'polygon' | 'circle';

/**
 * 방사형(Radar) 차트 다각형 연결 보간 방식
 * - `'linear'`: 꼭짓점을 직선으로 연결하는 정다각형 형태 (기본값)
 * - `'smooth'`: 닫힌 카디널 스플라인(Catmull-Rom) 부드러운 곡선 형태
 */
export type RadarCurveType = 'linear' | 'smooth';

/**
 * 계산된 단일 방사형 데이터 포인트(꼭짓점)의 기하 정보
 */
export interface RadarPointGeometry {
  /** 꼭짓점의 캔버스 X 좌표 (px) */
  x: number;
  /** 꼭짓점의 캔버스 Y 좌표 (px) */
  y: number;
  /** 해당 축의 라디안 각도 */
  angle: number;
  /** 중심으로부터의 거리 (px) */
  radius: number;
  /** 수치값 */
  value: number;
  /** 축(카테고리) 인덱스 (0부터 시작) */
  axisIndex: number;
  /** 축(카테고리) 라벨 문자열 */
  axisLabel: string;
  /** 원본 데이터 아이템 */
  item: DataItem;
  /** 소속 시리즈 고유 식별 키 */
  seriesKey: string;
  /** 소속 시리즈 이름 */
  seriesName: string;
  /** 소속 시리즈 색상 */
  color: string;
}

/**
 * 계산된 단일 방사형 시리즈 다각형의 기하 정보
 */
export interface RadarSeriesGeometry {
  /** 시리즈 고유 식별 키 */
  key: string;
  /** 시리즈 표시 이름 */
  name: string;
  /** 선 및 포인트 기준 색상 (해석 완료된 색상 문자열) */
  color: string;
  /** 영역 채우기 색상 (해석 완료된 색상 문자열) */
  fillColor: string;
  /** 영역 채우기 불투명도 (0.0 ~ 1.0) */
  fillOpacity: number;
  /** 외곽선 두께 (px) */
  lineWidth: number;
  /** 외곽선 점선 배열 */
  dash?: number[];
  /** 꼭짓점 포인트 마커 표시 여부 */
  showPoints: boolean;
  /** 축별 계산된 꼭짓점 좌표 배열 */
  points: RadarPointGeometry[];
}

/**
 * 다중 방사형 차트(Multi-Radar)용 개별 시리즈 데이터셋 인터페이스
 *
 * @example
 * ```ts
 * const series: RadarSeriesDataset[] = [
 *   { name: '제품 A', data: [90, 75, 85, 70, 95, 80], color: 'var(--primary)' },
 *   { name: '제품 B', data: [72, 88, 70, 92, 78, 86], color: 'var(--teal)' }
 * ];
 * ```
 */
export interface RadarSeriesDataset {
  /** 시리즈 고유 식별 키 (미지정 시 `name` 사용) */
  id?: string;
  /** 범례 및 툴팁에 표시될 시리즈 이름 */
  name: string;
  /** 각 축(지표)별 수치 배열 (`number[]` 또는 `DataItem[]`) */
  data: (number | DataItem)[];
  /** 외곽선 및 채우기 기준 색상 (Hex/RGB/`var(--token)`) */
  color?: string;
  /** 영역 채우기 색상 오버라이드 (미지정 시 `color` 사용) */
  fillColor?: string;
  /** 영역 채우기 불투명도 (0.0 ~ 1.0, 미지정 시 `radar.fillOpacity` 계승) */
  fillOpacity?: number;
  /** 외곽선 두께 (px, 미지정 시 `radar.lineWidth` 계승) */
  lineWidth?: number;
  /** 외곽선 점선 패턴 배열 (예: `[5, 4]`) */
  dash?: number[];
  /** 꼭짓점 포인트 마커 표시 여부 (미지정 시 `points.visible` 계승) */
  showPoints?: boolean;
}

/**
 * 방사형 차트 배경 거미줄 격자(Grid) 옵션
 */
export interface RadarGridOptions {
  /** 배경 격자선 표시 여부 (기본값: `true`) */
  visible?: boolean;
  /** 격자선 및 방사축선 색상 (Hex/RGB/`var(--token)`, 기본값: `'var(--outline)'`) */
  color?: string;
  /** 격자선 불투명도 (0.0 ~ 1.0, 기본값: `1.0`) */
  opacity?: number;
  /** 격자선 두께 (px, 기본값: `1`) */
  lineWidth?: number;
  /** 격자선 패턴 프리셋 (`'solid' | 'dashed' | 'dotted'`, 기본값: `'solid'`) */
  style?: GridStrokePattern;
  /** 커스텀 점선 간격 배열 (예: `[4, 4]`, 지정 시 `style`보다 우선) */
  lineDash?: number[];
  /** 중심에서 각 꼭짓점으로 뻗는 방사축선(Spokes) 표시 여부 (기본값: `true`) */
  spokesVisible?: boolean;
  /** 동심 링 간 교차 음영 채우기 여부 (기본값: `false`) */
  alternateFill?: boolean;
  /** 교차 음영 채우기 색상 (기본값: `'rgba(148, 163, 184, 0.06)'`) */
  alternateColor?: string;
}

/**
 * 방사형 차트 각 축(꼭짓점) 외곽 카테고리 라벨 옵션
 */
export interface RadarAxisLabelOptions {
  /** 축 라벨 표시 여부 (기본값: `true`) */
  visible?: boolean;
  /** CSS 폰트 문자열 (미지정 시 차트 전역 `font` 계승) */
  font?: string;
  /** 라벨 글자 색상 (Hex/RGB/`var(--token)`, 기본값: `'var(--on-surface-mid)'`) */
  color?: string;
  /** 최외곽 반지름으로부터 라벨까지의 거리 오프셋 (px, 기본값: `14`) */
  offset?: number;
  /** 축 라벨 텍스트 커스텀 포맷터 */
  formatter?: (label: string, index: number) => string;
}

/**
 * 방사형 차트 동심 격자 단계 수치 눈금 라벨 옵션
 */
export interface RadarTickLabelOptions {
  /** 단계 수치 눈금 표시 여부 (기본값: `true`) */
  visible?: boolean;
  /** CSS 폰트 문자열 */
  font?: string;
  /** 눈금 글자 색상 (Hex/RGB/`var(--token)`, 기본값: `'var(--on-surface-low)'`) */
  color?: string;
  /** 눈금 수치 커스텀 포맷터 */
  formatter?: (value: number) => string;
}

/**
 * 방사형(Radar) 차트 도형 및 격자 스타일 옵션
 */
export interface RadarStyleOptions {
  /** 배경 격자 형태 (`'polygon'`: 다각형(기본값) | `'circle'`: 동심원) */
  shape?: RadarShape;
  /** 동심 격자 단계 수 (`2 ~ 10`, 기본값: `5`) */
  levels?: number;
  /** 최소 기준값 (기본값: `0`) */
  minValue?: number;
  /** 최대 기준값 (미지정 시 데이터 최댓값을 `LinearScale`의 깔끔한 상한으로 자동 계산) */
  maxValue?: number;
  /** 첫 번째 축(인덱스 0)의 시작 각도(도, degree, 기본값: `-90` = 12시 방향) */
  startAngle?: number;
  /** 다각형 영역 채우기 기본 불투명도 (0.0 ~ 1.0, 기본값: `0.22`) */
  fillOpacity?: number;
  /** 다각형 외곽선 기본 두께 (px, 기본값: `2`) */
  lineWidth?: number;
  /** 다각형 꼭짓점 연결 방식 (`'linear'`: 직선(기본값) | `'smooth'`: 부드러운 닫힌 곡선) */
  curve?: RadarCurveType;
  /** 시리즈별 기본 컬러 팔레트 (Hex/RGB/`var(--token)`) */
  colors?: string[];
  /** 배경 거미줄 격자선 옵션 */
  grid?: RadarGridOptions;
  /** 각 꼭짓점 외곽 카테고리 라벨 옵션 */
  axisLabels?: RadarAxisLabelOptions;
  /** 동심 격자 단계 수치 눈금 라벨 옵션 */
  tickLabels?: RadarTickLabelOptions;
}

/**
 * 방사형 차트 꼭짓점 데이터 수치 라벨 옵션
 */
export interface RadarLabelOptions {
  /** 꼭짓점 데이터 수치 라벨 표시 여부 (기본값: `false`) */
  visible?: boolean;
  /** 꼭짓점으로부터 바깥쪽 간격 오프셋 (px, 기본값: `8`) */
  offset?: number;
  /** CSS 폰트 문자열 */
  font?: string;
  /** 라벨 글자 색상 (고정 색상 또는 동적 콜백) */
  color?: string | ((item: DataItem, index: number, seriesKey?: string) => string);
  /** 수치 텍스트 포맷터 */
  formatter?: (value: number, item: DataItem, index: number) => string;
}

/**
 * RadarChart (방사형/거미줄 차트) 전체 초기화 옵션
 */
export interface RadarChartOptions {
  /** 단일 시리즈 데이터 배열 (`series`를 사용할 경우 생략 가능) */
  data?: DataItem[];
  /** 다중 시리즈 비교 데이터셋 배열 */
  series?: RadarSeriesDataset[];
  /** 다중 시리즈에서 숫자 배열(`number[]`)을 사용할 때 지정할 각 축(지표) 라벨 목록 */
  xLabels?: string[];
  /** 차트 내부 여백 설정 */
  padding?: Partial<Padding>;
  /** 차트 전역 폰트(패밀리, 크기, 두께) 설정 */
  font?: ChartFontOptions;
  /** 반응형 레이아웃 및 자동 여백/비율 설정 (기본값: `true`) */
  responsive?: boolean | ResponsiveOptions;
  /** 방사형 격자 및 다각형 스타일 옵션 */
  radar?: RadarStyleOptions;
  /** 꼭짓점 포인트 마커 스타일 옵션 */
  points?: LinePointStyleOptions;
  /** 꼭짓점 데이터 수치 라벨 옵션 */
  labels?: RadarLabelOptions;
  /** 툴팁 옵션 */
  tooltip?: TooltipOptions;
  /** 범례(Legend) 표시 및 시리즈 토글 옵션 */
  legend?: boolean | LegendOptions;
  /** 렌더링 애니메이션 옵션 (`false` 전달 시 즉시 렌더링, 기본값: 활성화) */
  animation?: boolean | AnimationOptions;
  /** 클릭 선택 및 비선택 항목 디밍 옵션 (`true` 또는 상세 설정 객체) */
  selection?: boolean | SelectionOptions;
  /** 빈 데이터 상태 선언적 렌더링 옵션 (`true`, 안내 문구 문자열, 또는 상세 설정 객체) */
  emptyState?: boolean | string | EmptyStateOptions;
}

// ==========================================
// 🔀 Unified / Mixed Chart Types (Bar + Line + Area + Dual Y-Axis)
// ==========================================

/**
 * 통합 직교 좌표계 차트(`Chart`)의 개별 시리즈 타입
 * - `'bar'`: 막대 시리즈 (Grouped / Stacked 지원)
 * - `'line'`: 선(Line) 시리즈
 * - `'area'`: 영역 채우기(Area) 포함 선 시리즈
 */
export type ChartSeriesType = 'bar' | 'line' | 'area';

/**
 * 통합 직교 좌표계 차트(`Chart`)용 개별 시리즈 데이터셋 인터페이스
 * - 바, 라인, 영역 시리즈를 하나의 `series` 배열에서 자유롭게 조합하고
 *   `yAxisIndex: 0 | 1`로 좌측/우측 듀얼 Y축에 바인딩할 수 있습니다.
 *
 * @example
 * ```ts
 * const series: ChartSeriesDataset[] = [
 *   { type: 'bar', name: '매출(억원)', data: [120, 155, 190, 225], color: 'var(--primary)', yAxisIndex: 0 },
 *   { type: 'line', name: '성장률(%)', data: [12, 18, 24, 31], color: 'var(--amber)', yAxisIndex: 1 },
 * ];
 * ```
 */
export interface ChartSeriesDataset {
  /** 시리즈 렌더링 타입 (`'bar' | 'line' | 'area'`, 기본값: `'bar'`) */
  type?: ChartSeriesType;
  /** 시리즈 고유 식별 키 (미지정 시 `name` 사용) */
  id?: string;
  /** 범례 및 통합 툴팁에 표시될 시리즈 이름 */
  name: string;
  /** X축 슬롯별 수치 배열 (`number[]` 또는 `DataItem[]`) */
  data: (number | DataItem)[];
  /**
   * 바인딩할 Y축 인덱스 (`0`: 좌측 `yAxis`(기본값), `1`: 우측 `rightYAxis`)
   */
  yAxisIndex?: 0 | 1;
  /** 시리즈 채우기/선 색상 (단색, 그라데이션, 또는 바 조건부 콜백) */
  color?: ColorAccessor;
  /** `type: 'bar'` 전용 외곽 테두리 스타일 */
  border?: BarBorderStyle | ((item: DataItem, index: number) => BarBorderStyle | undefined);
  /** `type: 'line' | 'area'` 전용 선 두께 (px) */
  width?: number;
  /** `type: 'line' | 'area'` 전용 선 보간 형태 (`'linear' | 'smooth' | 'step'`) */
  curve?: LineCurveType;
  /** `type: 'line' | 'area'` 전용 점선 패턴 배열 (예: `[6, 4]`) */
  dash?: number[];
  /** `type: 'line' | 'area'` 전용 영역 채우기 설정 (`'area'` 타입은 기본 활성화, `'line'`은 기본 비활성화) */
  area?: boolean | AreaStyleOptions;
  /** `type: 'line' | 'area'` 전용 포인트 마커 스타일 */
  points?: LinePointStyleOptions;
  /**
   * 이 시리즈에만 적용할 개별 데이터 라벨 설정 (`false`로 특정 시리즈만 숨기거나,
   * 위치·색상·폰트·오프셋·포맷터를 독립적으로 오버라이드 가능)
   */
  labels?: boolean | DataLabelOptions;
  /**
   * 이 시리즈의 데이터 라벨에 적용할 개별 폰트 설정 (`labels.font` 미지정 시 자동 적용)
   */
  font?: ChartFontOptions;
}

/**
 * 통합 직교 좌표계 차트(`Chart`) 전체 초기화 옵션
 * - Bar + Line, Stacked Bar + Line, Area + Line, Dual-Axis Line + Line 등
 *   실무 혼합 차트를 하나의 API로 구성합니다.
 */
export interface ChartOptions {
  /** 혼합 시리즈 데이터셋 배열 (`type: 'bar' | 'line' | 'area'`) */
  series: ChartSeriesDataset[];
  /** 숫자 배열(`number[]`)을 사용할 때 지정할 X축 카테고리 라벨 목록 */
  xLabels?: string[];
  /** 차트 내부 여백 설정 */
  padding?: Partial<Padding>;
  /** 차트 전역 폰트(패밀리, 크기, 두께) 설정 */
  font?: ChartFontOptions;
  /** 반응형 레이아웃 및 자동 여백/비율 설정 (기본값: `true`) */
  responsive?: boolean | ResponsiveOptions;
  /** 바(`type: 'bar'`) 시리즈 공통 스타일 옵션 */
  bar?: BarStyleOptions;
  /** 라인(`type: 'line' | 'area'`) 시리즈 공통 선 스타일 옵션 */
  line?: LineStyleOptions;
  /** 영역(`type: 'area'`) 시리즈 공통 채우기 스타일 옵션 */
  area?: AreaStyleOptions;
  /** 라인/영역 포인트 마커 공통 옵션 */
  points?: LinePointStyleOptions;
  /** 전체 시리즈 기본 데이터 수치 라벨 옵션 (하위 `barLabels` / `lineLabels` / `series[].labels`로 덮어쓰기 가능) */
  labels?: DataLabelOptions;
  /** 바(`type: 'bar'`) 시리즈 전용 데이터 라벨 옵션 (`labels`보다 우선) */
  barLabels?: boolean | DataLabelOptions;
  /** 라인/영역(`type: 'line' | 'area'`) 시리즈 전용 데이터 라벨 옵션 (`labels`보다 우선) */
  lineLabels?: boolean | DataLabelOptions;
  /** 바(`type: 'bar'`) 시리즈 라벨 전용 폰트 설정 (전역 `font`보다 우선) */
  barFont?: ChartFontOptions;
  /** 라인/영역(`type: 'line' | 'area'`) 시리즈 라벨 전용 폰트 설정 (전역 `font`보다 우선) */
  lineFont?: ChartFontOptions;
  /** 호버 크로스헤어(십자 가이드선) 옵션 */
  crosshair?: CrosshairOptions;
  /** 배경 격자선 옵션 */
  grid?: GridOptions;
  /** 기준선 · 목표 구간 어노테이션 옵션 (좌측 Y축 및 X축 기준) */
  annotations?: AnnotationOptions;
  /** X축 옵션 */
  xAxis?: AxisOptions;
  /** 좌측 기본 Y축 옵션 (`yAxisIndex: 0`) */
  yAxis?: AxisOptions;
  /** 우측 보조 Y축 옵션 (`yAxisIndex: 1` 시리즈 존재 시 또는 `visible: true`일 때 자동 표시) */
  rightYAxis?: AxisOptions;
  /** 툴팁 옵션 */
  tooltip?: TooltipOptions;
  /** 범례(Legend) 표시 및 시리즈 토글 옵션 */
  legend?: boolean | LegendOptions;
  /** 렌더링 애니메이션 옵션 */
  animation?: boolean | AnimationOptions;
  /** 클릭 선택 및 비선택 항목 디밍 옵션 */
  selection?: boolean | SelectionOptions;
  /** 빈 데이터 상태 선언적 렌더링 옵션 */
  emptyState?: boolean | string | EmptyStateOptions;
  /** 마우스 휠 줌 옵션 */
  zoom?: {
    enabled?: boolean;
    minPoints?: number;
  };
  /** 마우스 드래그 좌우 스크롤(팬) 옵션 */
  pan?: {
    enabled?: boolean;
  };
}





