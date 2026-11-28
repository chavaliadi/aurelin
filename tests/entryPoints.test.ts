import { describe, it, expect } from 'vitest';
import { isEntryPoint, ENTRY_POINT_RULES, aggregateResults } from '../lib/analyzer/aggregate';
import type { FileResult } from '../lib/analyzer/types';

function makeFileResult(filePath: string): FileResult {
  return {
    filename: filePath.split('/').pop() ?? filePath,
    filePath,
    score: 100,
    grade: 'Excellent',
    correctnessStatus: 'pass',
    syntaxErrorCount: 0,
    topIssue: null,
    issueCount: 0,
    metrics: {
      avgCyclomaticComplexity: 1,
      maxCyclomaticComplexity: 1,
      avgFunctionLength: 1,
      maxFunctionLength: 1,
      maxNestingDepth: 0,
      duplicationPercentage: 0,
      unusedImportCount: 0,
      totalFunctions: 0,
      totalLines: 1,
    },
    mode: 'deep',
    imports: [],
  };
}

describe('Phase 2D Part 1: Entry-Point Rules (G7)', () => {
  it('exports ENTRY_POINT_RULES with all rule groups', () => {
    expect(ENTRY_POINT_RULES.basenames.has('page.tsx')).toBe(true);
    expect(ENTRY_POINT_RULES.directorySegments).toContain('convex/');
    expect(ENTRY_POINT_RULES.filenamePatterns.length).toBeGreaterThan(0);
  });

  it('recognizes existing framework/app basenames and app/api/*', () => {
    expect(isEntryPoint('app/page.tsx')).toBe(true);
    expect(isEntryPoint('app/layout.tsx')).toBe(true);
    expect(isEntryPoint('src/index.ts')).toBe(true);
    expect(isEntryPoint('app/api/analyze/route.ts')).toBe(true);
    expect(isEntryPoint('app/api/helper.ts')).toBe(true);
  });

  it('recognizes test files (*.test.*, *.spec.*, __tests__/**, tests/**)', () => {
    expect(isEntryPoint('src/foo.test.ts')).toBe(true);
    expect(isEntryPoint('src/foo.spec.tsx')).toBe(true);
    expect(isEntryPoint('__tests__/auth.ts')).toBe(true);
    expect(isEntryPoint('src/__tests__/util.ts')).toBe(true);
    expect(isEntryPoint('tests/resolve.test.ts')).toBe(true);
    expect(isEntryPoint('tests/helpers/setup.ts')).toBe(true);
  });

  it('recognizes scripts under scripts/**', () => {
    expect(isEntryPoint('scripts/seed.ts')).toBe(true);
    expect(isEntryPoint('scripts/copy-wasm.js')).toBe(true);
    expect(isEntryPoint('myproj/scripts/migrate.ts')).toBe(true);
  });

  it('recognizes config files (*.config.*)', () => {
    expect(isEntryPoint('next.config.ts')).toBe(true);
    expect(isEntryPoint('eslint.config.mjs')).toBe(true);
    expect(isEntryPoint('vitest.config.ts')).toBe(true);
    expect(isEntryPoint('postcss.config.mjs')).toBe(true);
    expect(isEntryPoint('tailwind.config.js')).toBe(true);
  });

  it('recognizes framework entry files (middleware.*, proxy.*, instrumentation.*)', () => {
    expect(isEntryPoint('middleware.ts')).toBe(true);
    expect(isEntryPoint('proxy.ts')).toBe(true);
    expect(isEntryPoint('instrumentation.ts')).toBe(true);
    expect(isEntryPoint('src/instrumentation.js')).toBe(true);
  });

  it('recognizes convex/** files including auth.config.ts and schema.ts', () => {
    expect(isEntryPoint('convex/auth.config.ts')).toBe(true);
    expect(isEntryPoint('convex/schema.ts')).toBe(true);
    expect(isEntryPoint('convex/scans.ts')).toBe(true);
    expect(isEntryPoint('myproj/convex/user.ts')).toBe(true);
  });

  it('still flags ordinary unreferenced source files as dead code', () => {
    expect(isEntryPoint('src/orphan.ts')).toBe(false);
    expect(isEntryPoint('lib/unusedHelper.ts')).toBe(false);

    const agg = aggregateResults(
      [
        makeFileResult('convex/auth.config.ts'),
        makeFileResult('tests/helper.ts'),
        makeFileResult('scripts/seed.ts'),
        makeFileResult('vitest.config.ts'),
        makeFileResult('instrumentation.ts'),
        makeFileResult('src/orphan.ts'),
      ],
      ''
    );

    expect(agg.architectureInsights?.deadCode).toEqual(['src/orphan.ts']);
  });
});
