'use client';

import { Info } from 'lucide-react';
import { formatByteSize, MAX_FILE_LIMIT_LABEL } from '@/lib/analyzer/limits';
import type { SkippedFile } from '@/lib/analyzer/types';

interface SkippedFilesNoticeProps {
    skippedFiles?: SkippedFile[];
    analyzedCount: number;
}

function buildSummaryText(skippedFiles: SkippedFile[], analyzedCount: number): string {
    const totalSkipped = skippedFiles.length;
    const tooLargeCount = skippedFiles.filter((f) => f.reason === 'too_large').length;
    const errorCount = skippedFiles.filter((f) => f.reason === 'analysis_error').length;
    const fileWord = totalSkipped === 1 ? 'file' : 'files';
    const verb = totalSkipped === 1 ? 'was' : 'were';
    const analyzedWord = analyzedCount === 1 ? 'file' : 'files';

    if (tooLargeCount === totalSkipped) {
        const subject = totalSkipped === 1 ? 'it exceeds' : 'they exceed';
        return `${totalSkipped} ${fileWord} ${verb} not analysed because ${subject} the ${MAX_FILE_LIMIT_LABEL} per-file limit. Scores and findings below cover the remaining ${analyzedCount} ${analyzedWord}.`;
    }

    if (errorCount === totalSkipped) {
        return `${totalSkipped} ${fileWord} ${verb} not analysed due to an analysis error. Scores and findings below cover the remaining ${analyzedCount} ${analyzedWord}.`;
    }

    const parts: string[] = [];
    if (tooLargeCount > 0) {
        parts.push(`${tooLargeCount} exceeded the ${MAX_FILE_LIMIT_LABEL} per-file limit`);
    }
    if (errorCount > 0) {
        parts.push(`${errorCount} failed during analysis`);
    }

    return `${totalSkipped} ${fileWord} ${verb} not analysed (${parts.join('; ')}). Scores and findings below cover the remaining ${analyzedCount} ${analyzedWord}.`;
}

function formatReasonLabel(reason: SkippedFile['reason']): string {
    return reason === 'too_large'
        ? `exceeds ${MAX_FILE_LIMIT_LABEL} limit`
        : 'analysis error';
}

export default function SkippedFilesNotice({ skippedFiles, analyzedCount }: SkippedFilesNoticeProps) {
    if (!skippedFiles || skippedFiles.length === 0) {
        return null;
    }

    return (
        <div className="unsupported-callout">
            <Info size={16} strokeWidth={1.5} className="unsupported-callout-icon" />
            <div>
                <p className="unsupported-callout-text">
                    {buildSummaryText(skippedFiles, analyzedCount)}
                </p>
                <ul className="unsupported-callout-text" style={{ marginTop: 6, paddingLeft: 18 }}>
                    {skippedFiles.map((file, idx) => (
                        <li key={`${file.path}-${idx}`}>
                            <code>{file.path}</code> — {formatByteSize(file.sizeBytes)} ({formatReasonLabel(file.reason)})
                        </li>
                    ))}
                </ul>
            </div>
        </div>
    );
}
