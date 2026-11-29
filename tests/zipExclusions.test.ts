import { describe, it, expect, vi } from 'vitest';
import AdmZip from 'adm-zip';
import { NextRequest } from 'next/server';

vi.mock('@/lib/ai/groq', () => ({
  GroqProvider: class {
    async explainProject() {
      return {
        aiExplanation: 'Mock explanation.',
        clusters: [],
        topFixes: [],
      };
    }
  },
}));

vi.mock('@/lib/telemetry/logEvent', () => ({
  logAnalyticsEvent: async () => {},
}));

import { POST } from '../app/api/analyze-zip/route';

describe('Phase 2D Part 2: Generated directory exclusion (G21)', () => {
  it('excludes paths with a _generated/ segment while keeping my_generated_report.ts', async () => {
    const zip = new AdmZip();
    zip.addFile(
      'convex/_generated/api.js',
      Buffer.from('export const api = {};\n', 'utf8')
    );
    zip.addFile(
      'convex/_generated/server.d.ts',
      Buffer.from('export type QueryCtx = {};\n', 'utf8')
    );
    zip.addFile(
      'src/my_generated_report.ts',
      Buffer.from('export const report = 42;\nconsole.log(report);\n', 'utf8')
    );

    const formData = new FormData();
    formData.append(
      'file',
      new Blob([new Uint8Array(zip.toBuffer())], { type: 'application/zip' }),
      'test.zip'
    );

    const req = new NextRequest('http://localhost/api/analyze-zip', {
      method: 'POST',
      body: formData,
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();

    const filePaths = (data.fileResults as Array<{ filePath: string }>).map((f) => f.filePath);
    expect(filePaths).toEqual(['src/my_generated_report.ts']);
    expect(data.totalFiles).toBe(1);
    expect(data.architectureInsights?.deadCode ?? []).not.toContain('convex/_generated/api.js');
  });
});
