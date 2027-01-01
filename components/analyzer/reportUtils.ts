export function formatFileDisplay(filePath: string): { base: string; parent: string } {
    const parts = filePath.split('/').filter(Boolean);
    const base = parts.pop() ?? filePath;
    const parent = parts.slice(-2).join('/');
    return { base, parent };
}

export function scoreBarColor(value: number): string {
    if (value >= 80) return 'var(--success)';
    if (value >= 60) return 'var(--warn)';
    return 'var(--danger)';
}

export function getScoreGrade(score: number): string {
    if (score >= 90) return 'Excellent';
    if (score >= 70) return 'Good';
    if (score >= 50) return 'Fair';
    return 'Critical';
}

export interface VerifiedStrength {
    name: string;
    desc: string;
}

export interface StrengthInput {
    categoryScores: {
        readability: number;
        maintainability: number;
        cleanliness: number;
        structure: number;
    };
    fileResults?: {
        metrics: {
            avgCyclomaticComplexity: number;
            maxFunctionLength: number;
            maxNestingDepth: number;
            duplicationPercentage: number;
            unusedImportCount: number;
        };
    }[];
    architectureInsights?: {
        cycles?: string[][];
        deadCode?: string[];
        godFiles?: string[];
        unsupportedLanguages?: string[];
    } | null;
    rootCauseClusters?: unknown[];
    allIssues?: { issue: { type: string } }[];
}

export function getVerifiedStrengths(input: StrengthInput): VerifiedStrength[] {
    const {
        categoryScores,
        fileResults,
        architectureInsights,
        rootCauseClusters,
        allIssues,
    } = input;

    // Without underlying file/issue data, none of the strength sentences can be verified.
    if (!fileResults || fileResults.length === 0 || allIssues === undefined) {
        return [];
    }

    const issueTypes = new Set(allIssues.map((entry) => entry.issue.type));
    const strengths: VerifiedStrength[] = [];

    if (
        getScoreGrade(categoryScores.readability) === 'Excellent' &&
        !issueTypes.has('nesting') &&
        !issueTypes.has('length') &&
        fileResults.every((f) => f.metrics.maxNestingDepth < 4 && f.metrics.maxFunctionLength <= 50)
    ) {
        strengths.push({
            name: 'Readability',
            desc: 'Excellent nesting structure and concise functions make this codebase highly readable and easy to scan.',
        });
    }

    if (
        getScoreGrade(categoryScores.maintainability) === 'Excellent' &&
        !issueTypes.has('complexity') &&
        !issueTypes.has('duplication') &&
        fileResults.every((f) => f.metrics.avgCyclomaticComplexity < 10 && f.metrics.duplicationPercentage === 0)
    ) {
        strengths.push({
            name: 'Maintainability',
            desc: 'Clean complexity metrics and code block uniqueness reduce overall maintenance overhead.',
        });
    }

    const graphCoversAll =
        architectureInsights != null &&
        (architectureInsights.unsupportedLanguages?.length ?? 0) === 0;

    if (
        getScoreGrade(categoryScores.cleanliness) === 'Excellent' &&
        graphCoversAll &&
        (architectureInsights.deadCode?.length ?? 0) === 0 &&
        !issueTypes.has('unused_imports') &&
        fileResults.every((f) => f.metrics.unusedImportCount === 0)
    ) {
        strengths.push({
            name: 'Cleanliness',
            desc: 'Clean import organization with no dead references or unused modules cluttering the workspace.',
        });
    }

    if (
        getScoreGrade(categoryScores.structure) === 'Excellent' &&
        graphCoversAll &&
        (architectureInsights.cycles?.length ?? 0) === 0 &&
        (architectureInsights.godFiles?.length ?? 0) === 0 &&
        rootCauseClusters !== undefined &&
        rootCauseClusters.length === 0 &&
        !issueTypes.has('length') &&
        fileResults.every((f) => f.metrics.maxFunctionLength <= 50)
    ) {
        strengths.push({
            name: 'Structure',
            desc: 'Optimized module balance and file size constraints keep the package directory architecture simple.',
        });
    }

    return strengths;
}

export function gradeBadgeStyle(grade: string): {
    color: string;
    borderColor: string;
    background: string;
} {
    if (grade === 'Excellent') {
        return {
            color: 'var(--success)',
            borderColor: 'var(--success-border)',
            background: 'var(--success-soft)',
        };
    }
    if (grade === 'Good') {
        return {
            color: 'var(--accent)',
            borderColor: 'var(--accent-border)',
            background: 'var(--accent-soft)',
        };
    }
    if (grade === 'Fair') {
        return {
            color: 'var(--warn)',
            borderColor: 'var(--warn-border)',
            background: 'var(--warn-soft)',
        };
    }
    return {
        color: 'var(--danger)',
        borderColor: 'var(--danger-border)',
        background: 'var(--danger-soft)',
    };
}
