import { describe, it, expect } from 'vitest';
import { parseCode } from '@/lib/analyzer/parser';
import { computeMetrics } from '@/lib/analyzer/metrics';
import { aggregateResults } from '@/lib/analyzer/aggregate';
import type { FileResult } from '@/lib/analyzer/types';
import { CYCLE_SCENARIOS, type GraphScenario } from '../test-fixtures/graph/graph.fixtures';

function runDeepFiles(files: Record<string, string>, config?: Record<string, string>) {
  const fileResults: FileResult[] = Object.entries(files).map(([filePath, code]) => {
    const { ast, syntaxErrors } = parseCode(code, 'ts');
    const { summary, issues, imports } = computeMetrics(ast, code, filePath);
    return {
      filename: filePath.split('/').pop() ?? filePath,
      filePath,
      score: 100,
      grade: 'Excellent',
      correctnessStatus: syntaxErrors.length > 0 ? 'fail' : 'pass',
      syntaxErrorCount: syntaxErrors.length,
      issueCount: issues.length,
      metrics: summary,
      mode: 'deep',
      imports,
      topIssue: null,
    };
  });
  return aggregateResults(fileResults, '', [], [], config);
}

function runScenario(scenario: GraphScenario) {
  return runDeepFiles(scenario.files, scenario.config);
}

// Same regex used by components/analyzer/Mermaid.tsx to decide whether to render
const MERMAID_HAS_EDGES_RE = /^\s*[A-Za-z0-9_]+\s*(?:-->|-\.->)\s*[A-Za-z0-9_]+\s*$/m;

describe('Mermaid dependency graph builder (G22 follow-up)', () => {
  it('renders type-only edges with -.-> and runtime edges with -->', () => {
    const c4 = runScenario(CYCLE_SCENARIOS.find((s) => s.id === 'C4')!);
    const chart = c4.architectureInsights?.mermaidGraph ?? '';

    expect(chart).toContain('src_index_ts --> src_py_ts');
    expect(chart).toContain('src_py_ts -.-> src_index_ts');
  });

  it('ranks top-10 nodes by runtime degree only so a type-only hub does not crowd out runtime-coupled files', () => {
    const files: Record<string, string> = {
      'src/typeHub.ts': `export interface Shared { id: string; }`,
    };

    // Build 11 runtime-coupled files in a chain: f0 -> f1 -> ... -> f10
    // f1..f9 each have runtime degree 2; f0 and f10 each have runtime degree 1.
    // Every file also imports typeHub via `import type`, giving typeHub type in-degree 11 and runtime degree 0.
    for (let i = 0; i <= 10; i++) {
      const nextImport = i < 10 ? `import { v${i + 1} } from './f${i + 1}';\n` : '';
      const useNext = i < 10 ? ` + v${i + 1}` : '';
      files[`src/f${i}.ts`] =
        `import type { Shared } from './typeHub';\n` +
        nextImport +
        `export const v${i}: number = (${i}${useNext}) as unknown as number;\n` +
        `export type S${i} = Shared;\n`;
    }

    const project = runDeepFiles(files);
    const chart = project.architectureInsights?.mermaidGraph ?? '';

    // Runtime-coupled hub nodes must appear in the chart
    expect(chart).toContain('src_f1_ts["f1.ts"]');
    expect(chart).toContain('src_f9_ts["f9.ts"]');

    // Type-only hub has runtime degree 0 (and is neither a cycle nor a god file),
    // so it must NOT displace runtime-coupled files from the top 10.
    expect(chart).not.toContain('src_typeHub_ts');
    // Still kept alive for dead-code checks via allInDegreeMap
    expect(project.architectureInsights?.deadCode).not.toContain('src/typeHub.ts');
  });

  it('marks runtime cycle nodes in cycles/chart and does not mark a type-only pair as a cycle', () => {
    const runtimeCycle = runScenario(CYCLE_SCENARIOS.find((s) => s.id === 'C0')!);
    const runtimeChart = runtimeCycle.architectureInsights?.mermaidGraph ?? '';
    expect(runtimeCycle.architectureInsights?.cycles).toHaveLength(1);
    expect(runtimeCycle.architectureInsights?.cycles.flat()).toEqual(
      expect.arrayContaining(['proj/a.ts', 'proj/b.ts'])
    );
    expect(runtimeChart).toContain('proj_a_ts --> proj_b_ts');
    expect(runtimeChart).toContain('proj_b_ts --> proj_a_ts');

    const typeOnlyPair = runScenario(CYCLE_SCENARIOS.find((s) => s.id === 'C3')!);
    const typeChart = typeOnlyPair.architectureInsights?.mermaidGraph ?? '';
    expect(typeOnlyPair.architectureInsights?.cycles).toEqual([]);
    expect(typeChart).not.toContain('-->');
    expect(typeChart).toContain('src_a_ts -.-> src_b_ts');
    expect(typeChart).toContain('src_b_ts -.-> src_a_ts');
  });

  it('produces a valid renderable chart when a scan contains only type edges', () => {
    const c3 = runScenario(CYCLE_SCENARIOS.find((s) => s.id === 'C3')!);
    const chart = c3.architectureInsights?.mermaidGraph ?? '';

    expect(chart).not.toContain('No coupled imports found');
    expect(MERMAID_HAS_EDGES_RE.test(chart)).toBe(true);
    expect(chart).toContain('src_a_ts -.-> src_b_ts');
    expect(chart).toContain('src_b_ts -.-> src_a_ts');
  });
});
