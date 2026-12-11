import { useQuery } from '@tanstack/react-query';
import {
  ArrowDownWideNarrow,
  ChevronDown,
  Inbox,
  ListFilter,
  MessageCircle,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import {
  categories,
  formatDate,
  getPage,
  priorities,
  severities,
  statuses,
  types,
  useSession,
} from './data';
import type { FeedbackItem } from './data';
import { ErrorMessage, Loading, Pagination, Tags, VoteButton } from './ui';

function BoardFilter({
  label,
  value,
  options,
  onChange,
  icon,
}: {
  label: string;
  value: string;
  options: Record<string, string>;
  onChange: (value: string) => void;
  icon?: React.ReactNode;
}) {
  return (
    <div className="select-wrap">
      {icon}
      <select
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {Object.entries(options).map(([value, label]) => (
          <option value={value} key={value}>
            {label}
          </option>
        ))}
      </select>
      <ChevronDown size={14} className="select-chevron" />
    </div>
  );
}

export function Board({ mine = false, admin = false }: { mine?: boolean; admin?: boolean }) {
  const [params, setParams] = useSearchParams();
  const session = useSession();
  const query = new URLSearchParams(params);
  if (mine) query.set('mine', 'true');
  else query.delete('mine');
  const items = useQuery({
    queryKey: ['feedback', 'board', query.toString(), session.data?.id ?? null],
    queryFn: ({ signal }) =>
      getPage<FeedbackItem>(`/feedback?${query}`, signal),
  });
  const filter = (key: string, value: string, replace = false) => {
    const next = new URLSearchParams(params);
    if (key !== 'page') next.delete('page');
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace });
  };
  const activeFilters = [...params.keys()].some(
    (key) => key !== 'sort' && key !== 'page',
  );
  const total = items.data?.meta.total;

  return (
    <div className="page board-page">
      <header className="page-heading">
        <div>
          <h1>{admin ? 'Manage feedback' : mine ? 'My submissions' : 'Feedback board'}</h1>
          <p>
            {admin
              ? 'Review submissions and manage their status, category, and priority.'
              : mine
              ? 'See the ideas, issues, and feedback you’ve shared.'
              : 'Share ideas, report issues, and vote on improvements.'}
          </p>
        </div>
        {!admin && (
          <Link className="button primary" to="/submit">
            <Plus size={19} />
            Submit feedback
          </Link>
        )}
      </header>
      <section className="panel board-panel" aria-label="Feedback results">
        <div className="board-controls">
          <nav aria-label="Feedback type" className="type-tabs">
            {Object.entries({ '': 'All feedback', ...types }).map(
              ([type, label]) => (
                <button
                  key={type}
                  type="button"
                  aria-pressed={(params.get('type') ?? '') === type}
                  onClick={() => filter('type', type)}
                >
                  {label}
                </button>
              ),
            )}
          </nav>
          <div className="filter-bar">
            <div className="search-field">
              <Search size={17} />
              <input
                aria-label="Search feedback"
                type="search"
                placeholder="Search feedback…"
                value={params.get('q') ?? ''}
                maxLength={100}
                onChange={(event) => filter('q', event.target.value, true)}
              />
            </div>
            <BoardFilter
              label="Category"
              value={params.get('category') ?? ''}
              options={{ '': 'All categories', ...categories }}
              onChange={(value) => filter('category', value)}
            />
            <BoardFilter
              label="Status"
              value={params.get('status') ?? ''}
              options={{ '': 'All statuses', ...statuses }}
              onChange={(value) => filter('status', value)}
            />
            <BoardFilter
              label="Sort by"
              icon={<ArrowDownWideNarrow size={15} />}
              value={params.get('sort') ?? ''}
              options={{
                '': 'Newest',
                popular: 'Most popular',
                oldest: 'Oldest',
                updated: 'Recently updated',
              }}
              onChange={(value) => filter('sort', value)}
            />
            <details className="extra-filters">
              <summary>
                <ListFilter size={16} />
                More filters
              </summary>
              <div className="extra-filter-panel">
                <BoardFilter
                  label="Priority"
                  value={params.get('priority') ?? ''}
                  options={{ '': 'Any priority', ...priorities }}
                  onChange={(value) => filter('priority', value)}
                />
                <BoardFilter
                  label="Severity"
                  value={params.get('severity') ?? ''}
                  options={{ '': 'Any severity', ...severities }}
                  onChange={(value) => filter('severity', value)}
                />
              </div>
            </details>
          </div>
        </div>
        {items.data && (
          <div className="results-heading">
            <span>{total === 1 ? '1 submission' : `${total} submissions`}</span>
            {activeFilters && (
              <button
                type="button"
                className="text-button"
                onClick={() => setParams({})}
              >
                <X size={14} />
                Clear filters
              </button>
            )}
          </div>
        )}
        {items.isPending && <Loading label="Loading feedback…" />}
        {items.error && (
          <ErrorMessage
            error={items.error}
            retry={() => void items.refetch()}
          />
        )}
        {items.data?.data.length === 0 && (
          <div className="empty">
            <span className="empty-icon">
              <Inbox size={25} />
            </span>
            <h2>
              {activeFilters ? 'No matching feedback' : 'No feedback yet'}
            </h2>
            <p>
              {activeFilters
                ? 'Try a different search or clear the filters.'
                : 'Start the conversation with an idea, bug report, or suggestion.'}
            </p>
            {activeFilters ? (
              <button
                type="button"
                className="button secondary"
                onClick={() => setParams({})}
              >
                Clear all filters
              </button>
            ) : (
              <Link className="button secondary" to="/submit">
                Submit feedback
              </Link>
            )}
          </div>
        )}
        {items.data && (
          <>
            <ul className="feedback-list">
              {items.data.data.map((item) => (
                <li className="feedback-row" key={item.id}>
                  <VoteButton item={item} signedIn={Boolean(session.data)} />
                  <div className="feedback-main">
                    <Tags item={item} />
                    <h2>
                      <Link to={`/feedback/${item.id}${admin ? '#management' : ''}`}>{item.title}</Link>
                    </h2>
                    <p>{item.description}</p>
                    <div className="row-meta">
                      <span>{categories[item.category]}</span>
                      <time dateTime={item.createdAt}>
                        {formatDate(item.createdAt)}
                      </time>
                    </div>
                  </div>
                  <Link
                    className="comment-link"
                    to={`/feedback/${item.id}#discussion`}
                    aria-label={`${item.commentCount} comments on ${item.title}`}
                  >
                    <MessageCircle size={17} />
                    {item.commentCount}
                  </Link>
                </li>
              ))}
            </ul>
            <Pagination
              page={items.data.meta}
              onPage={(page) => filter('page', String(page))}
            />
          </>
        )}
      </section>
    </div>
  );
}
