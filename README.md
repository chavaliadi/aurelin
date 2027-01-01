# Aurelin 🩺

> Static code analysis and import-graph inspection for single files and project ZIPs.
>
> Deterministic metrics, scores, and dependency-graph checks run first. An LLM then writes plain-language explanations and refactoring notes from those results.
>
> Upload a single file or a ZIP archive. Aurelin parses the source, maps JS/TS imports, checks a small set of security and Next.js patterns, computes weighted maintainability scores, and tracks score/size changes across scans.

---

## 🚀 Key Features

*   **Explainable Scoring & Deductions**: Weighted maintainability score (0–100) from five metric sub-scores, with per-file average weighted deductions and a *What-If Playbook* showing the projected score if each penalty were removed.
*   **Architectural Pattern Recognition**: Heuristic matching for MVC, Repository, Clean/Hexagonal, Event-Driven Queue, Monorepo / Multi-Service Layout, and Next.js App Router, with rule-based confidence scores and evidence strings.
*   **Security Smell Detection**: Pattern-based checks for `eval()` (and `exec()` in Python Quick Mode), `dangerouslySetInnerHTML` (JS/TS Deep Mode only), hardcoded-secret variable assignments, and string-built SQL patterns.
*   **Next.js Framework Audit**: Flags JS/TS files containing `use client` that import server-side database clients (`@prisma/client`, `convex/server`, `pg`, `pg-pool`, `sequelize`, `mongoose`, `mysql2`).
*   **Scan Evolution Deltas**: Compares a project scan against its previous scan in Convex to report changes in score, file count, and line count.
*   **Tarjan's Circular Dependency Detector**: Linear-time strongly connected components (SCC) pass locating circular imports (`A ➔ B ➔ C ➔ A`) in the directed import graph. Import resolution is JavaScript/TypeScript only, so cycle and dead-code analysis cover those files; other languages are reported as not analyzed rather than as clean.
*   **WASM Syntax Gates**: In-process WebAssembly parsers (`web-tree-sitter`) check syntax for Python, Go, Java, C++, Rust, and C# without spawning shell commands.
*   **AST Deep Analysis**: Babel AST traversal for JavaScript/TypeScript measuring cyclomatic complexity, nesting depth, function length, line-window duplication, unused imports, and five structural micro-patterns.
*   **Parent Directory Clustering**: Groups issues by parent directory (non-root folders with 2 or more issues) for sprint tips and prioritized fixes.
*   **Shareable Reports**: Public scan links via Convex with `summary` or `full` visibility controls. Owners always see full details.

---

## 📖 How Aurelin Works

When you upload a single file or a project ZIP, Aurelin runs six stages:

```
[Upload] ➔ [Decompress & Promise Pool] ➔ [Parse & Audit] ➔ [Graph & Cycles] ➔ [Scoring & Deltas] ➔ [AI Explanation] ➔ [Dashboard]
```

### Step 1 — Read the Project
ZIP uploads are decompressed in memory with `adm-zip`. Aurelin skips macOS metadata (`._*`, `__MACOSX/`), configured excluded directories (`node_modules`, `.next`, `dist`, `build`, `.git`, `vendor`, `__pycache__`, `_generated`), and any file whose extension is not in the supported Deep or Quick extension sets (so lock files and binaries are skipped automatically). Files are analyzed with a bounded promise pool (concurrency limit of 6), with caps of 25 MB per ZIP (soft warning above 20 MB), 150 files per scan, and 100 KB per file. Files over the 100 KB limit (or that fail to decompress/analyze) are skipped and listed in the report with their size and reason, and they count against Correctness Gate coverage.

### Step 2 — Parse Every File
For each included file, Aurelin picks a parsing path based on extension:

| Language | Mode | Parser |
| :--- | :--- | :--- |
| **JavaScript / TypeScript** (`.js`, `.ts`, `.jsx`, `.tsx`) | 🔬 Deep | Babel AST Parser (`@babel/parser`) |
| **Python** (`.py`) | ⚡ Quick | Tree-sitter WASM (`tree-sitter-python.wasm`) + regex metrics |
| **Go** (`.go`) | ⚡ Quick | Tree-sitter WASM (`tree-sitter-go.wasm`) + regex metrics |
| **Java** (`.java`) | ⚡ Quick | Tree-sitter WASM (`tree-sitter-java.wasm`) + regex metrics |
| **C++** (`.cpp`, `.cc`, `.cxx`) | ⚡ Quick | Tree-sitter WASM (`tree-sitter-cpp.wasm`) + regex metrics |
| **Rust** (`.rs`) | ⚡ Quick | Tree-sitter WASM (`tree-sitter-rust.wasm`) + regex metrics |
| **C#** (`.cs`) | ⚡ Quick | Tree-sitter WASM (`tree-sitter-c_sharp.wasm`) + regex metrics |

In Deep Mode, Babel converts source text into a syntax tree for metrics and syntax errors. In Quick Mode, `web-tree-sitter` parses the file for syntax errors only, while metrics come from regex-based heuristics in `textAnalyzer.ts`. Additional Quick Mode extensions accepted by ZIP upload (`.c`, `.rb`, `.swift`, `.kt`, `.php`, `.scala`, `.r`, `.m`) run regex metrics without a WASM syntax grammar, so their syntax status is `unknown`.

### Step 3 — Extract Metrics & Audit Rules
Aurelin collects per-file metrics and rule findings:
- **Cyclomatic Complexity**: Base 1 plus decision nodes in AST (Deep Mode) or keyword regex matches (Quick Mode).
- **Block Nesting Depth**: Deepest nested `BlockStatement` in Deep Mode; max of brace depth or 4-space indentation depth in Quick Mode.
- **Function Length**: Line span of each function in Deep Mode; line gap between regex-matched function headers in Quick Mode.
- **Imports Tracking**: Static `import`, `export * from`, named re-exports, literal `require()`, and literal `import()` in Deep Mode; regex import extraction for Python, Go, Java, and C++ in Quick Mode.
- **Code Duplication**: 5-line sliding-window check over trimmed lines longer than 4 characters.
- **Security Smells**: Pattern checks for `eval()` (and `exec()` in Python Quick Mode), `dangerouslySetInnerHTML` (Deep Mode only), hardcoded-secret variable assignments, and string-built SQL.
- **Framework Violations**: Imports of listed database clients inside JS/TS files containing `use client`.

### Step 4 — Build Project Intelligence
After per-file analysis finishes, Aurelin builds a directed dependency graph for JavaScript/TypeScript files (nodes are normalized paths; edges are resolved internal imports):
- Resolves relative paths (`./`, `../`), `tsconfig.json` / `jsconfig.json` `paths` and `baseUrl`, a fallback `@/` root alias, and `/...` root-relative imports.
- Runs Tarjan's SCC algorithm on the directed graph to find circular import loops.
- Flags god files when `(inDegree >= 4 || outDegree >= 8)` and `(totalLines > 150 || maxCyclomaticComplexity > 12)`.
- Flags dead code when a graph-supported file has `inDegree === 0` and does not match an entry-point rule (`app/api/`, `tests/`, `__tests__/`, `scripts/`, `convex/`, `page.tsx`, `layout.tsx`, `route.ts`, `index.*`, `main.*`, `App.*`, `*.test.*`, `*.spec.*`, `*.config.*`, `middleware.*`, `proxy.*`, `instrumentation.*`, `global.d.ts`, `next-env.d.ts`).
- Groups issues by parent directory into folder clusters (non-root folders with 2+ issues).
- Matches folder structures and `package.json` dependencies against heuristic rules to identify architectural patterns with confidence scores.

### Step 5 — Calculate Scores & Deltas
Each file gets a weighted score from 0 to 100 across five sub-scores. Quick Mode scores are capped at `80`, and any file whose syntax check returns `fail` fails the **Correctness Gate** and is capped at `60`. Project scores weight the worst-scoring third of files (`Math.ceil(files / 3)`) at `2x` and the rest at `1x`.

When viewing a saved project with history in Convex, Aurelin compares the current scan against the previous scan to show deltas for score, file count, and line count.

### Step 6 — AI Explanation
Metrics, structural findings, directory clusters, cycles, and god files are sent to Groq (default model `openai/gpt-oss-120b`, configurable via `GROQ_MODEL`). The model produces a summary, per-folder refactoring tips, and prioritized top fixes.

Metrics, scores, and deductions are computed deterministically before the model is called, and the model does not compute them. However, the model's prose is not yet verified against those facts, so it can restate a number inaccurately (see gap `G19` in `docs/PLAN.md`, now fixed, where the AI Insight reported a project score contradicting the deterministic score). Other open gaps in `docs/PLAN.md` (`G17`, `G18`, `G20`) cover contradictory refactoring/strength prose and swallowed Groq errors falling back to generic text that still renders. A grounding check that drops unsupported claims is planned in `docs/PLAN.md` (Phase 3).

---

## 🏗️ System Architecture

### 1. Analysis Pipeline Flow
How files move from upload through parsing, static analysis, AI explanation, and storage:

```mermaid
flowchart TD
    A[ZIP Upload / Code Paste] --> B[API Controller]
    B --> C[Promise Pool Concurrency Limiter]
    C --> D{Analysis Mode}
    D -->|JS/TS| E[Babel Parser]
    D -->|Other supported exts| F[Tree-sitter WASM Parser]
    
    E --> G[Babel AST Traversal]
    F --> H[WASM Syntax & Text Engine]
    
    G --> I[Metrics, Security, & Next.js Audit]
    H --> I
    
    I --> J[Maintainability Scorer]
    J --> K[Dependency Resolver & Tarjan Cycles]
    K --> L[Architecture Patterns & Confidence Engine]
    L --> M[Directory Clustered Aggregator]
    M --> N[Groq AI Explanation & Fixes]
    N --> O[(Convex Database)]
    N --> P[Dashboard UI]
```

### 2. Scoring Pipeline
How per-file scores are calculated before the AI call:

```mermaid
flowchart TD
    A[AST / Text Metrics] --> B["Complexity (30%)"]
    A --> C["Function Length (25%)"]
    A --> D["Nesting Depth (20%)"]
    A --> E["Duplication (15%)"]
    A --> F["Unused Imports (10%)"]
    
    B --> G[Weighted Sum: 0-100]
    C --> G
    D --> G
    E --> G
    F --> G
    
    G --> H{Quick Mode?}
    H -->|Yes| I[Cap at 80]
    H -->|No| J[Uncapped]
    I --> K{Syntax Gate Failed?}
    J --> K
    K -->|Yes| L[Cap at 60]
    K -->|No| M[Final Score & Grade]
    L --> M
    M --> N[AI Writes Explanation from Results]
```

### 3. Dependency Analysis Flow
How the JS/TS import graph identifies cycles, unreferenced files, and god modules:

```mermaid
flowchart TD
    A[JS/TS File List] --> B[Import Path Resolver]
    B --> C[Directed Graph Construction]
    C --> D[Tarjan's DFS SCC Traversal]
    D -->|Cycle Found| E[Circular Imports Finding]
    C --> F[In-Degree Reference Check]
    F -->|0 Incoming AND Not Entry Point| G[Unreferenced Dead Code Finding]
    C --> H[Coupling & Size Check]
    H -->|"(In >= 4 OR Out >= 8) AND (Lines > 150 OR Max Complexity > 12)"| I[God Modules Finding]
```

---

## ⚙️ Detailed Analysis Engine

Aurelin uses two analysis modes depending on file extension:

### 1. 🔬 Deep Mode (JavaScript / TypeScript)
*   **Babel AST Traversal**: Parses `.js`, `.ts`, `.jsx`, and `.tsx` with `@babel/parser` (`errorRecovery: true`).
*   **Nesting Metrics**: Measures the deepest nesting of `BlockStatement` nodes.
*   **Unused Import Identification**: Compares `ImportSpecifier`, `ImportDefaultSpecifier`, and `ImportNamespaceSpecifier` bindings against `Identifier`, `JSXIdentifier`, and `JSXMemberExpression` references.
*   **Micro-patterns**: Flags empty `catch` blocks, redundant `else` after `return`/`throw`, explicit boolean comparisons (`=== true`), functions with more than 5 parameters, and `if`/`else if` chains of 3+ branches.

### 2. ⚡ Quick Mode (Python, Go, Java, C++, Rust, C#, and other accepted extensions)
*   **WASM Syntax Gates**: Loads compiled grammars (`tree-sitter-python.wasm`, `tree-sitter-go.wasm`, `tree-sitter-java.wasm`, `tree-sitter-cpp.wasm`, `tree-sitter-rust.wasm`, `tree-sitter-c_sharp.wasm`) via `web-tree-sitter`.
*   **Syntax Error Tracing**: Walks the syntax tree for `ERROR` nodes and `isMissing()` tokens, keeping up to 10 errors with line and column numbers.
*   **Regex Metric Extraction**: `textAnalyzer.ts` estimates functions, nesting, complexity, duplication, and micro-patterns with regular expressions. Dedicated regex pattern modules in `lib/analyzer/languages/` exist for Python, Go, Java, and C++.
*   **Uncovered Extensions**: Files with `.c`, `.rb`, `.swift`, `.kt`, `.php`, `.scala`, `.r`, or `.m` extensions are accepted in Quick Mode ZIP scans but have no WASM syntax grammar, so their syntax status is `unknown`.

### 3. 🔒 Security Analysis Gate
Pattern-based checks run per file:
*   **Unsafe Execution**: `eval()` in Deep Mode and Quick Mode, plus `exec()` in Python Quick Mode.
*   **XSS Attribute**: `dangerouslySetInnerHTML` JSX attribute in Deep Mode only (not checked in `textAnalyzer.ts`).
*   **Hardcoded Secrets**: Regex matching assignments to `api_key`/`apikey`, `secret`, `token`, `password`, `credential`, or `jwt_secret` with quoted values of 8+ characters (skipping a small allowlist like `true`, `false`, `null`, `undefined`).
*   **SQL Injection Patterns**: Regex matching SQL keywords followed by `${identifier}` template interpolation (Deep Mode) or `+` string concatenation (Quick Mode).

### 4. ⚡ Next.js Framework Audit
*   **Client/Server Boundary Check**: In Deep Mode, if the file text contains `use client`, Aurelin flags imports of `@prisma/client`, `convex/server`, `pg`, `pg-pool`, `sequelize`, `mongoose`, or `mysql2`.
*   **App Router Convention Matching**: In project aggregation (`lib/analyzer/aggregate.ts`), the presence of `app/layout.tsx`, `app/page.tsx`, or `app/route.ts` matches the Next.js App Router pattern.

---

## ⚠️ Known Limits

- The dependency graph (cycles, dead code, god modules) is JavaScript/TypeScript only, resolving `.ts`, `.tsx`, `.d.ts`, `.js`, `.jsx`, `.mjs`, and `.cjs`. Reports name unsupported languages explicitly instead of reporting zero problems. (Note: `/api/analyze-zip` and `/api/analyze` currently send `.mjs` and `.cjs` files through Quick Mode or skip them rather than Babel Deep Mode.)
- The security checks are pattern-based, not a vulnerability scanner. They check four rules: `eval`, `dangerouslySetInnerHTML`, hardcoded secrets, and string-built SQL. Expect false positives (such as a variable named `password` holding a non-secret string) and false negatives for anything obfuscated or indirect. These checks do not replace SAST tooling.
- Quick Mode metrics for Python, Go, Java, C++, Rust, and C# are regex-derived heuristics, not AST-derived, unlike Deep Mode for JavaScript/TypeScript.

---

## 🧮 Scoring Engine

### Deduction Formula
Each metric produces a clamped 0–100 sub-score. Those sub-scores are combined with fixed weights (total = 100%). The table below shows each formula and the maximum points it can remove from the final weighted score:

| Metric | Threshold | Sub-score Formula (clamped 0–100) | Weight / Max Impact |
| :--- | :--- | :--- | :--- |
| **Cyclomatic Complexity** | `> 1` | `100 - (avg_complexity - 1) * 8` | `30%` (max `-30 pts`) |
| **Function Length** | `> 20 lines` | `100 - (avg_lines - 20) * 1.2` | `25%` (max `-25 pts`) |
| **Nesting Depth** | `> 2` | `100 - (max_nesting - 2) * 15` | `20%` (max `-20 pts`) |
| **Duplication** | `> 0%` | `100 - duplication_percentage * 2` | `15%` (max `-15 pts`) |
| **Unused Imports** | `> 0` | `100 - unused_imports * 10` | `10%` (max `-10 pts`) |

Score caps and grade bands:
- **Quick Mode cap**: max `80`.
- **Syntax failure cap (Correctness Gate)**: max `60`.
- **Grades**: `>= 90` Excellent, `>= 70` Good, `>= 50` Fair, `< 50` Critical.

### Concrete Code Example

#### Input (Python — Quick Mode):
```python
def process_data(a, b, c, d, e, f, g):  # 7 parameters
    if a:
        for item in b:
            if c:
                while d:
                    if e:
                        print("Item found:", item)  # 24 spaces -> indent depth 6
```

#### Aurelin Scorecard (calculated from `lib/analyzer/textAnalyzer.ts` & `lib/analyzer/scorer.ts`):
*   **Correctness Gate**: `Pass` (valid Python syntax).
*   **Extracted Metrics**: Avg Complexity: `6` (5 keywords + 1 base), Max Nesting Depth: `6` (24 leading spaces / 4), Function Length: `7` lines, Duplication: `0%`, Unused Imports: skipped (`0` in Quick Mode).
*   **Weighted Sub-scores**:
    *   Complexity: `100 - (6 - 1) * 8 = 60` × `30%` = `18` (`-12 pts`)
    *   Function Length: `100` × `25%` = `25` (`0 pts`)
    *   Nesting Depth: `100 - (6 - 2) * 15 = 40` × `20%` = `8` (`-12 pts`)
    *   Duplication: `100` × `15%` = `15` (`0 pts`)
    *   Unused Imports: `100` × `10%` = `10` (`0 pts`)
*   **Final Maintainability Score**: **76 / 100** (Grade: **Good**, below the Quick Mode cap of `80`).
*   *Note*: `long_params` in `textAnalyzer.ts` requires a parenthesized parameter list of at least 80 characters, so this 21-character signature does not trigger it.

---

## 🔬 Structural Analysis & Algorithms

### 1. Tarjan's Strongly Connected Components (SCC)
*   **What it does**: Finds strongly connected components (cycles and self-loops) in the directed import graph in a single depth-first search pass, in **$O(V + E)$** time.
*   **Why it matters**: Circular dependencies (`A ➔ B ➔ A`) couple modules together, making them harder to test and change independently.

### 2. Promise Pool Concurrency Limiter
*   **What it does**: Runs per-file analysis through a custom promise pool capped at **6 concurrent workers** (`app/api/analyze-zip/route.ts`).
*   **Why it matters**: Bounding concurrency keeps memory and CPU usage predictable during ZIP uploads compared to running all files at once with `Promise.all`.

### 3. Heuristic Architecture Recognizer
Checks directory paths, file names, and `package.json` dependencies in `lib/analyzer/aggregate.ts`:
*   **MVC**: `/controllers/` (+35), `/models/` (+35), `/views/` (+25). Range: **25–95%**.
*   **Repository**: `*repository.*` or `/repositories/` (+60) and DB driver deps such as `prisma`, `@prisma/client`, `pg`, `sequelize`, `mongoose`, `mysql2`, `sqlite3`, `typeorm`, `convex` (+35); reported only when score `>= 40`. Values: **60% or 95%**.
*   **Clean / Hexagonal**: `/entities/` or `/domain/` (+40), `/usecases/` or `/interactors/` (+35), `/adapters/` or `/ports/` (+20). Range: **20–95%**.
*   **Event-Driven Queue**: queue deps (`amqplib`, `bullmq`, `kafkajs`, `mqtt`, `rhea`, `redis`, +60) and `/queues/` or `/events/` or `/subscribers/` (+35). Range: **35–95%**.
*   **Monorepo / Multi-Service Layout**: 2 or more nested `package.json` files (excluding root). Value: **90%**.
*   **Next.js App Router**: presence of `app/layout.tsx`, `app/page.tsx`, or `app/route.ts`. Value: **100%**.

---

## 📂 Project Structure

```
ai-project/
├── app/                    # Next.js App Router pages and API routes (/api/analyze, /api/analyze-zip, etc.)
├── components/             # UI components (score gauge, Mermaid graph, AI insight, modals)
├── convex/                 # Convex schema, auth config, user mutation, scan/delta queries
├── docs/                   # Engineering plan, gap register (PLAN.md), design notes
├── lib/
│   ├── ai/                 # Groq SDK wrapper and AI provider interface
│   ├── db/                 # Per-request Convex client helper for saving scans
│   └── analyzer/           # Core static analysis engine
│       ├── aggregate.ts    # Tarjan SCC, god files, dead code, clustering, patterns, scoring
│       ├── graph.types.ts  # Import graph data contracts
│       ├── honesty.ts      # Unsupported-language notices and grounded-input prompt builder
│       ├── metrics.ts      # JS/TS Babel AST traversal, security rules, Next.js check
│       ├── parser.ts       # Babel parser wrapper
│       ├── resolve.ts      # JS/TS import specifier and tsconfig/jsconfig path resolver
│       ├── scorer.ts       # Weighted scoring formula and issue sorting
│       ├── syntaxCheck.ts  # web-tree-sitter WASM syntax validator
│       ├── textAnalyzer.ts # Regex-based Quick Mode analyzer
│       ├── types.ts        # Shared TypeScript interfaces
│       └── languages/      # Regex pattern modules for Python, Go, Java, and C++
├── scripts/                # copy-wasm.js, smokeTestCorrectness.mjs, test-static-gates.ts
├── test-fixtures/          # Fixtures for graph, correctness, security, and Next.js checks
├── tests/                  # Vitest suite (auth, visibility, resolver, graph, honesty, exclusions)
└── proxy.ts                # Clerk middleware
```

---

## 🛠️ Running Locally

### 1. Clone & Install Dependencies
`npm install` runs `postinstall` (`node scripts/copy-wasm.js`), which copies `tree-sitter.wasm` and the six language grammar `.wasm` files into `public/wasm/`.
```bash
npm install
```

To copy the WASM files manually:
```bash
node scripts/copy-wasm.js
```

### 2. Environment Configuration
Create a `.env.local` file in `ai-project/` (see `.env.example` for comments and optional Clerk settings):
```env
NEXT_PUBLIC_CONVEX_URL=https://<your-project>.convex.cloud
CLERK_JWT_ISSUER_DOMAIN=https://<your-clerk-domain>.clerk.accounts.dev  # Must also be set in the Convex dashboard
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_...
CLERK_SECRET_KEY=sk_test_...
GROQ_API_KEY=gsk_...
GROQ_MODEL=openai/gpt-oss-120b
BLOB_READ_WRITE_TOKEN=vercel_blob_rw_...
```

### 3. Database Sync & Run
```bash
# Push Convex schema
npx convex dev --once

# Run test suite
npm test

# Start development server
npm run dev
```
Open `http://localhost:3000`.

### 4. Continuous Integration
GitHub Actions runs `.github/workflows/ci.yml` on every push to `main` and every pull request targeting `main` using Node 22 on `ubuntu-latest`. It executes `npm ci` (which also runs `postinstall` to copy the tree-sitter WASM files into `public/wasm/`), `npm run lint`, `npx tsc --noEmit`, `npm test`, and `npm run build` in that order. The workflow supplies obviously-fake placeholder values for `GROQ_API_KEY`, `NEXT_PUBLIC_CONVEX_URL`, and `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` so the Next.js build succeeds without real secrets, including on forks.

---

## 📊 Self-Analysis Benchmark

Measured on **2026-12-22** by running Aurelin's analyzer pipeline (`parseCode` → `computeMetrics` → `computeScore` → `applyCorrectnessCap` → `aggregateResults`) via a temporary Vitest test over all `.js`/`.ts`/`.jsx`/`.tsx` files in `lib/` (with root `tsconfig.json` and `package.json` dependencies):

*   **Files analyzed**: `21` (`3,890` lines, `209` functions)
*   **Project score (weighted)**: **90 / 100 — Excellent** (unweighted average file score: `92 / 100`)
*   **Weakest files**:
    *   `lib/analyzer/resolve.ts`: **74 / 100** (`Good`, `476` lines, max complexity `32`, avg `7.2`, max nesting `5`)
    *   `lib/analyzer/metrics.ts`: **79 / 100** (`Good`, `674` lines, max complexity `48`, avg `6.2`, max nesting `4`)
    *   `lib/analyzer/textAnalyzer.ts`: **85 / 100** (`Good`, `474` lines, max complexity `34`, avg `4.8`, max nesting `4`)
*   **God files**: none.
*   **Cycles detected**: none. An earlier scan reported a cycle between `lib/analyzer/languages/index.ts` and the language modules, and `lib/analyzer/types.ts` as a god file; both were false positives from counting `import type` as a dependency edge, fixed in `G22`.

To reproduce, upload a ZIP containing `lib/`, `tsconfig.json` and `package.json` through the Upload ZIP tab. Note that scanning `lib/` alone reports files imported only from `app/` or `components/` as dead code, because the callers are outside the scan.

---

## 🧠 Design Decisions

*   **Why static metrics first?** Computing metrics and scores deterministically gives reproducible results that do not depend on LLM output.
*   **Why WebAssembly?** Running `web-tree-sitter` in-process checks syntax for Python, Go, Java, C++, Rust, and C# without spawning shell processes or requiring compilers on the server.
*   **Why Convex for history?** Convex queries update connected views automatically when scans are saved, without polling or manual page reloads.
*   **Why skip GitHub Cloning/OAuth?** Avoiding GitHub API integration keeps the app from storing OAuth tokens or managing GitHub rate limits.

---

## 🗺️ Roadmap

*   **Phase 1: AST Parser & Weighted Scoring** (implemented in `lib/analyzer/parser.ts`, `metrics.ts`, `scorer.ts`)
*   **Phase 2: Multi-Language ZIP Uploads & Metadata Filters** (implemented in `app/api/analyze-zip/route.ts`)
*   **Phase 3: Convex History, Dashboard Trends, & Shareable Reports** (implemented in `convex/scans.ts`, `app/dashboard/`, `app/scan/[id]/`)
*   **Phase 4: WebAssembly Syntax Gates & Promise Pooling** (implemented in `lib/analyzer/syntaxCheck.ts`, `app/api/analyze-zip/route.ts`)
*   **Phase 5: Pattern Recognition, Security/Next.js Rules, & Scan Deltas** (implemented in `lib/analyzer/aggregate.ts`, `metrics.ts`, `textAnalyzer.ts`, `app/project/page.tsx`)
*   **Open engineering plan**: See `docs/PLAN.md` for open gaps — in particular Phase 3 grounded AI verification (`G17`–`G20`), canvas graph rendering (`Phase 4A`), blast radius (`Phase 4B`), and skipped-file reporting (`Phase 5A`).
*   **Phase 6: VS Code Extension Inline Metrics Sidebar** *(planned — not present in repository)*

---

## 📄 License
MIT — see the [LICENSE](LICENSE) file.
