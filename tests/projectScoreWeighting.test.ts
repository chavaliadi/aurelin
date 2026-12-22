import { describe, it, expect, vi, beforeEach } from 'vitest';
import AdmZip from 'adm-zip';
import { NextRequest } from 'next/server';
import { aggregateResults } from '@/lib/analyzer/aggregate';
import type { FileResult, MetricsSummary } from '@/lib/analyzer/types';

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

function makeFileResult(filePath: string, score: number): FileResult {
  const metrics: MetricsSummary = {
    avgCyclomaticComplexity: 1,
    maxCyclomaticComplexity: 1,
    avgFunctionLength: 10,
    maxFunctionLength: 10,
    maxNestingDepth: 1,
    duplicationPercentage: 0,
    unusedImportCount: 0,
    totalFunctions: 1,
    totalLines: 20,
  };

  return {
    filename: filePath.split('/').pop() ?? filePath,
    filePath,
    score,
    grade: score >= 90 ? 'Excellent' : score >= 70 ? 'Good' : score >= 50 ? 'Fair' : 'Critical',
    correctnessStatus: 'pass',
    syntaxErrorCount: 0,
    topIssue: null,
    issueCount: 0,
    metrics,
    mode: 'deep',
    imports: [],
  };
}

describe('project score passed to AI matches aggregateResults.projectScore (G19)', () => {
  beforeEach(() => {
    explainProjectMock.mockReset();
    explainProjectMock.mockResolvedValue({
      aiExplanation: 'ok',
      clusters: [],
      topFixes: [],
    });
  });

  it('aggregateResults weights the worst-scoring third 2x, differing from the unweighted mean', () => {
    const files: FileResult[] = [
      makeFileResult('a.ts', 40),
      makeFileResult('b.ts', 90),
      makeFileResult('c.ts', 90),
    ];

    const unweightedMean = Math.round(files.reduce((sum, f) => sum + f.score, 0) / files.length);
    const expectedWeighted = Math.round((40 * 2 + 90 * 1 + 90 * 1) / (2 + 1 + 1));

    const result = aggregateResults(files, '');

    expect(unweightedMean).toBe(73);
    expect(expectedWeighted).toBe(65);
    expect(result.projectScore).toBe(expectedWeighted);
    expect(result.projectScore).not.toBe(unweightedMean);
  });

  it('POST /api/analyze-zip passes weighted projectScore (not unweighted mean) to ai.explainProject', async () => {
    const zip = new AdmZip();

    // Two clean files (high score) and one deeply nested, complex, broken-syntax file (low score)
    zip.addFile('cleanA.ts', Buffer.from('export const a = 1;\n'));
    zip.addFile('cleanB.ts', Buffer.from('export const b = 2;\n'));
    zip.addFile(
      'messy.ts',
      Buffer.from(`
export function messy(a: any, b: any, c: any, d: any, e: any, f: any) {
  if (a) {
    if (b) {
      if (c) {
        if (d) {
          if (e) {
            if (f) {
              return a && b && c && d && e && f ? 1 : 2;
            }
          }
        }
      }
    }
  }
  const broken = ;
  return broken;
}
`)
    );

    const formData = new FormData();
    const zipBuffer = zip.toBuffer();
    const blob = new Blob([new Uint8Array(zipBuffer)], { type: 'application/zip' });
    formData.append('file', blob, 'test.zip');

    const req = new NextRequest('http://localhost:3000/api/analyze-zip', {
      method: 'POST',
      body: formData,
    });

    const res = await POST(req);
    expect(res.status).toBe(200);

    const payload = await res.json();
    const unweightedMean = Math.round(
      payload.fileResults.reduce((sum: number, f: FileResult) => sum + f.score, 0) /
        payload.fileResults.length
    );

    expect(explainProjectMock).toHaveBeenCalledTimes(1);
    const passedScore = explainProjectMock.mock.calls[0][1];

    // Confirm the fixture actually distinguishes weighted vs unweighted
    expect(payload.projectScore).not.toBe(unweightedMean);
    // Confirm the AI received aggregateResults' weighted projectScore
    expect(passedScore).toBe(payload.projectScore);
  });
});
