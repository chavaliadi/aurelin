'use client';

import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';

interface MermaidProps {
    chart: string;
    filePaths?: string[];
    cycles?: string[][];
    godFiles?: string[];
}

const emptySubscribe = () => () => { };

function subscribeTheme(callback: () => void) {
    if (typeof document === 'undefined') return () => { };
    const observer = new MutationObserver(callback);
    observer.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-theme'],
    });
    return () => observer.disconnect();
}

function getThemeSnapshot(): 'light' | 'dark' {
    if (typeof document === 'undefined') return 'dark';
    return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
}

function getThemeServerSnapshot(): 'light' | 'dark' {
    return 'dark';
}

function toCleanId(filePath: string): string {
    return filePath.replace(/[^a-zA-Z0-9]/g, '_');
}

function toParentFileLabel(filePath: string): string {
    const parts = filePath.split('/').filter(Boolean);
    if (parts.length >= 2) {
        return `${parts[parts.length - 2]}/${parts[parts.length - 1]}`;
    }
    return parts[0] ?? filePath;
}

function escapeMermaidLabel(label: string): string {
    return label
        .replace(/&/g, '#amp;')
        .replace(/</g, '#lt;')
        .replace(/>/g, '#gt;')
        .replace(/"/g, '#quot;');
}

function readCssToken(styles: CSSStyleDeclaration, name: string): string {
    return styles.getPropertyValue(name).trim();
}

function injectSvgTitles(svgMarkup: string, cleanIdToPath: Map<string, string>): string {
    if (cleanIdToPath.size === 0 || typeof DOMParser === 'undefined') return svgMarkup;
    try {
        const doc = new DOMParser().parseFromString(svgMarkup, 'image/svg+xml');
        const svgEl = doc.documentElement;
        if (!svgEl || svgEl.tagName.toLowerCase() !== 'svg') return svgMarkup;

        const groups = svgEl.querySelectorAll('g[id]');
        groups.forEach((group) => {
            const rawId = group.getAttribute('id') ?? '';
            const match = rawId.match(/^flowchart-(.+?)-\d+$/);
            const nodeId = match ? match[1] : rawId;
            const fullPath = cleanIdToPath.get(nodeId);
            if (!fullPath) return;

            const existingTitle = group.querySelector(':scope > title');
            if (existingTitle) {
                existingTitle.textContent = fullPath;
            } else {
                const titleEl = doc.createElementNS('http://www.w3.org/2000/svg', 'title');
                titleEl.textContent = fullPath;
                group.insertBefore(titleEl, group.firstChild);
            }
        });

        return new XMLSerializer().serializeToString(svgEl);
    } catch {
        return svgMarkup;
    }
}

export default function Mermaid({ chart, filePaths = [], cycles = [], godFiles = [] }: MermaidProps) {
    const ref = useRef<HTMLDivElement>(null);
    const [svg, setSvg] = useState<string>('');
    const [err, setErr] = useState<string>('');
    const isClient = useSyncExternalStore(emptySubscribe, () => true, () => false);
    const theme = useSyncExternalStore(subscribeTheme, getThemeSnapshot, getThemeServerSnapshot);

    const graphMeta = useMemo(() => {
        const cleanIdToPath = new Map<string, string>();
        for (const p of [...filePaths, ...cycles.flat(), ...godFiles]) {
            if (p) cleanIdToPath.set(toCleanId(p), p);
        }

        const cycleNodeIds = new Set<string>();
        const cycleEdges = new Set<string>();
        for (const cycle of cycles) {
            if (!cycle || cycle.length === 0) continue;
            for (let i = 0; i < cycle.length; i++) {
                const src = toCleanId(cycle[i]);
                const dst = toCleanId(cycle[(i + 1) % cycle.length]);
                cycleNodeIds.add(src);
                if (src !== dst) {
                    cycleEdges.add(`${src}->${dst}`);
                }
            }
        }

        const godNodeIds = new Set<string>(godFiles.map(toCleanId));
        return { cleanIdToPath, cycleNodeIds, cycleEdges, godNodeIds };
    }, [filePaths, cycles, godFiles]);

    const hasEdges = useMemo(
        () => /^\s*[A-Za-z0-9_]+\s*(?:-->|-\.->)\s*[A-Za-z0-9_]+\s*$/m.test(chart),
        [chart]
    );

    useEffect(() => {
        if (!isClient || !ref.current || !chart || !hasEdges) return;

        let isMounted = true;
        const id = 'mermaid_' + Math.random().toString(36).slice(2, 9);

        async function renderChart() {
            try {
                const rootStyles = getComputedStyle(document.documentElement);
                const bg = readCssToken(rootStyles, '--bg-elevated');
                const surfaceRaised = readCssToken(rootStyles, '--surface-raised');
                const borderStrong = readCssToken(rootStyles, '--border-strong');
                const text = readCssToken(rootStyles, '--text');
                const textMuted = readCssToken(rootStyles, '--text-muted');
                const danger = readCssToken(rootStyles, '--danger');
                const dangerSoft = readCssToken(rootStyles, '--danger-soft');
                const warn = readCssToken(rootStyles, '--warn');
                const warnSoft = readCssToken(rootStyles, '--warn-soft');

                const { cleanIdToPath, cycleNodeIds, cycleEdges, godNodeIds } = graphMeta;
                const nodeIds: string[] = [];
                const cycleEdgeIndices: number[] = [];
                let edgeIndex = 0;

                const transformedLines = chart
                    .trim()
                    .split('\n')
                    .map((line) => {
                        const nodeMatch = line.match(/^(\s*)([A-Za-z0-9_]+)\["([^"]+)"\]\s*$/);
                        if (nodeMatch) {
                            const [, indent, nodeId, currentLabel] = nodeMatch;
                            if (nodeId !== 'empty') {
                                nodeIds.push(nodeId);
                                const fullPath = cleanIdToPath.get(nodeId);
                                const displayLabel = fullPath ? toParentFileLabel(fullPath) : currentLabel;
                                return `${indent}${nodeId}["${escapeMermaidLabel(displayLabel)}"]`;
                            }
                            return line;
                        }

                        const edgeMatch = line.match(/^\s*([A-Za-z0-9_]+)\s*(-->|-\.->)\s*([A-Za-z0-9_]+)\s*$/);
                        if (edgeMatch) {
                            const [, srcId, arrow, dstId] = edgeMatch;
                            if (arrow === '-->' && cycleEdges.has(`${srcId}->${dstId}`)) {
                                cycleEdgeIndices.push(edgeIndex);
                            }
                            edgeIndex += 1;
                        }
                        return line;
                    });

                const styleLines: string[] = [
                    `    classDef normalNode fill:${surfaceRaised},stroke:${borderStrong},color:${text},stroke-width:1px`,
                    `    classDef cycleNode fill:${dangerSoft},stroke:${danger},color:${text},stroke-width:1.5px`,
                    `    classDef godNode fill:${warnSoft},stroke:${warn},color:${text},stroke-width:1.5px`,
                ];

                for (const nodeId of nodeIds) {
                    if (cycleNodeIds.has(nodeId)) {
                        styleLines.push(`    class ${nodeId} cycleNode`);
                    } else if (godNodeIds.has(nodeId)) {
                        styleLines.push(`    class ${nodeId} godNode`);
                    } else {
                        styleLines.push(`    class ${nodeId} normalNode`);
                    }
                }

                if (edgeIndex > 0) {
                    styleLines.push(`    linkStyle default stroke:${textMuted},stroke-width:1px`);
                    for (const idx of cycleEdgeIndices) {
                        styleLines.push(`    linkStyle ${idx} stroke:${danger},stroke-width:1.5px`);
                    }
                }

                const enhancedChart = [...transformedLines, ...styleLines].join('\n');

                const mermaid = (await import('mermaid')).default;
                mermaid.initialize({
                    startOnLoad: false,
                    theme: theme === 'light' ? 'default' : 'dark',
                    securityLevel: 'strict',
                    htmlLabels: false,
                    flowchart: {
                        htmlLabels: false,
                    },
                    themeVariables: {
                        background: bg,
                        primaryColor: surfaceRaised,
                        primaryTextColor: text,
                        primaryBorderColor: borderStrong,
                        lineColor: textMuted,
                        fontFamily: 'var(--font-mono), monospace',
                        fontSize: '12px',
                    },
                });

                setErr('');
                const { svg: renderedSvg } = await mermaid.render(id, enhancedChart);
                const svgWithTitles = injectSvgTitles(renderedSvg, cleanIdToPath);
                if (isMounted) {
                    setSvg(svgWithTitles);
                }
            } catch (error: unknown) {
                console.error('Mermaid Render Error:', error);
                if (isMounted) {
                    setErr('Failed to render graph. Try cleaning circular components.');
                }
            }
        }

        renderChart();

        return () => {
            isMounted = false;
        };
    }, [chart, isClient, theme, graphMeta, hasEdges]);

    if (!isClient) {
        return <div className="mermaid-placeholder">Initializing graph...</div>;
    }

    if (!hasEdges) {
        return <div className="mermaid-empty">No coupled imports found</div>;
    }

    if (err) {
        return <div className="mermaid-error">{err}</div>;
    }

    return (
        <div className="mermaid-container">
            <div
                ref={ref}
                className="mermaid-graph"
                dangerouslySetInnerHTML={{ __html: svg || '<div class="loading-ring"></div>' }}
            />
            <div className="mermaid-legend" aria-label="Dependency graph legend">
                <span className="mermaid-legend-item">
                    <span className="mermaid-legend-swatch normal" />
                    Normal
                </span>
                <span className="mermaid-legend-item">
                    <span className="mermaid-legend-swatch cycle" />
                    In a cycle
                </span>
                <span className="mermaid-legend-item">
                    <span className="mermaid-legend-swatch god" />
                    God module
                </span>
                <span className="mermaid-legend-item">
                    <span className="mermaid-legend-line runtime" />
                    Runtime import
                    <span className="mermaid-legend-line type-only" />
                    Type-only import
                </span>
            </div>
        </div>
    );
}
