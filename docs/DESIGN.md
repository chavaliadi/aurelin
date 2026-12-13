# Aurelin Design System

> Credit: Redesign methodology adapted from [unslop](https://x.com/heydamir) by Damir Sokolovsky (CC BY 4.0).

## 1. Visual Direction

- **Product:** Static code-health and architecture analyzer that measures maintainability, syntax correctness, and JS/TS dependency structure for developers.
- **Character:** `exact, calm, structural`.
- **World:** Compiler diagnostics and architectural schematics — matte graphite surfaces, 1px hairlines, and high-contrast ink.
- **Moments:**
  1. **Health Score & Correctness Gate** (`ScoreGauge`, score breakdown, what-if deductions) — clean ring without glow, paired with semantic status color and icon.
  2. **Dependency Graph & Structural Findings** (Mermaid graph / future canvas + cycles, god files, unreferenced files) — quiet framing with semantic accents only where findings exist.
- **Signature:** Tabular monospace (`JetBrains Mono`) for scores, counts, line numbers, and paths, paired with a flat geometric bracket/node mark (`BrandMark`) next to the `Aurelin` wordmark.

---

## 2. Typography

Loaded via `next/font/google` in `app/layout.tsx` (no duplicate CSS `@import`):
- **Interface (`--font-sans`):** `Inter` — weights `400`, `500`, `600`.
- **Monospace (`--font-mono`):** `JetBrains Mono` — weights `400`, `500` (used for code, paths, line numbers, scores, and tabular counts).

### Type Scale
| Role | Size | Line Height | Weight | Tracking |
|---|---|---|---|---|
| Meta / badges / table headers | `12px` | `16px` | `400–500` | `0.01em` |
| Captions / secondary labels | `13px` | `20px` | `400–500` | `0` |
| Body / nav / controls | `14px–15px` | `20px–24px` | `400–500` | `0` |
| Wordmark / section headings | `16px–18px` | `1.25` | `500–600` | `-0.01em` |
| Page title | `24px–28px` | `1.15` | `600` | `-0.02em` |
| Hero headline | `36px–48px` | `1.08` | `600` | `-0.025em` |

Rules:
- Sentence case everywhere (no `text-transform: uppercase` with wide tracking).
- Numeric figures use `font-variant-numeric: tabular-nums`.
- No italic for emphasis.

---

## 3. Color Tokens & Verified WCAG AA Contrast

### Dark Theme (`:root`)
| Token | Value | Role |
|---|---|---|
| `--bg` | `#0f0f10` | Page background |
| `--bg-elevated` | `#141415` | Recessed / code editor background |
| `--surface` | `#19191b` | Card / panel surface |
| `--surface-raised` | `#232325` | Raised inputs, active tabs, hover surface |
| `--border` | `rgba(237, 237, 237, 0.08)` | Default 1px hairline |
| `--border-strong` | `rgba(237, 237, 237, 0.16)` | Interactive / focus border |
| `--text` | `#ededed` | Primary ink |
| `--text-secondary` | `#a1a1a6` | Secondary descriptions & labels |
| `--text-muted` | `#8e8e95` | Meta, timestamps, muted icons |
| `--cta-bg` | `#ededed` | Primary ink CTA background |
| `--cta-text` | `#0f0f10` | Primary ink CTA text |
| `--accent` | `#60a5fa` | Cobalt text/focus/active indicator |
| `--accent-solid` | `#3b82f6` | Cobalt graph/fill accent |
| `--accent-soft` | `rgba(59, 130, 246, 0.12)` | Cobalt tinted fill |
| `--accent-border` | `rgba(96, 165, 250, 0.35)` | Cobalt hairline |
| `--success` | `#4cc38a` | Pass / healthy text & stroke |
| `--success-soft` | `rgba(76, 195, 138, 0.12)` | Pass tinted fill |
| `--success-border` | `rgba(76, 195, 138, 0.32)` | Pass hairline |
| `--warn` | `#eab308` | Warning / fair text & stroke |
| `--warn-soft` | `rgba(234, 179, 8, 0.12)` | Warning tinted fill |
| `--warn-border` | `rgba(234, 179, 8, 0.32)` | Warning hairline |
| `--danger` | `#f87171` | Fail / critical text & stroke |
| `--danger-soft` | `rgba(248, 113, 113, 0.12)` | Fail tinted fill |
| `--danger-border` | `rgba(248, 113, 113, 0.32)` | Fail hairline |

### Light Theme (`[data-theme="light"]`)
| Token | Value | Role |
|---|---|---|
| `--bg` | `#fafafa` | Page background |
| `--bg-elevated` | `#f4f4f5` | Recessed / code editor background |
| `--surface` | `#ffffff` | Card / panel surface |
| `--surface-raised` | `#f4f4f5` | Raised inputs, active tabs, hover surface |
| `--border` | `rgba(23, 23, 23, 0.09)` | Default 1px hairline |
| `--border-strong` | `rgba(23, 23, 23, 0.18)` | Interactive / focus border |
| `--text` | `#171717` | Primary ink |
| `--text-secondary` | `#525252` | Secondary descriptions & labels |
| `--text-muted` | `#666666` | Meta, timestamps, muted icons |
| `--cta-bg` | `#171717` | Primary ink CTA background |
| `--cta-text` | `#ffffff` | Primary ink CTA text |
| `--accent` | `#2563eb` | Cobalt text/focus/active indicator |
| `--accent-solid` | `#2563eb` | Cobalt graph/fill accent |
| `--accent-soft` | `rgba(37, 99, 235, 0.08)` | Cobalt tinted fill |
| `--accent-border` | `rgba(37, 99, 235, 0.28)` | Cobalt hairline |
| `--success` | `#15803d` | Pass / healthy text & stroke |
| `--success-soft` | `rgba(21, 128, 61, 0.09)` | Pass tinted fill |
| `--success-border` | `rgba(21, 128, 61, 0.26)` | Pass hairline |
| `--warn` | `#b45309` | Warning / fair text & stroke |
| `--warn-soft` | `rgba(180, 83, 9, 0.09)` | Warning tinted fill |
| `--warn-border` | `rgba(180, 83, 9, 0.26)` | Warning hairline |
| `--danger` | `#b91c1c` | Fail / critical text & stroke |
| `--danger-soft` | `rgba(185, 28, 28, 0.09)` | Fail tinted fill |
| `--danger-border` | `rgba(185, 28, 28, 0.26)` | Fail hairline |

### Computed WCAG AA Contrast Ratios (Target: `>= 4.5:1`)
| Foreground | Dark vs `--bg` / `--surface` / `--surface-raised` | Light vs `--bg` / `--surface` / `--surface-raised` |
|---|---|---|
| `--text` | `16.36` / `15.00` / `13.40` | `17.18` / `17.93` / `16.31` |
| `--text-secondary` | `7.45` / `6.82` / `6.10` | `7.49` / `7.81` / `7.11` |
| `--text-muted` | `5.89` / `5.39` / `4.82` | `5.50` / `5.74` / `5.22` |
| `--accent` | `7.54` / `6.90` / `6.17` | `4.95` / `5.17` / `4.70` |
| `--success` | `8.65` / `7.93` / `7.08` | `4.81` / `5.02` / `4.56` |
| `--warn` | `9.99` / `9.15` / `8.18` | `4.81` / `5.02` / `4.57` |
| `--danger` | `6.93` / `6.35` / `5.67` | `6.20` / `6.47` / `5.89` |
| Primary CTA (`--cta-text` on `--cta-bg`) | `16.36` | `17.93` |

---

## 4. Spacing, Radii, Depth, Icons & Motion

- **Spacing scale (4px grid):** `4, 8, 12, 16, 20, 24, 32, 40, 48, 64` (`--space-1`..`--space-16`).
- **Radii:** `--radius-xs: 4px` (keycaps), `--radius-sm: 6px` (tags), `--radius-md: 8px` (inputs/buttons), `--radius-lg: 12px` (cards), `--radius-xl: 16px` (modals/panels).
- **Depth:** Dark theme uses surface steps + 1px hairlines (no colored glows or shadows). Light theme uses `--shadow-sm: 0 1px 2px rgba(0, 0, 0, 0.04)` and `--shadow-md: 0 8px 24px rgba(0, 0, 0, 0.08)` for modals.
- **Icons:** `lucide-react` exclusively (`16px` default, `14px` inside compact badges, `strokeWidth={1.5}`). Zero emoji in UI.
- **Motion:** Single easing `--ease-out: cubic-bezier(0.22, 1, 0.36, 1)`; `--dur-fast: 150ms` (hover/press/focus), `--dur-mid: 200ms` (modals/popovers). Explicit property transitions only (no `transition: all`).

---

## 5. Legacy Variable Aliases *(remove in Pass 4)*

The following legacy aliases remain in `app/globals.css` during Passes 1–3 so pages not yet redesigned (`project`, `scan/[id]`, `dashboard`) continue working without regressions:
- `--bg-2` → `var(--bg-elevated)` *(remove in Pass 4)*
- `--code-text` → `var(--text)` *(remove in Pass 4)*
- `--code-placeholder` → `var(--text-muted)` *(remove in Pass 4)*
- `--accent-glow` → `var(--accent-soft)` *(remove in Pass 4)*
- `--nav-bg` → `var(--bg)` *(remove in Pass 4)*
- `--bg-card` → `var(--surface)` *(remove in Pass 4)*
- `--bg-card-hover` → `var(--surface-raised)` *(remove in Pass 4)*
