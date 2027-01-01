import { ConvexHttpClient } from "convex/browser";
import { api } from "@/convex/_generated/api";
import type { FileResult } from "@/lib/analyzer/types";

export function generateScanId(): string {
    return crypto.randomUUID();
}

function extractAiSummary(aiExplanation: string): string {
    // Extract first sentence from AI explanation for lightweight storage
    const firstSentence = aiExplanation.split(/[.!]/)[0]?.trim() ?? '';
    return firstSentence.slice(0, 200);
}

interface SaveScanParams {
    token: string;
    projectName: string;
    languageMode: string;
    projectScore: number;
    grade: string;
    categoryScores: {
        readability: number;
        maintainability: number;
        cleanliness: number;
        structure: number;
    };
    totalFiles: number;
    totalLines: number;
    totalFunctions: number;
    topImprovements: string;   // JSON string
    aiExplanation: string;
    visibility: 'summary' | 'full';
    fileResults?: FileResult[];
    architectureInsights?: string;
    rootCauseClusters?: string;
    topFixes?: string;
    detectedPatterns?: string;
    allIssues?: string;
    skippedFiles?: string;
}

export const CONVEX_DOCUMENT_LIMIT_BYTES = 1024 * 1024; // 1 MiB (docs.convex.dev/production/state/limits)
export const MAX_SCAN_PAYLOAD_BYTES = 950 * 1024;       // 950 KiB safe threshold leaving ~74 KiB headroom

export class ScanTooLargeError extends Error {
    readonly status = 413;
    readonly actualBytes: number;
    readonly limitBytes: number;

    constructor(actualBytes: number, limitBytes: number) {
        const actualKiB = Math.round(actualBytes / 1024);
        const actualMiB = (actualBytes / (1024 * 1024)).toFixed(2);
        const limitKiB = Math.round(limitBytes / 1024);
        super(
            `Scan report is too large to save (${actualKiB} KiB / ${actualMiB} MiB; safe limit is ${limitKiB} KiB, below Convex's 1 MiB document limit). Try scanning a smaller subdirectory or fewer files.`
        );
        this.name = 'ScanTooLargeError';
        this.actualBytes = actualBytes;
        this.limitBytes = limitBytes;
    }
}

export function measureScanPayloadBytes(payload: Record<string, unknown>): number {
    return Buffer.byteLength(JSON.stringify(payload), 'utf8');
}

export async function saveScanToConvex(params: SaveScanParams): Promise<string> {
    const scanId = generateScanId();
    const document = {
        scanId,
        projectName: params.projectName,
        languageMode: params.languageMode,
        projectScore: params.projectScore,
        grade: params.grade,
        categoryScores: params.categoryScores,
        totalFiles: params.totalFiles,
        totalLines: params.totalLines,
        totalFunctions: params.totalFunctions,
        topImprovements: params.topImprovements,
        aiSummary: extractAiSummary(params.aiExplanation),
        visibility: params.visibility,
        fileResults: params.fileResults
            ? JSON.stringify(params.fileResults)
            : undefined,
        architectureInsights: params.architectureInsights,
        rootCauseClusters: params.rootCauseClusters,
        topFixes: params.topFixes,
        detectedPatterns: params.detectedPatterns,
        allIssues: params.allIssues,
        skippedFiles: params.skippedFiles,
    };

    const actualBytes = measureScanPayloadBytes(document);
    if (actualBytes > MAX_SCAN_PAYLOAD_BYTES) {
        throw new ScanTooLargeError(actualBytes, MAX_SCAN_PAYLOAD_BYTES);
    }

    const convex = new ConvexHttpClient(process.env.NEXT_PUBLIC_CONVEX_URL!);
    convex.setAuth(params.token);

    await convex.mutation(api.scans.saveScan, document);

    return scanId;
}
