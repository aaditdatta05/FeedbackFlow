import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { api, categories, formatDate, statuses, types } from './data';
import type { Category, FeedbackType } from './data';
import { ErrorMessage, Loading } from './ui';

type RoadmapColumn = {
  status: 'planned' | 'in-progress' | 'completed';
  items: {
    id: string;
    title: string;
    description: string;
    type: FeedbackType;
    category: Category;
    voteCount: number;
    updatedAt: string;
  }[];
};

export function Roadmap() {
  const roadmap = useQuery({
    queryKey: ['feedback', 'roadmap'],
    queryFn: ({ signal }) => api<RoadmapColumn[]>('/roadmap', 'GET', undefined, signal),
    staleTime: 0,
  });

  return (
    <div className="page">
      <header className="page-heading">
        <div>
          <h1>Public roadmap</h1>
          <p>See which submissions are planned, in progress, and completed.</p>
        </div>
      </header>
      {roadmap.isPending && <Loading label="Loading roadmap…" />}
      {roadmap.error && <ErrorMessage error={roadmap.error} retry={() => void roadmap.refetch()} />}
      {roadmap.data && (
        <div className="roadmap-columns">
          {roadmap.data.map(({ status, items }) => (
            <section className="panel roadmap-column" key={status} aria-labelledby={`roadmap-${status}`}>
              <h2 id={`roadmap-${status}`}>{statuses[status]}</h2>
              {items.length === 0 ? (
                <p className="muted">No submissions.</p>
              ) : (
                <ul className="roadmap-list">
                  {items.map((item) => (
                    <li key={item.id}>
                      <p className="row-meta">{types[item.type]} · {categories[item.category]}</p>
                      <Link to={`/feedback/${item.id}`}>{item.title}</Link>
                      <p className="muted">{item.description}</p>
                      <div className="row-meta">
                        <span>{item.voteCount} {item.voteCount === 1 ? 'vote' : 'votes'}</span>
                        <time dateTime={item.updatedAt}>Updated {formatDate(item.updatedAt)}</time>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
