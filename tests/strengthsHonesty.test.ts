import { describe, it, expect } from 'vitest';
import { getVerifiedStrengths, type StrengthInput } from '@/components/analyzer/reportUtils';

function makeHealthyInput(overrides: Partial<StrengthInput> = {}): StrengthInput {
  return {
    categoryScores: {
      readability: 95,
      maintainability: 95,
      cleanliness: 95,
      structure: 95,
    },
    fileResults: [
      {
        metrics: {
          avgCyclomaticComplexity: 2,
          maxFunctionLength: 20,
          maxNestingDepth: 2,
          duplicationPercentage: 0,
          unusedImportCount: 0,
        },
      },
    ],
    architectureInsights: {
      cycles: [],
      deadCode: [],
      godFiles: [],
      unsupportedLanguages: [],
    },
    rootCauseClusters: [],
    allIssues: [],
    ...overrides,
  };
}

describe('getVerifiedStrengths honesty gating (PR C1 / G18)', () => {
  it('returns all four strengths only when every category is Excellent and underlying facts hold', () => {
    const strengths = getVerifiedStrengths(makeHealthyInput());
    expect(strengths.map((s) => s.name)).toEqual([
      'Readability',
      'Maintainability',
      'Cleanliness',
      'Structure',
    ]);
  });

  it('returns empty array when scores are low instead of praising the top three categories', () => {
    const strengths = getVerifiedStrengths(
      makeHealthyInput({
        categoryScores: {
          readability: 60,
          maintainability: 55,
          cleanliness: 40,
          structure: 50,
        },
      })
    );
    expect(strengths).toEqual([]);
  });

  it('withholds Cleanliness even at score 95 when unused imports or dead code exist', () => {
    const withUnused = getVerifiedStrengths(
      makeHealthyInput({
        fileResults: [
          {
            metrics: {
              avgCyclomaticComplexity: 2,
              maxFunctionLength: 20,
              maxNestingDepth: 2,
              duplicationPercentage: 0,
              unusedImportCount: 2,
            },
          },
        ],
      })
    );
    expect(withUnused.map((s) => s.name)).not.toContain('Cleanliness');

    const withDeadCode = getVerifiedStrengths(
      makeHealthyInput({
        architectureInsights: {
          cycles: [],
          deadCode: ['src/orphan.ts'],
          godFiles: [],
          unsupportedLanguages: [],
        },
      })
    );
    expect(withDeadCode.map((s) => s.name)).not.toContain('Cleanliness');
  });

  it('withholds Cleanliness and Structure when unsupported languages leave graph incomplete', () => {
    const strengths = getVerifiedStrengths(
      makeHealthyInput({
        architectureInsights: {
          cycles: [],
          deadCode: [],
          godFiles: [],
          unsupportedLanguages: ['Python'],
        },
      })
    );
    expect(strengths.map((s) => s.name)).toEqual(['Readability', 'Maintainability']);
  });

  it('withholds Readability when deep nesting or long functions exist, and Maintainability when duplication exists', () => {
    const strengths = getVerifiedStrengths(
      makeHealthyInput({
        fileResults: [
          {
            metrics: {
              avgCyclomaticComplexity: 2,
              maxFunctionLength: 20,
              maxNestingDepth: 4,
              duplicationPercentage: 5,
              unusedImportCount: 0,
            },
          },
        ],
      })
    );
    expect(strengths.map((s) => s.name)).not.toContain('Readability');
    expect(strengths.map((s) => s.name)).not.toContain('Maintainability');
  });

  it('withholds Structure when cycles, god files, or clusters exist', () => {
    const withCycle = getVerifiedStrengths(
      makeHealthyInput({
        architectureInsights: {
          cycles: [['a.ts', 'b.ts']],
          deadCode: [],
          godFiles: [],
          unsupportedLanguages: [],
        },
      })
    );
    expect(withCycle.map((s) => s.name)).not.toContain('Structure');

    const withGodFile = getVerifiedStrengths(
      makeHealthyInput({
        architectureInsights: {
          cycles: [],
          deadCode: [],
          godFiles: ['src/big.ts'],
          unsupportedLanguages: [],
        },
      })
    );
    expect(withGodFile.map((s) => s.name)).not.toContain('Structure');

    const withCluster = getVerifiedStrengths(
      makeHealthyInput({
        rootCauseClusters: [{ folder: 'src' }],
      })
    );
    expect(withCluster.map((s) => s.name)).not.toContain('Structure');
  });

  it('returns empty array when fileResults or allIssues are omitted (e.g. summary visibility)', () => {
    const strengths = getVerifiedStrengths(
      makeHealthyInput({
        fileResults: undefined,
        architectureInsights: null,
        rootCauseClusters: undefined,
        allIssues: undefined,
      })
    );
    expect(strengths).toEqual([]);
  });
});
