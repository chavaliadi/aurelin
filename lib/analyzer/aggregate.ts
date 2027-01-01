import type { 
    Grade, CategoryScores, ArchitectureInsights, 
    RootCauseCluster, TopFix, Issue, FileResult, ProjectResult, 
    CorrectnessConfidenceBand, TopImprovement, RecognizedPattern, SkippedFile
} from './types';
import type { Graph } from './graph.types';
import { resolveImports } from './resolve';
import path from 'node:path';

// CategoryScores is imported from types.ts

function clamp(v: number) { return Math.max(0, Math.min(100, Math.round(v))); }

function gradeFromScore(score: number): Grade {
    if (score >= 90) return 'Excellent';
    if (score >= 70) return 'Good';
    if (score >= 50) return 'Fair';
    return 'Critical';
}

// ─── Tarjan's SCC for Cycle Detection ────────────────────────────────────────
function findCycles(adjList: Map<string, string[]>): string[][] {
    const indexMap = new Map<string, number>();
    const lowLinkMap = new Map<string, number>();
    const onStack = new Set<string>();
    const stack: string[] = [];
    let index = 0;
    const cycles: string[][] = [];

    function strongConnect(node: string) {
        indexMap.set(node, index);
        lowLinkMap.set(node, index);
        index++;
        stack.push(node);
        onStack.add(node);

        const neighbors = adjList.get(node) || [];
        for (const neighbor of neighbors) {
            if (!indexMap.has(neighbor)) {
                strongConnect(neighbor);
                lowLinkMap.set(node, Math.min(lowLinkMap.get(node)!, lowLinkMap.get(neighbor)!));
            } else if (onStack.has(neighbor)) {
                lowLinkMap.set(node, Math.min(lowLinkMap.get(node)!, indexMap.get(neighbor)!));
            }
        }

        if (lowLinkMap.get(node) === indexMap.get(node)) {
            const component: string[] = [];
            let w;
            do {
                w = stack.pop()!;
                onStack.delete(w);
                component.push(w);
            } while (w !== node);

            if (component.length > 1) {
                cycles.push(component.reverse());
            } else if (component.length === 1) {
                const selfLoop = (adjList.get(component[0]) || []).includes(component[0]);
                if (selfLoop) {
                    cycles.push(component);
                }
            }
        }
    }

    for (const node of adjList.keys()) {
        if (!indexMap.has(node)) {
            strongConnect(node);
        }
    }

    return cycles;
}

/**
 * Entry-point rules for dead-code exclusion.
 * Files matching any rule are loaded by a framework, test runner, CLI, or runtime by convention
 * rather than being imported by application code, so zero in-degree must not flag them as dead.
 */
export const ENTRY_POINT_RULES = {
    // Framework & app entry filenames loaded by Next.js App Router, bundlers, or TypeScript ambiently.
    basenames: new Set([
        'page.tsx', 'layout.tsx', 'route.ts', 'route.tsx',
        'index.ts', 'index.js', 'main.ts', 'main.js',
        'App.tsx', 'App.jsx', 'App.js',
        'global.d.ts', 'next-env.d.ts',
    ]),

    // Directory conventions:
    // - app/api/: Next.js API route handlers invoked by HTTP requests
    // - __tests__/, tests/: Test suites discovered and executed by Vitest/Jest
    // - scripts/: Standalone CLI/build/maintenance scripts invoked directly (e.g. postinstall, tsx)
    // - convex/: Convex backend queries, mutations, schemas, and auth config invoked by name over the wire
    directorySegments: ['app/api/', '__tests__/', 'tests/', 'scripts/', 'convex/'],

    // Filename conventions:
    // - *.test.* / *.spec.*: Co-located unit/integration tests discovered by test runners
    // - *.config.*: Tooling configs (next.config, eslint.config, vitest.config, postcss.config, tailwind.config)
    // - middleware.* / proxy.* / instrumentation.*: Next.js request/telemetry hooks loaded by convention
    filenamePatterns: [
        /\.test\.[^/]+$/i,
        /\.spec\.[^/]+$/i,
        /\.config\.[^/]+$/i,
        /^(?:middleware|proxy|instrumentation)\.[^/]+$/i,
    ],
} as const;

export function isEntryPoint(filePath: string): boolean {
    const normalized = filePath.replace(/\\/g, '/').replace(/^\.\//, '');
    const lower = normalized.toLowerCase();
    const base = path.posix.basename(normalized);

    if (ENTRY_POINT_RULES.basenames.has(base)) return true;
    if (ENTRY_POINT_RULES.directorySegments.some((seg) => lower.startsWith(seg) || lower.includes(`/${seg}`))) {
        return true;
    }
    if (ENTRY_POINT_RULES.filenamePatterns.some((re) => re.test(base))) return true;
    return false;
}

function detectArchitecturePatterns(fileResults: FileResult[], dependencies: string[]): RecognizedPattern[] {
    const patterns: RecognizedPattern[] = [];
    const allPaths = fileResults.map(f => f.filePath.toLowerCase());
    const allDeps = new Set(dependencies.map(d => d.toLowerCase()));

    // 1. Model-View-Controller (MVC)
    const hasControllers = allPaths.some(p => p.includes('/controllers/') || p.includes('/controller/'));
    const hasModels = allPaths.some(p => p.includes('/models/') || p.includes('/model/'));
    const hasViews = allPaths.some(p => p.includes('/views/') || p.includes('/view/'));
    
    if (hasControllers || hasModels || hasViews) {
        const evidence: string[] = [];
        let score = 0;
        if (hasControllers) { evidence.push('Detected `/controllers` directory containing controller logic.'); score += 35; }
        if (hasModels) { evidence.push('Detected `/models` directory containing data schema definitions.'); score += 35; }
        if (hasViews) { evidence.push('Detected `/views` or UI templates directory.'); score += 25; }
        
        patterns.push({
            name: 'Model-View-Controller (MVC)',
            confidence: score,
            evidence,
            description: 'Separates application concerns into data schemas (Models), interface layers (Views), and routing orchestrators (Controllers).'
        });
    }

    // 2. Repository Pattern
    const repositoryFiles = allPaths.filter(p => p.includes('repository.') || p.includes('repositories/'));
    const dbDrivers = ['prisma', '@prisma/client', 'sequelize', 'mongoose', 'pg', 'mysql2', 'sqlite3', 'typeorm', 'convex'];
    const hasDbDrivers = dbDrivers.some(d => allDeps.has(d));
    
    if (repositoryFiles.length > 0 || hasDbDrivers) {
        const evidence: string[] = [];
        let score = 0;
        if (repositoryFiles.length > 0) {
            evidence.push(`Found ${repositoryFiles.length} repository file(s) (e.g. \`${repositoryFiles[0]}\`).`);
            score += 60;
        }
        if (hasDbDrivers) {
            const foundDriver = dbDrivers.find(d => allDeps.has(d))!;
            evidence.push(`Database adapter dependency \`${foundDriver}\` is active.`);
            score += 35;
        }
        
        if (score >= 40) {
            patterns.push({
                name: 'Repository Pattern',
                confidence: score,
                evidence,
                description: 'Mediates between domain/business layers and data mapping layers using clean data querying interfaces.'
            });
        }
    }

    // 3. Clean / Hexagonal Architecture
    const hasUsecases = allPaths.some(p => p.includes('/usecases/') || p.includes('/usecase/') || p.includes('/interactors/'));
    const hasEntities = allPaths.some(p => p.includes('/entities/') || p.includes('/entity/') || p.includes('/domain/'));
    const hasAdapters = allPaths.some(p => p.includes('/adapters/') || p.includes('/adapter/') || p.includes('/ports/'));
    
    if (hasUsecases || hasEntities || hasAdapters) {
        const evidence: string[] = [];
        let score = 0;
        if (hasEntities) { evidence.push('Core business models / entities directory detected.'); score += 40; }
        if (hasUsecases) { evidence.push('Application use case/interactor boundaries detected.'); score += 35; }
        if (hasAdapters) { evidence.push('Infrastructure ports/adapters mapping layers detected.'); score += 20; }
        
        patterns.push({
            name: 'Clean / Hexagonal Architecture',
            confidence: score,
            evidence,
            description: 'Isolates core business rules from external frameworks, databases, and UI components using ports and adapters.'
        });
    }

    // 4. Next.js App Router (Framework)
    const hasAppRouter = allPaths.some(p => p.includes('app/layout.tsx') || p.includes('app/page.tsx') || p.includes('app/route.ts'));
    if (hasAppRouter) {
        patterns.push({
            name: 'Next.js App Router',
            confidence: 100,
            evidence: [
                'Detected `/app` folder with layout.tsx or page.tsx routing.',
                allDeps.has('next') ? 'Next.js project dependency confirmed in package.json.' : 'Next.js file convention match.'
            ],
            description: 'Next-generation React framework utilizing App Router structures, loading templates, and Server-first components.'
        });
    }

    // 5. Event-Driven Broker / Queue
    const hasQueueDeps = ['amqplib', 'bullmq', 'kafkajs', 'mqtt', 'rhea', 'redis'].some(d => allDeps.has(d));
    const hasQueueDirs = allPaths.some(p => p.includes('/queues/') || p.includes('/queue/') || p.includes('/events/') || p.includes('/subscribers/'));
    
    if (hasQueueDeps || hasQueueDirs) {
        const evidence: string[] = [];
        let score = 0;
        if (hasQueueDeps) {
            const dep = ['amqplib', 'bullmq', 'kafkajs', 'mqtt', 'redis'].find(d => allDeps.has(d))!;
            evidence.push(`Messaging broker dependency \`${dep}\` configured.`);
            score += 60;
        }
        if (hasQueueDirs) {
            evidence.push('Discovered dedicated event queue or background subscriber folders.');
            score += 35;
        }
        
        patterns.push({
            name: 'Event-Driven Queue Architecture',
            confidence: score,
            evidence,
            description: 'Decouples service actions using asynchronous queue/message brokers for high-throughput task processing.'
        });
    }

    // 6. Microservices structure
    const packageJsons = allPaths.filter(p => p !== 'package.json' && p.endsWith('package.json'));
    if (packageJsons.length >= 2) {
        patterns.push({
            name: 'Monorepo / Multi-Service Layout',
            confidence: 90,
            evidence: [
                `Found ${packageJsons.length} separate nested project manifests (package.json).`,
                `Sub-service entry points: ${packageJsons.slice(0, 3).map(p => `\`${p}\``).join(', ')}.`
            ],
            description: 'Divides the application architecture into multiple independently deployable components or monorepo workspaces.'
        });
    }

    return patterns;
}

const GRAPH_SUPPORTED_EXTENSIONS = new Set(['.js', '.ts', '.jsx', '.tsx', '.mjs', '.cjs']);

const UNSUPPORTED_LANGUAGE_NAMES: Record<string, string> = {
    '.py': 'Python',
    '.go': 'Go',
    '.java': 'Java',
    '.cpp': 'C++',
    '.cc': 'C++',
    '.cxx': 'C++',
    '.c': 'C',
    '.cs': 'C#',
    '.rs': 'Rust',
    '.rb': 'Ruby',
    '.swift': 'Swift',
    '.kt': 'Kotlin',
    '.php': 'PHP',
    '.scala': 'Scala',
    '.r': 'R',
    '.m': 'Objective-C',
};

function getUnsupportedLanguageName(filePath: string): string | null {
    const ext = path.posix.extname(filePath.replace(/\\/g, '/')).toLowerCase();
    if (GRAPH_SUPPORTED_EXTENSIONS.has(ext)) return null;
    if (UNSUPPORTED_LANGUAGE_NAMES[ext]) return UNSUPPORTED_LANGUAGE_NAMES[ext];
    return ext ? ext.slice(1).toUpperCase() : 'Unknown';
}

// ─── Main Aggregator ────────────────────────────────────────────────────────
export function aggregateResults(
    fileResults: FileResult[],
    aiExplanation: string,
    allIssues: { filePath: string; issue: Issue }[] = [],
    dependencies: string[] = [],
    configs?: Record<string, string>,
    skippedFiles: SkippedFile[] = []
): ProjectResult {
    const filesSkipped = skippedFiles.length;

    if (fileResults.length === 0) {
        return {
            projectScore: 0,
            projectGrade: 'Critical',
            summary: 'No analyzable files found.',
            fileResults: [],
            topImprovements: [],
            categoryScores: { readability: 0, maintainability: 0, cleanliness: 0, structure: 0 },
            correctnessSummary: {
                filesFailedSyntax: 0,
                filesUnchecked: 0,
                filesChecked: 0,
                passFiles: 0,
                failFiles: 0,
                confidenceBand: 'unknown',
                ...(filesSkipped > 0 ? { filesSkipped } : {}),
            },
            totalFiles: 0,
            totalLines: 0,
            totalFunctions: 0,
            aiExplanation,
            ...(filesSkipped > 0 ? { skippedFiles } : {}),
            graph: {
                nodes: [],
                edges: [],
                unresolved: [],
                unsupportedLanguages: [],
            },
        };
    }

    // ── Correctness aggregation ──────────────────────────────────────────
    const passFiles = fileResults.filter(f => f.correctnessStatus === 'pass').length;
    const failFiles = fileResults.filter(f => f.correctnessStatus === 'fail').length;
    const uncheckedFiles = fileResults.filter(f => f.correctnessStatus === 'unknown').length;

    const filesChecked = Math.max(0, fileResults.length - uncheckedFiles);
    const failedSyntax = failFiles; // currently: only "fail" represents failed syntax check

    const totalCandidateFiles = fileResults.length + filesSkipped;
    const checkedRatio = totalCandidateFiles === 0 ? 0 : filesChecked / totalCandidateFiles;
    const confidenceBand: CorrectnessConfidenceBand =
        filesChecked === 0 ? 'unknown' :
            checkedRatio >= 0.8 ? 'high' :
                checkedRatio >= 0.4 ? 'medium' :
                    'low';

    // ── Import Graph Resolution ──────────────────────────────────────────
    const unsupportedFiles = new Set<string>();
    const unsupportedLangSet = new Set<string>();
    for (const f of fileResults) {
        const langName = getUnsupportedLanguageName(f.filePath);
        if (langName) {
            unsupportedFiles.add(f.filePath);
            unsupportedLangSet.add(langName);
        }
    }
    const unsupportedLanguages = Array.from(unsupportedLangSet).sort();

    const supportedFileResults = fileResults.filter(f => !unsupportedFiles.has(f.filePath));
    const allFilePaths = supportedFileResults.map(f => f.filePath);
    const { edges, unresolved } = resolveImports(supportedFileResults, allFilePaths, configs);

    const adjList = new Map<string, string[]>();
    const inDegreeMap = new Map<string, number>();
    const allInDegreeMap = new Map<string, number>();

    supportedFileResults.forEach(f => {
        adjList.set(f.filePath, []);
        inDegreeMap.set(f.filePath, 0);
        allInDegreeMap.set(f.filePath, 0);
    });

    for (const edge of edges) {
        if (unsupportedFiles.has(edge.from) || unsupportedFiles.has(edge.to)) continue;
        // Dead-code detection counts all resolved edges, including type-only imports
        allInDegreeMap.set(edge.to, (allInDegreeMap.get(edge.to) || 0) + 1);
        // Cycles and god-file coupling consider runtime edges only
        if (edge.kind === 'type') continue;
        const currentList = adjList.get(edge.from) || [];
        if (!currentList.includes(edge.to)) {
            currentList.push(edge.to);
            adjList.set(edge.from, currentList);
        }
        inDegreeMap.set(edge.to, (inDegreeMap.get(edge.to) || 0) + 1);
    }

    const graph: Graph = {
        nodes: fileResults.map(f => f.filePath),
        edges,
        unresolved,
        unsupportedLanguages,
    };

    // Detect cycles using Tarjan's SCC (supported languages, runtime edges only)
    const cycles = findCycles(adjList);

    // Detect dead code (zero total in-degree incl. type imports, not an entry point, graph-supported language)
    const deadCode: string[] = [];
    fileResults.forEach(f => {
        if (unsupportedFiles.has(f.filePath)) return;
        const inDegree = allInDegreeMap.get(f.filePath) || 0;
        if (inDegree === 0 && !isEntryPoint(f.filePath)) {
            deadCode.push(f.filePath);
        }
    });

    // Detect god files (highly complex/long + heavily imported/coupled at runtime)
    const godFiles: string[] = [];
    fileResults.forEach(f => {
        const inDegree = inDegreeMap.get(f.filePath) || 0;
        const outDegree = (adjList.get(f.filePath) || []).length;
        if ((inDegree >= 4 || outDegree >= 8) && (f.metrics.totalLines > 150 || f.metrics.maxCyclomaticComplexity > 12)) {
            godFiles.push(f.filePath);
        }
    });

    // Generate limited Mermaid import graph to keep layout clean and readable
    const nodesToRender = new Set<string>();
    cycles.flat().forEach(node => nodesToRender.add(node));
    godFiles.forEach(node => nodesToRender.add(node));

    // Include top 10 most coupled files to fill layout context (runtime edges only)
    const degreeList = Array.from(adjList.keys()).map(node => {
        const outDegree = (adjList.get(node) || []).length;
        const inDegree = inDegreeMap.get(node) || 0;
        return { node, degree: outDegree + inDegree };
    }).sort((a, b) => b.degree - a.degree);

    degreeList.slice(0, 10).forEach(d => nodesToRender.add(d.node));

    const mermaidLines: string[] = ['graph TD'];
    nodesToRender.forEach(node => {
        const base = path.posix.basename(node);
        const nodeCleanId = node.replace(/[^a-zA-Z0-9]/g, '_');
        mermaidLines.push(`    ${nodeCleanId}["${base}"]`);
    });

    const renderedEdgeKeys = new Set<string>();
    nodesToRender.forEach(node => {
        const nodeCleanId = node.replace(/[^a-zA-Z0-9]/g, '_');
        for (const edge of graph.edges) {
            if (edge.from !== node || !nodesToRender.has(edge.to)) continue;
            if (unsupportedFiles.has(edge.from) || unsupportedFiles.has(edge.to)) continue;
            const isType = edge.kind === 'type';
            const key = `${edge.from}->${edge.to}:${isType ? 'type' : 'runtime'}`;
            if (renderedEdgeKeys.has(key)) continue;
            renderedEdgeKeys.add(key);
            const targetCleanId = edge.to.replace(/[^a-zA-Z0-9]/g, '_');
            const arrow = isType ? '-.->' : '-->';
            mermaidLines.push(`    ${nodeCleanId} ${arrow} ${targetCleanId}`);
        }
    });
    const mermaidGraph = mermaidLines.length > 1 ? mermaidLines.join('\n') : 'graph TD\n    empty["No coupled imports found"]';

    const detectedPatterns = detectArchitecturePatterns(fileResults, dependencies);
    const architectureInsights: ArchitectureInsights = {
        mermaidGraph,
        cycles,
        deadCode,
        godFiles,
        patterns: detectedPatterns,
        ...(unsupportedLanguages.length > 0 ? { unsupportedLanguages } : {}),
    };

    // ── Root Cause Clustering ────────────────────────────────────────────
    const folderIssuesMap = new Map<string, { affectedFiles: Set<string>; categories: Set<string>; count: number }>();

    allIssues.forEach(({ filePath, issue }) => {
        const folder = path.posix.dirname(filePath);
        if (folder === '.') return; // skip root folder for noise reduction

        if (!folderIssuesMap.has(folder)) {
            folderIssuesMap.set(folder, {
                affectedFiles: new Set<string>(),
                categories: new Set<string>(),
                count: 0
            });
        }

        const data = folderIssuesMap.get(folder)!;
        data.affectedFiles.add(path.posix.basename(filePath));
        data.categories.add(issue.type);
        data.count++;
    });

    const rootCauseClusters: RootCauseCluster[] = [];
    folderIssuesMap.forEach((data, folder) => {
        if (data.count >= 2) {
            rootCauseClusters.push({
                folder,
                issueCount: data.count,
                affectedFiles: Array.from(data.affectedFiles),
                categories: Array.from(data.categories),
                architecturalTip: '', // Will be updated in analyze-zip API route using LLM
            });
        }
    });

    // Heuristically generate Top Fixes placeholder (will be re-ordered and detailed by LLM)
    const topFixes: TopFix[] = [];
    let rank = 1;
    if (cycles.length > 0) {
        topFixes.push({
            rank: rank++,
            title: 'Break Circular Dependencies',
            impact: 'High',
            description: `${cycles.length} circular loops detected (e.g. ${cycles[0].map(c => path.posix.basename(c)).join(' -> ')}). Extract shared interfaces to improve testability.`,
        });
    }
    if (godFiles.length > 0) {
        topFixes.push({
            rank: rank++,
            title: 'Simplify God Files',
            impact: 'High',
            description: `${godFiles.length} modules have excessive complexity and size (e.g. ${path.posix.basename(godFiles[0])}). Break them down into smaller helpers.`,
        });
    }
    if (deadCode.length > 0) {
        topFixes.push({
            rank: rank++,
            title: 'Clean Up Dead Code',
            impact: 'Medium',
            description: `${deadCode.length} files are not imported anywhere in the project scope (e.g. ${path.posix.basename(deadCode[0])}). Verify and delete.`,
        });
    }

    // Weighted project score — worse files pull score down more
    const sorted = [...fileResults].sort((a, b) => a.score - b.score);
    let weightedSum = 0;
    let weightTotal = 0;
    sorted.forEach((f, i) => {
        // bottom files get higher weight (2x) to penalize weak files more
        const w = i < Math.ceil(sorted.length / 3) ? 2 : 1;
        weightedSum += f.score * w;
        weightTotal += w;
    });
    const projectScore = clamp(weightedSum / weightTotal);
    const projectGrade = gradeFromScore(projectScore);

    // Aggregate raw metrics
    const all = fileResults.map(f => f.metrics);
    const avg = (arr: number[]) => arr.length === 0 ? 0 :
        Math.round(arr.reduce((a, b) => a + b, 0) / arr.length * 10) / 10;

    const avgComplexity = avg(all.map(m => m.avgCyclomaticComplexity));
    const avgDepth = avg(all.map(m => m.maxNestingDepth));
    const avgFnLen = avg(all.map(m => m.avgFunctionLength));
    const avgDupe = avg(all.map(m => m.duplicationPercentage));
    const avgUnused = avg(all.map(m => m.unusedImportCount));
    const totalLines = all.reduce((s, m) => s + m.totalLines, 0);
    const totalFunctions = all.reduce((s, m) => s + m.totalFunctions, 0);

    // Category scores
    const categoryScores: CategoryScores = {
        readability: clamp(100 - Math.max(0, avgDepth - 2) * 15 - Math.max(0, avgFnLen - 20) * 0.8),
        maintainability: clamp(100 - (avgComplexity - 1) * 8 - avgDupe * 1.5),
        cleanliness: clamp(100 - avgUnused * 12),
        structure: clamp(projectScore * 0.9 + 10), // derived / approximate
    };

    // Top improvements — find the biggest levers
    const improvements: TopImprovement[] = [];

    const highNestFiles = fileResults.filter(f => f.metrics.maxNestingDepth >= 4).length;
    if (highNestFiles > 0) improvements.push({
        area: 'Reduce Deep Nesting',
        description: `${highNestFiles} file${highNestFiles > 1 ? 's have' : ' has'} logic nested 4+ levels deep. Using early returns could significantly improve readability.`,
        affectedFiles: highNestFiles,
        potentialGain: Math.round(highNestFiles / fileResults.length * 15),
    });

    const complexFiles = fileResults.filter(f => f.metrics.avgCyclomaticComplexity >= 7).length;
    if (complexFiles > 0) improvements.push({
        area: 'Simplify Complex Functions',
        description: `${complexFiles} file${complexFiles > 1 ? 's have' : ' has'} functions with high complexity. Breaking them into smaller helpers would make them easier to test.`,
        affectedFiles: complexFiles,
        potentialGain: Math.round(complexFiles / fileResults.length * 12),
    });

    const dupeFiles = fileResults.filter(f => f.metrics.duplicationPercentage > 15).length;
    if (dupeFiles > 0) improvements.push({
        area: 'Remove Repeated Logic',
        description: `${dupeFiles} file${dupeFiles > 1 ? 's contain' : ' contains'} repeated code blocks. Extracting shared logic would reduce maintenance effort.`,
        affectedFiles: dupeFiles,
        potentialGain: Math.round(dupeFiles / fileResults.length * 10),
    });

    const unusedFiles = fileResults.filter(f => f.metrics.unusedImportCount > 0).length;
    if (unusedFiles > 0) improvements.push({
        area: 'Clean Up Unused Imports',
        description: `${unusedFiles} file${unusedFiles > 1 ? 's have' : ' has'} unused imports. Removing them keeps things tidy and slightly reduces bundle size.`,
        affectedFiles: unusedFiles,
        potentialGain: Math.round(unusedFiles / fileResults.length * 5),
    });

    // Sort by potential gain — show biggest wins first (top 3)
    const topImprovements = improvements
        .sort((a, b) => b.potentialGain - a.potentialGain)
        .slice(0, 3);

    // Summary paragraph
    const worstFile = sorted[0];
    const bestFile = sorted[sorted.length - 1];
    const summary = projectScore >= 80
        ? `Your project is in solid shape overall. ${bestFile.filename} is your strongest file — ${worstFile.filename} has the most room to grow.`
        : projectScore >= 60
            ? `There are a few areas worth attention across ${fileResults.length} files. Focusing on ${worstFile.filename} first would give you the biggest score improvement.`
            : `The project has some structural patterns worth refactoring. The good news: most improvements are focused in ${Math.min(3, fileResults.length)} key files.`;

    return {
        projectScore,
        projectGrade,
        summary,
        fileResults: sorted.reverse(), // best first in UI
        topImprovements,
        categoryScores,
        correctnessSummary: {
            filesFailedSyntax: failedSyntax,
            filesUnchecked: uncheckedFiles,
            filesChecked,
            passFiles,
            failFiles,
            confidenceBand,
            ...(filesSkipped > 0 ? { filesSkipped } : {}),
        },
        totalFiles: fileResults.length,
        totalLines,
        totalFunctions,
        aiExplanation,
        ...(filesSkipped > 0 ? { skippedFiles } : {}),
        graph,
        architectureInsights,
        rootCauseClusters,
        topFixes: topFixes.slice(0, 5),
        detectedPatterns,
        allIssues,
    };
}
