import { ClerkLoaded, ClerkLoading, SignUp } from '@clerk/nextjs';
import BrandMark from '@/components/BrandMark';

export default function Page() {
  return (
    <main className="auth-page">
      <div className="auth-brand">
        <BrandMark />
        <span>Aurelin</span>
      </div>
      <ClerkLoading>
        <div className="glass-card report-status-card">
          <div className="loading-ring" />
          <p className="report-status-text">Loading sign-up…</p>
        </div>
      </ClerkLoading>
      <ClerkLoaded>
        <SignUp />
      </ClerkLoaded>
    </main>
  );
}
