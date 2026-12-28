const NANOCHARTS_BUILD_META = {"version":"1.0.2","buildId":"1.0.2-1798448026164","buildTime":1798448026164,"builtAt":"2026-12-28T08:53:46.164Z","githubRepo":"junwoo1519/nanocharts","githubBranch":"main","npmPackage":"@ju9nu7/nanocharts"};
/**
 * @fileoverview NanoCharts Figma Plugin Sandbox Controller (code.ts)
 *
 * 피그마 메인 스레드(Sandbox)에서 실행되며,
 * 1. UI(iframe)에서 `@ju9nu7/nanocharts`의 `toSVG()`로 생성한 순수 벡터(SVG)를 전달받아
 *    `figma.createNodeFromSvg()`를 통해 편집 가능한 Frame, Rectangle, Vector, Text 레이어로 변환합니다.
 * 2. 현재 열린 피그마 프로젝트(A 프로젝트, B 프로젝트 등)의 Local Color Variables를 감지하여
 *    `variables.scss` 토큰명(`primary`, `surface-ultra-low`, `on-surface`, `outline`, `teal`, `indigo` 등)과
 *    일치하는 피그마 변수로 차트 도형(단색 Fill, Stroke, 그라데이션 Stop) 및 텍스트의 색상을 100% 자동 바인딩합니다.
 * 3. 만약 현재 피그마 파일에 해당 변수가 아직 등록되어 있지 않다면, 삽입 시 자동으로 로컬 변수 컬렉션에
 *    변수를 생성하여 16진수(HEX) 하드코딩 대신 항상 피그마 Variable이 적용되도록 보장합니다.
 * 4. 생성된 노드에 `setPluginData`로 차트 설정을 보존하여 재선택 시 즉시 수정할 수 있게 지원합니다.
 */
const PLUGIN_DATA_KEY = 'nanocharts-state';
const OTA_CACHE_KEY = 'nanocharts-ota-cache-v1';
const DEFAULT_PLUGIN_WIDTH = 1280;
const DEFAULT_PLUGIN_HEIGHT = 860;
let currentPluginWidth = DEFAULT_PLUGIN_WIDTH;
let currentPluginHeight = DEFAULT_PLUGIN_HEIGHT;
let lastAppliedOtaBuildTime = typeof NANOCHARTS_BUILD_META !== 'undefined' && (NANOCHARTS_BUILD_META === null || NANOCHARTS_BUILD_META === void 0 ? void 0 : NANOCHARTS_BUILD_META.buildTime)
    ? NANOCHARTS_BUILD_META.buildTime
    : 0;
const LEGACY_COLLECTION_NAME = 'Design Tokens (variables.scss)';
const SEMANTIC_COLLECTION_NAME = '2.Color token';
const POINT_COLLECTION_NAME = '3.Color token - point';
const RADIUS_COLLECTION_NAME = '4.Radius';
const SPACING_COLLECTION_NAME = '5.Spacing';
const DEFAULT_RADIUS_TOKENS = {
    'rounded-xxs': 2,
    'rounded-xs': 3,
    'rounded-sm': 4,
    'rounded-md': 6,
    'rounded-lg': 8,
    'rounded-xl': 12,
    'rounded-xxl': 16,
    'rounded-full': 999,
};
const DEFAULT_SPACING_TOKENS = {
    'padding/p-0_5': 2,
    'padding/p-1': 4,
    'padding/p-1_5': 6,
    'padding/p-2': 8,
    'padding/p-3': 12,
    'padding/p-4': 16,
    'padding/p-5': 20,
    'padding/p-6': 24,
    'padding/p-7': 28,
    'padding/p-8': 32,
    'padding/p-9': 36,
    'padding/p-10': 40,
    'gap/gap-0_5': 2,
    'gap/gap-1': 4,
    'gap/gap-1_5': 6,
    'gap/gap-2': 8,
    'gap/gap-3': 12,
    'gap/gap-4': 16,
    'gap/gap-5': 20,
    'gap/gap-6': 24,
    'gap/gap-7': 28,
    'gap/gap-8': 32,
    'gap/gap-9': 36,
    'gap/gap-10': 40,
};
const SEMANTIC_GROUPS = new Set([
    'primary',
    'on-primary',
    'surface',
    'on-surface',
    'outline',
    'transparent',
    'overlay',
    'variant',
]);
const POINT_COLOR_BASES = new Set([
    'red',
    'orange',
    'amber',
    'yellow',
    'lime',
    'green',
    'teal',
    'cyan',
    'sky',
    'blue',
    'indigo',
    'purple',
    'violet',
    'pink',
]);
const NUMERIC_SCALE_TO_STEPS = {
    '30': ['ultra-low', 'lower', 'lowest'],
    '40': ['ultra-low', 'lowest'],
    '50': ['lowest', 'low', 'ultra-low'],
    '100': ['lower'],
    '200': ['low', 'mid'],
    '300': ['mid'],
    '400': ['high', 'low'],
    '500': [''],
    '600': ['higher', 'mid'],
    '700': ['highest'],
    '800': ['ultra-high', 'highest', 'high'],
    '900': ['ultra-high', 'highest', 'higher'],
    '950': ['ultra-high', 'highest'],
};
const POINT_NUMERIC_SCALE_TO_STEPS = {
    '30': ['lower'],
    '50': ['low'],
    '100': ['lower', 'low'],
    '200': ['mid'],
    '400': ['high'],
    '500': [''],
    '600': ['higher'],
    '800': ['highest'],
    '900': ['highest', 'higher'],
    '950': ['highest'],
};
const TRANSPARENCY_SCALE_TO_TOKEN = {
    '20': 'overlay-gray',
    '30': 'overlay-gray-lower',
    '40': 'overlay-gray-low',
    '50': 'overlay-gray-mid',
    '100': 'overlay-gray-high',
    '200': 'overlay-gray-higher',
};
/**
 * 플러그인 시작 시 로컬 빌드 타임스탬프와 `figma.clientStorage`에 캐시된 원격(GitHub OTA) 번들을 비교하여
 * 더 최신인 UI 번들로 실행합니다.
 */
async function bootPluginUiAsync() {
    let uiHtmlToLoad = __html__;
    const localBuildTime = typeof NANOCHARTS_BUILD_META !== 'undefined' && (NANOCHARTS_BUILD_META === null || NANOCHARTS_BUILD_META === void 0 ? void 0 : NANOCHARTS_BUILD_META.buildTime)
        ? NANOCHARTS_BUILD_META.buildTime
        : 0;
    try {
        if (figma.clientStorage && typeof figma.clientStorage.getAsync === 'function') {
            const cached = await figma.clientStorage.getAsync(OTA_CACHE_KEY);
            if (cached &&
                typeof cached.buildTime === 'number' &&
                cached.buildTime > localBuildTime &&
                typeof cached.uiHtml === 'string' &&
                cached.uiHtml.includes('NanoCharts')) {
                uiHtmlToLoad = cached.uiHtml;
                lastAppliedOtaBuildTime = cached.buildTime;
            }
        }
    }
    catch (_a) {
        // clientStorage 접근 실패 시 기본 내장 __html__ 사용
    }
    // 피그마 오른쪽 「도구(Tools)」 패널에 플러그인 빠른 실행 버튼 등록
    try {
        if (figma.root && typeof figma.root.setRelaunchData === 'function') {
            figma.root.setRelaunchData({ open: '벡터 차트 생성 및 디자인 토큰 바인딩' });
        }
    }
    catch (_b) {
        // 문서 권한 또는 dynamic-page 제약 시 무시
    }
    figma.showUI(uiHtmlToLoad, {
        width: currentPluginWidth,
        height: currentPluginHeight,
        themeColors: true,
    });
    notifySelectionState();
    notifyProjectVariables();
}
const IS_DEV_CODEGEN_MODE = typeof figma !== 'undefined' && figma.editorType === 'dev' && figma.mode === 'codegen';
if (IS_DEV_CODEGEN_MODE) {
    registerDevModeCodegen();
}
else {
    bootPluginUiAsync();
}
const CODEGEN_TOKEN_PALETTES = {
    'weseed-categorical': [
        'primary/-',
        'teal/-',
        'indigo/-',
        'amber/-',
        'pink/-',
        'cyan/-',
        'orange/-',
        'red/-',
    ],
    'weseed-primary-scale': [
        'primary/-',
        'primary/high',
        'primary/mid',
        'primary/low',
        'primary/lower',
        'primary/lowest',
    ],
    'weseed-palette-scale': [
        'Primary/500',
        'Primary/400',
        'Primary/300',
        'Primary/200',
        'Primary/100',
        'Primary/50',
    ],
    'weseed-cool': ['blue/-', 'sky/-', 'cyan/-', 'teal/-', 'indigo/-', 'purple/-'],
    'weseed-warm': ['red/-', 'orange/-', 'amber/-', 'yellow/-', 'pink/-', 'violet/-'],
};
/**
 * 선택된 노드 또는 상위 부모 노드 중 NanoCharts 메타데이터(`nanocharts-state`)를 가진 차트 프레임을 찾습니다.
 */
function findNanoChartAncestorNode(node) {
    let cur = node;
    while (cur) {
        if (typeof cur.getPluginData === 'function') {
            const raw = cur.getPluginData(PLUGIN_DATA_KEY);
            if (raw) {
                try {
                    const parsed = JSON.parse(raw);
                    if (parsed && typeof parsed === 'object') {
                        return { chartNode: cur, state: parsed };
                    }
                }
                catch (_a) {
                    // JSON 파싱 실패 시 상위 탐색 계속
                }
            }
        }
        cur = cur.parent;
    }
    return null;
}
/**
 * 피그마 변수명을 CSS 변수 문자열(`var(--token)`)로 변환합니다.
 */
function toCssVarTokenForCodegen(rawToken) {
    const trimmed = (rawToken || '').trim();
    if (!trimmed)
        return 'var(--primary)';
    if (trimmed.startsWith('#') || trimmed.startsWith('rgb') || trimmed.startsWith('var(')) {
        return trimmed;
    }
    return `var(--${normalizeTokenKey(trimmed)})`;
}
/**
 * 저장된 차트 상태의 `rawText`와 `seriesNames`를 파싱하여 코드 생성용 데이터 구조로 변환합니다.
 */
function parseSavedDataForCodegen(state) {
    const rawText = String(state.rawText || '');
    const lines = rawText
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
    const seriesNames = String(state.seriesNames || 'Series 1, Series 2, Series 3')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    const xLabels = [];
    const rows = [];
    let maxCols = 1;
    for (const line of lines) {
        const colonIdx = line.indexOf(':');
        const label = colonIdx >= 0 ? line.slice(0, colonIdx).trim() : `항목 ${xLabels.length + 1}`;
        const rest = colonIdx >= 0 ? line.slice(colonIdx + 1) : line;
        const nums = rest
            .split(',')
            .map((v) => parseFloat(v.trim()))
            .filter((n) => !Number.isNaN(n));
        if (nums.length > 0) {
            xLabels.push(label);
            rows.push(nums);
            if (nums.length > maxCols)
                maxCols = nums.length;
        }
    }
    if (xLabels.length === 0) {
        return {
            xLabels: ['1월', '2월', '3월'],
            singleData: [
                { label: '1월', value: 120 },
                { label: '2월', value: 155 },
                { label: '3월', value: 190 },
            ],
            multiSeries: [{ name: seriesNames[0] || 'Series 1', data: [120, 155, 190] }],
        };
    }
    const singleData = xLabels.map((label, i) => {
        var _a;
        return ({
            label,
            value: (_a = rows[i][0]) !== null && _a !== void 0 ? _a : 0,
        });
    });
    const multiSeries = [];
    for (let c = 0; c < maxCols; c++) {
        multiSeries.push({
            name: seriesNames[c] || `Series ${c + 1}`,
            data: rows.map((r) => { var _a; return (_a = r[c]) !== null && _a !== void 0 ? _a : 0; }),
        });
    }
    return { xLabels, singleData, multiSeries };
}
/**
 * 저장된 상태의 범례 위치·여백 설정을 기반으로 차트 padding 객체를 계산합니다.
 */
function computePaddingForCodegen(state) {
    const basePad = typeof state.paddingPx === 'number' ? state.paddingPx : 24;
    const legendPos = String(state.legendPos || 'top-right');
    const isCompact = (state.exportW || 640) < 420;
    const hasLegend = legendPos !== 'none';
    const isPieOrFunnel = state.chartType === 'donut' ||
        state.chartType === 'pie' ||
        state.chartType === 'funnel' ||
        state.chartType === 'radar';
    const isHorizontalBar = state.chartType === 'bar' && state.barOrientation === 'horizontal';
    const isMixedDual = state.chartType === 'mixed' && state.mixedDualAxis !== false;
    let top = Math.max(16, basePad + (hasLegend && legendPos.startsWith('top') ? 22 : 6));
    let right = Math.max(isMixedDual ? 42 : 16, basePad + (hasLegend && legendPos.startsWith('right') ? 88 : isMixedDual ? 22 : isHorizontalBar ? 20 : 0));
    let bottom = Math.max(isPieOrFunnel ? 18 : 34, basePad + (hasLegend && legendPos.startsWith('bottom') ? 28 : isPieOrFunnel ? 0 : 12));
    let left = Math.max(isPieOrFunnel ? 16 : isHorizontalBar ? 56 : isCompact ? 34 : 44, basePad + (hasLegend && legendPos.startsWith('left') ? 88 : isPieOrFunnel ? 0 : isHorizontalBar ? 32 : 18));
    if (isCompact) {
        top = Math.round(top * 0.85);
        right = Math.round(right * 0.85);
    }
    return { top, right, bottom, left };
}
/**
 * Dev Mode Codegen용 코드 블록(React+Tailwind / Vanilla TS / Options)을 생성합니다.
 */
function generateDevModeCodeBlocks(rawState, chartNode, language) {
    var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k, _l, _m, _o, _p, _q, _r;
    const liveW = Math.round((chartNode === null || chartNode === void 0 ? void 0 : chartNode.width) || rawState.exportW || 640);
    const liveH = Math.round((chartNode === null || chartNode === void 0 ? void 0 : chartNode.height) || rawState.exportH || 400);
    const state = Object.assign(Object.assign({ chartType: 'bar', barOrientation: 'vertical', seriesMode: 'grouped', theme: 'weseed-categorical', surfaceMode: 'light', radius: 6, radiusToken: 'rounded-md', widthRatio: 0.65, curve: 'smooth', areaTopOpacity: 0.45, areaSatDelta: 0, areaLightDelta: 0, holeRatio: 0.6, pieGapMode: 'px', pieSliceGap: 3, piePadDeg: 1.5, pieMaxValue: 0, pieTrackToken: 'auto', barLabelPos: 'auto', lineLabelPos: 'top-outside', pieLabelPos: 'outside', pieLabelFormat: 'label-percent', labelOffset: 8, tooltipEnabled: true, tooltipTheme: 'dark', tooltipPlacement: 'auto', tooltipOffset: 12, tooltipArrow: false, selectionEnabled: false, selectedIndex: '', selectionDimOpacity: 0.28, emptyStateEnabled: false, emptyStateText: '표시할 데이터가 없습니다', emptyStateSubtext: '필터 조건을 변경해 보세요', emptyStateShowGrid: true, emptyStatePreview: true, funnelDirection: 'vertical', funnelShape: 'trapezoid', funnelGap: 4, funnelGapToken: 'gap/gap-1', funnelLabelPos: 'inside', radarShape: 'polygon', radarCurve: 'linear', radarLevels: 5, radarFillOpacity: 0.22, radarLineWidth: 2, radarMaxValue: 0, radarShowTicks: true, radarShowPoints: true, radarAlternateFill: false, radarLabelPos: 'outside', mixedPreset: 'bar-line', mixedCurve: 'smooth', mixedDualAxis: true, mixedRightTitle: '(%)', mixedRightSuffix: '%', mixedBarShowLabels: true, mixedBarLabelPos: 'inside-center', mixedBarLabelOffset: 6, mixedBarFontSize: 11, mixedBarFontWeight: '600', mixedLineShowLabels: true, mixedLineLabelPos: 'top-outside', mixedLineLabelOffset: 10, mixedLineFontSize: 12, mixedLineFontWeight: '700', mixedLineLabelColor: 'series', paddingToken: 'padding/p-6', paddingPx: 24, gapToken: 'gap/gap-2', gapPx: 8, legendPos: 'top-right', fontFamilyPreset: 'Pretendard, Inter, sans-serif', customFontFamily: '', fontSize: 11, fontWeight: '500', gridStyle: 'dashed', gridWidth: 1, gridY: true, gridX: false, gridBorder: false, gridBand: false, refLineEnabled: false, refLineAxis: 'y', refLineValue: '180', refLineLabel: '목표 180', refLineStyle: 'dashed', refLineColor: 'red/-', refBandEnabled: false, refBandFrom: 100, refBandTo: 180, refBandLabel: '목표 구간', refBandColor: 'green/-', yAxisMin: '', yAxisMax: '', yAxisTickCount: 5, yAxisTitle: '', xAxisTitle: '', showLabels: true, includeBg: true }, rawState), { exportW: liveW, exportH: liveH });
    const { xLabels, singleData, multiSeries } = parseSavedDataForCodegen(state);
    const tokenList = state.theme === 'custom' && state.customTokens
        ? String(state.customTokens)
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : CODEGEN_TOKEN_PALETTES[state.theme] || CODEGEN_TOKEN_PALETTES['weseed-categorical'];
    const safeTokens = tokenList.length > 0 ? tokenList : CODEGEN_TOKEN_PALETTES['weseed-categorical'];
    const cssTokens = safeTokens.map((t) => toCssVarTokenForCodegen(t));
    const isDark = state.surfaceMode === 'dark';
    const bgToken = toCssVarTokenForCodegen(isDark ? 'surface/ultra-high' : 'surface/ultra-low');
    const gridToken = toCssVarTokenForCodegen(isDark ? 'on-surface/higher' : 'outline/-');
    const axisLineToken = toCssVarTokenForCodegen(isDark ? 'on-surface/higher' : 'outline/low');
    const labelToken = toCssVarTokenForCodegen(isDark ? 'surface/mid' : 'on-surface/-');
    const strongTextToken = toCssVarTokenForCodegen(isDark ? 'surface/ultra-low' : 'on-surface/highest');
    const insideLabelToken = toCssVarTokenForCodegen('on-primary/ultra-low');
    const bandToken = toCssVarTokenForCodegen(isDark ? 'overlay/white/lowest' : 'overlay/gray/-');
    const padOpt = computePaddingForCodegen(state);
    const fontFamily = state.fontFamilyPreset === 'custom' && state.customFontFamily
        ? state.customFontFamily
        : state.fontFamilyPreset || 'Pretendard, Inter, sans-serif';
    const isMulti = state.seriesMode !== 'single' && multiSeries.length > 1;
    const isEachColored = state.chartType === 'donut' || state.chartType === 'pie' || state.chartType === 'funnel';
    const dataCode = singleData
        .map((d, idx) => {
        const tok = isEachColored ? cssTokens[idx % cssTokens.length] : cssTokens[0];
        const figmaVar = isEachColored ? safeTokens[idx % safeTokens.length] : safeTokens[0];
        return `    { label: ${JSON.stringify(d.label)}, value: ${d.value}, color: '${tok}' }, // ${figmaVar}`;
    })
        .join('\n');
    const seriesCode = multiSeries
        .map((s, idx) => {
        const tok = cssTokens[idx % cssTokens.length];
        const figmaVar = safeTokens[idx % safeTokens.length];
        return `    {\n      name: ${JSON.stringify(s.name)},\n      data: ${JSON.stringify(s.data)},\n      color: '${tok}', // ${figmaVar}\n    },`;
    })
        .join('\n');
    const legendCode = state.legendPos === 'none'
        ? `  legend: false,`
        : `  legend: {\n    visible: true,\n    position: '${state.legendPos}',\n    textColor: '${strongTextToken}',\n    fontFamily: ${JSON.stringify(fontFamily)},\n    fontSize: ${state.fontSize + 1},\n    fontWeight: '${state.fontWeight}',\n  },`;
    const gridCode = `  grid: {\n    y: { visible: ${state.gridY}, color: '${gridToken}', lineWidth: ${state.gridWidth}, style: '${state.gridStyle}' },\n    x: { visible: ${state.gridX}, color: '${gridToken}', lineWidth: ${state.gridWidth}, style: '${state.gridStyle}' },\n    border: { visible: ${state.gridBorder}, color: '${axisLineToken}', lineWidth: ${state.gridWidth} },\n    alternateBand: { visible: ${state.gridBand}, color: '${bandToken}' },\n  },`;
    const buildAnnotationsCodeForCodegen = () => {
        var _a;
        const parts = [];
        if (state.refLineEnabled) {
            const axis = state.refLineAxis === 'x' ? 'x' : 'y';
            const rawVal = String((_a = state.refLineValue) !== null && _a !== void 0 ? _a : '180').trim();
            const parsedNum = parseFloat(rawVal);
            const valLiteral = axis === 'y'
                ? String(Number.isFinite(parsedNum) ? parsedNum : 180)
                : !Number.isNaN(parsedNum) && String(parsedNum) === rawVal
                    ? String(parsedNum)
                    : JSON.stringify(rawVal || '3월');
            const lineTok = toCssVarTokenForCodegen(state.refLineColor || 'red/-');
            const lbl = String(state.refLineLabel || '').trim();
            const labelPart = lbl ? `, label: ${JSON.stringify(lbl)}` : '';
            parts.push(`    lines: [{ axis: '${axis}', value: ${valLiteral}, style: '${state.refLineStyle || 'dashed'}', color: '${lineTok}'${labelPart} }],`);
        }
        if (state.refBandEnabled) {
            const fromNum = Number(state.refBandFrom);
            const toNum = Number(state.refBandTo);
            if (Number.isFinite(fromNum) && Number.isFinite(toNum)) {
                const bandTok = toCssVarTokenForCodegen(state.refBandColor || 'green/-');
                const lbl = String(state.refBandLabel || '').trim();
                const labelPart = lbl ? `, label: ${JSON.stringify(lbl)}` : '';
                parts.push(`    bands: [{ axis: 'y', from: ${fromNum}, to: ${toNum}, color: '${bandTok}', opacity: 0.12${labelPart} }],`);
            }
        }
        if (parts.length === 0)
            return '';
        return `  annotations: {\n${parts.join('\n')}\n  },`;
    };
    const annotationsCode = buildAnnotationsCodeForCodegen();
    const buildXAxisCodeForCodegen = () => {
        const props = [`labelColor: '${labelToken}'`, `color: '${axisLineToken}'`];
        const xTitle = String(state.xAxisTitle || '').trim();
        if (xTitle)
            props.push(`title: ${JSON.stringify(xTitle)}`);
        return `  xAxis: { ${props.join(', ')} },`;
    };
    const buildYAxisCodeForCodegen = (isPercentMode) => {
        const props = [`labelColor: '${labelToken}'`];
        const minNum = state.yAxisMin !== '' && state.yAxisMin !== undefined && state.yAxisMin !== null ? Number(state.yAxisMin) : NaN;
        const maxNum = state.yAxisMax !== '' && state.yAxisMax !== undefined && state.yAxisMax !== null ? Number(state.yAxisMax) : NaN;
        if (Number.isFinite(minNum))
            props.push(`min: ${minNum}`);
        if (Number.isFinite(maxNum))
            props.push(`max: ${maxNum}`);
        const ticks = Number(state.yAxisTickCount);
        if (Number.isFinite(ticks) && ticks !== 5 && ticks >= 2)
            props.push(`tickCount: ${Math.round(ticks)}`);
        const yTitle = String(state.yAxisTitle || '').trim();
        if (yTitle)
            props.push(`title: ${JSON.stringify(yTitle)}`);
        if (isPercentMode)
            props.push(`formatter: (v) => \`\${v}%\``);
        return `  yAxis: { ${props.join(', ')} },`;
    };
    let className = 'BarChart';
    const optionsLines = [];
    optionsLines.push(`{`);
    optionsLines.push(`  // 📐 피그마 프레임 기준 크기: ${liveW} × ${liveH}px`);
    optionsLines.push(`  responsive: { enabled: true },`);
    optionsLines.push(`  padding: { top: ${padOpt.top}, right: ${padOpt.right}, bottom: ${padOpt.bottom}, left: ${padOpt.left} }, // ${state.paddingToken} (${state.paddingPx}px)`);
    optionsLines.push(`  font: {\n    family: ${JSON.stringify(fontFamily)},\n    size: ${state.fontSize},\n    weight: '${state.fontWeight}',\n  },`);
    const tooltipEnabledVal = state.tooltipEnabled !== false;
    const tooltipThemeVal = state.tooltipTheme || 'dark';
    const tooltipPlacementVal = state.tooltipPlacement || 'auto';
    const tooltipOffsetVal = (_a = state.tooltipOffset) !== null && _a !== void 0 ? _a : 12;
    const tooltipArrowVal = Boolean(state.tooltipArrow);
    optionsLines.push(tooltipEnabledVal
        ? `  tooltip: {\n    theme: '${tooltipThemeVal}',\n    placement: '${tooltipPlacementVal}',\n    offset: ${tooltipOffsetVal},\n    arrow: ${tooltipArrowVal},\n  },`
        : `  tooltip: { enabled: false },`);
    if (state.selectionEnabled) {
        const rawSel = String((_b = state.selectedIndex) !== null && _b !== void 0 ? _b : '').trim();
        const selIdx = rawSel !== '' ? parseInt(rawSel, 10) : NaN;
        const dimVal = (_c = state.selectionDimOpacity) !== null && _c !== void 0 ? _c : 0.28;
        const selIdxLine = Number.isFinite(selIdx) && selIdx >= 0 ? `\n    selectedIndex: ${selIdx},` : '';
        optionsLines.push(`  selection: {\n    enabled: true,\n    dimOpacity: ${dimVal},${selIdxLine}\n  },`);
    }
    if (state.emptyStateEnabled) {
        const mainTxt = String(state.emptyStateText || '').trim() || '표시할 데이터가 없습니다';
        const subTxt = String(state.emptyStateSubtext || '').trim();
        const subLine = subTxt ? `\n    subtext: ${JSON.stringify(subTxt)},` : '';
        optionsLines.push(`  emptyState: {\n    text: ${JSON.stringify(mainTxt)},${subLine}\n    color: '${strongTextToken}',\n    subtextColor: '${labelToken}',\n    showGrid: ${state.emptyStateShowGrid !== false},\n    guideColor: '${gridToken}',\n  },`);
    }
    const labelOffsetVal = (_d = state.labelOffset) !== null && _d !== void 0 ? _d : 8;
    if (state.chartType === 'bar') {
        className = 'BarChart';
        const mode = state.seriesMode === 'stacked' ? 'stacked' : state.seriesMode === 'percent' ? 'percent' : 'grouped';
        const barLabelPos = state.barLabelPos && state.barLabelPos !== 'auto'
            ? state.barLabelPos
            : mode === 'stacked' || mode === 'percent'
                ? 'inside-center'
                : 'top-outside';
        const isInsideBar = barLabelPos === 'inside-top' || barLabelPos === 'inside-center' || barLabelPos === 'inside-bottom';
        if (isMulti) {
            optionsLines.push(`  xLabels: ${JSON.stringify(xLabels)},`);
            optionsLines.push(`  series: [\n${seriesCode}\n  ],`);
        }
        else {
            optionsLines.push(`  data: [\n${dataCode}\n  ],`);
        }
        const barOrient = state.barOrientation === 'horizontal' ? 'horizontal' : 'vertical';
        const barRadiusCode = barOrient === 'horizontal'
            ? `[0, ${state.radius}, ${state.radius}, 0]`
            : `[${state.radius}, ${state.radius}, 0, 0]`;
        optionsLines.push(`  bar: {\n    orientation: '${barOrient}',\n    mode: '${mode}',\n    widthRatio: ${state.widthRatio},\n    barGap: ${(_e = state.gapPx) !== null && _e !== void 0 ? _e : 0},\n    borderRadius: ${barRadiusCode}, // ${state.radiusToken}\n    fill: '${cssTokens[0]}', // ${safeTokens[0]}\n  },`);
        optionsLines.push(legendCode);
        optionsLines.push(`  labels: {\n    visible: ${state.showLabels && barLabelPos !== 'none'},\n    position: '${barLabelPos}',\n    color: '${isInsideBar ? insideLabelToken : strongTextToken}',\n    offset: ${labelOffsetVal},\n  },`);
        optionsLines.push(gridCode);
        if (annotationsCode)
            optionsLines.push(annotationsCode);
        optionsLines.push(buildXAxisCodeForCodegen());
        optionsLines.push(buildYAxisCodeForCodegen(mode === 'percent'));
    }
    else if (state.chartType === 'line') {
        className = 'LineChart';
        const isStacked = state.seriesMode === 'stacked' || state.seriesMode === 'percent';
        const lineLabelPos = state.lineLabelPos || 'top-outside';
        if (isMulti) {
            optionsLines.push(`  xLabels: ${JSON.stringify(xLabels)},`);
            optionsLines.push(`  series: [\n${seriesCode}\n  ],`);
            optionsLines.push(`  stacked: ${isStacked},`);
        }
        else {
            optionsLines.push(`  data: [\n${dataCode}\n  ],`);
        }
        optionsLines.push(`  line: {\n    color: '${cssTokens[0]}', // ${safeTokens[0]}\n    width: 2.5,\n    curve: '${state.curve}',\n  },`);
        optionsLines.push(`  points: {\n    fill: '${bgToken}',\n  },`);
        optionsLines.push(`  area: {\n    visible: true,\n    topOpacity: ${state.areaTopOpacity},\n    bottomOpacity: 0.02,\n    saturationDelta: ${state.areaSatDelta},\n    lightnessDelta: ${state.areaLightDelta},\n  },`);
        optionsLines.push(legendCode);
        optionsLines.push(`  labels: {\n    visible: ${state.showLabels && lineLabelPos !== 'none'},\n    position: '${lineLabelPos}',\n    color: '${strongTextToken}',\n    offset: ${labelOffsetVal},\n  },`);
        optionsLines.push(gridCode);
        if (annotationsCode)
            optionsLines.push(annotationsCode);
        optionsLines.push(buildXAxisCodeForCodegen());
        optionsLines.push(buildYAxisCodeForCodegen(false));
    }
    else if (state.chartType === 'mixed') {
        className = 'Chart';
        const preset = state.mixedPreset || 'bar-line';
        const useDual = state.mixedDualAxis !== false && multiSeries.length >= 2;
        const rightSuffix = String(state.mixedRightSuffix || '').trim();
        const rightTitle = String(state.mixedRightTitle || '').trim();
        const mixedBarPos = state.mixedBarLabelPos || 'inside-center';
        const mixedLinePos = state.mixedLineLabelPos || 'top-outside';
        const mixedBarShow = state.showLabels && state.mixedBarShowLabels !== false;
        const mixedLineShow = state.showLabels && state.mixedLineShowLabels !== false;
        const isInsideMixedBar = mixedBarPos === 'inside-top' || mixedBarPos === 'inside-center' || mixedBarPos === 'inside-bottom';
        const mixedSeriesCode = multiSeries
            .map((s, idx) => {
            const isLast = idx === multiSeries.length - 1;
            const sType = preset === 'dual-line'
                ? 'line'
                : preset === 'area-line'
                    ? idx === 0
                        ? 'area'
                        : 'line'
                    : multiSeries.length > 1 && isLast
                        ? 'line'
                        : 'bar';
            const tok = cssTokens[idx % cssTokens.length];
            const figmaVar = safeTokens[idx % safeTokens.length];
            const yIdx = useDual && isLast ? 1 : 0;
            const seriesLabelParts = [];
            if (sType !== 'bar') {
                if (state.mixedLineLabelColor !== 'text')
                    seriesLabelParts.push(`color: '${tok}'`);
                if (yIdx === 1 && rightSuffix) {
                    seriesLabelParts.push(`formatter: (v) => \`\${v.toLocaleString()}${rightSuffix}\``);
                }
            }
            const seriesLabelLine = seriesLabelParts.length > 0 ? `\n      labels: { ${seriesLabelParts.join(', ')} },` : '';
            return `    {\n      type: '${sType}',\n      name: ${JSON.stringify(s.name)},\n      data: ${JSON.stringify(s.data)},\n      color: '${tok}', // ${figmaVar}\n      yAxisIndex: ${yIdx},${seriesLabelLine}\n    },`;
        })
            .join('\n');
        optionsLines.push(`  xLabels: ${JSON.stringify(xLabels)},`);
        optionsLines.push(`  series: [\n${mixedSeriesCode}\n  ],`);
        optionsLines.push(`  barFont: { family: ${JSON.stringify(fontFamily)}, size: ${(_f = state.mixedBarFontSize) !== null && _f !== void 0 ? _f : 11}, weight: '${state.mixedBarFontWeight || '600'}' },`);
        optionsLines.push(`  lineFont: { family: ${JSON.stringify(fontFamily)}, size: ${(_g = state.mixedLineFontSize) !== null && _g !== void 0 ? _g : 12}, weight: '${state.mixedLineFontWeight || '700'}' },`);
        optionsLines.push(`  bar: {\n    mode: '${preset === 'stacked-bar-line' ? 'stacked' : 'grouped'}',\n    widthRatio: ${state.widthRatio},\n    barGap: ${(_h = state.gapPx) !== null && _h !== void 0 ? _h : 0},\n    borderRadius: [${state.radius}, ${state.radius}, 0, 0],\n  },`);
        optionsLines.push(`  line: {\n    width: 2.5,\n    curve: '${state.mixedCurve || 'smooth'}',\n  },`);
        optionsLines.push(`  points: { fill: '${bgToken}' },`);
        optionsLines.push(legendCode);
        optionsLines.push(`  barLabels: {\n    visible: ${mixedBarShow},\n    position: '${mixedBarPos}',\n    color: '${isInsideMixedBar ? insideLabelToken : strongTextToken}',\n    offset: ${(_j = state.mixedBarLabelOffset) !== null && _j !== void 0 ? _j : 6},\n  },`);
        optionsLines.push(`  lineLabels: {\n    visible: ${mixedLineShow},\n    position: '${mixedLinePos}',\n    color: '${strongTextToken}',\n    offset: ${(_k = state.mixedLineLabelOffset) !== null && _k !== void 0 ? _k : 10},\n  },`);
        optionsLines.push(gridCode);
        if (annotationsCode)
            optionsLines.push(annotationsCode);
        optionsLines.push(buildXAxisCodeForCodegen());
        optionsLines.push(buildYAxisCodeForCodegen(false));
        if (useDual) {
            const rightProps = [`visible: true`, `labelColor: '${labelToken}'`];
            if (rightTitle)
                rightProps.push(`title: ${JSON.stringify(rightTitle)}`);
            if (rightSuffix)
                rightProps.push(`formatter: (v) => \`\${v}${rightSuffix}\``);
            optionsLines.push(`  rightYAxis: { ${rightProps.join(', ')} },`);
        }
    }
    else if (state.chartType === 'funnel') {
        className = 'FunnelChart';
        const funnelLabelPos = state.funnelLabelPos || 'inside';
        optionsLines.push(`  data: [\n${dataCode}\n  ],`);
        optionsLines.push(`  funnel: {\n    direction: '${state.funnelDirection}',\n    shape: '${state.funnelShape}',\n    gap: ${state.funnelGap},\n    borderRadius: ${state.radius},\n    colors: ${JSON.stringify(cssTokens)},\n    showConversion: true,\n  },`);
        optionsLines.push(`  labels: {\n    visible: ${state.showLabels && funnelLabelPos !== 'none'},\n    position: '${funnelLabelPos}',\n    offset: ${labelOffsetVal},\n    color: '${funnelLabelPos === 'inside' ? insideLabelToken : strongTextToken}',\n  },`);
        optionsLines.push(legendCode);
    }
    else if (state.chartType === 'radar') {
        className = 'RadarChart';
        const radarLabelPos = state.radarLabelPos || 'outside';
        const radarMax = state.radarMaxValue && state.radarMaxValue > 0 ? state.radarMaxValue : undefined;
        if (isMulti) {
            optionsLines.push(`  xLabels: ${JSON.stringify(xLabels)},`);
            optionsLines.push(`  series: [\n${seriesCode}\n  ],`);
        }
        else {
            optionsLines.push(`  data: [\n${dataCode}\n  ],`);
        }
        const maxValLine = radarMax ? `\n    maxValue: ${radarMax},` : '';
        optionsLines.push(`  radar: {\n    shape: '${state.radarShape || 'polygon'}',\n    curve: '${state.radarCurve || 'linear'}',\n    levels: ${state.radarLevels || 5},${maxValLine}\n    fillOpacity: ${(_l = state.radarFillOpacity) !== null && _l !== void 0 ? _l : 0.22},\n    lineWidth: ${(_m = state.radarLineWidth) !== null && _m !== void 0 ? _m : 2},\n    colors: ${JSON.stringify(cssTokens)},\n    grid: {\n      visible: true,\n      color: '${gridToken}',\n      alternateFill: ${Boolean(state.radarAlternateFill)},\n      alternateColor: '${bandToken}',\n    },\n    axisLabels: { visible: true, color: '${strongTextToken}' },\n    tickLabels: { visible: ${state.radarShowTicks !== false}, color: '${labelToken}' },\n  },`);
        optionsLines.push(`  points: {\n    visible: ${state.radarShowPoints !== false},\n    fill: '${bgToken}',\n  },`);
        optionsLines.push(`  labels: {\n    visible: ${state.showLabels && radarLabelPos !== 'none'},\n    offset: ${labelOffsetVal},\n    color: '${strongTextToken}',\n  },`);
        optionsLines.push(legendCode);
    }
    else {
        const isDonut = state.chartType === 'donut' || (state.chartType === 'pie' && ((_o = state.holeRatio) !== null && _o !== void 0 ? _o : 0) > 0);
        className = isDonut ? 'DonutChart' : 'PieChart';
        const isPxGap = (state.pieGapMode || 'px') === 'px';
        const defaultGapPx = isDonut ? 3 : 0;
        const defaultPadDeg = isDonut ? 1.5 : 0;
        const sliceGapVal = (_p = state.pieSliceGap) !== null && _p !== void 0 ? _p : defaultGapPx;
        const padRad = Number(((((_q = state.piePadDeg) !== null && _q !== void 0 ? _q : defaultPadDeg) * Math.PI) / 180).toFixed(4));
        const gapCodeLine = isPxGap
            ? `    sliceGap: ${sliceGapVal},`
            : `    padAngle: ${padRad}, // ${(_r = state.piePadDeg) !== null && _r !== void 0 ? _r : defaultPadDeg}°`;
        const maxVal = state.pieMaxValue && state.pieMaxValue > 0 ? state.pieMaxValue : undefined;
        const resolvedTrackToken = state.pieTrackToken && state.pieTrackToken !== 'auto'
            ? state.pieTrackToken
            : isDark
                ? 'surface/high'
                : 'surface/low';
        const trackCssToken = toCssVarTokenForCodegen(resolvedTrackToken);
        optionsLines.push(`  data: [\n${dataCode}\n  ],`);
        if (isDonut) {
            const holeRatio = Math.max(0.2, state.holeRatio || 0.6);
            optionsLines.push(maxVal
                ? `  donut: {\n    innerRadiusRatio: ${holeRatio},\n    maxValue: ${maxVal},\n    trackColor: '${trackCssToken}', // ${resolvedTrackToken}\n${gapCodeLine}\n    colors: ${JSON.stringify(cssTokens)},\n  },`
                : `  donut: {\n    innerRadiusRatio: ${holeRatio},\n${gapCodeLine}\n    colors: ${JSON.stringify(cssTokens)},\n  },`);
            if (holeRatio >= 0.35) {
                optionsLines.push(maxVal
                    ? `  center: {\n    title: (_d, total) => \`\${Math.round((total / ${maxVal}) * 100)}%\`,\n    subtitle: 'Max ${maxVal}',\n    titleColor: '${strongTextToken}',\n    subtitleColor: '${labelToken}',\n  },`
                    : `  center: {\n    title: (_d, total) => total.toLocaleString(),\n    subtitle: 'Total',\n    titleColor: '${strongTextToken}',\n    subtitleColor: '${labelToken}',\n  },`);
            }
        }
        else {
            optionsLines.push(maxVal
                ? `  pie: {\n    maxValue: ${maxVal},\n    trackColor: '${trackCssToken}', // ${resolvedTrackToken}\n${gapCodeLine}\n    colors: ${JSON.stringify(cssTokens)},\n  },`
                : `  pie: {\n${gapCodeLine}\n    colors: ${JSON.stringify(cssTokens)},\n  },`);
        }
        const pieLabelPos = state.pieLabelPos || 'outside';
        const pieLabelFormat = state.pieLabelFormat || 'label-percent';
        const pieLabelColorToken = pieLabelPos === 'inside' ? insideLabelToken : strongTextToken;
        optionsLines.push(`  labels: {\n    visible: ${state.showLabels && pieLabelPos !== 'none'},\n    position: '${pieLabelPos}',\n    offset: ${labelOffsetVal},\n    format: '${pieLabelFormat}',\n    color: '${pieLabelColorToken}',\n  },`);
        optionsLines.push(legendCode);
    }
    optionsLines.push(`}`);
    const optionsBlock = optionsLines.join('\n');
    if (language === 'options') {
        return [
            {
                title: `${className} 옵션 (${liveW} × ${liveH}px)`,
                language: 'TYPESCRIPT',
                code: optionsBlock,
            },
        ];
    }
    if (language === 'vanilla-ts') {
        const vanillaCode = [
            `import { ${className} } from '@ju9nu7/nanocharts';`,
            ``,
            `// 프레임: ${(chartNode === null || chartNode === void 0 ? void 0 : chartNode.name) || 'NanoChart'} (${liveW}×${liveH}px, 배경: ${bgToken})`,
            `const container = document.getElementById('chart-container')!;`,
            `const chart = new ${className}(container, ${optionsBlock});`,
        ].join('\n');
        return [
            {
                title: `NanoCharts — ${className} (Vanilla TS)`,
                language: 'TYPESCRIPT',
                code: vanillaCode,
            },
        ];
    }
    // 기본: react-tailwind
    const twPadClass = String(state.paddingToken || 'padding/p-6').replace('padding/', '').replace('_', '.');
    const activeGapTok = state.chartType === 'funnel' ? state.funnelGapToken || state.gapToken : state.gapToken || 'gap/gap-2';
    const twGapClass = activeGapTok === 'none' ? 'gap-0' : String(activeGapTok).replace('gap/', '').replace('_', '.');
    const twWeightMap = {
        '400': 'font-normal',
        '500': 'font-medium',
        '600': 'font-semibold',
        '700': 'font-bold',
    };
    const twFontWeightClass = twWeightMap[String(state.fontWeight)] || 'font-medium';
    const twSurfaceBgClass = `bg-[${bgToken}]`;
    const twBorderClass = state.gridBorder
        ? `border border-[${axisLineToken}]`
        : `border border-[var(--outline-lower)]`;
    const twTextClass = `text-[${strongTextToken}] text-[${state.fontSize}px] ${twFontWeightClass}`;
    const twContainerClasses = [
        'w-full',
        `max-w-[${liveW}px]`,
        `h-[${liveH}px]`,
        state.includeBg ? `${twSurfaceBgClass} rounded-2xl ${twBorderClass}` : '',
        twPadClass,
        twGapClass,
        twTextClass,
    ]
        .filter(Boolean)
        .join(' ');
    const reactCode = [
        `import React, { useEffect, useRef } from 'react';`,
        `import { ${className} } from '@ju9nu7/nanocharts';`,
        ``,
        `export function NanoChartSection() {`,
        `  const containerRef = useRef<HTMLDivElement>(null);`,
        ``,
        `  useEffect(() => {`,
        `    if (!containerRef.current) return;`,
        `    const chart = new ${className}(containerRef.current, ${optionsBlock.split('\n').join('\n    ')});`,
        `    return () => chart.destroy();`,
        `  }, []);`,
        ``,
        `  return <div ref={containerRef} className="${twContainerClasses}" />;`,
        `}`,
    ].join('\n');
    const tokenSummary = [
        `/* 프레임: ${(chartNode === null || chartNode === void 0 ? void 0 : chartNode.name) || 'NanoChart'} (${liveW} × ${liveH}px) */`,
        `/* 배경: ${bgToken} | 텍스트: ${strongTextToken} */`,
        `/* 여백: ${state.paddingToken} (${state.paddingPx}px) | 모서리: ${state.radiusToken} (${state.radius}px) */`,
        ...safeTokens.slice(0, 6).map((t, i) => `/* Series ${i + 1}: ${t} -> ${cssTokens[i]} */`),
    ].join('\n');
    return [
        {
            title: `NanoCharts — ${className} (React + Tailwind)`,
            language: 'TYPESCRIPT',
            code: reactCode,
        },
        {
            title: '디자인 토큰 요약',
            language: 'CSS',
            code: tokenSummary,
        },
    ];
}
/**
 * Figma Dev Mode(개발자 모드) Codegen 리스너를 등록합니다.
 * 개발자가 차트 프레임 또는 내부 레이어를 클릭하면 우측 Code 패널에 NanoCharts 코드를 자동 표시합니다.
 */
function registerDevModeCodegen() {
    if (!figma.codegen || typeof figma.codegen.on !== 'function')
        return;
    figma.codegen.on('generate', (event) => {
        const found = findNanoChartAncestorNode(event.node);
        if (!found) {
            return [
                {
                    title: 'NanoCharts',
                    language: 'PLAINTEXT',
                    code: '// NanoCharts 플러그인으로 삽입한 차트 프레임(또는 내부 요소)을 선택하면\n// React / Vanilla TS 코드가 자동으로 표시됩니다.',
                },
            ];
        }
        return generateDevModeCodeBlocks(found.state, found.chartNode, event.language);
    });
}
/**
 * 피그마 변수명(`--primary`, `primary/-`, `primary/lower`, `Primary/500`, `point red/500`, `overlay/white/low`, `Transparency/50`)을
 * 표준 토큰 키(`primary`, `primary-lower`, `red`, `overlay-white-low`, `overlay-gray-mid`)로 정규화합니다.
 */
function normalizeTokenKey(raw) {
    let s = (raw || '').trim();
    const varMatch = s.match(/^var\(\s*--([a-zA-Z0-9_/-]+)(?:\s*,\s*([^)]+))?\s*\)$/);
    if (varMatch) {
        s = varMatch[1];
    }
    s = s.replace(/^--+/, '');
    s = s.replace(/^(?:color|colors|token|tokens|point|theme|palette|weseed|semantic|primitive)[\s/-]+/i, '');
    // 디자이너 변수 구조의 기본값 표기(`primary/-`, `overlay/white/-`, `primary/default`, `primary/base`) 제거
    s = s.replace(/[/-](?:default|base|-)+$/i, '');
    s = s
        .replace(/\//g, '-')
        .replace(/\s+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '')
        .toLowerCase();
    // Transparency/20 ~ Transparency/200 -> overlay-gray-* 매핑
    const transMatch = s.match(/^transparency-(\d+)$/);
    if (transMatch && TRANSPARENCY_SCALE_TO_TOKEN[transMatch[1]]) {
        return TRANSPARENCY_SCALE_TO_TOKEN[transMatch[1]];
    }
    return s;
}
/**
 * 표준 토큰 키(`primary`, `primary-lower`, `overlay-white-low`, `overlay-black`)를
 * 디자이너의 피그마 변수 폴더 구조(`primary/-`, `primary/lower`, `overlay/white/low`, `overlay/black/-`)로 변환합니다.
 */
function toFigmaVariableName(rawKey) {
    const trimmed = (rawKey || '').trim();
    if (!trimmed)
        return 'primary/-';
    if (trimmed.includes('/')) {
        return trimmed.replace(/\s*\/\s*/g, '/');
    }
    const norm = normalizeTokenKey(trimmed);
    // 3단 폴더 구조: overlay/white/*, overlay/gray/*, overlay/black/*
    const overlayMatch = norm.match(/^overlay-(white|gray|black)(?:-(ultra-low|lowest|lower|low|mid|high|higher|highest|ultra-high|\d+))?$/);
    if (overlayMatch) {
        return `overlay/${overlayMatch[1]}/${overlayMatch[2] || '-'}`;
    }
    if (norm === 'transparent') {
        return 'transparent';
    }
    const stepMatch = norm.match(/^(.+)-(ultra-low|lowest|lower|low|mid|high|higher|highest|ultra-high|\d+)$/);
    if (stepMatch) {
        return `${stepMatch[1]}/${stepMatch[2]}`;
    }
    return `${norm}/-`;
}
/**
 * 폴더 계층 구조를 가진 피그마 변수명(예: `primary/-`, `primary/lower`, `Primary/500`, `point/teal/-`)에서
 * 매칭 가능한 모든 후보 토큰 키 배열을 우선순위 순으로 추출합니다.
 */
function extractCandidateTokenKeys(rawName) {
    const candidates = new Set();
    const trimmedLower = (rawName || '').trim().toLowerCase();
    if (trimmedLower) {
        candidates.add(trimmedLower);
    }
    const full = normalizeTokenKey(rawName);
    if (full) {
        candidates.add(full);
        candidates.add(toFigmaVariableName(full).toLowerCase());
    }
    const rawParts = (rawName || '')
        .split('/')
        .map((p) => p.trim())
        .filter(Boolean);
    // 마지막 파트가 '-', 'default', 'base'인 경우 상위 폴더 자체가 베이스 토큰명 (예: ['primary', '-'] -> 'primary')
    const effectiveParts = [...rawParts];
    while (effectiveParts.length > 1 &&
        /^(?:-|default|base)$/i.test(effectiveParts[effectiveParts.length - 1])) {
        effectiveParts.pop();
    }
    if (effectiveParts.length >= 1) {
        const joined = normalizeTokenKey(effectiveParts.join('/'));
        if (joined) {
            candidates.add(joined);
            candidates.add(`${joined}/-`);
        }
        const lastPart = normalizeTokenKey(effectiveParts[effectiveParts.length - 1]);
        if (effectiveParts.length === 1 && lastPart) {
            candidates.add(lastPart);
            candidates.add(`${lastPart}/-`);
        }
    }
    if (effectiveParts.length >= 2) {
        const lastTwo = normalizeTokenKey(effectiveParts.slice(-2).join('-'));
        const lastTwoSlash = `${normalizeTokenKey(effectiveParts[effectiveParts.length - 2])}/${normalizeTokenKey(effectiveParts[effectiveParts.length - 1])}`;
        if (lastTwo)
            candidates.add(lastTwo);
        if (lastTwoSlash)
            candidates.add(lastTwoSlash);
        // 예: "Primary/primary-high" -> "primary-high"
        const firstNorm = normalizeTokenKey(effectiveParts[0]);
        const restNorm = normalizeTokenKey(effectiveParts.slice(1).join('-'));
        if (firstNorm && restNorm && restNorm.startsWith(firstNorm + '-')) {
            candidates.add(restNorm);
            candidates.add(toFigmaVariableName(restNorm).toLowerCase());
        }
        if (firstNorm && restNorm && firstNorm === restNorm) {
            candidates.add(firstNorm);
            candidates.add(`${firstNorm}/-`);
        }
    }
    // 숫자 스케일(예: Primary/500 -> primary, point red/30 -> red-lower) 후보 추가
    const numMatch = full.match(/^([a-z-]+)-(\d+)$/);
    if (numMatch) {
        const base = numMatch[1];
        const num = numMatch[2];
        const mappedSteps = POINT_COLOR_BASES.has(base)
            ? POINT_NUMERIC_SCALE_TO_STEPS[num] || NUMERIC_SCALE_TO_STEPS[num]
            : NUMERIC_SCALE_TO_STEPS[num];
        if (mappedSteps) {
            for (const step of mappedSteps) {
                const semanticKey = step ? `${base}-${step}` : base;
                candidates.add(semanticKey);
                candidates.add(step ? `${base}/${step}` : `${base}/-`);
            }
        }
    }
    return Array.from(candidates);
}
/**
 * 피그마 0~1 RGB 객체를 대문자 `#RRGGBB` 문자열로 변환합니다.
 */
function rgbToHex(color) {
    const r = Math.max(0, Math.min(255, Math.round(color.r * 255)));
    const g = Math.max(0, Math.min(255, Math.round(color.g * 255)));
    const b = Math.max(0, Math.min(255, Math.round(color.b * 255)));
    return ('#' +
        [r, g, b]
            .map((v) => v.toString(16).padStart(2, '0'))
            .join('')
            .toUpperCase());
}
/**
 * `#RRGGBB` 문자열을 피그마 0~1 `{ r, g, b }` 객체로 변환합니다.
 */
function hexToRgb(hex) {
    const clean = (hex || '').trim().replace(/^#/, '');
    if (clean.length === 3) {
        const r = parseInt(clean[0] + clean[0], 16) / 255;
        const g = parseInt(clean[1] + clean[1], 16) / 255;
        const b = parseInt(clean[2] + clean[2], 16) / 255;
        return { r, g, b };
    }
    if (clean.length >= 6) {
        const r = parseInt(clean.slice(0, 2), 16) / 255;
        const g = parseInt(clean.slice(2, 4), 16) / 255;
        const b = parseInt(clean.slice(4, 6), 16) / 255;
        return { r, g, b };
    }
    return null;
}
/**
 * 피그마 버전별 `createVariable` 시그니처 차이(Collection 객체 vs Collection ID)를 안전하게 처리합니다.
 */
function safeCreateColorVariable(name, collection) {
    try {
        return figma.variables.createVariable(name, collection, 'COLOR');
    }
    catch (_a) {
        return figma.variables.createVariable(name, collection.id, 'COLOR');
    }
}
/**
 * 변수의 첫 번째 모드 색상값 및 투명도(`alpha`)를 해석합니다 (`VARIABLE_ALIAS` 별칭 참조 포함).
 */
async function resolveVariableColorInfoAsync(variable, depth = 0, varById) {
    if (!variable || !variable.valuesByMode || depth > 5)
        return null;
    const modeIds = Object.keys(variable.valuesByMode);
    if (modeIds.length === 0)
        return null;
    const val = variable.valuesByMode[modeIds[0]];
    if (!val || typeof val !== 'object')
        return null;
    if (typeof val.r === 'number' && typeof val.g === 'number' && typeof val.b === 'number') {
        const hex = rgbToHex(val);
        const alpha = typeof val.a === 'number' ? Math.max(0, Math.min(1, Number(val.a.toFixed(3)))) : 1;
        const r = Math.max(0, Math.min(255, Math.round(val.r * 255)));
        const g = Math.max(0, Math.min(255, Math.round(val.g * 255)));
        const b = Math.max(0, Math.min(255, Math.round(val.b * 255)));
        const cssColor = alpha < 0.999 ? `rgba(${r}, ${g}, ${b}, ${alpha})` : hex;
        return { hex, alpha, cssColor };
    }
    if (val.type === 'VARIABLE_ALIAS' && val.id) {
        const cachedTarget = varById === null || varById === void 0 ? void 0 : varById.get(val.id);
        if (cachedTarget) {
            return await resolveVariableColorInfoAsync(cachedTarget, depth + 1, varById);
        }
        if (typeof figma.variables.getVariableByIdAsync === 'function') {
            try {
                const aliasedVar = await figma.variables.getVariableByIdAsync(val.id);
                if (aliasedVar) {
                    return await resolveVariableColorInfoAsync(aliasedVar, depth + 1, varById);
                }
            }
            catch (_a) {
                return null;
            }
        }
    }
    return null;
}
const semiTransparentVariableIds = new Set();
/**
 * 컬렉션 이름에 따른 스캔 우선순위를 반환합니다 (낮을수록 최우선 매칭).
 * 1순위: 2.Color token (시맨틱 토큰)
 * 2순위: 3.Color token - point (포인트 컬러 토큰)
 * 3순위: 1.Color Palette 및 기타 사용자 컬렉션
 */
function getCollectionPriority(collectionName) {
    const lower = (collectionName || '').toLowerCase();
    if (lower.includes('token') && !lower.includes('point') && !lower.includes('variables.scss')) {
        return 0;
    }
    if (lower.includes('token') && lower.includes('point')) {
        return 1;
    }
    if (lower.includes('palette')) {
        return 2;
    }
    if (collectionName === LEGACY_COLLECTION_NAME) {
        return 99;
    }
    return 3;
}
/**
 * 현재 열려 있는 피그마 프로젝트의 로컬 컬러 변수(Local Color Variables)를 스캔하여
 * 정규화된 토큰 키 맵, HEX 역매핑 맵, 실제 HEX 색상 맵, 변수 목록을 반환합니다.
 */
async function scanProjectColorVariables() {
    var _a;
    const variableMap = new Map();
    const hexToVariableMap = new Map();
    const tokenHexMap = {};
    const tokenToVarNameMap = {};
    const projectVariables = [];
    let hasDesignerCollections = false;
    if (!figma.variables || typeof figma.variables.getLocalVariablesAsync !== 'function') {
        return {
            variableMap,
            hexToVariableMap,
            tokenHexMap,
            tokenToVarNameMap,
            projectVariables,
            hasDesignerCollections,
        };
    }
    try {
        const collections = typeof figma.variables.getLocalVariableCollectionsAsync === 'function'
            ? await figma.variables.getLocalVariableCollectionsAsync()
            : [];
        const collectionById = new Map();
        for (const c of collections) {
            collectionById.set(c.id, c);
        }
        let localVars = await figma.variables.getLocalVariablesAsync('COLOR');
        // 기존에 잘못 생성된 평면 구조의 'Design Tokens (variables.scss)' 컬렉션이 있고,
        // 프로젝트에 실제 디자이너 컬렉션(1.Color Palette, 2.Color token 등)이 존재하면 자동 정리
        const legacyCol = collections.find((c) => c.name === LEGACY_COLLECTION_NAME);
        const otherColorVars = localVars.filter((v) => { var _a; return ((_a = collectionById.get(v.variableCollectionId)) === null || _a === void 0 ? void 0 : _a.name) !== LEGACY_COLLECTION_NAME; });
        if (legacyCol && otherColorVars.length > 0) {
            try {
                legacyCol.remove();
                localVars = otherColorVars;
                collectionById.delete(legacyCol.id);
            }
            catch (_b) {
                // 삭제 권한이 없는 경우 스캔 대상에서만 제외
                localVars = otherColorVars;
            }
        }
        if (otherColorVars.length > 0) {
            hasDesignerCollections = true;
        }
        const varById = new Map();
        for (const v of localVars) {
            varById.set(v.id, v);
        }
        // 컬렉션 우선순위(2.Color token -> 3.Color token - point -> 1.Color Palette) 순으로 정렬
        const sortedVars = [...localVars].sort((a, b) => {
            var _a, _b;
            const colA = ((_a = collectionById.get(a.variableCollectionId)) === null || _a === void 0 ? void 0 : _a.name) || '';
            const colB = ((_b = collectionById.get(b.variableCollectionId)) === null || _b === void 0 ? void 0 : _b.name) || '';
            const prioDiff = getCollectionPriority(colA) - getCollectionPriority(colB);
            if (prioDiff !== 0)
                return prioDiff;
            return (a.name || '').localeCompare(b.name || '');
        });
        for (const v of sortedVars) {
            const colName = ((_a = collectionById.get(v.variableCollectionId)) === null || _a === void 0 ? void 0 : _a.name) || 'Local';
            const candidateKeys = extractCandidateTokenKeys(v.name);
            const colorInfo = await resolveVariableColorInfoAsync(v, 0, varById);
            const exactLower = (v.name || '').trim().toLowerCase();
            const normKey = normalizeTokenKey(v.name);
            if (colorInfo) {
                const isSemi = colorInfo.alpha < 0.999;
                if (isSemi && v.id) {
                    semiTransparentVariableIds.add(v.id);
                }
                const displayHex = isSemi
                    ? `${colorInfo.hex} (${Math.round(colorInfo.alpha * 100)}%)`
                    : colorInfo.hex;
                projectVariables.push({
                    name: v.name,
                    collectionName: colName,
                    hex: displayHex,
                    normKey,
                });
            }
            // 정확한 원본 변수명(대소문자 원본 및 소문자) 최우선 등록
            if (exactLower && !variableMap.has(exactLower)) {
                variableMap.set(exactLower, v);
            }
            if (colorInfo) {
                const colorVal = colorInfo.cssColor;
                if (!tokenHexMap[v.name])
                    tokenHexMap[v.name] = colorVal;
                if (!tokenHexMap[exactLower])
                    tokenHexMap[exactLower] = colorVal;
                if (!tokenToVarNameMap[v.name])
                    tokenToVarNameMap[v.name] = v.name;
                if (!tokenToVarNameMap[exactLower])
                    tokenToVarNameMap[exactLower] = v.name;
            }
            for (const key of candidateKeys) {
                if (!variableMap.has(key)) {
                    variableMap.set(key, v);
                }
                if (colorInfo && !tokenHexMap[key]) {
                    tokenHexMap[key] = colorInfo.cssColor;
                }
                if (!tokenToVarNameMap[key]) {
                    tokenToVarNameMap[key] = v.name;
                }
            }
            if (colorInfo) {
                if (colorInfo.alpha >= 0.999) {
                    if (!hexToVariableMap.has(colorInfo.hex)) {
                        hexToVariableMap.set(colorInfo.hex, v);
                    }
                }
                else {
                    // 반투명 오버레이 변수(overlay/white/*, overlay/gray/*, overlay/black/*)는
                    // 불투명 #FFFFFF / #06131F를 덮어쓰지 않고 `#HEX@투명도%` 및 `RGBA(...)` 키로 등록
                    const alphaPctKey = `${colorInfo.hex}@${Math.round(colorInfo.alpha * 100)}`;
                    if (!hexToVariableMap.has(alphaPctKey)) {
                        hexToVariableMap.set(alphaPctKey, v);
                    }
                    const upperCss = colorInfo.cssColor.toUpperCase();
                    if (!hexToVariableMap.has(upperCss)) {
                        hexToVariableMap.set(upperCss, v);
                    }
                }
            }
        }
    }
    catch (_c) {
        // 변수 API 미지원 환경 무시
    }
    return {
        variableMap,
        hexToVariableMap,
        tokenHexMap,
        tokenToVarNameMap,
        projectVariables,
        hasDesignerCollections,
    };
}
/**
 * 현재 열려 있는 피그마 프로젝트의 `4.Radius` 숫자형 변수(FLOAT Variables)를 스캔합니다.
 */
async function scanProjectRadiusVariables() {
    var _a;
    const radiusVarByName = new Map();
    const radiusVarByValue = new Map();
    const radiusTokensMap = Object.assign({}, DEFAULT_RADIUS_TOKENS);
    if (!figma.variables || typeof figma.variables.getLocalVariablesAsync !== 'function') {
        return { radiusVarByName, radiusVarByValue, radiusTokensMap };
    }
    try {
        const collections = typeof figma.variables.getLocalVariableCollectionsAsync === 'function'
            ? await figma.variables.getLocalVariableCollectionsAsync()
            : [];
        const collectionById = new Map();
        for (const c of collections) {
            collectionById.set(c.id, c);
        }
        const floatVars = await figma.variables.getLocalVariablesAsync('FLOAT');
        const varById = new Map();
        for (const v of floatVars) {
            varById.set(v.id, v);
        }
        const resolveFloatVal = (v, depth = 0) => {
            if (!v || !v.valuesByMode || depth > 4)
                return null;
            const modeIds = Object.keys(v.valuesByMode);
            if (modeIds.length === 0)
                return null;
            const val = v.valuesByMode[modeIds[0]];
            if (typeof val === 'number')
                return val;
            if (val && typeof val === 'object' && val.type === 'VARIABLE_ALIAS' && val.id) {
                const target = varById.get(val.id);
                if (target)
                    return resolveFloatVal(target, depth + 1);
            }
            return null;
        };
        // 4.Radius 컬렉션 또는 rounded-* 이름을 가진 변수를 최우선 스캔
        const sortedFloatVars = [...floatVars].sort((a, b) => {
            var _a, _b;
            const colA = (((_a = collectionById.get(a.variableCollectionId)) === null || _a === void 0 ? void 0 : _a.name) || '').toLowerCase();
            const colB = (((_b = collectionById.get(b.variableCollectionId)) === null || _b === void 0 ? void 0 : _b.name) || '').toLowerCase();
            const isRadA = colA.includes('radius') || (a.name || '').toLowerCase().includes('rounded') ? 0 : 1;
            const isRadB = colB.includes('radius') || (b.name || '').toLowerCase().includes('rounded') ? 0 : 1;
            return isRadA - isRadB;
        });
        for (const v of sortedFloatVars) {
            const colName = (((_a = collectionById.get(v.variableCollectionId)) === null || _a === void 0 ? void 0 : _a.name) || '').toLowerCase();
            const varName = (v.name || '').trim();
            const lowerName = varName.toLowerCase();
            const isRadiusCollection = colName.includes('radius') || lowerName.startsWith('rounded') || lowerName.includes('radius');
            if (!isRadiusCollection)
                continue;
            const numVal = resolveFloatVal(v);
            if (numVal === null)
                continue;
            const shortKey = lowerName.split('/').pop() || lowerName;
            if (!radiusVarByName.has(lowerName))
                radiusVarByName.set(lowerName, v);
            if (!radiusVarByName.has(shortKey))
                radiusVarByName.set(shortKey, v);
            if (!radiusVarByValue.has(Math.round(numVal))) {
                radiusVarByValue.set(Math.round(numVal), v);
            }
            radiusTokensMap[shortKey] = Math.round(numVal);
        }
    }
    catch (_b) {
        // FLOAT 변수 스캔 실패 시 기본값 유지
    }
    return { radiusVarByName, radiusVarByValue, radiusTokensMap };
}
/**
 * 현재 열려 있는 피그마 프로젝트의 `5.Spacing` 숫자형 변수(`padding/*`, `gap/*`)를 스캔합니다.
 */
async function scanProjectSpacingVariables() {
    var _a;
    const spacingVarByName = new Map();
    const paddingVarByValue = new Map();
    const gapVarByValue = new Map();
    const spacingTokensMap = Object.assign({}, DEFAULT_SPACING_TOKENS);
    let spacingCount = 0;
    if (!figma.variables || typeof figma.variables.getLocalVariablesAsync !== 'function') {
        return { spacingVarByName, paddingVarByValue, gapVarByValue, spacingTokensMap, spacingCount };
    }
    try {
        const collections = typeof figma.variables.getLocalVariableCollectionsAsync === 'function'
            ? await figma.variables.getLocalVariableCollectionsAsync()
            : [];
        const collectionById = new Map();
        for (const c of collections) {
            collectionById.set(c.id, c);
        }
        const floatVars = await figma.variables.getLocalVariablesAsync('FLOAT');
        const varById = new Map();
        for (const v of floatVars) {
            varById.set(v.id, v);
        }
        const resolveFloatVal = (v, depth = 0) => {
            if (!v || !v.valuesByMode || depth > 4)
                return null;
            const modeIds = Object.keys(v.valuesByMode);
            if (modeIds.length === 0)
                return null;
            const val = v.valuesByMode[modeIds[0]];
            if (typeof val === 'number')
                return val;
            if (val && typeof val === 'object' && val.type === 'VARIABLE_ALIAS' && val.id) {
                const target = varById.get(val.id);
                if (target)
                    return resolveFloatVal(target, depth + 1);
            }
            return null;
        };
        for (const v of floatVars) {
            const colName = (((_a = collectionById.get(v.variableCollectionId)) === null || _a === void 0 ? void 0 : _a.name) || '').toLowerCase();
            const varName = (v.name || '').trim();
            const lowerName = varName.toLowerCase();
            const isSpacing = colName.includes('spacing') ||
                lowerName.startsWith('padding/') ||
                lowerName.startsWith('gap/') ||
                /^p-\d/.test(lowerName) ||
                /^gap-\d/.test(lowerName);
            if (!isSpacing)
                continue;
            const numVal = resolveFloatVal(v);
            if (numVal === null)
                continue;
            spacingCount++;
            const shortKey = lowerName.split('/').pop() || lowerName;
            if (!spacingVarByName.has(lowerName))
                spacingVarByName.set(lowerName, v);
            if (!spacingVarByName.has(shortKey))
                spacingVarByName.set(shortKey, v);
            const rounded = Math.round(numVal);
            if (lowerName.includes('padding') || shortKey.startsWith('p-')) {
                const fullKey = `padding/${shortKey}`;
                if (!spacingVarByName.has(fullKey))
                    spacingVarByName.set(fullKey, v);
                if (!paddingVarByValue.has(rounded))
                    paddingVarByValue.set(rounded, v);
                spacingTokensMap[fullKey] = rounded;
            }
            else if (lowerName.includes('gap') || shortKey.startsWith('gap-')) {
                const fullKey = `gap/${shortKey}`;
                if (!spacingVarByName.has(fullKey))
                    spacingVarByName.set(fullKey, v);
                if (!gapVarByValue.has(rounded))
                    gapVarByValue.set(rounded, v);
                spacingTokensMap[fullKey] = rounded;
            }
        }
    }
    catch (_b) {
        // FLOAT 변수 스캔 실패 시 기본값 유지
    }
    return { spacingVarByName, paddingVarByValue, gapVarByValue, spacingTokensMap, spacingCount };
}
/**
 * 현재 프로젝트의 변수 스캔 결과를 UI로 전송합니다.
 */
async function notifyProjectVariables() {
    const { tokenHexMap, tokenToVarNameMap, projectVariables } = await scanProjectColorVariables();
    const { radiusTokensMap } = await scanProjectRadiusVariables();
    const { spacingTokensMap, spacingCount } = await scanProjectSpacingVariables();
    figma.ui.postMessage({
        type: 'PROJECT_VARIABLES_STATE',
        matchedCount: projectVariables.length,
        radiusMatchedCount: Object.keys(radiusTokensMap).length,
        spacingMatchedCount: spacingCount,
        tokenHexMap,
        tokenToVarNameMap,
        projectVariables,
        radiusTokensMap,
        spacingTokensMap,
    });
}
/**
 * 토큰 그룹명(`primary`, `surface` vs `teal`, `indigo` 등)에 맞춰
 * 디자이너 변수 컬렉션(`2.Color token` 또는 `3.Color token - point`)을 가져오거나 생성합니다.
 */
async function getOrCreateCollectionForTokenAsync(tokenKey) {
    if (!figma.variables || typeof figma.variables.createVariableCollection !== 'function') {
        return null;
    }
    try {
        const figmaVarName = toFigmaVariableName(tokenKey);
        const groupName = figmaVarName.split('/')[0].toLowerCase();
        const targetColName = SEMANTIC_GROUPS.has(groupName)
            ? SEMANTIC_COLLECTION_NAME
            : POINT_COLLECTION_NAME;
        const collections = await figma.variables.getLocalVariableCollectionsAsync();
        let collection = collections.find((c) => c.name === targetColName) ||
            collections.find((c) => SEMANTIC_GROUPS.has(groupName)
                ? c.name.toLowerCase().includes('token') && !c.name.toLowerCase().includes('point')
                : c.name.toLowerCase().includes('point'));
        if (!collection) {
            collection = figma.variables.createVariableCollection(targetColName);
        }
        const modeId = collection.modes[0].modeId;
        return { collection, modeId };
    }
    catch (_a) {
        return null;
    }
}
/**
 * 변수 맵(`variableMap`)에서 사용자가 지정한 토큰 문자열(`primary/-`, `primary/lower`, `Primary/500`, `primary`)에
 * 해당하는 피그마 Variable을 탐색합니다.
 */
function lookupVariableByTokenInput(rawInput, variableMap) {
    if (!rawInput)
        return null;
    const trimmed = rawInput.trim();
    const lower = trimmed.toLowerCase();
    if (variableMap.has(lower))
        return variableMap.get(lower);
    const slashForm = toFigmaVariableName(trimmed).toLowerCase();
    if (variableMap.has(slashForm))
        return variableMap.get(slashForm);
    const norm = normalizeTokenKey(trimmed);
    if (variableMap.has(norm))
        return variableMap.get(norm);
    const normSlash = toFigmaVariableName(norm).toLowerCase();
    if (variableMap.has(normSlash))
        return variableMap.get(normSlash);
    return null;
}
/**
 * 차트에서 사용된 토큰(`hexToTokenMap`)을 현재 피그마 파일의 변수와 매칭하고,
 * 변수 컬렉션이 아예 없는 빈 파일일 때만 디자이너 폴더 구조(`primary/-`, `primary/lower` 등)로 생성합니다.
 */
async function ensureChartVariablesAsync(hexToTokenMap, allTokens) {
    const { variableMap, hexToVariableMap, hasDesignerCollections } = await scanProjectColorVariables();
    const reverseDesignTokens = {};
    if (allTokens) {
        for (const [tokenKey, hexVal] of Object.entries(allTokens)) {
            const upper = (hexVal || '').trim().toUpperCase();
            if (upper.startsWith('#') && !reverseDesignTokens[upper]) {
                reverseDesignTokens[upper] = normalizeTokenKey(tokenKey);
            }
        }
    }
    let autoCreatedCount = 0;
    for (const [hex, rawTokenName] of Object.entries(hexToTokenMap)) {
        if (!rawTokenName)
            continue;
        let targetVar = lookupVariableByTokenInput(rawTokenName, variableMap);
        // 파일에 디자이너 컬렉션이 아예 없는 상태에서만 폴더 계층 구조(primary/-, primary/lower)로 생성
        if (!targetVar && !hasDesignerCollections) {
            const colInfo = await getOrCreateCollectionForTokenAsync(rawTokenName);
            const rgb = hexToRgb(hex);
            if (colInfo && rgb) {
                try {
                    const hierarchicalName = toFigmaVariableName(rawTokenName);
                    targetVar = safeCreateColorVariable(hierarchicalName, colInfo.collection);
                    targetVar.setValueForMode(colInfo.modeId, rgb);
                    for (const k of extractCandidateTokenKeys(hierarchicalName)) {
                        variableMap.set(k, targetVar);
                    }
                    hexToVariableMap.set(hex.toUpperCase(), targetVar);
                    autoCreatedCount++;
                }
                catch (_a) {
                    // 개별 변수 생성 실패 시 무시
                }
            }
        }
        else if (targetVar) {
            hexToVariableMap.set(hex.toUpperCase(), targetVar);
        }
    }
    return { variableMap, hexToVariableMap, reverseDesignTokens, autoCreatedCount };
}
/**
 * 특정 HEX 색상 및 투명도(`opacity`, 0~1)에 대응하는 피그마 `Variable`을 찾아 반환합니다.
 */
async function resolveOrCreateVariableForHexAsync(hex, hexToTokenMap, reverseDesignTokens, variableMap, hexToVariableMap, opacity = 1) {
    const upperHex = (hex || '').toUpperCase();
    if (!upperHex.startsWith('#'))
        return null;
    // 0. 반투명 Paint(`overlay/white/low`, `overlay/black/mid`, `overlay/gray/-` 등)인 경우 `#HEX@투명도%` 우선 매칭
    if (opacity < 0.999) {
        const alphaPctKey = `${upperHex}@${Math.round(opacity * 100)}`;
        const explicitAlphaToken = hexToTokenMap[alphaPctKey];
        if (explicitAlphaToken) {
            const v = lookupVariableByTokenInput(explicitAlphaToken, variableMap);
            if (v)
                return v;
        }
        if (hexToVariableMap.has(alphaPctKey)) {
            return hexToVariableMap.get(alphaPctKey);
        }
    }
    // 1. 차트에서 명시적으로 사용한 토큰 매핑 최우선 확인
    const explicitToken = hexToTokenMap[upperHex];
    if (explicitToken) {
        const v = lookupVariableByTokenInput(explicitToken, variableMap);
        if (v)
            return v;
    }
    // 2. 이미 동일 HEX로 매핑된 변수 확인
    if (hexToVariableMap.has(upperHex)) {
        return hexToVariableMap.get(upperHex);
    }
    // 3. variables.scss 전체 토큰 사전에서 역탐색
    const fallbackToken = reverseDesignTokens[upperHex];
    if (fallbackToken) {
        const v = lookupVariableByTokenInput(fallbackToken, variableMap);
        if (v) {
            hexToVariableMap.set(upperHex, v);
            return v;
        }
    }
    return null;
}
/**
 * 단일 Paint 객체(SOLID 또는 GRADIENT_LINEAR 등)에 피그마 Color Variable을 바인딩합니다.
 */
async function bindVariableToPaintAsync(paint, hexToTokenMap, reverseDesignTokens, variableMap, hexToVariableMap) {
    if (!paint || typeof paint !== 'object') {
        return { paint, boundCount: 0 };
    }
    // 1. 단색(SOLID) Paint 바인딩
    if (paint.type === 'SOLID' && paint.color) {
        const hex = rgbToHex(paint.color);
        const paintOpacity = typeof paint.opacity === 'number' ? paint.opacity : 1;
        const targetVar = await resolveOrCreateVariableForHexAsync(hex, hexToTokenMap, reverseDesignTokens, variableMap, hexToVariableMap, paintOpacity);
        if (targetVar) {
            // 만약 바인딩 대상 변수 자체가 알파값(예: overlay/white/low = 30%)을 내장하고 있다면,
            // Paint의 opacity를 1로 설정해야 피그마에서 (0.3 * 0.3 = 9%)로 중복 곱해지지 않고 정확히 30%로 표현됨
            const isVarSemiTransparent = targetVar.id && semiTransparentVariableIds.has(targetVar.id);
            const finalPaintOpacity = isVarSemiTransparent ? 1 : paintOpacity;
            // Paint 프록시 객체 동결(Frozen) 문제를 피하기 위해 순수 객체로 복제 후 바인딩
            const clonedPaint = {
                type: 'SOLID',
                color: { r: paint.color.r, g: paint.color.g, b: paint.color.b },
                opacity: finalPaintOpacity,
                visible: paint.visible !== false,
                blendMode: paint.blendMode || 'NORMAL',
            };
            try {
                const boundPaint = figma.variables.setBoundVariableForPaint(clonedPaint, 'color', targetVar);
                return { paint: boundPaint, boundCount: 1 };
            }
            catch (_a) {
                if (typeof figma.variables.createVariableAlias === 'function') {
                    clonedPaint.boundVariables = {
                        color: figma.variables.createVariableAlias(targetVar),
                    };
                    return { paint: clonedPaint, boundCount: 1 };
                }
            }
        }
        return { paint, boundCount: 0 };
    }
    // 2. 그라데이션(GRADIENT_LINEAR 등) ColorStop 변수 바인딩 (LineChart Area 그라데이션 등)
    if (typeof paint.type === 'string' &&
        paint.type.startsWith('GRADIENT_') &&
        Array.isArray(paint.gradientStops)) {
        let stopBoundCount = 0;
        const newStops = [];
        for (const stop of paint.gradientStops) {
            if (stop && stop.color) {
                const hex = rgbToHex(stop.color);
                const targetVar = await resolveOrCreateVariableForHexAsync(hex, hexToTokenMap, reverseDesignTokens, variableMap, hexToVariableMap);
                if (targetVar && typeof figma.variables.createVariableAlias === 'function') {
                    try {
                        newStops.push({
                            position: stop.position,
                            color: {
                                r: stop.color.r,
                                g: stop.color.g,
                                b: stop.color.b,
                                a: typeof stop.color.a === 'number' ? stop.color.a : 1,
                            },
                            boundVariables: {
                                color: figma.variables.createVariableAlias(targetVar),
                            },
                        });
                        stopBoundCount++;
                        continue;
                    }
                    catch (_b) {
                        // 그라데이션 스톱 바인딩 미지원 시 원본 유지
                    }
                }
            }
            newStops.push(stop);
        }
        if (stopBoundCount > 0) {
            const clonedGrad = {
                type: paint.type,
                gradientTransform: paint.gradientTransform,
                gradientStops: newStops,
                opacity: typeof paint.opacity === 'number' ? paint.opacity : 1,
                visible: paint.visible !== false,
                blendMode: paint.blendMode || 'NORMAL',
            };
            return { paint: clonedGrad, boundCount: stopBoundCount };
        }
    }
    return { paint, boundCount: 0 };
}
/**
 * XML 엔티티(`&amp;`, `&lt;` 등)를 원래 문자열로 디코딩합니다.
 */
function unescapeXml(str) {
    return (str || '')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&');
}
/**
 * SVG 내의 `<path data-corners="tl,tr,br,bl" data-box="x,y,w,h" ... />` 요소를
 * 피그마 네이티브 `<rect>`(Rectangle 노드)로 변환하고 개별 모서리 둥글기 맵을 추출합니다.
 * 이를 통해 바 차트의 막대가 Vector가 아닌 Rectangle 노드로 생성되어 `4.Radius` 변수 바인딩이 가능해집니다.
 */
function prepareSvgAndExtractCornersForFigma(rawSvg) {
    const cornerRadiiByNodeName = new Map();
    // 1. <path ... data-corners="..." data-box="..." ... /> -> <rect ... /> 변환 (속성 순서에 무관하게 안전 추출)
    let cleanSvg = rawSvg.replace(/<path\b([^>]*?)\/>/g, (fullMatch, attrsStr) => {
        const idMatch = attrsStr.match(/\bid="([^"]+)"/);
        const cornersMatch = attrsStr.match(/\bdata-corners="([^"]+)"/);
        const boxMatch = attrsStr.match(/\bdata-box="([^"]+)"/);
        if (!idMatch || !cornersMatch || !boxMatch)
            return fullMatch;
        const rawId = idMatch[1];
        const nodeName = unescapeXml(rawId);
        const [tl = 0, tr = 0, br = 0, bl = 0] = cornersMatch[1]
            .split(',')
            .map((n) => parseFloat(n) || 0);
        const [x = '0', y = '0', w = '0', h = '0'] = boxMatch[1].split(',');
        cornerRadiiByNodeName.set(nodeName, { tl, tr, br, bl });
        const restAttrs = attrsStr
            .replace(/\bid="[^"]*"\s*/g, '')
            .replace(/\bdata-corners="[^"]*"\s*/g, '')
            .replace(/\bdata-box="[^"]*"\s*/g, '')
            .replace(/\bd="[^"]*"\s*/g, '')
            .trim();
        return `<rect id="${rawId}" x="${x}" y="${y}" width="${w}" height="${h}"${restAttrs ? ` ${restAttrs}` : ''}/>`;
    });
    // 2. <rect ... data-corners="..." data-box="..." ... /> 에서 메타 속성 정리 및 추출
    cleanSvg = cleanSvg.replace(/<rect\b([^>]*?)\/>/g, (fullMatch, attrsStr) => {
        const idMatch = attrsStr.match(/\bid="([^"]+)"/);
        const cornersMatch = attrsStr.match(/\bdata-corners="([^"]+)"/);
        if (!idMatch || !cornersMatch)
            return fullMatch;
        const rawId = idMatch[1];
        const nodeName = unescapeXml(rawId);
        const [tl = 0, tr = 0, br = 0, bl = 0] = cornersMatch[1]
            .split(',')
            .map((n) => parseFloat(n) || 0);
        cornerRadiiByNodeName.set(nodeName, { tl, tr, br, bl });
        const cleanedAttrs = attrsStr
            .replace(/\s*\bdata-corners="[^"]*"/g, '')
            .replace(/\s*\bdata-box="[^"]*"/g, '');
        return `<rect${cleanedAttrs}/>`;
    });
    return { cleanSvg, cornerRadiiByNodeName };
}
/**
 * 생성된 차트 노드 트리를 재귀 순회하며:
 * 1. 모든 도형/선/텍스트의 Fill 및 Stroke를 피그마 Color Variable로 바인딩하고,
 * 2. Rectangle / Frame 노드의 모서리 둥글기(Corner Radius)를 적용 및 `4.Radius` 변수로 바인딩합니다.
 */
async function bindFigmaVariablesToTreeAsync(node, hexToTokenMap, reverseDesignTokens, variableMap, hexToVariableMap, cornerRadiiByNodeName, radiusVarByName, radiusVarByValue, preferredRadiusToken, bindVariables = true) {
    var _a, _b, _c;
    let totalBound = 0;
    // 0. Rectangle 노드의 개별 모서리 둥글기(tl, tr, br, bl) 복원 및 4.Radius 변수 바인딩
    if (node.type === 'RECTANGLE' || node.type === 'FRAME') {
        const customCorners = cornerRadiiByNodeName.get(node.name || '');
        let corners = null;
        if (customCorners) {
            corners = customCorners;
            try {
                node.topLeftRadius = customCorners.tl;
                node.topRightRadius = customCorners.tr;
                node.bottomRightRadius = customCorners.br;
                node.bottomLeftRadius = customCorners.bl;
            }
            catch (_d) {
                // 읽기 전용 속성 무시
            }
        }
        else if (typeof node.topLeftRadius === 'number' && node.topLeftRadius > 0) {
            corners = {
                tl: node.topLeftRadius,
                tr: (_a = node.topRightRadius) !== null && _a !== void 0 ? _a : node.topLeftRadius,
                br: (_b = node.bottomRightRadius) !== null && _b !== void 0 ? _b : node.topLeftRadius,
                bl: (_c = node.bottomLeftRadius) !== null && _c !== void 0 ? _c : node.topLeftRadius,
            };
        }
        if (bindVariables && corners && typeof node.setBoundVariable === 'function') {
            const cornerEntries = [
                ['topLeftRadius', corners.tl],
                ['topRightRadius', corners.tr],
                ['bottomRightRadius', corners.br],
                ['bottomLeftRadius', corners.bl],
            ];
            const isBarNode = (node.name || '').startsWith('Bar:');
            const prefVar = isBarNode && preferredRadiusToken
                ? radiusVarByName.get(preferredRadiusToken.toLowerCase())
                : null;
            for (const [field, val] of cornerEntries) {
                if (val > 0) {
                    const targetRadVar = prefVar || radiusVarByValue.get(Math.round(val));
                    if (targetRadVar) {
                        try {
                            node.setBoundVariable(field, targetRadVar);
                            totalBound++;
                        }
                        catch (_e) {
                            // 바인딩 미지원 버전 무시
                        }
                    }
                }
            }
        }
    }
    if (bindVariables && figma.variables && typeof figma.variables.setBoundVariableForPaint === 'function') {
        // 1. Fills 바인딩
        if (Array.isArray(node.fills) && node.fills.length > 0) {
            let modified = false;
            const newFills = [];
            for (const paint of node.fills) {
                const res = await bindVariableToPaintAsync(paint, hexToTokenMap, reverseDesignTokens, variableMap, hexToVariableMap);
                newFills.push(res.paint);
                if (res.boundCount > 0) {
                    modified = true;
                    totalBound += res.boundCount;
                }
            }
            if (modified) {
                try {
                    node.fills = newFills;
                }
                catch (_f) {
                    // 읽기 전용 노드 무시
                }
            }
        }
        // 2. Strokes 바인딩
        if (Array.isArray(node.strokes) && node.strokes.length > 0) {
            let modified = false;
            const newStrokes = [];
            for (const paint of node.strokes) {
                const res = await bindVariableToPaintAsync(paint, hexToTokenMap, reverseDesignTokens, variableMap, hexToVariableMap);
                newStrokes.push(res.paint);
                if (res.boundCount > 0) {
                    modified = true;
                    totalBound += res.boundCount;
                }
            }
            if (modified) {
                try {
                    node.strokes = newStrokes;
                }
                catch (_g) {
                    // 읽기 전용 노드 무시
                }
            }
        }
    }
    // 3. 자식 노드 재귀 순회
    if (Array.isArray(node.children)) {
        for (const child of node.children) {
            totalBound += await bindFigmaVariablesToTreeAsync(child, hexToTokenMap, reverseDesignTokens, variableMap, hexToVariableMap, cornerRadiiByNodeName, radiusVarByName, radiusVarByValue, preferredRadiusToken, bindVariables);
        }
    }
    return totalBound;
}
/**
 * 현재 피그마 파일에 `2.Color token` / `3.Color token - point` 및 `4.Radius` 변수가 없을 때
 * 디자이너 폴더 구조(`primary/-`, `primary/lower`, `rounded-md` 등)로 로컬 변수들을 생성/동기화합니다.
 */
async function syncVariablesScssToFigma(tokens) {
    if (!figma.variables || typeof figma.variables.createVariableCollection !== 'function') {
        throw new Error('현재 피그마 환경에서 Variables API를 사용할 수 없습니다.');
    }
    const { variableMap } = await scanProjectColorVariables();
    let createdOrUpdated = 0;
    for (const [tokenKey, hexVal] of Object.entries(tokens)) {
        const rgb = hexToRgb(hexVal);
        if (!rgb)
            continue;
        let existingVar = lookupVariableByTokenInput(tokenKey, variableMap);
        if (!existingVar) {
            const colInfo = await getOrCreateCollectionForTokenAsync(tokenKey);
            if (!colInfo)
                continue;
            const hierarchicalName = toFigmaVariableName(tokenKey);
            existingVar = safeCreateColorVariable(hierarchicalName, colInfo.collection);
            existingVar.setValueForMode(colInfo.modeId, rgb);
            for (const k of extractCandidateTokenKeys(hierarchicalName)) {
                variableMap.set(k, existingVar);
            }
            createdOrUpdated++;
        }
    }
    // 4.Radius 변수 동기화
    const { radiusVarByName } = await scanProjectRadiusVariables();
    const collections = await figma.variables.getLocalVariableCollectionsAsync();
    let radiusCol = collections.find((c) => c.name === RADIUS_COLLECTION_NAME || c.name.toLowerCase().includes('radius'));
    if (!radiusCol && radiusVarByName.size === 0) {
        radiusCol = figma.variables.createVariableCollection(RADIUS_COLLECTION_NAME);
    }
    if (radiusCol) {
        const radModeId = radiusCol.modes[0].modeId;
        for (const [radName, radVal] of Object.entries(DEFAULT_RADIUS_TOKENS)) {
            if (!radiusVarByName.has(radName)) {
                try {
                    let radVar;
                    try {
                        radVar = figma.variables.createVariable(radName, radiusCol, 'FLOAT');
                    }
                    catch (_a) {
                        radVar = figma.variables.createVariable(radName, radiusCol.id, 'FLOAT');
                    }
                    radVar.setValueForMode(radModeId, radVal);
                    createdOrUpdated++;
                }
                catch (_b) {
                    // FLOAT 변수 생성 실패 시 무시
                }
            }
        }
    }
    // 5.Spacing 변수 동기화 (padding/p-0_5 ~ p-10, gap/gap-0_5 ~ gap-10)
    const { spacingVarByName } = await scanProjectSpacingVariables();
    let spacingCol = collections.find((c) => c.name === SPACING_COLLECTION_NAME || c.name.toLowerCase().includes('spacing'));
    if (!spacingCol && spacingVarByName.size === 0) {
        spacingCol = figma.variables.createVariableCollection(SPACING_COLLECTION_NAME);
    }
    if (spacingCol) {
        const spModeId = spacingCol.modes[0].modeId;
        for (const [spName, spVal] of Object.entries(DEFAULT_SPACING_TOKENS)) {
            if (!spacingVarByName.has(spName.toLowerCase())) {
                try {
                    let spVar;
                    try {
                        spVar = figma.variables.createVariable(spName, spacingCol, 'FLOAT');
                    }
                    catch (_c) {
                        spVar = figma.variables.createVariable(spName, spacingCol.id, 'FLOAT');
                    }
                    spVar.setValueForMode(spModeId, spVal);
                    createdOrUpdated++;
                }
                catch (_d) {
                    // FLOAT 변수 생성 실패 시 무시
                }
            }
        }
    }
    await notifyProjectVariables();
    return createdOrUpdated;
}
/**
 * 그룹(`GROUP`) 내부의 모든 말단(Leaf) 도형/텍스트 노드를 재귀적으로 수집합니다.
 */
function collectLeafNodes(node, out = []) {
    if (!node)
        return out;
    if (node.type === 'GROUP' && Array.isArray(node.children)) {
        for (const child of [...node.children]) {
            collectLeafNodes(child, out);
        }
    }
    else {
        out.push(node);
    }
    return out;
}
/**
 * 텍스트 또는 포인트 원형 노드가 프레임 리사이즈 시 찌그러지거나 중심에서 벗어나지 않도록
 * 투명 Pin-Frame(`SCALE`) 내부의 `CENTER` 제약 조건으로 감싸 배치합니다.
 */
function appendPinnedNode(parentFrame, leaf, localX, localY, pinHConstraint, pinVConstraint, innerHConstraint = 'CENTER', innerVConstraint = 'CENTER') {
    const w = Math.max(1, leaf.width || 1);
    const h = Math.max(1, leaf.height || 1);
    const cx = localX + w / 2;
    const cy = localY + h / 2;
    const pin = figma.createFrame();
    pin.name = leaf.name || 'Pin';
    pin.fills = [];
    pin.clipsContent = false;
    pin.resizeWithoutConstraints(2, 2);
    pin.x = cx - 1;
    pin.y = cy - 1;
    parentFrame.appendChild(pin);
    pin.constraints = { horizontal: pinHConstraint, vertical: pinVConstraint };
    pin.appendChild(leaf);
    leaf.x = 1 - w / 2;
    leaf.y = 1 - h / 2;
    try {
        leaf.constraints = { horizontal: innerHConstraint, vertical: innerVConstraint };
    }
    catch (_a) {
        // 일부 노드에서 constraints 미지원 시 무시
    }
}
/**
 * 피그마에서 프레임을 좌우/상하로 자유롭게 늘이거나 줄여도 축, 바, 라인 포인트, 라벨, 범례가
 * 절대 깨지거나 겹치지 않도록 서브 프레임(`Plot Area`, `Y-Axis`, `X-Axis`, `Legend`) 계층과
 * 정밀 Constraints를 구성합니다.
 */
function buildResponsiveFigmaLayout(rootFrame, chartType = 'bar', padding, legendPos = 'top-right') {
    if (!rootFrame || !Array.isArray(rootFrame.children))
        return;
    const W = Math.max(100, rootFrame.width || 640);
    const H = Math.max(100, rootFrame.height || 400);
    const pad = padding || { top: 46, right: 28, bottom: 42, left: 52 };
    const plotLeft = Math.max(0, pad.left);
    const plotTop = Math.max(0, pad.top);
    const plotRight = Math.max(0, pad.right);
    const plotBottom = Math.max(0, pad.bottom);
    const plotW = Math.max(20, W - plotLeft - plotRight);
    const plotH = Math.max(20, H - plotTop - plotBottom);
    const topChildren = [...rootFrame.children];
    const plotGroupNodes = [];
    let yAxisGroup = null;
    let rightYAxisGroup = null;
    let xAxisGroup = null;
    let legendGroup = null;
    for (const child of topChildren) {
        const name = child.name || '';
        if (name === 'Chart Background') {
            try {
                child.constraints = { horizontal: 'STRETCH', vertical: 'STRETCH' };
            }
            catch (_a) {
                // 무시
            }
        }
        else if (name === 'Y-Axis') {
            yAxisGroup = child;
        }
        else if (name === 'Right Y-Axis') {
            rightYAxisGroup = child;
        }
        else if (name === 'X-Axis') {
            xAxisGroup = child;
        }
        else if (name === 'Legend') {
            legendGroup = child;
        }
        else {
            plotGroupNodes.push(child);
        }
    }
    // 1. Y-Axis 서브 프레임 (좌측 고정, 상하 플롯 영역과 1:1 스트레치)
    if (yAxisGroup) {
        const yFrame = figma.createFrame();
        yFrame.name = 'Y-Axis';
        yFrame.fills = [];
        yFrame.clipsContent = false;
        yFrame.resizeWithoutConstraints(Math.max(10, plotLeft), plotH);
        yFrame.x = 0;
        yFrame.y = plotTop;
        rootFrame.appendChild(yFrame);
        yFrame.constraints = { horizontal: 'MIN', vertical: 'STRETCH' };
        const leaves = collectLeafNodes(yAxisGroup);
        for (const leaf of leaves) {
            const localX = leaf.x;
            const localY = leaf.y - plotTop;
            if (leaf.type === 'TEXT') {
                if (leaf.name === 'Y-Axis Title') {
                    appendPinnedNode(yFrame, leaf, localX, localY, 'MAX', 'MIN', 'MIN', 'MAX');
                }
                else {
                    appendPinnedNode(yFrame, leaf, localX, localY, 'MAX', 'SCALE', 'MAX', 'CENTER');
                }
            }
            else {
                yFrame.appendChild(leaf);
                leaf.x = localX;
                leaf.y = localY;
                try {
                    leaf.constraints = { horizontal: 'MAX', vertical: 'STRETCH' };
                }
                catch (_b) {
                    // 무시
                }
            }
        }
        try {
            yAxisGroup.remove();
        }
        catch (_c) {
            // 빈 그룹 자동 제거됨
        }
    }
    // 1-2. Right Y-Axis 서브 프레임 (우측 고정, 상하 플롯 영역과 1:1 스트레치)
    if (rightYAxisGroup) {
        const rightYFrame = figma.createFrame();
        rightYFrame.name = 'Right Y-Axis';
        rightYFrame.fills = [];
        rightYFrame.clipsContent = false;
        const rightFrameW = Math.max(10, plotRight);
        rightYFrame.resizeWithoutConstraints(rightFrameW, plotH);
        rightYFrame.x = Math.max(0, W - rightFrameW);
        rightYFrame.y = plotTop;
        rootFrame.appendChild(rightYFrame);
        rightYFrame.constraints = { horizontal: 'MAX', vertical: 'STRETCH' };
        const leaves = collectLeafNodes(rightYAxisGroup);
        for (const leaf of leaves) {
            const localX = leaf.x - rightYFrame.x;
            const localY = leaf.y - plotTop;
            if (leaf.type === 'TEXT') {
                if (leaf.name === 'Right Y-Axis Title') {
                    appendPinnedNode(rightYFrame, leaf, localX, localY, 'MAX', 'MIN', 'MAX', 'MAX');
                }
                else {
                    appendPinnedNode(rightYFrame, leaf, localX, localY, 'MIN', 'SCALE', 'MIN', 'CENTER');
                }
            }
            else {
                rightYFrame.appendChild(leaf);
                leaf.x = localX;
                leaf.y = localY;
                try {
                    leaf.constraints = { horizontal: 'MIN', vertical: 'STRETCH' };
                }
                catch (_d) {
                    // 무시
                }
            }
        }
        try {
            rightYAxisGroup.remove();
        }
        catch (_e) {
            // 빈 그룹 자동 제거됨
        }
    }
    // 2. Plot Area 서브 프레임 (파이/도넛/레이더는 정원·정다각형 유지를 위해 CENTER, 바/라인/퍼널은 STRETCH)
    if (plotGroupNodes.length > 0) {
        const isCircularChart = chartType === 'pie' || chartType === 'donut' || chartType === 'radar';
        const plotFrame = figma.createFrame();
        plotFrame.name =
            chartType === 'donut'
                ? 'Donut Plot Area'
                : chartType === 'pie'
                    ? 'Pie Plot Area'
                    : chartType === 'radar'
                        ? 'Radar Plot Area'
                        : 'Plot Area';
        plotFrame.fills = [];
        plotFrame.clipsContent = false;
        plotFrame.resizeWithoutConstraints(plotW, plotH);
        plotFrame.x = plotLeft;
        plotFrame.y = plotTop;
        rootFrame.appendChild(plotFrame);
        if (isCircularChart) {
            plotFrame.constraints = { horizontal: 'CENTER', vertical: 'CENTER' };
            for (const grp of plotGroupNodes) {
                const leaves = collectLeafNodes(grp);
                for (const leaf of leaves) {
                    const lx = leaf.x - plotLeft;
                    const ly = leaf.y - plotTop;
                    plotFrame.appendChild(leaf);
                    leaf.x = lx;
                    leaf.y = ly;
                    try {
                        leaf.constraints = { horizontal: 'CENTER', vertical: 'CENTER' };
                    }
                    catch (_f) {
                        // 무시
                    }
                }
                try {
                    if (grp.parent)
                        grp.remove();
                }
                catch (_g) {
                    // 무시
                }
            }
        }
        else {
            plotFrame.constraints = { horizontal: 'STRETCH', vertical: 'STRETCH' };
            for (const grp of plotGroupNodes) {
                const subFrame = figma.createFrame();
                subFrame.name = grp.name || 'Series Layer';
                subFrame.fills = [];
                subFrame.clipsContent = false;
                subFrame.resizeWithoutConstraints(plotW, plotH);
                subFrame.x = 0;
                subFrame.y = 0;
                plotFrame.appendChild(subFrame);
                subFrame.constraints = { horizontal: 'STRETCH', vertical: 'STRETCH' };
                const leaves = collectLeafNodes(grp);
                for (const leaf of leaves) {
                    const lx = leaf.x - plotLeft;
                    const ly = leaf.y - plotTop;
                    const lname = leaf.name || '';
                    if (leaf.type === 'TEXT' ||
                        leaf.type === 'ELLIPSE' ||
                        lname.startsWith('Point:') ||
                        lname.startsWith('Ref Label Bg:')) {
                        const isEmptyTitle = lname === 'Empty State Title' || lname === 'Empty State Subtitle';
                        appendPinnedNode(subFrame, leaf, lx, ly, isEmptyTitle ? 'CENTER' : 'SCALE', isEmptyTitle ? 'CENTER' : 'SCALE', 'CENTER', 'CENTER');
                    }
                    else {
                        subFrame.appendChild(leaf);
                        leaf.x = lx;
                        leaf.y = ly;
                        try {
                            if (lname === 'Plot Border') {
                                leaf.constraints = { horizontal: 'STRETCH', vertical: 'STRETCH' };
                            }
                            else if (lname.startsWith('Grid Line (') ||
                                lname.startsWith('Empty Guide Line (') ||
                                lname === 'Empty Guide Baseline' ||
                                lname.startsWith('Ref Line (Y:') ||
                                lname.startsWith('Ref Band (Y:')) {
                                leaf.constraints = { horizontal: 'STRETCH', vertical: 'SCALE' };
                            }
                            else if (lname.startsWith('Grid Line X (') ||
                                lname.startsWith('Ref Line (X:') ||
                                lname.startsWith('Ref Band (X:')) {
                                leaf.constraints = { horizontal: 'SCALE', vertical: 'STRETCH' };
                            }
                            else {
                                leaf.constraints = { horizontal: 'SCALE', vertical: 'SCALE' };
                            }
                        }
                        catch (_h) {
                            // 무시
                        }
                    }
                }
                try {
                    if (grp.parent)
                        grp.remove();
                }
                catch (_j) {
                    // 무시
                }
            }
        }
    }
    // 3. X-Axis 서브 프레임 (좌우가 Plot Area와 정확히 1:1 STRETCH, 하단 고정)
    if (xAxisGroup) {
        const xFrame = figma.createFrame();
        xFrame.name = 'X-Axis';
        xFrame.fills = [];
        xFrame.clipsContent = false;
        xFrame.resizeWithoutConstraints(plotW, Math.max(10, plotBottom));
        xFrame.x = plotLeft;
        xFrame.y = plotTop + plotH;
        rootFrame.appendChild(xFrame);
        xFrame.constraints = { horizontal: 'STRETCH', vertical: 'MAX' };
        const leaves = collectLeafNodes(xAxisGroup);
        for (const leaf of leaves) {
            const lx = leaf.x - plotLeft;
            const ly = leaf.y - (plotTop + plotH);
            if (leaf.type === 'TEXT') {
                if (leaf.name === 'X-Axis Title') {
                    appendPinnedNode(xFrame, leaf, lx, ly, 'CENTER', 'MAX', 'CENTER', 'MAX');
                }
                else {
                    appendPinnedNode(xFrame, leaf, lx, ly, 'SCALE', 'MIN', 'CENTER', 'MIN');
                }
            }
            else {
                xFrame.appendChild(leaf);
                leaf.x = lx;
                leaf.y = ly;
                try {
                    leaf.constraints = { horizontal: 'STRETCH', vertical: 'MIN' };
                }
                catch (_k) {
                    // 무시
                }
            }
        }
        try {
            if (xAxisGroup.parent)
                xAxisGroup.remove();
        }
        catch (_l) {
            // 무시
        }
    }
    // 4. Legend 서브 프레임 (설정된 12방향 앵커 위치에 고정하여 텍스트/마커 왜곡 방지)
    if (legendGroup) {
        const lgX = legendGroup.x;
        const lgY = legendGroup.y;
        const lgW = Math.max(10, legendGroup.width || 100);
        const lgH = Math.max(10, legendGroup.height || 24);
        const lgFrame = figma.createFrame();
        lgFrame.name = 'Legend';
        lgFrame.fills = [];
        lgFrame.clipsContent = false;
        lgFrame.resizeWithoutConstraints(lgW, lgH);
        lgFrame.x = lgX;
        lgFrame.y = lgY;
        rootFrame.appendChild(lgFrame);
        let hConst = 'MAX';
        if (legendPos.includes('left'))
            hConst = 'MIN';
        else if (legendPos.includes('center') || legendPos === 'top' || legendPos === 'bottom')
            hConst = 'CENTER';
        let vConst = 'MIN';
        if (legendPos.includes('bottom'))
            vConst = 'MAX';
        else if (legendPos.includes('middle') || legendPos === 'left' || legendPos === 'right')
            vConst = 'CENTER';
        lgFrame.constraints = { horizontal: hConst, vertical: vConst };
        const leaves = collectLeafNodes(legendGroup);
        for (const leaf of leaves) {
            const lx = leaf.x - lgX;
            const ly = leaf.y - lgY;
            lgFrame.appendChild(leaf);
            leaf.x = lx;
            leaf.y = ly;
            try {
                leaf.constraints = { horizontal: 'MIN', vertical: 'MIN' };
            }
            catch (_m) {
                // 무시
            }
        }
        try {
            if (legendGroup.parent)
                legendGroup.remove();
        }
        catch (_o) {
            // 무시
        }
    }
}
let lastObservedSelectionId = '';
let lastObservedW = 0;
let lastObservedH = 0;
/**
 * 현재 피그마 캔버스에서 선택된 노드가 NanoCharts로 생성된 프레임인지 확인하고 UI에 상태를 전달합니다.
 */
function notifySelectionState() {
    const selection = figma.currentPage.selection;
    if (selection && selection.length === 1) {
        const node = selection[0];
        if (typeof node.getPluginData === 'function') {
            const rawState = node.getPluginData(PLUGIN_DATA_KEY);
            if (rawState) {
                try {
                    const parsedState = JSON.parse(rawState);
                    const currentW = Math.round(node.width || parsedState.exportW || 640);
                    const currentH = Math.round(node.height || parsedState.exportH || 400);
                    lastObservedSelectionId = node.id || '';
                    lastObservedW = currentW;
                    lastObservedH = currentH;
                    figma.ui.postMessage({
                        type: 'SELECTION_SAVED_CHART',
                        hasSavedChart: true,
                        nodeName: node.name,
                        frameWidth: currentW,
                        frameHeight: currentH,
                        state: Object.assign(Object.assign({}, parsedState), { exportW: currentW, exportH: currentH }),
                    });
                    return;
                }
                catch (_a) {
                    // JSON 파싱 실패 시 무시
                }
            }
        }
    }
    lastObservedSelectionId = '';
    figma.ui.postMessage({
        type: 'SELECTION_SAVED_CHART',
        hasSavedChart: false,
    });
}
/**
 * SVG로부터 생성된 프레임 내부의 TEXT 노드들에 대해 폰트 로드(`figma.loadFontAsync`)를 안전하게 시도하고,
 * 사용자 PC에 없는 폰트일 경우 기본 설치 폰트(`Inter` 또는 `Roboto`)로 폴백합니다.
 */
async function ensureTextFontsLoadedInTreeAsync(rootNode) {
    if (!rootNode || typeof figma.loadFontAsync !== 'function')
        return;
    const textNodes = [];
    const collectTexts = (n) => {
        if (!n)
            return;
        if (n.type === 'TEXT') {
            textNodes.push(n);
        }
        else if (Array.isArray(n.children)) {
            for (const c of n.children)
                collectTexts(c);
        }
    };
    collectTexts(rootNode);
    if (textNodes.length === 0)
        return;
    const triedFonts = new Map();
    const tryLoadFont = async (fontName) => {
        if (!fontName || !fontName.family || !fontName.style)
            return false;
        const key = `${fontName.family}::${fontName.style}`;
        if (triedFonts.has(key))
            return triedFonts.get(key);
        try {
            await figma.loadFontAsync(fontName);
            triedFonts.set(key, true);
            return true;
        }
        catch (_a) {
            triedFonts.set(key, false);
            return false;
        }
    };
    for (const textNode of textNodes) {
        const fn = textNode.fontName;
        if (fn && typeof fn === 'object' && typeof fn.family === 'string') {
            const ok = await tryLoadFont(fn);
            if (!ok) {
                const fallbackCandidates = [
                    { family: 'Inter', style: fn.style || 'Regular' },
                    { family: 'Inter', style: 'Regular' },
                    { family: 'Roboto', style: 'Regular' },
                ];
                for (const fb of fallbackCandidates) {
                    if (await tryLoadFont(fb)) {
                        try {
                            textNode.fontName = fb;
                        }
                        catch (_a) {
                            // 폰트 교체 실패 시 기존 벡터 텍스트 상태 유지
                        }
                        break;
                    }
                }
            }
        }
    }
}
let selectionResizePollTimer = null;
if (!IS_DEV_CODEGEN_MODE) {
    figma.on('selectionchange', () => {
        notifySelectionState();
    });
    // 피그마 캔버스에서 선택된 NanoChart 프레임의 크기를 마우스로 조절할 때 UI 프리뷰와 실시간 동기화
    selectionResizePollTimer = setInterval(() => {
        try {
            const selection = figma.currentPage.selection;
            if (!selection || selection.length !== 1)
                return;
            const node = selection[0];
            if (!node || node.id !== lastObservedSelectionId)
                return;
            const curW = Math.round(node.width || 0);
            const curH = Math.round(node.height || 0);
            if (curW >= 120 && curH >= 120 && (Math.abs(curW - lastObservedW) >= 2 || Math.abs(curH - lastObservedH) >= 2)) {
                lastObservedW = curW;
                lastObservedH = curH;
                figma.ui.postMessage({
                    type: 'SELECTION_FRAME_RESIZED',
                    frameWidth: curW,
                    frameHeight: curH,
                });
            }
        }
        catch (_a) {
            // 무시
        }
    }, 300);
    if (typeof figma.on === 'function') {
        figma.on('close', () => {
            if (selectionResizePollTimer !== null) {
                clearInterval(selectionResizePollTimer);
                selectionResizePollTimer = null;
            }
        });
    }
}
if (!IS_DEV_CODEGEN_MODE) {
    figma.ui.onmessage = async (msg) => {
        var _a, _b;
        if (msg.type === 'INSERT_SVG' && msg.svg) {
            try {
                const { cleanSvg, cornerRadiiByNodeName } = prepareSvgAndExtractCornersForFigma(msg.svg);
                const newFrame = figma.createNodeFromSvg(cleanSvg);
                newFrame.name = msg.chartTitle || 'NanoChart Vector';
                await ensureTextFontsLoadedInTreeAsync(newFrame);
                // 재편집을 위해 차트 옵션 및 데이터 상태를 노드에 메타데이터로 저장
                if (msg.state && typeof newFrame.setPluginData === 'function') {
                    newFrame.setPluginData(PLUGIN_DATA_KEY, JSON.stringify(msg.state));
                }
                // 생성된 차트 프레임 선택 시 오른쪽 패널에 「차트 편집」 빠른 실행 버튼 표시
                try {
                    if (typeof newFrame.setRelaunchData === 'function') {
                        newFrame.setRelaunchData({ edit: '선택한 차트 옵션·데이터 재편집' });
                    }
                }
                catch (_c) {
                    // relaunchData 설정 불가 시 무시
                }
                // 피그마 변수(Color, 4.Radius, 5.Spacing Variables) 자동 매칭 및 바인딩 실행
                const hexMap = msg.hexToTokenMap || {};
                const shouldBind = msg.bindVariables !== false;
                const { variableMap, hexToVariableMap, reverseDesignTokens, autoCreatedCount } = await ensureChartVariablesAsync(hexMap, msg.allTokens);
                const { radiusVarByName, radiusVarByValue } = await scanProjectRadiusVariables();
                const { spacingVarByName, paddingVarByValue, gapVarByValue } = await scanProjectSpacingVariables();
                let boundCount = await bindFigmaVariablesToTreeAsync(newFrame, hexMap, reverseDesignTokens, variableMap, hexToVariableMap, cornerRadiiByNodeName, radiusVarByName, radiusVarByValue, msg.radiusToken, shouldBind);
                // 피그마 좌우/상하 자유 리사이즈 시에도 차트가 절대 깨지지 않도록 서브 프레임(Plot Area, Y-Axis, X-Axis, Legend) 계층 구성
                const chartType = ((_a = msg.state) === null || _a === void 0 ? void 0 : _a.chartType) || 'bar';
                const legendPos = ((_b = msg.state) === null || _b === void 0 ? void 0 : _b.legendPos) || 'top-right';
                buildResponsiveFigmaLayout(newFrame, chartType, msg.padding, legendPos);
                // 루트 차트 프레임에 5.Spacing (padding/* 및 gap/*) 변수 및 배경 모서리(rounded-xxl) 바인딩
                if (shouldBind && typeof newFrame.setBoundVariable === 'function') {
                    const padKey = (msg.paddingToken || 'padding/p-6').toLowerCase();
                    const padVar = spacingVarByName.get(padKey) ||
                        spacingVarByName.get(padKey.split('/').pop() || '') ||
                        paddingVarByValue.get(24);
                    if (padVar) {
                        for (const field of ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft']) {
                            try {
                                newFrame.setBoundVariable(field, padVar);
                                boundCount++;
                            }
                            catch (_d) {
                                // 프레임 패딩 바인딩 미지원 시 무시
                            }
                        }
                    }
                    const gapKey = (msg.gapToken || 'gap/gap-2').toLowerCase();
                    const gapVar = spacingVarByName.get(gapKey) ||
                        spacingVarByName.get(gapKey.split('/').pop() || '') ||
                        gapVarByValue.get(8);
                    if (gapVar) {
                        try {
                            newFrame.setBoundVariable('itemSpacing', gapVar);
                            boundCount++;
                        }
                        catch (_e) {
                            // 간격 바인딩 미지원 시 무시
                        }
                    }
                    const frameRadVar = radiusVarByName.get('rounded-xxl') || radiusVarByValue.get(16);
                    if (frameRadVar) {
                        for (const field of ['topLeftRadius', 'topRightRadius', 'bottomRightRadius', 'bottomLeftRadius']) {
                            try {
                                newFrame.setBoundVariable(field, frameRadVar);
                                boundCount++;
                            }
                            catch (_f) {
                                // 모서리 바인딩 미지원 시 무시
                            }
                        }
                    }
                }
                if (autoCreatedCount > 0) {
                    await notifyProjectVariables();
                }
                const selection = figma.currentPage.selection;
                const targetToReplace = msg.replaceSelected && selection && selection.length === 1 ? selection[0] : null;
                if (targetToReplace && targetToReplace.parent) {
                    const parent = targetToReplace.parent;
                    const index = parent.children.indexOf(targetToReplace);
                    newFrame.x = targetToReplace.x;
                    newFrame.y = targetToReplace.y;
                    parent.insertChild(index, newFrame);
                    targetToReplace.remove();
                }
                else {
                    const center = figma.viewport.center;
                    newFrame.x = Math.round(center.x - newFrame.width / 2);
                    newFrame.y = Math.round(center.y - newFrame.height / 2);
                    figma.currentPage.appendChild(newFrame);
                }
                figma.currentPage.selection = [newFrame];
                lastObservedSelectionId = newFrame.id || '';
                lastObservedW = Math.round(newFrame.width || 640);
                lastObservedH = Math.round(newFrame.height || 400);
                if (!msg.silent) {
                    figma.viewport.scrollAndZoomIntoView([newFrame]);
                    if (boundCount > 0) {
                        figma.notify(`✨ 벡터 레이어 삽입 완료! (${boundCount}개 속성이 피그마 변수로 바인딩됨)`);
                    }
                    else {
                        figma.notify('✨ NanoCharts 반응형 벡터 레이어가 피그마에 삽입되었습니다!');
                    }
                }
                notifySelectionState();
            }
            catch (err) {
                figma.notify(`❌ SVG 삽입 오류: ${(err === null || err === void 0 ? void 0 : err.message) || String(err)}`, { error: true });
            }
        }
        else if (msg.type === 'RESCAN_VARIABLES') {
            await notifyProjectVariables();
        }
        else if (msg.type === 'SYNC_VARIABLES_SCSS' && msg.tokensToSync) {
            try {
                const count = await syncVariablesScssToFigma(msg.tokensToSync);
                figma.notify(`🎨 variables.scss 컬러 변수 ${count}개가 현재 피그마 파일에 등록되었습니다!`);
            }
            catch (err) {
                figma.notify(`❌ 변수 등록 실패: ${(err === null || err === void 0 ? void 0 : err.message) || String(err)}`, { error: true });
            }
        }
        else if (msg.type === 'APPLY_OTA_UPDATE' && msg.uiHtml && typeof msg.buildTime === 'number') {
            if (msg.buildTime > lastAppliedOtaBuildTime && msg.uiHtml.includes('NanoCharts')) {
                lastAppliedOtaBuildTime = msg.buildTime;
                try {
                    if (figma.clientStorage && typeof figma.clientStorage.setAsync === 'function') {
                        await figma.clientStorage.setAsync(OTA_CACHE_KEY, {
                            version: msg.version || 'latest',
                            buildId: msg.buildId || String(msg.buildTime),
                            buildTime: msg.buildTime,
                            uiHtml: msg.uiHtml,
                        });
                    }
                }
                catch (_g) {
                    // 캐시 저장 실패 시에도 현재 세션 UI는 즉시 최신으로 교체
                }
                figma.showUI(msg.uiHtml, {
                    width: currentPluginWidth,
                    height: currentPluginHeight,
                    themeColors: true,
                });
                notifySelectionState();
                await notifyProjectVariables();
                figma.notify(`🚀 NanoCharts 최신 버전(v${msg.version || 'latest'})이 GitHub에서 자동 업데이트되었습니다!`);
            }
        }
        else if (msg.type === 'RESIZE_PLUGIN_WINDOW' &&
            typeof msg.windowWidth === 'number' &&
            typeof msg.windowHeight === 'number') {
            currentPluginWidth = Math.max(920, Math.min(2200, Math.round(msg.windowWidth)));
            currentPluginHeight = Math.max(640, Math.min(1500, Math.round(msg.windowHeight)));
            if (figma.ui && typeof figma.ui.resize === 'function') {
                figma.ui.resize(currentPluginWidth, currentPluginHeight);
            }
        }
        else if (msg.type === 'CLOSE_PLUGIN') {
            if (selectionResizePollTimer !== null) {
                clearInterval(selectionResizePollTimer);
                selectionResizePollTimer = null;
            }
            figma.closePlugin();
        }
    };
}
