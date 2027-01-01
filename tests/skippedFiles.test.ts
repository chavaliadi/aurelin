import { describe, it, expect, vi, beforeEach } from 'vitest';
import AdmZip from 'adm-zip';
import { NextRequest } from 'next/server';
import { MAX_FILE_BYTES, MAX_FILE_LIMIT_LABEL } from '@/lib/analyzer/limits';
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

function makeZipRequest(files: Record<string, string | Buffer>, name = 'test.zip'): NextRequest {
  const zip = new AdmZip();
  for (const [filePath, content] of Object.entries(files)) {
    zip.addFile(filePath, typeof content === 'string' ? Buffer.from(content, 'utf8') : content);
  }
  const formData = new FormData();
  const blob = new Blob([new Uint8Array(zip.toBuffer())], { type: 'application/zip' });
  formData.append('file', blob, name);
  return new NextRequest('http://localhost:3000/api/analyze-zip', {
    method: 'POST',
    body: formData,
  });
}

describe('Skipped files honesty & byte-based limit (G15 / Phase 5A)', () => {
  beforeEach(() => {
    explainProjectMock.mockReset();
    explainProjectMock.mockResolvedValue({
      status: 'ok',
      aiExplanation: 'Partial analysis summary.',
      clusters: [],
      topFixes: [],
    });
  });

  it('records oversized files in skippedFiles, excludes them from fileResults, lowers confidence band, and passes skippedFiles to AI', async () => {
    const oversizedBytes = MAX_FILE_BYTES + 2048;
    const req = makeZipRequest({
      'src/smallA.ts': 'export const a = 1;\n',
      'src/smallB.ts': 'export const b = 2;\n',
      'src/huge.ts': `export const huge = "${'x'.repeat(oversizedBytes)}";\n`,
    });

    const res = await POST(req);
    expect(res.status).toBe(200);

    const payload = (await res.json()) as ProjectResult;

    // Skipped file is recorded with exact reason and byte size, and absent from fileResults
    expect(payload.skippedFiles).toHaveLength(1);
    expect(payload.skippedFiles![0].path).toBe('src/huge.ts');
    expect(payload.skippedFiles![0].reason).toBe('too_large');
    expect(payload.skippedFiles![0].sizeBytes).toBeGreaterThan(MAX_FILE_BYTES);
    expect(payload.fileResults.map((f) => f.filePath)).not.toContain('src/huge.ts');
    expect(payload.totalFiles).toBe(2);

    // 2 checked / 3 candidates = 66.7% -> medium (NOT high), filesSkipped === 1
    expect(payload.correctnessSummary.filesChecked).toBe(2);
    expect(payload.correctnessSummary.filesSkipped).toBe(1);
    expect(payload.correctnessSummary.confidenceBand).toBe('medium');
    expect(payload.correctnessSummary.confidenceBand).not.toBe('high');

    // AI explainProject receives the skippedFiles list as its 7th argument
    expect(explainProjectMock).toHaveBeenCalledTimes(1);
    const passedSkipped = explainProjectMock.mock.calls[0][6];
    expect(passedSkipped).toHaveLength(1);
    expect(passedSkipped[0].path).toBe('src/huge.ts');
    expect(passedSkipped[0].reason).toBe('too_large');
  });

  it('returns 422 mentioning the size limit when every candidate file exceeds the limit', async () => {
    const oversized = `export const data = "${'a'.repeat(MAX_FILE_BYTES + 100)}";\n`;
    const req = makeZipRequest({
      'src/one.ts': oversized,
      'src/two.ts': oversized,
    });

    const res = await POST(req);
    expect(res.status).toBe(422);

    const body = (await res.json()) as { error: string; skippedFiles: Array<{ path: string; reason: string }> };
    expect(body.error).toContain(MAX_FILE_LIMIT_LABEL);
    expect(body.error.toLowerCase()).toContain('size limit');
    expect(body.skippedFiles).toHaveLength(2);
    expect(body.skippedFiles.every((f) => f.reason === 'too_large')).toBe(true);
    expect(explainProjectMock).not.toHaveBeenCalled();
  });

  it('returns empty skippedFiles and leaves coverage unchanged when no files are skipped', async () => {
    const req = makeZipRequest({
      'src/a.ts': 'export const a = 1;\n',
      'src/b.ts': 'export const b = 2;\n',
    });

    const res = await POST(req);
    expect(res.status).toBe(200);

    const payload = (await res.json()) as ProjectResult;
    expect(payload.skippedFiles).toEqual([]);
    expect(payload.totalFiles).toBe(2);
    expect(payload.correctnessSummary.filesChecked).toBe(2);
    expect(payload.correctnessSummary.filesUnchecked).toBe(0);
    expect(payload.correctnessSummary.filesSkipped).toBeUndefined();
    expect(payload.correctnessSummary.confidenceBand).toBe('high');
  });

  it('enforces the limit in UTF-8 bytes rather than UTF-16 character length', async () => {
    // 30,000 emoji = 60,000 UTF-16 code units (< 100,000 chars) but 120,000 UTF-8 bytes (> MAX_FILE_BYTES)
    const multiByteBody = `export const s = "${'😀'.repeat(30_000)}";\n`;
    expect(multiByteBody.length).toBeLessThan(MAX_FILE_BYTES);
    expect(Buffer.byteLength(multiByteBody, 'utf8')).toBeGreaterThan(MAX_FILE_BYTES);

    const req = makeZipRequest({
      'src/ok.ts': 'export const ok = true;\n',
      'src/multibyte.ts': multiByteBody,
    });

    const res = await POST(req);
    expect(res.status).toBe(200);

    const payload = (await res.json()) as ProjectResult;
    expect(payload.skippedFiles).toHaveLength(1);
    expect(payload.skippedFiles![0].path).toBe('src/multibyte.ts');
    expect(payload.skippedFiles![0].reason).toBe('too_large');
    expect(payload.skippedFiles![0].sizeBytes).toBe(Buffer.byteLength(multiByteBody, 'utf8'));
    expect(payload.fileResults.map((f) => f.filePath)).toEqual(['src/ok.ts']);
  });
});
