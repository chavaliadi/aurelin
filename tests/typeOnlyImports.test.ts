import { describe, it, expect } from 'vitest';
import { parseCode } from '@/lib/analyzer/parser';
import { computeMetrics } from '@/lib/analyzer/metrics';
import { aggregateResults } from '@/lib/analyzer/aggregate';
import type { FileResult } from '@/lib/analyzer/types';
import { GRAPH_SCENARIOS, CYCLE_SCENARIOS, type GraphScenario } from '../test-fixtures/graph/graph.fixtures';

function runDeepScenario(scenario: GraphScenario) {
  const fileResults: FileResult[] = Object.entries(scenario.files).map(([filePath, code]) => {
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
  return aggregateResults(fileResults, '', [], [], scenario.config);
}

describe('Phase 2F / G22: Type-only imports and re-exports', () => {
  it('tags declaration-level and specifier-level type imports as kind: type', () => {
    const code = [
      `import type { A } from './declNamed';`,
      `import type B from './declDefault';`,
      `import type * as C from './declNs';`,
      `import { type D } from './specSingle';`,
      `import { type E, type F } from './specMulti';`,
    ].join('\n');
    const { ast } = parseCode(code, 'ts');
    const { imports } = computeMetrics(ast, code, 'test.ts');
    expect(imports).toEqual([
      { specifier: './declNamed', kind: 'type' },
      { specifier: './declDefault', kind: 'type' },
      { specifier: './declNs', kind: 'type' },
      { specifier: './specSingle', kind: 'type' },
      { specifier: './specMulti', kind: 'type' },
    ]);
  });

  it('keeps mixed and side-effect imports as kind: import', () => {
    const code = [
      `import { type A, B } from './mixed';`,
      `import D, { type E } from './defaultAndType';`,
      `import './sideEffect';`,
    ].join('\n');
    const { ast } = parseCode(code, 'ts');
    const { imports } = computeMetrics(ast, code, 'test.ts');
    expect(imports).toEqual([
      { specifier: './mixed', kind: 'import' },
      { specifier: './defaultAndType', kind: 'import' },
      { specifier: './sideEffect', kind: 'import' },
    ]);
  });

  it('tags type-only re-exports as kind: type and mixed/value re-exports as kind: reexport', () => {
    const code = [
      `export type { A } from './t1';`,
      `export { type B } from './t2';`,
      `export type * from './t3';`,
      `export { type C, D } from './mixed';`,
      `export { E } from './val';`,
      `export * from './all';`,
    ].join('\n');
    const { ast } = parseCode(code, 'ts');
    const { imports } = computeMetrics(ast, code, 'test.ts');
    expect(imports).toEqual([
      { specifier: './t1', kind: 'type' },
      { specifier: './t2', kind: 'type' },
      { specifier: './t3', kind: 'type' },
      { specifier: './mixed', kind: 'reexport' },
      { specifier: './val', kind: 'reexport' },
      { specifier: './all', kind: 'reexport' },
    ]);
  });

  it('S8: type-only hub (>150 lines, 4 importers) is neither a god file nor dead code, and keeps type edges in graph', () => {
    const scenario = GRAPH_SCENARIOS.find((s) => s.id === 'S8')!;
    const project = runDeepScenario(scenario);

    expect(project.architectureInsights?.godFiles).toEqual([]);
    expect(project.architectureInsights?.deadCode).toEqual([]);
    expect(project.graph?.edges.filter((e) => e.to === 'src/types.ts')).toHaveLength(4);
    expect(project.graph?.edges.filter((e) => e.to === 'src/types.ts').every((e) => e.kind === 'type')).toBe(true);
  });

  it('S9: mixed import { type A, B } produces a runtime import edge', () => {
    const scenario = GRAPH_SCENARIOS.find((s) => s.id === 'S9')!;
    const project = runDeepScenario(scenario);

    expect(project.graph?.edges).toEqual([
      { from: 'src/main.ts', to: 'src/mod.ts', kind: 'import' },
    ]);
  });

  it('C3 and C4 keep type edges in graph.edges while reporting zero runtime cycles', () => {
    const c3 = runDeepScenario(CYCLE_SCENARIOS.find((s) => s.id === 'C3')!);
    expect(c3.architectureInsights?.cycles).toEqual([]);
    expect(c3.graph?.edges.every((e) => e.kind === 'type')).toBe(true);

    const c4 = runDeepScenario(CYCLE_SCENARIOS.find((s) => s.id === 'C4')!);
    expect(c4.architectureInsights?.cycles).toEqual([]);
    expect(c4.graph?.edges).toEqual(
      expect.arrayContaining([
        { from: 'src/index.ts', to: 'src/py.ts', kind: 'dynamic' },
        { from: 'src/py.ts', to: 'src/index.ts', kind: 'type' },
      ])
    );
  });
});
