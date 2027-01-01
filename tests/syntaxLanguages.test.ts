import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  SYNTAX_CHECK_LANGUAGE_MAP,
  SUPPORTED_SYNTAX_LANGUAGES,
  SUPPORTED_SYNTAX_DISPLAY_NAMES,
  hasSyntaxCheck,
} from '@/lib/analyzer/syntaxCheck';

const ROOT = process.cwd();

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

describe('Single source of truth for WASM syntax-check languages (PR C2)', () => {
  it('matches the six grammar keys copied by scripts/copy-wasm.js', () => {
    const copyScript = readRepoFile('scripts/copy-wasm.js');
    const match = copyScript.match(/const langs = \[([^\]]+)\]/);
    expect(match).not.toBeNull();
    const copiedGrammars = match![1]
      .split(',')
      .map((s) => s.trim().replace(/['"]/g, ''))
      .filter(Boolean)
      .sort();

    const mappedGrammars = Array.from(new Set(Object.values(SYNTAX_CHECK_LANGUAGE_MAP))).sort();
    expect(mappedGrammars).toEqual(copiedGrammars);
    expect(Array.from(SUPPORTED_SYNTAX_LANGUAGES).sort()).toEqual(
      Object.keys(SYNTAX_CHECK_LANGUAGE_MAP).sort()
    );
    expect(SUPPORTED_SYNTAX_DISPLAY_NAMES).toEqual(['Python', 'Go', 'Java', 'C++', 'Rust', 'C#']);
  });

  it('hasSyntaxCheck accepts every mapped alias and rejects unsupported languages', () => {
    for (const token of Object.keys(SYNTAX_CHECK_LANGUAGE_MAP)) {
      expect(hasSyntaxCheck(token)).toBe(true);
      expect(hasSyntaxCheck(token.toUpperCase())).toBe(true);
    }
    for (const unsupported of ['rb', 'swift', 'kt', 'php', 'scala', 'c', 'unknown']) {
      expect(hasSyntaxCheck(unsupported)).toBe(false);
    }
  });

  it('all four call sites (plus analyze page) use the shared export instead of stale Python/Go lists', () => {
    const analyzeZip = readRepoFile('app/api/analyze-zip/route.ts');
    const analyze = readRepoFile('app/api/analyze/route.ts');
    const groq = readRepoFile('lib/ai/groq.ts');
    const home = readRepoFile('app/page.tsx');
    const analyzePage = readRepoFile('app/analyze/page.tsx');

    // All call sites must import and use the shared export
    expect(analyzeZip).toContain('hasSyntaxCheck');
    expect(analyze).toContain('hasSyntaxCheck');
    expect(groq).toContain('hasSyntaxCheck');
    expect(groq).toContain('SUPPORTED_SYNTAX_DISPLAY_NAMES');
    expect(home).toContain('SUPPORTED_SYNTAX_DISPLAY_NAMES');
    expect(analyzePage).toContain('hasSyntaxCheck');

    // None may retain the stale Python/Go-only list or label
    const staleList = /['"]py['"]\s*,\s*['"]python['"]\s*,\s*['"]go['"]\s*,\s*['"]golang['"]/;
    expect(analyzeZip).not.toMatch(staleList);
    expect(analyze).not.toMatch(staleList);
    expect(groq).not.toMatch(staleList);
    expect(groq).not.toContain('Python/Go');
    expect(home).not.toContain('Python/Go');
    expect(analyzePage).not.toContain('WASM_SUPPORTED');
  });
});
