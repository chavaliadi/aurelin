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
