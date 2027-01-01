export const MAX_FILE_BYTES = 100 * 1024; // 100 KiB (102,400 bytes)
export const MAX_FILE_LIMIT_LABEL = `${Math.round(MAX_FILE_BYTES / 1024)} KB`;

export function formatByteSize(bytes?: number): string {
    if (bytes === undefined || !Number.isFinite(bytes)) return 'unknown size';
    if (bytes < 1024) return `${bytes} B`;
    return `${(bytes / 1024).toFixed(1)} KB`;
}
