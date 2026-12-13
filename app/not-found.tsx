import Link from 'next/link';
import { ArrowLeft, FileQuestion } from 'lucide-react';
import BrandMark from '@/components/BrandMark';
import ThemeToggle from '@/components/ThemeToggle';

export default function NotFound() {
  return (
    <main className="analyze-main">
      <nav className="cv-nav">
        <Link href="/" className="cv-nav-logo">
          <BrandMark />
          Aurelin
        </Link>
        <div className="cv-nav-actions">
          <ThemeToggle />
        </div>
      </nav>
      <div className="report-status-wrap">
        <div className="glass-card report-status-card">
          <div className="report-status-icon">
            <FileQuestion size={24} strokeWidth={1.5} />
          </div>
          <h1 className="report-status-title">404 — Page not found</h1>
          <p className="report-status-text">
            The page you are looking for does not exist or has been moved.
          </p>
          <Link href="/" className="nav-back-btn">
            <ArrowLeft size={14} strokeWidth={1.5} /> Back to Aurelin
          </Link>
        </div>
      </div>
    </main>
  );
}
