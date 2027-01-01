import Groq from 'groq-sdk';
import type { AIProvider, AIFixResponse } from './types';
import type { MetricsSummary, Issue, SkippedFile } from '@/lib/analyzer/types';
import { buildExplainProjectPrompt } from '@/lib/analyzer/honesty';
import { SUPPORTED_SYNTAX_DISPLAY_NAMES, hasSyntaxCheck } from '@/lib/analyzer/syntaxLanguages';

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
const GROQ_MODEL = process.env.GROQ_MODEL ?? 'openai/gpt-oss-120b';

// ─── Explain Prompt ───────────────────────────────────────────────────────────

function buildPrompt(
    metrics: MetricsSummary,
    issues: Issue[],
    score: number,
    context?: { filename?: string; mode?: 'deep' | 'quick'; language?: string }
): string {
    const fileCtx = context?.filename
        ? `File: ${context.filename} (${context.mode === 'deep' ? 'Deep Analysis — AST' : 'Quick Scan — pattern-based'})`
        : context?.mode === 'deep'
            ? 'Deep Analysis — AST-based'
            : 'Quick Scan — pattern-based';

    const issuesSummary = issues
        .slice(0, 8)
        .map((i) => `- [${i.severity.toUpperCase()}] ${i.type}${i.name ? ` ("${i.name}")` : ''}: ${i.message}`)
        .join('\n');

    // Lead with positives
    const positives: string[] = [];
    if (metrics.avgCyclomaticComplexity <= 5) positives.push('low average complexity');
    if (metrics.maxNestingDepth <= 3) positives.push('well-controlled nesting');
    if (metrics.duplicationPercentage < 10) positives.push('minimal repeated logic');
    if (metrics.unusedImportCount === 0) positives.push('clean imports');
    if (metrics.avgFunctionLength <= 30) positives.push('concise function sizes');

    const positivesText = positives.length > 0
        ? `What's working well: ${positives.join(', ')}.`
        : 'The code has a clear structure to build on.';

    // Detect micro-patterns for lightweight contextual hints
    const detectedPatterns = issues
        .map((i) => i.type)
        .filter((v, i, a) => a.indexOf(v) === i); // unique

    let patternHints = '';
    if (detectedPatterns.includes('empty_catch')) {
        patternHints += 'Empty catch blocks were detected — suggest meaningful error handling (logging or rethrow).\n';
    }
    if (detectedPatterns.includes('redundant_else')) {
        patternHints += 'Redundant else blocks detected — suggest guard clauses for cleaner flow.\n';
    }
    if (detectedPatterns.includes('bool_comparison')) {
        patternHints += 'Boolean comparisons detected — suggest simplifying by using the variable directly.\n';
    }
    if (detectedPatterns.includes('long_params')) {
        patternHints += 'Functions with many parameters detected — suggest grouping them into a config object.\n';
    }
    if (detectedPatterns.includes('condition_chain')) {
        patternHints += 'Long if-else-if chains detected — suggest switch statements or lookup objects for clarity.\n';
    }

    const languageToken = context?.language?.toLowerCase();
    const quickHasSyntaxValidation = context?.mode === 'quick' && !!languageToken && hasSyntaxCheck(languageToken);

    const quickSafetyLine = context?.mode === 'quick'
        ? quickHasSyntaxValidation
            ? `⚠️ IMPORTANT: This is a Quick Scan, and syntax was validated for ${SUPPORTED_SYNTAX_DISPLAY_NAMES.join('/')}. Runtime correctness was NOT validated.`
            : '⚠️ IMPORTANT: This is a Quick Scan (pattern-based analysis). Syntax errors and runtime correctness were NOT validated. Focus your suggestions on structural improvements only.'
        : '';

    return `You are a supportive senior engineer helping a teammate improve their code.
Your tone is calm, constructive, and encouraging — like a good code reviewer, not a strict grader.
Do NOT use alarmist language. Do NOT fabricate issues not in the METRICS below.
Start by acknowledging what is working, then gently suggest the most impactful improvement.

CONTEXT: ${fileCtx}

${quickSafetyLine ? `${quickSafetyLine}\n` : ''}

METRICS:
- Code Health: ${score}/100
- ${positivesText}
- Avg Complexity: ${metrics.avgCyclomaticComplexity} (max: ${metrics.maxCyclomaticComplexity})
- Avg Function Length: ${metrics.avgFunctionLength} lines (max: ${metrics.maxFunctionLength})
- Max Nesting Depth: ${metrics.maxNestingDepth}
- Repeated Logic: ${metrics.duplicationPercentage}%
- Unused Imports: ${metrics.unusedImportCount}
- Total Functions: ${metrics.totalFunctions}

AREAS TO REFINE:
${issuesSummary || 'None — this code looks clean!'}

${patternHints ? `PATTERN HINTS (guide your thinking, don't force):\n${patternHints}` : ''}

Respond in this EXACT format (no markdown headers, no extra text):

SUMMARY: <1-2 sentences: start with something positive, then mention the most impactful improvement in a calm, approachable way — reference the specific numbers>

TOP_ACTIONS:
1. <a friendly, specific suggestion referencing the actual measured numbers>
2. <a friendly, specific suggestion>
3. <a friendly, specific suggestion — or omit if fewer than 3 issues>

EFFORT: <Low | Medium | High> — <one encouraging line on why it is manageable>`;
}

// ─── Suggest Fix Prompt ───────────────────────────────────────────────────────

function buildSuggestFixPrompt(issue: Issue, codeSnippet: string, language: string): string {
    // Pattern-aware guidance
    let patternGuidance = '';

    if (issue.type === 'empty_catch') {
        patternGuidance = '\nGuidance: Replace empty catch with either logging, rethrowing, or a clear comment explaining why it is safe to ignore.';
    } else if (issue.type === 'redundant_else') {
        patternGuidance = '\nGuidance: Remove the else block entirely — the return/throw makes it unnecessary.';
    } else if (issue.type === 'bool_comparison') {
        patternGuidance = '\nGuidance: Use the boolean directly (e.g., "if (isActive)" instead of "if (isActive === true)").';
    } else if (issue.type === 'long_params') {
        patternGuidance = '\nGuidance: Group parameters into a single config object or options interface for easier extension.';
    } else if (issue.type === 'condition_chain') {
        patternGuidance = '\nGuidance: Consider a switch statement, object lookup, or strategy pattern for clarity.';
    } else if (issue.type === 'complexity') {
        patternGuidance = '\nGuidance: Extract the most complex branch or section into its own focused helper function.';
    } else if (issue.type === 'length') {
        patternGuidance = '\nGuidance: Identify logical sections and extract 2–3 focused helper functions; preserve the main flow.';
    } else if (issue.type === 'nesting') {
        patternGuidance = '\nGuidance: Use early returns or guard clauses to flatten the structure.';
    }

    return `You are a senior engineer reviewing a specific code quality issue.
Your job is to suggest a targeted, minimal fix for ONE specific issue.
Do NOT rewrite the whole file. Do NOT add new features. Keep the fix scoped and safe.

LANGUAGE: ${language}
ISSUE TYPE: ${issue.type}
ISSUE: ${issue.message}
${issue.name ? `FUNCTION: "${issue.name}"` : ''}${patternGuidance}

CODE SNIPPET:
\`\`\`
${codeSnippet.slice(0, 2000)}
\`\`\`

Respond ONLY in valid JSON with this exact shape — no extra text, no markdown:
{
  "explanation": "<1-2 sentences explaining exactly what the fix does and why it is better>",
  "beforeSnippet": "<the original problematic code section, 5-20 lines max>",
  "afterSnippet": "<the improved version, same structure, minimal changes>",
  "whyItHelps": ["<benefit 1, e.g. Reduces nesting depth>", "<benefit 2>", "<benefit 3 if applicable>"],
  "disclaimer": "Review before applying. This is a structural suggestion, not a guaranteed solution."
}`;
}

export interface ExplainProjectResult {
    status: 'ok' | 'failed';
    aiExplanation: string;
    clusters: { folder: string; architecturalTip: string }[];
    topFixes: { rank: number; title: string; impact: 'High' | 'Medium' | 'Low'; description: string }[];
}

const FAILED_PROJECT_RESULT: ExplainProjectResult = {
    status: 'failed',
    aiExplanation: '',
    clusters: [],
    topFixes: [],
};

const VALID_IMPACTS = new Set(['High', 'Medium', 'Low']);

function isValidExplainProjectPayload(value: unknown): value is {
    aiExplanation: string;
    clusters: { folder: string; architecturalTip: string }[];
    topFixes: { rank: number; title: string; impact: 'High' | 'Medium' | 'Low'; description: string }[];
} {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    const obj = value as Record<string, unknown>;

    if (typeof obj.aiExplanation !== 'string' || obj.aiExplanation.trim().length === 0) {
        return false;
    }

    if (!Array.isArray(obj.clusters)) return false;
    for (const c of obj.clusters) {
        if (!c || typeof c !== 'object' || Array.isArray(c)) return false;
        const cluster = c as Record<string, unknown>;
        if (typeof cluster.folder !== 'string' || cluster.folder.trim().length === 0) return false;
        if (typeof cluster.architecturalTip !== 'string' || cluster.architecturalTip.trim().length === 0) return false;
    }

    if (!Array.isArray(obj.topFixes)) return false;
    for (const f of obj.topFixes) {
        if (!f || typeof f !== 'object' || Array.isArray(f)) return false;
        const fix = f as Record<string, unknown>;
        if (typeof fix.rank !== 'number' || !Number.isFinite(fix.rank)) return false;
        if (typeof fix.title !== 'string' || fix.title.trim().length === 0) return false;
        if (typeof fix.impact !== 'string' || !VALID_IMPACTS.has(fix.impact)) return false;
        if (typeof fix.description !== 'string' || fix.description.trim().length === 0) return false;
    }

    return true;
}

// ─── Provider ─────────────────────────────────────────────────────────────────

export class GroqProvider implements AIProvider {
    async explain(
        metrics: MetricsSummary,
        issues: Issue[],
        score: number,
        context?: { filename?: string; mode?: 'deep' | 'quick'; language?: string }
    ): Promise<string> {
        try {
            const completion = await groq.chat.completions.create({
                model: GROQ_MODEL,
                temperature: 0.2,
                max_tokens: 450,
                messages: [{ role: 'user', content: buildPrompt(metrics, issues, score, context) }],
            });
            return completion.choices[0]?.message?.content
                ?? 'Analysis complete. No additional AI insight available.';
        } catch (err) {
            console.error('Groq explain error:', err);
            return 'AI insight temporarily unavailable. Your metrics-based score above is accurate.';
        }
    }

    async suggestFix(
        issue: Issue,
        codeSnippet: string,
        language: string
    ): Promise<AIFixResponse | null> {
        let raw = '';

        try {
            const completion = await groq.chat.completions.create({
                model: GROQ_MODEL,
                temperature: 0.1,   // lower temp = more deterministic JSON
                max_tokens: 1536,
                messages: [
                    {
                        role: 'system',
                        content: 'Respond ONLY in valid JSON. No markdown. No extra text. No code fences.',
                    },
                    {
                        role: 'user',
                        content: buildSuggestFixPrompt(issue, codeSnippet, language),
                    },
                ],
            });

            const choice = completion.choices[0];
            raw = choice?.message?.content ?? '';

            if (choice?.finish_reason === 'length') {
                console.error(`Groq suggestFix truncated: finish_reason=length, ${raw.length} chars received`);
                return null;
            }

            // Strip any accidental markdown fences before parsing
            const cleaned = raw.replace(/^```[a-z]*\n?/i, '').replace(/```$/i, '').trim();
            const parsed = JSON.parse(cleaned) as AIFixResponse;

            // Validate required fields are present
            if (!parsed.explanation || !parsed.beforeSnippet || !parsed.afterSnippet) {
                console.error('Groq suggestFix: missing required fields in response', parsed);
                return null;
            }

            return parsed;
        } catch (err) {
            console.error(
                `Groq suggestFix error (rawLength=${raw.length}, preview=${JSON.stringify(raw.slice(0, 200))}):`,
                err
            );
            return null;
        }
    }

    async explainProject(
        metrics: MetricsSummary,
        score: number,
        clusters: { folder: string; issueCount: number; categories: string[]; affectedFiles: string[] }[],
        cycles: string[][],
        godFiles: string[],
        unsupportedLanguages: string[] = [],
        skippedFiles: SkippedFile[] = []
    ): Promise<ExplainProjectResult> {
        let raw = '';

        try {
            const prompt = buildExplainProjectPrompt(
                metrics,
                score,
                clusters,
                cycles,
                godFiles,
                unsupportedLanguages,
                skippedFiles
            );

            const completion = await groq.chat.completions.create({
                model: GROQ_MODEL,
                temperature: 0.2,
                max_tokens: 2048,
                messages: [
                    { role: 'system', content: 'Respond ONLY in valid JSON. No markdown. No extra text.' },
                    { role: 'user', content: prompt }
                ]
            });

            const choice = completion.choices[0];
            raw = choice?.message?.content ?? '';

            if (choice?.finish_reason === 'length') {
                console.error(`Groq response truncated: finish_reason=length, ${raw.length} chars received`);
                return FAILED_PROJECT_RESULT;
            }

            const cleaned = raw.replace(/^```[a-z]*\n?/i, '').replace(/```$/i, '').trim();
            const parsed: unknown = JSON.parse(cleaned);

            if (!isValidExplainProjectPayload(parsed)) {
                console.error('Groq explainProject: missing or invalid required fields in response');
                return FAILED_PROJECT_RESULT;
            }

            return {
                status: 'ok',
                aiExplanation: parsed.aiExplanation,
                clusters: parsed.clusters,
                topFixes: parsed.topFixes,
            };
        } catch (err) {
            console.error(
                `Groq explainProject error (rawLength=${raw.length}, preview=${JSON.stringify(raw.slice(0, 200))}):`,
                err
            );
            return FAILED_PROJECT_RESULT;
        }
    }
}
