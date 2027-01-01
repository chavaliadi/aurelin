import type { MetricsSummary, SkippedFile } from './types';

export function getUnsupportedLanguageNotice(unsupportedLanguages?: string[]): string | null {
    if (!unsupportedLanguages || unsupportedLanguages.length === 0) {
        return null;
    }
    return `Dependency analysis not available for: ${unsupportedLanguages.join(', ')}. Dead-code and circular-dependency checks below only cover JavaScript/TypeScript files.`;
}

export function buildExplainProjectPrompt(
    metrics: MetricsSummary,
    score: number,
    clusters: { folder: string; issueCount: number; categories: string[]; affectedFiles: string[] }[],
    cycles: string[][],
    godFiles: string[],
    unsupportedLanguages: string[] = [],
    skippedFiles: SkippedFile[] = []
): string {
    const unsupportedLine = unsupportedLanguages.length > 0
        ? `\nUNSUPPORTED LANGUAGES (dependency graph NOT analyzed for these — do NOT claim they have no cycles, no dead code, or unused files across the project): ${unsupportedLanguages.join(', ')}.`
        : '';

    let skippedLine = '';
    if (skippedFiles.length > 0) {
        const counts = new Map<string, number>();
        for (const s of skippedFiles) {
            counts.set(s.reason, (counts.get(s.reason) ?? 0) + 1);
        }
        const breakdown = Array.from(counts.entries())
            .map(([reason, count]) => `${count} ${reason}`)
            .join(', ');
        skippedLine = `\nSKIPPED FILES (NOT analyzed — coverage is PARTIAL; do NOT describe this analysis as complete or covering the entire project): ${skippedFiles.length} file(s) skipped (${breakdown}).`;
    }

    return `You are a Principal Software Architect reviewing a code repository.
Your task is to analyze the structural complexity and provide a cohesive, top-tier engineering strategy for refactoring.

CRITICAL GROUNDING INSTRUCTION:
You must strictly reference ONLY file names, directory names, counts, metrics, and structural findings present in the data provided below. Do not invent, extrapolate, or hallucinate any files, directories, issues, or metrics not explicitly listed.

PROJECT METRICS:
- Overall Score: ${score}/100
- Total Lines: ${metrics.totalLines}
- Total Functions: ${metrics.totalFunctions}
- Avg Cyclomatic Complexity: ${metrics.avgCyclomaticComplexity} (max: ${metrics.maxCyclomaticComplexity})
- Avg Function Length: ${metrics.avgFunctionLength}
- Max Nesting Depth: ${metrics.maxNestingDepth}
- Duplicate Logic: ${metrics.duplicationPercentage}%
- Unused Imports: ${metrics.unusedImportCount}

STRUCTURAL WARNINGS:
${cycles.length > 0 ? `CIRCULAR DEPENDENCY LOOPS:\n${cycles.map(c => `- Cycle: ${c.join(' -> ')}`).join('\n')}` : 'No circular dependency loops.'}
${godFiles.length > 0 ? `GOD FILES:\n${godFiles.map(g => `- God file: "${g}"`).join('\n')}` : 'No god files.'}${unsupportedLine}${skippedLine}

ROOT CAUSE CLUSTERS:
${clusters.length > 0 ? clusters.map(c => `- Folder: "${c.folder}" has ${c.issueCount} issues (${c.categories.join(', ')}) affecting ${c.affectedFiles.join(', ')}`).join('\n') : 'No distinct issue clusters.'}

Respond ONLY in valid JSON. Do NOT include markdown blocks. Do NOT wrap in \`\`\`json.
Your response MUST fit this exact JSON format:
{
  "aiExplanation": "<Provide a structured insight in supportive senior-engineer tone comprising: (1) 1-2 sentences on what the codebase does well, (2) 1-2 sentences on the single biggest structural risk, and (3) 1-2 sentences on what to fix first and why. Only reference files, metrics, and findings from the provided data; do not invent any.>",
  "clusters": [
    ${clusters.map(c => `{ "folder": "${c.folder}", "architecturalTip": "<A friendly, constructive 1-sentence tip on how to refactor this specific folder. E.g. \\"Consolidate common validation logic into a shared middleware.\\">" }`).join(',\n    ')}
  ],
  "topFixes": [
    {
      "rank": 1,
      "title": "<Rank 1 fix title, e.g. Break Circular Imports / Simplify UI Components>",
      "impact": "High",
      "description": "<1-2 sentences explaining what to do, which files are affected, and why it is the most critical fix right now.>"
    },
    {
      "rank": 2,
      "title": "<Rank 2 fix title>",
      "impact": "Medium",
      "description": "<1-2 sentences description>"
    },
    {
      "rank": 3,
      "title": "<Rank 3 fix title, if applicable>",
      "impact": "Low",
      "description": "<1-2 sentences description>"
    }
  ]
}`;
}
