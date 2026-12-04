export function SkeletonGrid({ count = 4 }: { count?: number }) {
  return (
    <section className="account-grid" aria-busy="true" aria-label="Loading verification codes">
      {Array.from({ length: count }).map((_, index) => (
        <div className="account-card account-card--skeleton" key={index} aria-hidden="true">
          <div className="account-top">
            <div className="skeleton-box skeleton-avatar" />
            <div className="skeleton-meta">
              <div className="skeleton-box skeleton-line skeleton-line--lg" />
              <div className="skeleton-box skeleton-line skeleton-line--sm" />
            </div>
          </div>
          <div className="skeleton-code-row">
            <div className="skeleton-box skeleton-code" />
            <div className="skeleton-box skeleton-ring" />
          </div>
          <div className="skeleton-box skeleton-track" />
        </div>
      ))}
    </section>
  );
}
