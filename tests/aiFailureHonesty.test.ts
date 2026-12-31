import { describe, it, expect, vi, beforeEach } from 'vitest';
import AdmZip from 'adm-zip';
import { NextRequest } from 'next/server';
import { aggregateResults } from '@/lib/analyzer/aggregate';
import type { ProjectResult } from '@/lib/analyzer/types';

const { explainProjectMock } = vi.hoisted(() => ({
  explainProjectMock: vi.fn(),
}));

vi.mock('@/lib/ai/groq', () => {
  return {
    GroqProvider: class MockGroqProvider {
      explainProject = explainProjectMock;
    },
  };
});

vi.mock('@/lib/telemetry/logEvent', () => ({
  logAnalyticsEvent: vi.fn().mockResolvedValue(undefined),
}));

import { POST } from '@/app/api/analyze-zip/route';

function makeAcyclicZipRequest(): NextRequest {
  const zip = new AdmZip();
  zip.addFile('src/entry.ts', Buffer.from('export const entry = 1;\n'));
  zip.addFile(
    'src/unusedHelper.ts',
    Buffer.from(`
export function helper(a: number, b: number, c: number) {
  if (a > 0) {
    if (b > 0) {
      if (c > 0) {
        return a + b + c;
      }
    }
  }
  return 0;
}
`)
  );

  const formData = new FormData();
  const blob = new Blob([new Uint8Array(zip.toBuffer())], { type: 'application/zip' });
  formData.append('file', blob, 'acyclic.zip');

  return new NextRequest('http://localhost:3000/api/analyze-zip', {
    method: 'POST',
    body: formData,
  });
}

describe('AI failure honesty & deterministic topFixes preservation (G14, G17, G20)', () => {
  beforeEach(() => {
    explainProjectMock.mockReset();
  });

  it('returns aiStatus "failed", empty explanation, no fabricated cycle fix, and preserves deterministic topFixes when Groq throws', async () => {
    explainProjectMock.mockRejectedValue(new Error('Groq API unavailable'));

    const res = await POST(makeAcyclicZipRequest());
    expect(res.status).toBe(200);

    const payload = (await res.json()) as ProjectResult;

    // Confirm fixture genuinely has zero circular dependencies
    expect(payload.architectureInsights?.cycles).toEqual([]);

    // Compute deterministic baseline from the exact same analyzed files and issues
    const deterministic = aggregateResults(payload.fileResults, '', payload.allIssues);

    // Explicit failure status, empty explanation, no invented content
    expect(payload.aiStatus).toBe('failed');
    expect(payload.aiExplanation).toBe('');
    expect(JSON.stringify(payload)).not.toContain('Break Circular Dependencies');
    expect(JSON.stringify(payload)).not.toContain('Untangle cyclical dependency references');
    expect(JSON.stringify(payload)).not.toContain('opportunity to improve overall complexity and circular dependencies');

    // Deterministic topFixes survive untouched (R3)
    expect(deterministic.topFixes?.length ?? 0).toBeGreaterThan(0);
    expect(payload.topFixes).toEqual(deterministic.topFixes);
  });

  it('returns aiStatus "ok" and applies AI topFixes when explainProject succeeds', async () => {
    const aiTopFixes = [
      {
        rank: 1,
        title: 'Simplify helper branching',
        impact: 'Medium' as const,
        description: 'Flatten nested conditionals in src/unusedHelper.ts with early returns.',
      },
    ];

    explainProjectMock.mockResolvedValue({
      status: 'ok',
      aiExplanation: 'The project has no circular dependencies and only minor nesting in src/unusedHelper.ts.',
      clusters: [],
      topFixes: aiTopFixes,
    });

    const res = await POST(makeAcyclicZipRequest());
    expect(res.status).toBe(200);

    const payload = (await res.json()) as ProjectResult;

    expect(payload.aiStatus).toBe('ok');
    expect(payload.aiExplanation).toBe(
      'The project has no circular dependencies and only minor nesting in src/unusedHelper.ts.'
    );
    expect(payload.topFixes).toEqual(aiTopFixes);
  });
});
