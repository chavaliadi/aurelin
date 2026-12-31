'use client';

import { use } from 'react';
import { useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { useRouter } from 'next/navigation';
import {
    ArrowLeft,
    ArrowRight,
    Check,
    CheckCircle2,
    Code2,
    FileQuestion,
    Folder,
    Info,
    Lightbulb,
    Microscope,
    Network,
    RefreshCw,
    Scale,
    ShieldAlert,
    Target,
    TrendingUp,
    Zap,
} from 'lucide-react';
import ScoreGauge from '@/components/analyzer/ScoreGauge';
import ThemeToggle from '@/components/ThemeToggle';
import BrandMark from '@/components/BrandMark';
import Mermaid from '@/components/analyzer/Mermaid';
import {
    formatFileDisplay,
    getScoreGrade,
    gradeBadgeStyle,
    scoreBarColor,
} from '@/components/analyzer/reportUtils';
import { getUnsupportedLanguageNotice } from '@/lib/analyzer/honesty';
import type { Grade, FileResult, Issue, RecognizedPattern } from '@/lib/analyzer/types';

type ScanData = {
    scanId: string;
    projectName: string;
    projectScore: number;
    grade: string;
    categoryScores: { readability: number; maintainability: number; cleanliness: number; structure: number };
    totalFiles: number;
    totalLines: number;
    totalFunctions: number;
    topImprovements: string;
    aiSummary: string;
    languageMode: string;
    visibility: 'summary' | 'full';
    createdAt: number;
    fileResults?: string;
    architectureInsights?: string;
    rootCauseClusters?: string;
    topFixes?: string;
    detectedPatterns?: string;
    allIssues?: string;
};

export default function ScanSharePage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = use(params);
    const router = useRouter();

    const scan = useQuery(api.scans.getScanById, { scanId: id }) as ScanData | null | undefined;

    if (scan === undefined) {
        return (
            <div className="analyze-loading">
                <div className="loading-ring" />
                <span>Loading shared report…</span>
            </div>
        );
    }

    if (scan === null) {
        return (
            <main className="analyze-main">
                <nav className="cv-nav">
                    <div className="cv-nav-logo" onClick={() => router.push('/')}>
                        <BrandMark />
                        Aurelin
                    </div>
                    <div className="cv-nav-actions">
                        <ThemeToggle />
                    </div>
                </nav>
                <div className="report-status-wrap">
                    <div className="glass-card report-status-card">
                        <div className="report-status-icon">
                            <FileQuestion size={24} strokeWidth={1.5} />
                        </div>
                        <p className="report-status-text">
                            This scan report was not found or may have been removed.
                        </p>
                        <button className="nav-back-btn" onClick={() => router.push('/')}>
                            <ArrowLeft size={14} strokeWidth={1.5} /> Back to Aurelin
                        </button>
                    </div>
                </div>
            </main>
        );
    }

    const topImprovements = JSON.parse(scan.topImprovements ?? '[]');
    const fileResults: FileResult[] = scan.fileResults ? JSON.parse(scan.fileResults) : [];
    const architectureInsights = scan.architectureInsights ? JSON.parse(scan.architectureInsights) : null;
    const rootCauseClusters = scan.rootCauseClusters ? JSON.parse(scan.rootCauseClusters) : [];
    const topFixes = scan.topFixes ? JSON.parse(scan.topFixes) : [];
    const detectedPatterns: RecognizedPattern[] = scan.detectedPatterns ? JSON.parse(scan.detectedPatterns) : [];
    const allIssues: { filePath: string; issue: Issue }[] = scan.allIssues ? JSON.parse(scan.allIssues) : [];

    const securitySmells = allIssues.filter((i) => i.issue.category === 'security');
    const frameworkSmells = allIssues.filter((i) => i.issue.category === 'framework');

    const scanDate = new Date(scan.createdAt).toLocaleDateString('en-US', {
        year: 'numeric', month: 'short', day: 'numeric',
    });

    const catGrades = Object.entries(scan.categoryScores).map(([key, val]) => {
        let label = '';
        if (key === 'readability') label = 'Readability';
        else if (key === 'maintainability') label = 'Maintainability';
        else if (key === 'cleanliness') label = 'Cleanliness';
        else if (key === 'structure') label = 'Structure';
        return { name: label, score: val, grade: getScoreGrade(val) };
    });

    const strengthsMap: Record<string, string> = {
        Readability: 'Excellent nesting structure and concise functions make this codebase highly readable and easy to scan.',
        Maintainability: 'Clean complexity metrics and code block uniqueness reduce overall maintenance overhead.',
        Cleanliness: 'Clean import organization with no dead references or unused modules cluttering the workspace.',
        Structure: 'Optimized module balance and file size constraints keep the package directory architecture simple.',
    };

    const topStrengths = [...catGrades]
        .sort((a, b) => b.score - a.score)
        .slice(0, 3)
        .map(c => ({
            name: c.name,
            desc: strengthsMap[c.name] || 'Excellent metrics across key areas.',
        }));

    return (
        <main className="analyze-main">
            {/* Navbar */}
            <nav className="cv-nav">
                <div className="cv-nav-logo" onClick={() => router.push('/')}>
                    <BrandMark />
                    Aurelin
                </div>
                <div className="cv-nav-actions">
                    <span className="cv-nav-badge">Shared Report</span>
                    <ThemeToggle />
                    <button className="nav-back-btn" onClick={() => router.push('/')}>
                        Try Aurelin Free <ArrowRight size={14} strokeWidth={1.5} />
                    </button>
                </div>
            </nav>

            <div className="report-container">
                {/* Header */}
                <div className="analyze-header">
                    <div>
                        <h1 className="analyze-title">{scan.projectName}</h1>
                        <p className="scan-subtitle">
                            Scanned {scanDate} · {scan.totalFiles} files · {scan.totalLines.toLocaleString()} lines
                        </p>
                    </div>
                    <div className="analyze-issue-summary">
                        <span className={`pill pill-${scan.grade === 'Excellent' || scan.grade === 'Good' ? 'clean' : 'medium'}`}>
                            {scan.grade}
                        </span>
                        <span className="pill pill-clean">{scan.languageMode} mode</span>
                    </div>
                </div>

                {/* ── Security & Framework Smells Card (above score) ── */}
                {((securitySmells && securitySmells.length > 0) || (frameworkSmells && frameworkSmells.length > 0)) && (
                    <div className="glass-card security-section">
                        <h2 className="card-title">
                            <ShieldAlert size={16} strokeWidth={1.5} color="var(--danger)" /> Security &amp; Framework Violations
                        </h2>
                        <p className="section-subtitle">Deterministic static rules flagged these critical code smells in the shared ZIP.</p>

                        <div className="smells-list">
                            {securitySmells.map((item, idx: number) => (
                                <div key={`sec-${idx}`} className="smell-card security">
                                    <div className="smell-body">
                                        <div className="smell-header">
                                            <strong className="smell-title">
                                                Security Smell: {item.issue.type.replace('security_', '').toUpperCase()}
                                            </strong>
                                            <span className="smell-location">
                                                Line {item.issue.line} in <code className="smell-path">{item.filePath}</code>
                                            </span>
                                        </div>
                                        <p className="smell-message">{item.issue.message}</p>
                                    </div>
                                </div>
                            ))}

                            {frameworkSmells.map((item, idx: number) => (
                                <div key={`fw-${idx}`} className="smell-card framework">
                                    <div className="smell-body">
                                        <div className="smell-header">
                                            <strong className="smell-title">
                                                Framework Anti-pattern: {item.issue.type.replace('framework_', '').toUpperCase()}
                                            </strong>
                                            <span className="smell-location">
                                                Line {item.issue.line} in <code className="smell-path">{item.filePath}</code>
                                            </span>
                                        </div>
                                        <p className="smell-message">{item.issue.message}</p>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {/* Score + Categories + Prioritized Refactoring Plan */}
                <div className="project-top-row">
                    <div className="glass-card score-card">
                        <h2 className="card-title">Health Score</h2>
                        <ScoreGauge score={scan.projectScore} grade={scan.grade as Grade} />
                        {scan.aiSummary && scan.aiSummary.trim().length > 0 ? (
                            <p className="project-summary-text">{scan.aiSummary}</p>
                        ) : (
                            <div className="unsupported-callout">
                                <Info size={16} strokeWidth={1.5} className="unsupported-callout-icon" />
                                <p className="unsupported-callout-text">
                                    AI explanation unavailable for this scan. Every score, finding and fix below is computed deterministically and is unaffected.
                                </p>
                            </div>
                        )}
                        <div className="score-meta">
                            <div className="score-meta-item">
                                <span className="meta-label">Files</span>
                                <span className="meta-value">{scan.totalFiles}</span>
                            </div>
                            <div className="score-meta-item">
                                <span className="meta-label">Functions</span>
                                <span className="meta-value">{scan.totalFunctions}</span>
                            </div>
                            <div className="score-meta-item">
                                <span className="meta-label">Lines</span>
                                <span className="meta-value">{scan.totalLines.toLocaleString()}</span>
                            </div>
                        </div>
                    </div>

                    <div className="project-right-col">
                        {/* Category bars */}
                        <div className="glass-card">
                            <h2 className="card-title">
                                <TrendingUp size={16} strokeWidth={1.5} /> Category Breakdown
                            </h2>
                            <div className="category-bars">
                                {Object.entries(scan.categoryScores).map(([key, val]) => (
                                    <div key={key} className="cat-bar-item">
                                        <div className="cat-bar-header">
                                            <span className="cat-bar-label" style={{ textTransform: 'capitalize' }}>{key}</span>
                                            <span className="cat-bar-score" style={{ color: scoreBarColor(val) }}>
                                                {getScoreGrade(val)} ({val})
                                            </span>
                                        </div>
                                        <div className="cat-bar-track">
                                            <div className="cat-bar-fill" style={{ width: `${val}%`, background: scoreBarColor(val) }} />
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* Prioritized Refactoring Plan (only if visibility === 'full') */}
                        {scan.visibility === 'full' && topFixes && topFixes.length > 0 && (
                            <div className="glass-card top-fixes-section">
                                <h2 className="card-title">
                                    <Target size={16} strokeWidth={1.5} /> Prioritized Refactoring Plan
                                </h2>
                                <p className="section-subtitle">Ranked issues and recommended steps generated dynamically by structural models.</p>
                                <div className="top-fixes-list">
                                    {topFixes.map((fix: { rank: number; title: string; impact: string; description: string }) => (
                                        <div key={fix.rank} className={`top-fix-item impact-${fix.impact.toLowerCase()}`}>
                                            <div className="top-fix-rank">#{fix.rank}</div>
                                            <div className="top-fix-body">
                                                <div className="top-fix-header">
                                                    <h3 className="top-fix-title">{fix.title}</h3>
                                                    <span className={`impact-badge ${fix.impact.toLowerCase()}`}>
                                                        {fix.impact} Impact
                                                    </span>
                                                </div>
                                                <p className="top-fix-desc">{fix.description}</p>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                </div>

                {/* Top Strengths */}
                {topStrengths.length > 0 && (
                    <div className="glass-card improvements-section strengths-section">
                        <h2 className="card-title strengths-title">Top Project Strengths</h2>
                        <div className="improvements-list">
                            {topStrengths.map((str, i) => (
                                <div key={i} className="improvement-item">
                                    <div className="improvement-rank strength-rank">
                                        <Check size={14} strokeWidth={1.5} />
                                    </div>
                                    <div className="improvement-body">
                                        <div className="improvement-area">{str.name}</div>
                                        <p className="improvement-desc">{str.desc}</p>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {/* Top Improvements */}
                {topImprovements.length > 0 && (
                    <div className="glass-card improvements-section">
                        <h2 className="card-title">Areas That Would Give the Biggest Improvement</h2>
                        <div className="improvements-list">
                            {topImprovements.map((imp: { area: string; description: string; affectedFiles: number; potentialGain: number }, i: number) => (
                                <div key={i} className="improvement-item">
                                    <div className="improvement-rank">#{i + 1}</div>
                                    <div className="improvement-body">
                                        <div className="improvement-area">{imp.area}</div>
                                        <p className="improvement-desc">{imp.description}</p>
                                        <div className="improvement-meta">
                                            <span className="improvement-files">{imp.affectedFiles} file{imp.affectedFiles > 1 ? 's' : ''} affected</span>
                                            <span className="improvement-gain">~+{imp.potentialGain} pts potential</span>
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {/* ── Architectural Pattern Recognition ── */}
                {detectedPatterns && detectedPatterns.length > 0 && (
                    <div className="glass-card patterns-section">
                        <h2 className="card-title">
                            <Code2 size={16} strokeWidth={1.5} color="var(--accent)" /> Detected Architectural Patterns
                        </h2>
                        <p className="section-subtitle">Aurelin resolved project layout and imports to detect architectural patterns with confidence scores.</p>

                        <div className="patterns-grid">
                            {detectedPatterns.map((pattern, idx: number) => {
                                const tier = pattern.confidence >= 80 ? 'high' : pattern.confidence >= 60 ? 'medium' : 'low';
                                return (
                                    <div key={idx} className="pattern-card">
                                        <div className="pattern-card-header">
                                            <strong className="pattern-card-name">{pattern.name}</strong>
                                            <span className={`pattern-confidence ${tier}`}>
                                                {pattern.confidence}% Match
                                            </span>
                                        </div>
                                        <p className="pattern-card-desc">{pattern.description}</p>
                                        <div className="pattern-evidence">
                                            <div className="pattern-evidence-label">Evidence:</div>
                                            <ul className="pattern-evidence-list">
                                                {pattern.evidence.map((ev: string, i: number) => (
                                                    <li key={i}>{ev}</li>
                                                ))}
                                            </ul>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}

                {/* Architecture Insights (only if visibility === 'full') */}
                {scan.visibility === 'full' && architectureInsights && (
                    <div className="architecture-grid">
                        <div className="glass-card mermaid-card">
                            <h2 className="card-title">
                                <Network size={16} strokeWidth={1.5} /> Module Dependency Graph
                            </h2>
                            <p className="section-subtitle">Visualizing import couplings. Highlighted cycles and god modules are included.</p>
                            <Mermaid
                                chart={architectureInsights.mermaidGraph}
                                filePaths={fileResults.map((f) => f.filename)}
                                cycles={architectureInsights.cycles}
                                godFiles={architectureInsights.godFiles}
                            />
                        </div>

                        <div className="glass-card insights-card">
                            <h2 className="card-title">
                                <Microscope size={16} strokeWidth={1.5} /> Structural Findings
                            </h2>
                            {(() => {
                                const unsupportedNotice = getUnsupportedLanguageNotice(architectureInsights.unsupportedLanguages);
                                const hasUnsupported = unsupportedNotice !== null;
                                return (
                                    <>
                                        {unsupportedNotice && (
                                            <div className="unsupported-callout">
                                                <Info size={16} strokeWidth={1.5} className="unsupported-callout-icon" />
                                                <p className="unsupported-callout-text">{unsupportedNotice}</p>
                                            </div>
                                        )}

                                        {architectureInsights.cycles && architectureInsights.cycles.length > 0 ? (
                                            <div className="insight-block danger">
                                                <h3 className="insight-block-title">
                                                    <RefreshCw size={16} strokeWidth={1.5} /> Circular Dependencies ({architectureInsights.cycles.length})
                                                </h3>
                                                <p className="insight-block-desc">Cyclical imports make code brittle and hard to test. Consider breaking these loops:</p>
                                                <ul className="cycles-list">
                                                    {architectureInsights.cycles.map((cycle: string[], idx: number) => (
                                                        <li key={idx} className="cycle-item">
                                                            {cycle.map((c) => c.split('/').pop()).join(' → ')}
                                                        </li>
                                                    ))}
                                                </ul>
                                            </div>
                                        ) : (
                                            <div className="insight-block success">
                                                <h3 className="insight-block-title">
                                                    <CheckCircle2 size={16} strokeWidth={1.5} />{' '}
                                                    {hasUnsupported
                                                        ? 'No Circular Dependencies (Analyzed Files)'
                                                        : 'No Circular Dependencies'}
                                                </h3>
                                                <p className="insight-block-desc">
                                                    {hasUnsupported
                                                        ? 'No circular dependencies found among analyzed JavaScript/TypeScript files.'
                                                        : 'All module imports flow in a clean, acyclic direction.'}
                                                </p>
                                            </div>
                                        )}

                                        {architectureInsights.godFiles && architectureInsights.godFiles.length > 0 && (
                                            <div className="insight-block warning">
                                                <h3 className="insight-block-title">
                                                    <Scale size={16} strokeWidth={1.5} /> God Files ({architectureInsights.godFiles.length})
                                                </h3>
                                                <p className="insight-block-desc">Modules with very high complexity and coupling that act as central hubs:</p>
                                                <ul className="god-files-list">
                                                    {architectureInsights.godFiles.map((file: string, idx: number) => (
                                                        <li key={idx} className="god-file-item">
                                                            <strong>{file.split('/').pop()}</strong> <span className="text-muted">({file})</span>
                                                        </li>
                                                    ))}
                                                </ul>
                                            </div>
                                        )}

                                        {architectureInsights.deadCode && architectureInsights.deadCode.length > 0 && (
                                            <div className="insight-block info">
                                                <h3 className="insight-block-title">
                                                    <FileQuestion size={16} strokeWidth={1.5} /> Unreferenced Files ({architectureInsights.deadCode.length})
                                                </h3>
                                                <p className="insight-block-desc">
                                                    {hasUnsupported
                                                        ? 'Files not imported by any analyzed JavaScript/TypeScript module (excluding entry points):'
                                                        : 'Files not imported by any other project module (excluding app entry points):'}
                                                </p>
                                                <ul className="dead-code-list">
                                                    {architectureInsights.deadCode.map((file: string, idx: number) => (
                                                        <li key={idx} className="dead-code-item">
                                                            <strong>{file.split('/').pop()}</strong> <span className="text-muted">({file})</span>
                                                        </li>
                                                    ))}
                                                </ul>
                                            </div>
                                        )}
                                    </>
                                );
                            })()}
                        </div>
                    </div>
                )}

                {/* Root Cause Clusters (only if visibility === 'full') */}
                {scan.visibility === 'full' && rootCauseClusters && rootCauseClusters.length > 0 && (
                    <div className="glass-card clusters-section">
                        <h2 className="card-title">
                            <Folder size={16} strokeWidth={1.5} /> Directory Issue Clusters
                        </h2>
                        <p className="section-subtitle">Groups of related issues identified within specific subdirectories.</p>
                        <div className="clusters-grid">
                            {rootCauseClusters.map((cluster: { folder: string; issueCount: number; architecturalTip: string; affectedFiles: string[]; categories: string[] }, idx: number) => (
                                <div key={idx} className="cluster-card-item">
                                    <div className="cluster-header">
                                        <h3 className="cluster-folder">{cluster.folder}</h3>
                                        <span className="cluster-badge">{cluster.issueCount} issue{cluster.issueCount > 1 ? 's' : ''}</span>
                                    </div>
                                    <div className="cluster-details">
                                        <p className="cluster-tip">
                                            <Lightbulb size={16} strokeWidth={1.5} className="cluster-tip-icon" />
                                            <span>{cluster.architecturalTip || 'Simplify code structure inside this directory.'}</span>
                                        </p>
                                        <div className="cluster-meta-info">
                                            <strong>Affected files:</strong> {cluster.affectedFiles.join(', ')}
                                        </div>
                                        <div className="cluster-meta-info">
                                            <strong>Refined categories:</strong> {cluster.categories.map(c => c.replace(/_/g, ' ')).join(', ')}
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {/* File Breakdown (only if visibility === 'full') */}
                {scan.visibility === 'full' && fileResults.length > 0 && (
                    <div className="glass-card file-table-section">
                        <h2 className="card-title">File Breakdown</h2>
                        <div className="file-table-wrap">
                            <table className="file-table">
                                <thead>
                                    <tr>
                                        <th>File</th>
                                        <th>Score</th>
                                        <th>Grade</th>
                                        <th>Mode</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {fileResults.map((file, i) => {
                                        const { base, parent } = formatFileDisplay(file.filename);
                                        return (
                                            <tr key={i} className={(file.correctnessStatus === 'fail' || file.score < 60) ? 'row-warn' : ''}>
                                                <td className="file-name" title={file.filename}>
                                                    <div className="file-name-cell">
                                                        <span className="file-basename">{base}</span>
                                                        {parent && <span className="file-parent-path">{parent}</span>}
                                                    </div>
                                                </td>
                                                <td className="file-score">
                                                    <span className="file-score-inner">
                                                        <span style={{ color: scoreBarColor(file.score) }}>{file.score}</span>
                                                    </span>
                                                </td>
                                                <td>
                                                    <span className="file-grade-badge" style={gradeBadgeStyle(file.grade)}>
                                                        {file.grade}
                                                    </span>
                                                </td>
                                                <td>
                                                    <span className={`mode-chip ${file.mode}`}>
                                                        {file.mode === 'deep'
                                                            ? <><Code2 size={14} strokeWidth={1.5} /> Deep</>
                                                            : <><Zap size={14} strokeWidth={1.5} /> Quick</>}
                                                    </span>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}

                {/* CTA */}
                <div className="analyze-cta scan-cta">
                    <p className="scan-cta-prompt">
                        Want to scan your own project?
                    </p>
                    <button className="analyze-btn" onClick={() => router.push('/')}>
                        Try Aurelin Free — No Sign Up Required
                    </button>
                </div>

                <footer className="cv-footer">
                    Aurelin · AI-powered code health analysis
                </footer>
            </div>
        </main>
    );
}
