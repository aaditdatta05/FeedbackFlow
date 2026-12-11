import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { api, useSession } from './data';
import { ErrorMessage, Loading } from './ui';

const metricLabels = {
  submissions: 'Total submissions',
  featureRequests: 'Feature requests',
  bugs: 'Bug reports',
  pending: 'Pending',
  completed: 'Completed',
  votes: 'Total votes',
} as const;

type AnalyticsData = {
  totals: Record<keyof typeof metricLabels, number>;
  mostVotedFeatures: { id: string; title: string; voteCount: number }[];
};

export function AnalyticsContent({
  data,
  pending,
  error,
  retry,
}: {
  data?: AnalyticsData;
  pending: boolean;
  error: Error | null;
  retry: () => void;
}) {
  return (
    <>
      {pending && <Loading label="Loading analytics…" />}
      {error && <ErrorMessage error={error} retry={retry} />}
      {data && (
        <>
          <dl className="analytics-metrics" aria-label="Feedback totals">
            {(Object.keys(metricLabels) as (keyof typeof metricLabels)[]).map((key) => (
              <div key={key} className="panel analytics-metric">
                <dt>{metricLabels[key]}</dt>
                <dd>{data.totals[key].toLocaleString()}</dd>
              </div>
            ))}
          </dl>
          <section className="panel form-panel" aria-labelledby="most-voted">
            <h2 id="most-voted">Most-voted features</h2>
            {data.mostVotedFeatures.length ? (
              <ol className="roadmap-list">
                {data.mostVotedFeatures.map((feature) => (
                  <li key={feature.id}>
                    <Link to={`/feedback/${feature.id}`}>{feature.title}</Link>
                    <p className="muted">{feature.voteCount} {feature.voteCount === 1 ? 'vote' : 'votes'}</p>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="muted">
                {data.totals.submissions === 0
                  ? 'No feedback yet.'
                  : 'No feature requests have votes yet.'}
              </p>
            )}
          </section>
        </>
      )}
    </>
  );
}

export function Analytics() {
  const session = useSession();
  const analytics = useQuery({
    queryKey: ['feedback', 'analytics', session.data?.id],
    queryFn: ({ signal }) => api<AnalyticsData>('/admin/analytics', 'GET', undefined, signal),
  });
  return (
    <div className="page">
      <header className="page-heading">
        <div>
          <h1>Feedback analytics</h1>
          <p>Track submission status and customer demand.</p>
        </div>
      </header>
      <AnalyticsContent
        data={analytics.data}
        pending={analytics.isPending}
        error={analytics.error}
        retry={() => void analytics.refetch()}
      />
    </div>
  );
}
