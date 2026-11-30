import { describe, it, expect } from 'vitest';
import { getUnsupportedLanguageNotice, buildExplainProjectPrompt } from '../lib/analyzer/honesty';
import type { MetricsSummary } from '../lib/analyzer/types';

const sampleMetrics: MetricsSummary = {
  avgCyclomaticComplexity: 2,
  maxCyclomaticComplexity: 4,
  avgFunctionLength: 10,
  maxFunctionLength: 20,
  maxNestingDepth: 2,
  duplicationPercentage: 0,
  unusedImportCount: 0,
  totalFunctions: 3,
  totalLines: 50,
};

describe('Phase 2D Part 4: UI and AI Prompt Honesty', () => {
  it('returns null disclaimer when unsupportedLanguages is undefined or empty', () => {
    expect(getUnsupportedLanguageNotice(undefined)).toBeNull();
    expect(getUnsupportedLanguageNotice([])).toBeNull();
  });

  it('returns factual disclaimer naming languages when unsupportedLanguages is non-empty', () => {
    const notice = getUnsupportedLanguageNotice(['Python', 'Go']);
    expect(notice).not.toBeNull();
    expect(notice).toContain('Python, Go');
    expect(notice).toContain('JavaScript/TypeScript');
  });

  it('includes unsupported-language instruction in Groq prompt when unsupportedLanguages is non-empty', () => {
    const prompt = buildExplainProjectPrompt(
      sampleMetrics,
      85,
      [],
      [],
      [],
      ['Python', 'Go']
    );
    expect(prompt).toContain('UNSUPPORTED LANGUAGES');
    expect(prompt).toContain('Python, Go');
  });

  it('omits unsupported-language instruction from Groq prompt when unsupportedLanguages is empty', () => {
    const prompt = buildExplainProjectPrompt(sampleMetrics, 85, [], [], [], []);
    expect(prompt).not.toContain('UNSUPPORTED LANGUAGES');
  });
});
