import { describe, it, expect } from 'vitest';
import { aggregateResults } from '../lib/analyzer/aggregate';
import type { FileResult } from '../lib/analyzer/types';

function makeFile(filePath: string, mode: 'deep' | 'quick', imports: FileResult['imports'] = []): FileResult {
  return {
    filename: filePath.split('/').pop() ?? filePath,
    filePath,
    score: 80,
    grade: 'Good',
    correctnessStatus: 'unknown',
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
      totalFunctions: 1,
      totalLines: 10,
    },
    mode,
    imports,
  };
}

describe('Phase 2D Part 3: Unsupported Languages (G6)', () => {
  it('excludes py, go, java, cpp files from deadCode and lists them in unsupportedLanguages', () => {
    const files: FileResult[] = [
      makeFile('app.py', 'quick', [{ specifier: 'helper', kind: 'import' }]),
      makeFile('helper.py', 'quick'),
      makeFile('main.go', 'quick', [{ specifier: 'fmt', kind: 'import' }]),
      makeFile('Main.java', 'quick'),
      makeFile('engine.cpp', 'quick'),
      makeFile('script.rb', 'quick'),
    ];

    const project = aggregateResults(files, '');

    expect(project.architectureInsights?.deadCode).toEqual([]);
    expect(project.architectureInsights?.cycles).toEqual([]);
    expect(project.graph?.unsupportedLanguages).toEqual(['C++', 'Go', 'Java', 'Python', 'Ruby']);
    expect(project.architectureInsights?.unsupportedLanguages).toEqual(['C++', 'Go', 'Java', 'Python', 'Ruby']);
  });

  it('analyzes JS/TS normally in a mixed JS + Python project while excluding .py files', () => {
    const files: FileResult[] = [
      makeFile('src/index.js', 'deep', [{ specifier: './used', kind: 'import' }]),
      makeFile('src/used.js', 'deep'),
      makeFile('src/orphan.js', 'deep'),
      makeFile('scripts_py/job.py', 'quick', [{ specifier: 'util', kind: 'import' }]),
      makeFile('scripts_py/util.py', 'quick'),
    ];

    const project = aggregateResults(files, '');

    expect(project.architectureInsights?.deadCode).toEqual(['src/orphan.js']);
    expect(project.graph?.edges).toEqual([{ from: 'src/index.js', to: 'src/used.js', kind: 'import' }]);
    expect(project.graph?.unsupportedLanguages).toEqual(['Python']);
    expect(project.architectureInsights?.unsupportedLanguages).toEqual(['Python']);
  });

  it('keys graph support off file extension rather than mode (ts/tsx with mode=quick stays supported)', () => {
    const files: FileResult[] = [
      makeFile('src/main.ts', 'quick', [{ specifier: './helper', kind: 'import' }]),
      makeFile('src/helper.tsx', 'quick'),
      makeFile('src/orphan.ts', 'quick'),
    ];

    const project = aggregateResults(files, '');

    expect(project.graph?.unsupportedLanguages).toEqual([]);
    expect(project.architectureInsights?.unsupportedLanguages).toBeUndefined();
    expect(project.architectureInsights?.deadCode).toEqual(['src/orphan.ts']);
  });
});
