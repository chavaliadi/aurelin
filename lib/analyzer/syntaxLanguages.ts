export const SYNTAX_CHECK_LANGUAGE_MAP: Readonly<Record<string, string>> = {
    py: 'python',
    python: 'python',
    go: 'go',
    golang: 'go',
    java: 'java',
    cpp: 'cpp',
    rust: 'rust',
    rs: 'rust',
    'c#': 'c_sharp',
    cs: 'c_sharp',
};

export const SUPPORTED_SYNTAX_LANGUAGES: ReadonlySet<string> = new Set(
    Object.keys(SYNTAX_CHECK_LANGUAGE_MAP)
);

export const SUPPORTED_SYNTAX_DISPLAY_NAMES: readonly string[] = [
    'Python',
    'Go',
    'Java',
    'C++',
    'Rust',
    'C#',
];

export function hasSyntaxCheck(language: string): boolean {
    return SUPPORTED_SYNTAX_LANGUAGES.has(language.toLowerCase());
}
