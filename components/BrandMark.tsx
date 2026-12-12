export default function BrandMark({ size = 16 }: { size?: number }) {
    return (
        <svg
            width={size}
            height={size}
            viewBox="0 0 16 16"
            fill="none"
            aria-hidden="true"
            className="cv-brand-mark"
        >
            <path
                d="M5 2.5H3V13.5H5M11 2.5H13V13.5H11"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="square"
            />
            <circle cx="8" cy="5.5" r="1.5" fill="currentColor" />
            <circle cx="8" cy="10.5" r="1.5" stroke="currentColor" strokeWidth="1.25" />
            <path d="M8 7V9" stroke="currentColor" strokeWidth="1.25" />
        </svg>
    );
}
