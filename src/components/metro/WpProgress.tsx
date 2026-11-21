'use client';

/** The Windows Phone progress indicator: five dots swaying left and right in a wave. */
export function WpProgress({ label }: { label: string }) {
  return (
    <div className="wp-progress-wrap" role="status">
      <span className="sr-only">{label}</span>
      <div className="wp-progress" aria-hidden="true"><i /><i /><i /><i /><i /></div>
    </div>
  );
}
