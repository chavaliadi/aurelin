import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const { setAuthMock, mutationMock, authMock } = vi.hoisted(() => ({
  setAuthMock: vi.fn(),
  mutationMock: vi.fn(),
  authMock: vi.fn(),
}));

vi.mock('convex/browser', () => ({
  ConvexHttpClient: class MockConvexHttpClient {
    setAuth = setAuthMock;
    mutation = mutationMock;
  },
}));

vi.mock('@clerk/nextjs/server', () => ({
  auth: authMock,
}));

import {
  saveScanToConvex,
  measureScanPayloadBytes,
  ScanTooLargeError,
  CONVEX_DOCUMENT_LIMIT_BYTES,
  MAX_SCAN_PAYLOAD_BYTES,
} from '@/lib/db/saveScan';
import { POST } from '@/app/api/save-scan/route';

function makeBaseParams(overrides: Partial<Parameters<typeof saveScanToConvex>[0]> = {}) {
  return {
    token: 'test-token',
    projectName: 'Size Test',
    languageMode: 'mixed',
    projectScore: 75,
    grade: 'Good',
    categoryScores: {
      readability: 75,
      maintainability: 75,
      cleanliness: 75,
      structure: 75,
    },
    totalFiles: 120,
    totalLines: 10000,
    totalFunctions: 400,
    topImprovements: '[]',
    aiExplanation: 'Summary.',
    visibility: 'full' as const,
    ...overrides,
  };
}

describe('saveScan payload size guard (PR D)', () => {
  beforeEach(() => {
    setAuthMock.mockClear();
    mutationMock.mockReset();
    mutationMock.mockResolvedValue(undefined);
    authMock.mockReset();
    authMock.mockResolvedValue({
      userId: 'user_1',
      getToken: async () => 'test-token',
    });
  });

  it('uses a safe threshold strictly below Convex 1 MiB document limit', () => {
    expect(CONVEX_DOCUMENT_LIMIT_BYTES).toBe(1024 * 1024);
    expect(MAX_SCAN_PAYLOAD_BYTES).toBeLessThan(CONVEX_DOCUMENT_LIMIT_BYTES);
    expect(MAX_SCAN_PAYLOAD_BYTES).toBe(950 * 1024);
  });

  it('measures UTF-8 byte length rather than JS string length', () => {
    const ascii = { s: 'a'.repeat(100) };
    const emoji = { s: '😀'.repeat(100) }; // 200 UTF-16 code units, 400 UTF-8 bytes
    expect(measureScanPayloadBytes(emoji) - measureScanPayloadBytes(ascii)).toBe(300);
  });

  it('throws ScanTooLargeError naming actual size and limit before calling Convex when payload exceeds threshold', async () => {
    const oversizedIssues = 'x'.repeat(MAX_SCAN_PAYLOAD_BYTES + 10_000);

    let caught: unknown;
    try {
      await saveScanToConvex(makeBaseParams({ allIssues: oversizedIssues }));
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(ScanTooLargeError);
    const err = caught as ScanTooLargeError;
    expect(err.status).toBe(413);
    expect(err.actualBytes).toBeGreaterThan(MAX_SCAN_PAYLOAD_BYTES);
    expect(err.message).toContain(`${Math.round(err.actualBytes / 1024)} KiB`);
    expect(err.message).toContain(`${Math.round(MAX_SCAN_PAYLOAD_BYTES / 1024)} KiB`);
    expect(err.message).toContain('1 MiB');
    expect(mutationMock).not.toHaveBeenCalled();
  });

  it('saves normal-sized payloads unmodified without truncating fields', async () => {
    const allIssues = JSON.stringify([{ filePath: 'a.ts', issue: { message: 'minor' } }]);
    await saveScanToConvex(makeBaseParams({ allIssues }));

    expect(mutationMock).toHaveBeenCalledTimes(1);
    const savedDoc = mutationMock.mock.calls[0][1];
    expect(savedDoc.allIssues).toBe(allIssues);
  });

  it('POST /api/save-scan returns HTTP 413 with the specific error message for oversized scans', async () => {
    const oversizedIssues = 'y'.repeat(MAX_SCAN_PAYLOAD_BYTES + 5_000);
    const req = new NextRequest('http://localhost:3000/api/save-scan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        projectName: 'Big Repo',
        projectScore: 70,
        grade: 'Good',
        categoryScores: { readability: 70, maintainability: 70, cleanliness: 70, structure: 70 },
        totalFiles: 130,
        totalLines: 20000,
        totalFunctions: 500,
        topImprovements: '[]',
        aiExplanation: '',
        visibility: 'full',
        allIssues: oversizedIssues,
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(413);
    const data = (await res.json()) as { error: string };
    expect(data.error).toContain('too large to save');
    expect(data.error).toContain('KiB');
    expect(data.error).toContain('1 MiB');
    expect(mutationMock).not.toHaveBeenCalled();
  });
});
