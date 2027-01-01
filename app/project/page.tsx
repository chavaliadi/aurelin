'use client';

import { useEffect, useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useUser } from '@clerk/nextjs';
import { useQuery, useConvexAuth } from 'convex/react';
import { api } from '@/convex/_generated/api';
import {
    Activity,
    ArrowLeft,
    BarChart2,
    Check,
    CheckCircle2,
    ChevronDown,
    ChevronUp,
    Code2,
    FileQuestion,
    Folder,
    Info,
    Lightbulb,
    Microscope,
    Minus,
    Network,
    RefreshCw,
    Scale,
    Share2,
    ShieldAlert,
    Target,
    TrendingUp,
    X,
    Zap,
} from 'lucide-react';
import type { ProjectResult, FileResult } from '@/lib/analyzer/types';
import ScoreGauge from '@/components/analyzer/ScoreGauge';
import AIInsight from '@/components/analyzer/AIInsight';
import ThemeToggle from '@/components/ThemeToggle';
import BrandMark from '@/components/BrandMark';
import Mermaid from '@/components/analyzer/Mermaid';
import SkippedFilesNotice from '@/components/analyzer/SkippedFilesNotice';
import { formatFileDisplay, gradeBadgeStyle, scoreBarColor, getScoreGrade } from '@/components/analyzer/reportUtils';
import { getUnsupportedLanguageNotice } from '@/lib/analyzer/honesty';

export default function ProjectPage() {
    const [project, setProject] = useState<ProjectResult | null>(null);
    const [showShareModal, setShowShareModal] = useState(false);
    const [shareVisibility, setShareVisibility] = useState<'summary' | 'full'>('full');
    const [saving, setSaving] = useState(false);
    const [shareLink, setShareLink] = useState<string | null>(null);
    const [shareError, setShareError] = useState<string | null>(null);
    const [saveError, setSaveError] = useState<string | null>(null);
    const [copied, setCopied] = useState(false);
    const router = useRouter();
    const { user } = useUser();

    const projectName = useMemo(() => {
        if (typeof window === 'undefined') return 'My Project';
        return sessionStorage.getItem('cv_project_name') ?? 'My Project';
    }, []);

    const { isAuthenticated } = useConvexAuth();

    const historyScans = useQuery(
        api.scans.getLastTwoScansForProject,
        isAuthenticated ? { projectName } : 'skip'
    );

    const previousScan = useMemo(() => {
        if (!project || !historyScans || historyScans.length === 0) return null;
        return historyScans.find(s => s.scanId !== project.scanId) ?? null;
    }, [historyScans, project]);

    function timeAgo(ts: number) {
        const diff = Date.now() - ts;
        const mins = Math.floor(diff / 60000);
        if (mins < 60) return `${mins}m ago`;
        const hrs = Math.floor(mins / 60);
        if (hrs < 24) return `${hrs}h ago`;
        return `${Math.floor(hrs / 24)}d ago`;
    }

    // Clear generated link and errors when visibility changes — Summary and Full need different links
    useEffect(() => {
        setShareLink(null);
        setShareError(null);
    }, [shareVisibility]);

    useEffect(() => {
        const raw = sessionStorage.getItem('cv_project');
        if (!raw) { router.replace('/'); return; }
        try { setProject(JSON.parse(raw) as ProjectResult); }
        catch { router.replace('/'); }
    }, [router]);

    // ── Auto-save for signed-in users ──────────────────────────────────────────
    useEffect(() => {
        if (!project || !user) return;
        const alreadySaved = sessionStorage.getItem('cv_saved');
        if (alreadySaved) return;

        const projectName = sessionStorage.getItem('cv_project_name') ?? 'My Project';
        const languageMode = sessionStorage.getItem('cv_language_mode') ?? 'mixed';

        fetch('/api/save-scan', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                projectName,
                languageMode,
                projectScore: project.projectScore,
                grade: project.projectGrade,
                categoryScores: project.categoryScores,
                totalFiles: project.totalFiles,
                totalLines: project.totalLines,
                totalFunctions: project.totalFunctions,
                topImprovements: JSON.stringify(project.topImprovements),
                aiExplanation: project.aiExplanation ?? '',
                visibility: 'summary',
                architectureInsights: project.architectureInsights ? JSON.stringify(project.architectureInsights) : undefined,
                rootCauseClusters: project.rootCauseClusters ? JSON.stringify(project.rootCauseClusters) : undefined,
                topFixes: project.topFixes ? JSON.stringify(project.topFixes) : undefined,
                detectedPatterns: project.detectedPatterns ? JSON.stringify(project.detectedPatterns) : undefined,
                allIssues: project.allIssues ? JSON.stringify(project.allIssues) : undefined,
                skippedFiles: project.skippedFiles && project.skippedFiles.length > 0 ? JSON.stringify(project.skippedFiles) : undefined,
            }),
        })
            .then(async (res) => {
                if (res.ok) {
                    sessionStorage.setItem('cv_saved', 'true');
                    setSaveError(null);
                } else {
                    const err = await res.json().catch(() => ({})) as { error?: string };
                    console.warn('[auto-save] save-scan error:', res.status, err);
                    if (err.error) {
                        setSaveError(err.error);
                    }
                }
            })
            .catch((e) => console.warn('[auto-save] network error:', e));
    }, [project, user]);

    if (!project) {
        return (
            <div className="analyze-loading">
                <div className="loading-ring" />
                <span>Loading project report…</span>
            </div>
        );
    }

    const fileResults = project.fileResults;
    const avg = (arr: number[]) => arr.length === 0 ? 0 : Math.round(arr.reduce((a, b) => a + b, 0) / arr.length * 10) / 10;

    const complexityPenalty = Math.round(avg(fileResults.map((f: FileResult) => {
        const sub = Math.max(0, Math.min(100, Math.round(100 - (f.metrics.avgCyclomaticComplexity - 1) * 8)));
        return Math.round((100 - sub) * 0.30);
    })));
    const lengthPenalty = Math.round(avg(fileResults.map((f: FileResult) => {
        const sub = Math.max(0, Math.min(100, Math.round(100 - Math.max(0, f.metrics.avgFunctionLength - 20) * 1.2)));
        return Math.round((100 - sub) * 0.25);
    })));
    const nestingPenalty = Math.round(avg(fileResults.map((f: FileResult) => {
        const sub = Math.max(0, Math.min(100, Math.round(100 - Math.max(0, f.metrics.maxNestingDepth - 2) * 15)));
        return Math.round((100 - sub) * 0.20);
    })));
    const duplicationPenalty = Math.round(avg(fileResults.map((f: FileResult) => {
        const sub = Math.max(0, Math.min(100, Math.round(100 - f.metrics.duplicationPercentage * 2)));
        return Math.round((100 - sub) * 0.15);
    })));
    const unusedPenalty = Math.round(avg(fileResults.map((f: FileResult) => {
        const sub = Math.max(0, Math.min(100, Math.round(100 - f.metrics.unusedImportCount * 10)));
        return Math.round((100 - sub) * 0.10);
    })));

    const whatIfs = [
        { name: 'Complexity', penalty: complexityPenalty, action: 'Simplify logic complexity' },
        { name: 'Nesting', penalty: nestingPenalty, action: 'Flatten nested logical paths' },
        { name: 'Duplication', penalty: duplicationPenalty, action: 'Consolidate duplicate logic' },
        { name: 'Unused Imports', penalty: unusedPenalty, action: 'Clean up unused imports' },
        { name: 'Function Length', penalty: lengthPenalty, action: 'Shorten longer functions' },
    ].filter(w => w.penalty > 0);

    const getGrade = getScoreGrade;

    const catItems = [
        { label: 'Readability', value: project.categoryScores.readability, hint: 'Nesting depth + function length' },
        { label: 'Maintainability', value: project.categoryScores.maintainability, hint: 'Complexity + duplication' },
        { label: 'Cleanliness', value: project.categoryScores.cleanliness, hint: 'Unused imports + file hygiene' },
        { label: 'Structure', value: project.categoryScores.structure, hint: 'Function balance + file size' },
    ];

    const barColor = scoreBarColor;

    function scoreIcon(score: number) {
        if (score >= 80) return <ChevronUp size={14} strokeWidth={1.5} color="var(--success)" />;
        if (score >= 60) return <Minus size={14} strokeWidth={1.5} color="var(--warn)" />;
        return <ChevronDown size={14} strokeWidth={1.5} color="var(--danger)" />;
    }

    const correctnessFailedCount = project.correctnessSummary.filesFailedSyntax;
    const correctnessUnknownCount = project.correctnessSummary.filesUnchecked;
    const correctnessSkippedCount = project.correctnessSummary.filesSkipped ?? project.skippedFiles?.length ?? 0;
    const confidenceBand = project.correctnessSummary.confidenceBand;

    const confidencePillText =
        confidenceBand === 'high' ? 'High confidence' :
            confidenceBand === 'medium' ? 'Medium confidence' :
                confidenceBand === 'low' ? 'Low confidence' :
                    'Unknown confidence';

    async function handleShare() {
        const p = project;
        if (!p) return;
        setSaving(true);
        setShareLink(null);
        setShareError(null);
        try {
            const payload = {
                projectName: sessionStorage.getItem('cv_project_name') ?? 'My Project',
                projectScore: p.projectScore,
                grade: p.projectGrade,
                categoryScores: p.categoryScores,
                totalFiles: p.totalFiles,
                totalLines: p.totalLines,
                totalFunctions: p.totalFunctions,
                topImprovements: JSON.stringify(p.topImprovements),
                aiExplanation: p.aiExplanation,
                visibility: shareVisibility,
                fileResults: shareVisibility === 'full' ? p.fileResults : undefined,
                languageMode: 'mixed',
                architectureInsights: p.architectureInsights ? JSON.stringify(p.architectureInsights) : undefined,
                rootCauseClusters: p.rootCauseClusters ? JSON.stringify(p.rootCauseClusters) : undefined,
                topFixes: p.topFixes ? JSON.stringify(p.topFixes) : undefined,
                detectedPatterns: p.detectedPatterns ? JSON.stringify(p.detectedPatterns) : undefined,
                allIssues: p.allIssues ? JSON.stringify(p.allIssues) : undefined,
                skippedFiles: p.skippedFiles && p.skippedFiles.length > 0 ? JSON.stringify(p.skippedFiles) : undefined,
            };

            const res = await fetch('/api/save-scan', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });

            const data = await res.json().catch(() => ({})) as { scanId?: string; error?: string };
            if (!res.ok) {
                setShareError(data.error ?? 'Failed to save scan.');
                return;
            }
            if (data.scanId) {
                const url = `${window.location.origin}/scan/${data.scanId}`;
                setShareLink(url);
            }
        } catch {
            console.error('Failed to save scan');
            setShareError('Failed to save scan.');
        } finally {
            setSaving(false);
        }
    }

    function copyLink() {
        if (!shareLink) return;
        navigator.clipboard.writeText(shareLink);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    }

    const securitySmells = (project.allIssues || []).filter(i => i.issue.category === 'security');
    const frameworkSmells = (project.allIssues || []).filter(i => i.issue.category === 'framework');
    const deltaScore = previousScan ? project.projectScore - previousScan.projectScore : null;
    const deltaFiles = previousScan ? project.totalFiles - previousScan.totalFiles : null;
    const deltaLines = previousScan ? project.totalLines - previousScan.totalLines : null;

    return (
        <main className="analyze-main">
            {/* ── Navbar ── */}
            <nav className="cv-nav">
                <div className="cv-nav-logo" onClick={() => router.push('/')}>
                    <BrandMark />
                    Aurelin
                </div>
                <div className="cv-nav-actions">
                    {user && (
                        <button className="nav-back-btn" onClick={() => router.push('/dashboard')}>
                            <BarChart2 size={14} strokeWidth={1.5} /> Dashboard
                        </button>
                    )}
                    <button className="nav-back-btn" onClick={() => router.push('/')}>
                        <ArrowLeft size={14} strokeWidth={1.5} /> New Analysis
                    </button>
                    <ThemeToggle />
                </div>
            </nav>

            <div className="report-container">
                {/* ── Header ── */}
                <div className="analyze-header">
                    <div className="analyze-header-left">
                        <h1 className="analyze-title">Project Report</h1>
                        <span className="mode-badge mode-quick">Mixed Deep + Quick Modes</span>
                    </div>
                    <div className="analyze-issue-summary">
                        <span className="pill pill-clean">{project.totalFiles} files</span>
                        <span className="pill pill-clean">{project.totalLines.toLocaleString()} lines</span>
                        {project.topImprovements.length > 0 && (
                            <span className="pill pill-medium">
                                {project.topImprovements.length} {project.topImprovements.length === 1 ? 'area' : 'areas'} to improve
                            </span>
                        )}
                        {user ? (
                            <button
                                className="share-trigger-btn"
                                onClick={() => {
                                    setShareError(null);
                                    setShowShareModal(true);
                                }}
                            >
                                <Share2 size={14} strokeWidth={1.5} /> Share Report
                            </button>
                        ) : (
                            <button className="share-trigger-btn" onClick={() => router.push('/sign-in')} title="Sign in to share">
                                <Share2 size={14} strokeWidth={1.5} /> Sign in to share
                            </button>
                        )}
                    </div>
                </div>

                {saveError && (
                    <div className="unsupported-callout">
                        <Info size={16} strokeWidth={1.5} className="unsupported-callout-icon" />
                        <p className="unsupported-callout-text">{saveError}</p>
                    </div>
                )}

                {saveError && (
                    <div className="unsupported-callout">
                        <Info size={16} strokeWidth={1.5} className="unsupported-callout-icon" />
                        <p className="unsupported-callout-text">{saveError}</p>
                    </div>
                )}

                <SkippedFilesNotice
                    skippedFiles={project.skippedFiles}
                    analyzedCount={project.totalFiles}
                />

                {/* ── Correctness Gate + Evolution Delta (above score) ── */}
                <div className={`correctness-row ${previousScan ? 'has-delta' : ''}`}>
                    <div className={`glass-card correctness-card ${correctnessFailedCount > 0 ? 'correctness-fail' : ((correctnessUnknownCount > 0 || correctnessSkippedCount > 0) ? 'correctness-unknown' : 'correctness-pass')}`}>
                        <h2 className="card-title">Correctness Gate</h2>
                        <div className="correctness-status-line">
                            <span className="correctness-pill">
                                {correctnessFailedCount > 0 ? 'Fail' : ((correctnessUnknownCount > 0 || correctnessSkippedCount > 0) ? 'Partially checked' : 'Pass')}
                            </span>
                            <span className="correctness-subtext">
                                ZIP file-level correctness status
                            </span>
                        </div>
                        <p className="correctness-warning">
                            {correctnessFailedCount > 0
                                ? `${correctnessFailedCount} file${correctnessFailedCount > 1 ? 's' : ''} failed syntax checks.`
                                : 'No syntax failures found in checked files.'}
                        </p>
                        <p className="correctness-subtext">
                            Coverage: {project.correctnessSummary.filesChecked} checked, {project.correctnessSummary.filesUnchecked} unchecked{correctnessSkippedCount > 0 ? `, ${correctnessSkippedCount} skipped` : ''}.
                        </p>
                        <p className="correctness-subtext">
                            Confidence: {confidencePillText}.
                        </p>
                    </div>

                    {previousScan && (
                        <div className={`glass-card correctness-card delta-card ${deltaScore !== null && deltaScore >= 0 ? 'delta-positive' : 'delta-negative'}`}>
                            <h2 className="card-title">
                                <Activity size={16} strokeWidth={1.5} /> Scan Evolution Delta
                            </h2>
                            <div className="correctness-status-line">
                                <span className={`correctness-pill delta-pill ${deltaScore !== null && deltaScore >= 0 ? 'positive' : 'negative'}`}>
                                    {deltaScore !== null && deltaScore >= 0 ? `+${deltaScore}` : deltaScore} pts
                                </span>
                                <span className="correctness-subtext">
                                    vs scan {timeAgo(previousScan.createdAt)}
                                </span>
                            </div>
                            <div className="delta-rows">
                                <div className="delta-row">
                                    <span className="delta-label">Files changed:</span>
                                    <strong className={`delta-value ${deltaFiles !== null && deltaFiles >= 0 ? 'positive' : 'negative'}`}>
                                        {deltaFiles !== null && deltaFiles >= 0 ? `+${deltaFiles}` : deltaFiles}
                                    </strong>
                                </div>
                                <div className="delta-row">
                                    <span className="delta-label">Lines of code:</span>
                                    <strong className={`delta-value ${deltaLines !== null && deltaLines >= 0 ? 'positive' : 'negative'}`}>
                                        {deltaLines !== null && deltaLines >= 0 ? `+${deltaLines}` : deltaLines}
                                    </strong>
                                </div>
                            </div>
                        </div>
                    )}
                </div>

                {/* ── Security & Framework Smells Card (above score) ── */}
                {((securitySmells && securitySmells.length > 0) || (frameworkSmells && frameworkSmells.length > 0)) && (
                    <div className="glass-card security-section">
                        <h2 className="card-title">
                            <ShieldAlert size={16} strokeWidth={1.5} color="var(--danger)" /> Security &amp; Framework Violations
                        </h2>
                        <p className="section-subtitle">Deterministic static rules flagged these critical code smells in the uploaded ZIP.</p>

                        <div className="smells-list">
                            {securitySmells.map((item, idx) => (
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

                            {frameworkSmells.map((item, idx) => (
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

                {/* ── Score + AI + Prioritized Refactoring Plan ── */}
                <div className="project-top-row">
                    <div className="glass-card score-card">
                        <h2 className="card-title">Project Health</h2>
                        <ScoreGauge score={project.projectScore} grade={project.projectGrade} />
                        <p className="project-summary-text">{project.summary}</p>
                        <div className="score-meta">
                            <div className="score-meta-item">
                                <span className="meta-label">Files</span>
                                <span className="meta-value">{project.totalFiles}</span>
                            </div>
                            <div className="score-meta-item">
                                <span className="meta-label">Functions</span>
                                <span className="meta-value">{project.totalFunctions}</span>
                            </div>
                            <div className="score-meta-item">
                                <span className="meta-label">Lines</span>
                                <span className="meta-value">{project.totalLines.toLocaleString()}</span>
                            </div>
                        </div>

                        {/* Explainable Scoring */}
                        <div className="explainable-scoring-card">
                            <h3 className="breakdown-title">Average Deductions per File</h3>
                            <div className="score-breakdown-list">
                                {complexityPenalty > 0 && (
                                    <div className="score-breakdown-item">
                                        <span className="breakdown-label" title="Complexity Penalty">Complexity Penalty</span>
                                        <span className="breakdown-value penalty">-{complexityPenalty} pts</span>
                                    </div>
                                )}
                                {lengthPenalty > 0 && (
                                    <div className="score-breakdown-item">
                                        <span className="breakdown-label" title="Function Length Penalty">Function Length Penalty</span>
                                        <span className="breakdown-value penalty">-{lengthPenalty} pts</span>
                                    </div>
                                )}
                                {nestingPenalty > 0 && (
                                    <div className="score-breakdown-item">
                                        <span className="breakdown-label" title="Nesting Penalty">Nesting Penalty</span>
                                        <span className="breakdown-value penalty">-{nestingPenalty} pts</span>
                                    </div>
                                )}
                                {duplicationPenalty > 0 && (
                                    <div className="score-breakdown-item">
                                        <span className="breakdown-label" title="Duplication Penalty">Duplication Penalty</span>
                                        <span className="breakdown-value penalty">-{duplicationPenalty} pts</span>
                                    </div>
                                )}
                                {unusedPenalty > 0 && (
                                    <div className="score-breakdown-item">
                                        <span className="breakdown-label" title="Unused Imports Penalty">Unused Imports Penalty</span>
                                        <span className="breakdown-value penalty">-{unusedPenalty} pts</span>
                                    </div>
                                )}
                                {complexityPenalty === 0 && lengthPenalty === 0 && nestingPenalty === 0 && duplicationPenalty === 0 && unusedPenalty === 0 && (
                                    <div className="score-breakdown-item">
                                        <span className="breakdown-label" title="Deductions">Deductions</span>
                                        <span className="breakdown-value boost">None</span>
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* What-If Playbook */}
                        {whatIfs.length > 0 && (
                            <div className="what-if-playbook">
                                <h3 className="what-if-title">
                                    <Zap size={16} strokeWidth={1.5} /> What-If Playbook
                                </h3>
                                <ul className="what-if-list">
                                    {whatIfs.map((w, idx) => {
                                        const currentPct = Math.max(0, Math.min(100, project.projectScore));
                                        const proj = Math.min(project.projectScore + w.penalty, 100);
                                        const gainPct = Math.max(0, proj - currentPct);
                                        return (
                                            <li key={idx} className="what-if-item">
                                                <span className="what-if-action">{w.action}</span>
                                                <div className="what-if-track" aria-hidden="true">
                                                    <div className="what-if-current" style={{ width: `${currentPct}%` }} />
                                                    <div className="what-if-gain" style={{ width: `${gainPct}%` }} />
                                                </div>
                                                <span className="what-if-projected">
                                                    Projected: <strong>{proj} (+{w.penalty} pts)</strong>
                                                </span>
                                            </li>
                                        );
                                    })}
                                </ul>
                            </div>
                        )}
                    </div>

                    <div className="project-right-col">
                        <div className="glass-card ai-card">
                            <h2 className="card-title">AI Insight</h2>
                            <AIInsight explanation={project.aiExplanation} status={project.aiStatus} />
                        </div>

                        {/* ── Ranked Top Fixes ── */}
                        {project.topFixes && project.topFixes.length > 0 && (
                            <div className="glass-card top-fixes-section">
                                <h2 className="card-title">
                                    <Target size={16} strokeWidth={1.5} /> Prioritized Refactoring Plan
                                </h2>
                                <p className="section-subtitle">Ranked issues and recommended steps generated dynamically by structural models.</p>
                                <div className="top-fixes-list">
                                    {project.topFixes.map((fix) => (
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

                {/* ── Category Scores ── */}
                <div className="glass-card category-section">
                    <h2 className="card-title">
                        <TrendingUp size={16} strokeWidth={1.5} /> Category Breakdown
                    </h2>
                    <div className="category-bars">
                        {catItems.map(cat => (
                            <div key={cat.label} className="cat-bar-item">
                                <div className="cat-bar-header">
                                    <span className="cat-bar-label">{cat.label}</span>
                                    <span className="cat-bar-score" style={{ color: barColor(cat.value) }}>
                                        {getGrade(cat.value)} ({cat.value})
                                    </span>
                                </div>
                                <div className="cat-bar-track">
                                    <div className="cat-bar-fill" style={{ width: `${cat.value}%`, background: barColor(cat.value) }} />
                                </div>
                                <span className="cat-bar-hint">{cat.hint}</span>
                            </div>
                        ))}
                    </div>
                </div>

                {/* ── Top Improvements ── */}
                {project.topImprovements.length > 0 && (
                    <div className="glass-card improvements-section">
                        <h2 className="card-title">
                            Here are the areas that would give you the biggest improvement
                        </h2>
                        <div className="improvements-list">
                            {project.topImprovements.map((imp, i: number) => (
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
                {project.detectedPatterns && project.detectedPatterns.length > 0 && (
                    <div className="glass-card patterns-section">
                        <h2 className="card-title">
                            <Code2 size={16} strokeWidth={1.5} color="var(--accent)" /> Detected Architectural Patterns
                        </h2>
                        <p className="section-subtitle">Aurelin resolved project layout and imports to detect architectural patterns with confidence scores.</p>

                        <div className="patterns-grid">
                            {project.detectedPatterns.map((pattern, idx: number) => {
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

                {/* ── Architecture Insights (Stage 2) ── */}
                {project.architectureInsights && (
                    <div className="architecture-grid">
                        <div className="glass-card mermaid-card">
                            <h2 className="card-title">
                                <Network size={16} strokeWidth={1.5} /> Module Dependency Graph
                            </h2>
                            <p className="section-subtitle">Visualizing import couplings. Highlighted cycles and god modules are included.</p>
                            <Mermaid
                                chart={project.architectureInsights.mermaidGraph}
                                filePaths={fileResults.map((f) => f.filename)}
                                cycles={project.architectureInsights.cycles}
                                godFiles={project.architectureInsights.godFiles}
                            />
                        </div>

                        <div className="glass-card insights-card">
                            <h2 className="card-title">
                                <Microscope size={16} strokeWidth={1.5} /> Structural Findings
                            </h2>
                            {(() => {
                                const unsupportedNotice = getUnsupportedLanguageNotice(project.architectureInsights.unsupportedLanguages);
                                const hasUnsupported = unsupportedNotice !== null;
                                return (
                                    <>
                                        {unsupportedNotice && (
                                            <div className="unsupported-callout">
                                                <Info size={16} strokeWidth={1.5} className="unsupported-callout-icon" />
                                                <p className="unsupported-callout-text">{unsupportedNotice}</p>
                                            </div>
                                        )}

                                        {project.architectureInsights.cycles && project.architectureInsights.cycles.length > 0 ? (
                                            <div className="insight-block danger">
                                                <h3 className="insight-block-title">
                                                    <RefreshCw size={16} strokeWidth={1.5} /> Circular Dependencies ({project.architectureInsights.cycles.length})
                                                </h3>
                                                <p className="insight-block-desc">Cyclical imports make code brittle and hard to test. Consider breaking these loops:</p>
                                                <ul className="cycles-list">
                                                    {project.architectureInsights.cycles.map((cycle: string[], idx: number) => (
                                                        <li key={idx} className="cycle-item">
                                                            {cycle.map((c: string) => c.split('/').pop()).join(' → ')}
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

                                        {project.architectureInsights.godFiles && project.architectureInsights.godFiles.length > 0 && (
                                            <div className="insight-block warning">
                                                <h3 className="insight-block-title">
                                                    <Scale size={16} strokeWidth={1.5} /> God Files ({project.architectureInsights.godFiles.length})
                                                </h3>
                                                <p className="insight-block-desc">Modules with very high complexity and coupling that act as central hubs:</p>
                                                <ul className="god-files-list">
                                                    {project.architectureInsights.godFiles.map((file: string, idx: number) => (
                                                        <li key={idx} className="god-file-item">
                                                            <strong>{file.split('/').pop()}</strong> <span className="text-muted">({file})</span>
                                                        </li>
                                                    ))}
                                                </ul>
                                            </div>
                                        )}

                                        {project.architectureInsights.deadCode && project.architectureInsights.deadCode.length > 0 && (
                                            <div className="insight-block info">
                                                <h3 className="insight-block-title">
                                                    <FileQuestion size={16} strokeWidth={1.5} /> Unreferenced Files ({project.architectureInsights.deadCode.length})
                                                </h3>
                                                <p className="insight-block-desc">
                                                    {hasUnsupported
                                                        ? 'Files not imported by any analyzed JavaScript/TypeScript module (excluding entry points):'
                                                        : 'Files not imported by any other project module (excluding app entry points):'}
                                                </p>
                                                <ul className="dead-code-list">
                                                    {project.architectureInsights.deadCode.map((file: string, idx: number) => (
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

                {project.rootCauseClusters && project.rootCauseClusters.length > 0 && (
                    <div className="glass-card clusters-section">
                        <h2 className="card-title">
                            <Folder size={16} strokeWidth={1.5} /> Directory Issue Clusters
                        </h2>
                        <p className="section-subtitle">Groups of related issues identified within specific subdirectories.</p>
                        <div className="clusters-grid">
                            {project.rootCauseClusters.map((cluster, idx: number) => (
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
                                            <strong>Refined categories:</strong> {cluster.categories.map((c: string) => c.replace(/_/g, ' ')).join(', ')}
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {/* ── File Breakdown ── */}
                <div className="glass-card file-table-section">
                    <h2 className="card-title">File Breakdown</h2>
                    <div className="file-table-wrap">
                        <table className="file-table">
                            <thead>
                                <tr>
                                    <th>File</th><th>Score</th><th>Grade</th><th>Mode</th><th>Top Insight</th>
                                </tr>
                            </thead>
                            <tbody>
                                {project.fileResults.map((file: FileResult, i: number) => {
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
                                                    {scoreIcon(file.score)}
                                                    <span style={{ color: barColor(file.score) }}>{file.score}</span>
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
                                            <td className="file-top-issue" title={file.topIssue ?? undefined}>
                                                <span className="file-top-issue-text">{file.topIssue ?? '—'}</span>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </div>

                {/* ── CTA ── */}
                <div className="analyze-cta">
                    <button className="analyze-btn" onClick={() => router.push('/')}>
                        <RefreshCw size={16} strokeWidth={1.5} /> Analyze Another Project
                    </button>
                </div>

                <footer className="cv-footer">Aurelin · AI-powered code health analysis</footer>
            </div>

            {/* ── Share Modal ── */}
            {showShareModal && (
                <div className="modal-overlay" onClick={() => setShowShareModal(false)}>
                    <div className="modal-card" onClick={e => e.stopPropagation()}>
                        <div className="modal-header">
                            <span className="modal-title"><Share2 size={16} strokeWidth={1.5} /> Share Report</span>
                            <button className="modal-close" onClick={() => setShowShareModal(false)}>
                                <X size={16} strokeWidth={1.5} />
                            </button>
                        </div>

                        <p className="modal-desc">Choose what viewers can see in the shared link.</p>

                        <div className="modal-visibility-toggle">
                            <button
                                className={`vis-btn ${shareVisibility === 'summary' ? 'active' : ''}`}
                                onClick={() => setShareVisibility('summary')}
                            >
                                <strong>Summary</strong>
                                <span>Score, categories, top improvements</span>
                            </button>
                            <button
                                className={`vis-btn ${shareVisibility === 'full' ? 'active' : ''}`}
                                onClick={() => setShareVisibility('full')}
                            >
                                <strong>Full Report</strong>
                                <span>Includes file-by-file breakdown</span>
                            </button>
                        </div>

                        {shareError && <p className="analyzer-error">{shareError}</p>}

                        {shareLink ? (
                            <div className="modal-link-box">
                                <span className="modal-link-text">{shareLink}</span>
                                <button className="modal-copy-btn" onClick={copyLink}>
                                    {copied ? <><Check size={14} strokeWidth={1.5} /> Copied!</> : <><Share2 size={14} strokeWidth={1.5} /> Copy</>}
                                </button>
                            </div>
                        ) : (
                            <button
                                className="analyze-btn"
                                style={{ width: '100%', marginTop: 8 }}
                                onClick={handleShare}
                                disabled={saving}
                            >
                                {saving ? 'Generating link…' : 'Generate Share Link'}
                            </button>
                        )}

                        {!user && (
                            <p className="modal-signin-hint">
                                <Lightbulb size={14} strokeWidth={1.5} /> <Link href="/sign-in">Sign in</Link> to save this scan to your dashboard and track progress over time.
                            </p>
                        )}
                    </div>
                </div>
            )}
        </main>
    );
}
