import { NextRequest, NextResponse } from 'next/server';
import AdmZip from 'adm-zip';
import { parseCode } from '@/lib/analyzer/parser';
import { computeMetrics } from '@/lib/analyzer/metrics';
import { computeScore, sortIssues } from '@/lib/analyzer/scorer';
import { analyzeText } from '@/lib/analyzer/textAnalyzer';
import { applyCorrectnessCap, checkSyntaxByLanguage, hasSyntaxCheck } from '@/lib/analyzer/syntaxCheck';
import { pool } from '@/lib/analyzer/pool';
import { MAX_FILE_BYTES, MAX_FILE_LIMIT_LABEL } from '@/lib/analyzer/limits';
import { aggregateResults } from '@/lib/analyzer/aggregate';
import { GroqProvider } from '@/lib/ai/groq';
import type { AnalysisResult, Issue, FileResult, SkippedFile } from '@/lib/analyzer/types';
import { logAnalyticsEvent } from '@/lib/telemetry/logEvent';

const ai = new GroqProvider();

const DEEP_EXTENSIONS = new Set(['.js', '.ts', '.jsx', '.tsx']);
const QUICK_EXTENSIONS = new Set([
    '.py', '.java', '.go', '.cpp', '.cc', '.cxx', '.c', '.cs', '.rs', '.rb',
    '.swift', '.kt', '.php', '.scala', '.r', '.m',
]);
const EXCLUDED_PATHS = ['node_modules', '.next', 'dist', 'build', '.git', 'vendor', '__pycache__', '_generated'];
const ZIP_SOFT_LIMIT_BYTES = 20 * 1024 * 1024;
const ZIP_HARD_LIMIT_BYTES = 25 * 1024 * 1024; // App-level cap (hosting platform may enforce stricter limits)
const TRUSTED_BLOB_HOST_SUFFIX = 'blob.vercel-storage.com';

type ZipInput = {
    filename: string;
    size: number;
    buffer: Buffer;
};

function isTrustedBlobUrl(urlString: string): boolean {
    try {
        const parsed = new URL(urlString);
        return (
            parsed.protocol === 'https:' &&
            (parsed.hostname === TRUSTED_BLOB_HOST_SUFFIX || parsed.hostname.endsWith(`.${TRUSTED_BLOB_HOST_SUFFIX}`))
        );
    } catch {
        return false;
    }
}

async function parseZipInput(req: NextRequest): Promise<{ input: ZipInput | null; error: NextResponse | null }> {
    const contentType = req.headers.get('content-type') ?? '';

    if (contentType.includes('application/json')) {
        const body = await req.json() as { blobUrl?: string; fileName?: string; fileSize?: number };
        const blobUrl = body.blobUrl?.trim();
        const fileName = (body.fileName ?? 'project.zip').trim();

        if (!blobUrl) {
            return {
                input: null,
                error: NextResponse.json({ error: 'Missing blob URL for ZIP analysis.' }, { status: 400 })
            };
        }

        if (!isTrustedBlobUrl(blobUrl)) {
            return {
                input: null,
                error: NextResponse.json({ error: 'Invalid ZIP source URL.' }, { status: 400 })
            };
        }

        if (!fileName.toLowerCase().endsWith('.zip')) {
            return {
                input: null,
                error: NextResponse.json({ error: 'Please upload a .zip file.' }, { status: 400 })
            };
        }

        if (typeof body.fileSize === 'number' && body.fileSize > ZIP_HARD_LIMIT_BYTES) {
            return {
                input: null,
                error: NextResponse.json({ error: 'ZIP file is too large for deployed analysis. Keep it under 25MB or upload a smaller subset.' }, { status: 400 })
            };
        }

        const blobResponse = await fetch(blobUrl, { cache: 'no-store' });
        if (!blobResponse.ok) {
            return {
                input: null,
                error: NextResponse.json({ error: 'Could not download uploaded ZIP. Please try again.' }, { status: 422 })
            };
        }

        const downloadedBuffer = Buffer.from(await blobResponse.arrayBuffer());
        return {
            input: {
                filename: fileName,
                size: downloadedBuffer.length,
                buffer: downloadedBuffer,
            },
            error: null,
        };
    }

    const formData = await req.formData();
    const file = formData.get('file') as File | null;

    if (!file) {
        return {
            input: null,
            error: NextResponse.json({ error: 'No file uploaded.' }, { status: 400 })
        };
    }

    if (!file.name.toLowerCase().endsWith('.zip')) {
        return {
            input: null,
            error: NextResponse.json({ error: 'Please upload a .zip file.' }, { status: 400 })
        };
    }

    return {
        input: {
            filename: file.name,
            size: file.size,
            buffer: Buffer.from(await file.arrayBuffer()),
        },
        error: null,
    };
}

function shouldInclude(entryName: string): boolean {
    const lower = entryName.toLowerCase();
    const basename = entryName.split('/').pop() ?? '';
    // Filter macOS resource fork files and __MACOSX metadata directories
    if (basename.startsWith('._')) return false;
    if (lower.includes('/__macosx/') || lower.startsWith('__macosx/')) return false;
    if (EXCLUDED_PATHS.some(p =>
        lower.includes(`/${p}/`) || lower.includes(`\\${p}\\`) || lower.startsWith(`${p}/`)
    )) return false;
    const ext = '.' + lower.split('.').pop();
    return DEEP_EXTENSIONS.has(ext) || QUICK_EXTENSIONS.has(ext);
}

function getMode(filename: string): 'deep' | 'quick' {
    const ext = '.' + filename.toLowerCase().split('.').pop();
    return DEEP_EXTENSIONS.has(ext) ? 'deep' : 'quick';
}

function getLang(filename: string): 'js' | 'ts' {
    return filename.endsWith('.ts') || filename.endsWith('.tsx') ? 'ts' : 'js';
}

function getLanguageId(filename: string): string {
    const ext = filename.toLowerCase().split('.').pop() ?? '';
    // Do NOT add cross-language aliases here (removed: 'c' -> 'cpp', 'cs' -> 'java', 'rs' -> 'go', 'rb' -> 'py').
    // Languages without a dedicated module must fall through to the language-agnostic path in textAnalyzer.ts,
    // because running another language's rules produces findings that are simply wrong.
    const extMap: Record<string, string> = {
        'js': 'js',
        'ts': 'ts',
        'py': 'py',
        'java': 'java',
        'go': 'go',
        'cpp': 'cpp',
        'cc': 'cpp',
        'cxx': 'cpp',
    };
    return extMap[ext] || ext;
}

function getSyntaxLanguageId(filename: string): string {
    const ext = filename.toLowerCase().split('.').pop() ?? '';
    if (ext === 'py') return 'py';
    if (ext === 'go') return 'go';
    if (ext === 'java') return 'java';
    if (ext === 'cpp' || ext === 'cc' || ext === 'cxx') return 'cpp';
    if (ext === 'rs') return 'rust';
    if (ext === 'cs') return 'c#';
    return 'unknown';
}

async function analyzeFile(
    filename: string,
    code: string,
    mode: 'deep' | 'quick',
    filePath: string
): Promise<Omit<AnalysisResult, 'aiExplanation'>> {
    if (mode === 'deep') {
        try {
            const { ast, syntaxErrors } = parseCode(code, getLang(filename));
            const { summary, issues: rawIssues, imports } = computeMetrics(ast, code, filePath);
            const { score } = computeScore(summary, rawIssues, 'deep');
            const issues = sortIssues(rawIssues);
            const correctnessStatus: 'pass' | 'fail' = syntaxErrors.length > 0 ? 'fail' : 'pass';
            const corrected = applyCorrectnessCap(score, {
                status: correctnessStatus,
                syntaxErrors,
            });
            return {
                score: corrected.score,
                grade: corrected.grade,
                issues,
                metrics: summary,
                correctness: {
                    status: correctnessStatus,
                    syntaxErrors,
                },
                imports,
            };
        } catch {
            // fallback to text if AST fails
            const languageId = getLanguageId(filename);
            const fallback = await analyzeText(code, languageId);
            return {
                ...fallback,
                correctness: {
                    status: 'unknown',
                    syntaxErrors: [],
                },
            };
        }
    }
    const languageId = getLanguageId(filename);
    const quickResult = await analyzeText(code, languageId);
    const quickCorrectness = await checkSyntaxByLanguage(code, getSyntaxLanguageId(filename));
    const corrected = applyCorrectnessCap(quickResult.score, quickCorrectness);
    return {
        ...quickResult,
        score: corrected.score,
        grade: corrected.grade,
        correctness: {
            ...quickCorrectness,
        },
    };
}

export async function POST(req: NextRequest) {
    try {
        const parsedInput = await parseZipInput(req);
        if (parsedInput.error) {
            return parsedInput.error;
        }
        const input = parsedInput.input;
        if (!input) {
            return NextResponse.json({ error: 'Invalid ZIP payload.' }, { status: 400 });
        }

        // Soft warning range for performance
        if (input.size > ZIP_SOFT_LIMIT_BYTES && input.size <= ZIP_HARD_LIMIT_BYTES) {
            console.warn(`[analyze-zip] Large ZIP uploaded: ${(input.size / 1024 / 1024).toFixed(1)}MB`);
        }

        if (input.size > ZIP_HARD_LIMIT_BYTES) {
            return NextResponse.json(
                { error: 'ZIP file is too large for deployed analysis. Keep it under 25MB or upload a smaller subset.' },
                { status: 400 }
            );
        }

        // Extract ZIP
        const zip = new AdmZip(input.buffer);

        // Scan for package.json dependencies
        let projectDependencies: string[] = [];
        const packageJsonEntry = zip.getEntries().find(e => e.entryName.toLowerCase().endsWith('package.json'));
        if (packageJsonEntry) {
            try {
                const packageJsonContent = packageJsonEntry.getData().toString('utf8');
                const pkg = JSON.parse(packageJsonContent);
                const deps = Object.keys(pkg.dependencies || {});
                const devDeps = Object.keys(pkg.devDependencies || {});
                projectDependencies = Array.from(new Set([...deps, ...devDeps]));
            } catch (err) {
                console.warn('[analyze-zip] Failed to parse package.json dependencies:', err);
            }
        }

        // Scan for tsconfig.json / jsconfig.json configurations (resolver input only)
        const projectConfigs: Record<string, string> = {};
        for (const entry of zip.getEntries()) {
            const lower = entry.entryName.toLowerCase();
            const base = lower.split('/').pop() ?? '';
            if (!entry.isDirectory && (base === 'tsconfig.json' || base === 'jsconfig.json')) {
                try {
                    projectConfigs[entry.entryName] = entry.getData().toString('utf8');
                } catch (err) {
                    console.warn(`[analyze-zip] Failed to read ${entry.entryName}:`, err);
                }
            }
        }

        const entries = zip.getEntries().filter(e =>
            !e.isDirectory && shouldInclude(e.entryName)
        );

        if (entries.length === 0) {
            return NextResponse.json({
                error: 'No analyzable code files found. Supported: .js, .ts, .tsx, .py, .java, .go, .cpp, .cs, .rs, .rb and more.'
            }, { status: 422 });
        }

        if (entries.length > 150) {
            return NextResponse.json({
                error: `ZIP contains ${entries.length} files. Limit is 150 files per scan. Try analyzing a specific subdirectory.`
            }, { status: 422 });
        }

        // Analyze each file concurrently (cap individual files at MAX_FILE_BYTES, max concurrency 6)
        const allIssues: { filePath: string; issue: Issue }[] = [];

        type PoolOutcome =
            | {
                ok: true;
                entry: AdmZip.IZipEntry;
                filename: string;
                mode: 'deep' | 'quick';
                result: Omit<AnalysisResult, 'aiExplanation'>;
            }
            | {
                ok: false;
                skipped: SkippedFile;
            };

        const poolResults = await pool(6, entries, async (entry): Promise<PoolOutcome> => {
            const headerSize =
                typeof entry.header?.size === 'number' && entry.header.size >= 0
                    ? entry.header.size
                    : undefined;

            // Check declared uncompressed size before decompressing into memory
            if (headerSize !== undefined && headerSize > MAX_FILE_BYTES) {
                return {
                    ok: false,
                    skipped: {
                        path: entry.entryName,
                        reason: 'too_large',
                        sizeBytes: headerSize,
                    },
                };
            }

            let rawBuffer: Buffer;
            try {
                rawBuffer = entry.getData();
            } catch {
                return {
                    ok: false,
                    skipped: {
                        path: entry.entryName,
                        reason: 'analysis_error',
                        ...(headerSize !== undefined ? { sizeBytes: headerSize } : {}),
                    },
                };
            }

            // Re-check actual UTF-8 byte length after decompression (ZIP headers can lie)
            const byteSize = rawBuffer.byteLength;
            if (byteSize > MAX_FILE_BYTES) {
                return {
                    ok: false,
                    skipped: {
                        path: entry.entryName,
                        reason: 'too_large',
                        sizeBytes: byteSize,
                    },
                };
            }

            try {
                const code = rawBuffer.toString('utf8');
                const filename = entry.entryName.split('/').pop() ?? entry.entryName;
                const mode = getMode(entry.entryName);
                const result = await analyzeFile(filename, code, mode, entry.entryName);

                return {
                    ok: true,
                    entry,
                    filename,
                    mode,
                    result,
                };
            } catch {
                return {
                    ok: false,
                    skipped: {
                        path: entry.entryName,
                        reason: 'analysis_error',
                        sizeBytes: byteSize,
                    },
                };
            }
        });

        const fileResults: FileResult[] = [];
        const skippedFiles: SkippedFile[] = [];
        for (const r of poolResults) {
            if (!r.ok) {
                skippedFiles.push(r.skipped);
                continue;
            }
            const { entry, filename, mode, result } = r;

            fileResults.push({
                filename,
                filePath: entry.entryName,
                score: result.score,
                grade: result.grade,
                correctnessStatus: result.correctness?.status ?? 'unknown',
                syntaxErrorCount: result.correctness?.syntaxErrors?.length ?? 0,
                topIssue: result.issues[0]?.message?.slice(0, 100) ?? null,
                issueCount: result.issues.length,
                metrics: result.metrics,
                mode,
                imports: result.imports,
            });

            result.issues.forEach(issue => {
                allIssues.push({ filePath: entry.entryName, issue });
            });
        }

        if (fileResults.length === 0) {
            if (skippedFiles.length > 0) {
                const tooLargeCount = skippedFiles.filter(f => f.reason === 'too_large').length;
                const errorCount = skippedFiles.filter(f => f.reason === 'analysis_error').length;
                if (tooLargeCount === skippedFiles.length) {
                    return NextResponse.json(
                        {
                            error: `All ${skippedFiles.length} analyzable ${skippedFiles.length === 1 ? 'file was' : 'files were'} skipped because ${skippedFiles.length === 1 ? 'it exceeds' : 'they exceed'} the ${MAX_FILE_LIMIT_LABEL} per-file size limit.`,
                            skippedFiles,
                        },
                        { status: 422 }
                    );
                }
                return NextResponse.json(
                    {
                        error: `Could not analyze any files in the ZIP (${tooLargeCount} exceeded the ${MAX_FILE_LIMIT_LABEL} per-file size limit, ${errorCount} failed to analyze).`,
                        skippedFiles,
                    },
                    { status: 422 }
                );
            }
            return NextResponse.json({ error: 'Could not analyze any files in the ZIP.' }, { status: 422 });
        }

        // ── Telemetry (fire-and-forget) ───────────────────────────────────
        // Best-effort only; never block request completion.
        const syntaxFailCount = fileResults.filter(f => f.correctnessStatus === 'fail').length;
        const syntaxUnknownCount = fileResults.filter(f => f.correctnessStatus === 'unknown').length;

        const syntaxUnsupportedQuickCount = fileResults.filter(f => {
            if (f.mode !== 'quick') return false;
            return f.correctnessStatus === 'unknown' && !hasSyntaxCheck(getSyntaxLanguageId(f.filename));
        }).length;

        logAnalyticsEvent(`syntax_fail_zip_count:${syntaxFailCount}`).catch(() => { });
        logAnalyticsEvent(`syntax_unknown_zip_count:${syntaxUnknownCount}`).catch(() => { });
        logAnalyticsEvent(`syntax_unsupported_quick_zip_count:${syntaxUnsupportedQuickCount}`).catch(() => { });

        // Get AI explanation for the project-level view
        const worstFile = [...fileResults].sort((a, b) => a.score - b.score)[0];

        // Build a condensed metrics summary for the AI
        const projectMetrics = {
            avgCyclomaticComplexity: Math.round(fileResults.reduce((s, f) => s + f.metrics.avgCyclomaticComplexity, 0) / fileResults.length * 10) / 10,
            maxCyclomaticComplexity: Math.max(...fileResults.map(f => f.metrics.maxCyclomaticComplexity)),
            avgFunctionLength: Math.round(fileResults.reduce((s, f) => s + f.metrics.avgFunctionLength, 0) / fileResults.length * 10) / 10,
            maxFunctionLength: Math.max(...fileResults.map(f => f.metrics.maxFunctionLength)),
            maxNestingDepth: Math.max(...fileResults.map(f => f.metrics.maxNestingDepth)),
            duplicationPercentage: Math.round(fileResults.reduce((s, f) => s + f.metrics.duplicationPercentage, 0) / fileResults.length),
            unusedImportCount: fileResults.reduce((s, f) => s + f.metrics.unusedImportCount, 0),
            totalFunctions: fileResults.reduce((s, f) => s + f.metrics.totalFunctions, 0),
            totalLines: fileResults.reduce((s, f) => s + f.metrics.totalLines, 0),
        };

        // First run the aggregator with empty AI explanation to calculate initial graph details and clusters
        const tempAgg = aggregateResults(fileResults, '', allIssues, projectDependencies, projectConfigs, skippedFiles);

        // Make Groq call to synthesize architectural coaching, cluster insights, and ranked top fixes
        let aiResponse: {
            status?: 'ok' | 'failed';
            aiExplanation: string;
            clusters: { folder: string; architecturalTip: string }[];
            topFixes: { rank: number; title: string; impact: 'High' | 'Medium' | 'Low'; description: string }[];
        };
        try {
            aiResponse = await ai.explainProject(
                projectMetrics,
                tempAgg.projectScore,
                tempAgg.rootCauseClusters?.map((c) => ({
                    folder: c.folder,
                    issueCount: c.issueCount,
                    categories: c.categories,
                    affectedFiles: c.affectedFiles,
                })) || [],
                tempAgg.architectureInsights?.cycles || [],
                tempAgg.architectureInsights?.godFiles || [],
                tempAgg.architectureInsights?.unsupportedLanguages || [],
                skippedFiles
            );
        } catch (err) {
            console.error('[/api/analyze-zip] AI explainProject failed:', err);
            aiResponse = {
                status: 'failed',
                aiExplanation: '',
                clusters: [],
                topFixes: [],
            };
        }

        const aiStatus: 'ok' | 'failed' = aiResponse.status === 'ok' ? 'ok' : 'failed';

        // Re-aggregate with final AI explanation (empty when AI failed)
        const project = aggregateResults(
            fileResults,
            aiStatus === 'ok' ? aiResponse.aiExplanation : '',
            allIssues,
            projectDependencies,
            projectConfigs,
            skippedFiles
        );
        project.aiStatus = aiStatus;
        project.skippedFiles = skippedFiles;

        // Only apply AI-generated cluster tips and ranked top fixes when status is 'ok'
        if (aiStatus === 'ok') {
            if (project.rootCauseClusters && Array.isArray(aiResponse.clusters)) {
                project.rootCauseClusters = project.rootCauseClusters.map((c) => {
                    const matched = aiResponse.clusters.find((ac) => ac.folder === c.folder);
                    return matched ? { ...c, architecturalTip: matched.architecturalTip } : c;
                });
            }

            if (Array.isArray(aiResponse.topFixes) && aiResponse.topFixes.length > 0) {
                project.topFixes = aiResponse.topFixes;
            }
        }

        return NextResponse.json(project);
    } catch (err) {
        console.error('[/api/analyze-zip] Error:', err);
        return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
    }
}
