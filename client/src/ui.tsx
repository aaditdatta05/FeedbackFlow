import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ArrowUp,
  Check,
  CircleAlert,
  ChevronLeft,
  ChevronRight,
  LoaderCircle,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { api, statuses, types } from './data';
import type { Engagement, FeedbackItem, Page } from './data';

export function ErrorMessage({
  error,
  retry,
}: {
  error: Error;
  retry?: () => void;
}) {
  return (
    <div className="error-message" role="alert">
      <CircleAlert size={17} />
      <span>{error.message}</span>
      {retry && (
        <button type="button" className="text-button" onClick={retry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return (
    <p className="loading" role="status">
      <LoaderCircle className="spinner" size={18} />
      {label}
    </p>
  );
}

export function Field({
  id,
  label,
  error,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children}
      {error && (
        <p className="field-error" id={`${id}-error`} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function Tags({ item }: { item: FeedbackItem }) {
  return (
    <div className="tags">
      <span className={`chip type-${item.type}`}>{types[item.type]}</span>
      <span className={`chip status-${item.status}`}>
        <span className="status-dot" />
        {statuses[item.status]}
      </span>
    </div>
  );
}

export function Pagination({
  page,
  onPage,
}: {
  page: Page;
  onPage: (page: number) => void;
}) {
  if (page.totalPages <= 1 && page.page === 1) return null;
  return (
    <nav className="pagination" aria-label="Pagination">
      <button
        type="button"
        className="button secondary"
        disabled={page.page <= 1}
        onClick={() =>
          onPage(Math.min(page.page - 1, Math.max(1, page.totalPages)))
        }
      >
        <ChevronLeft size={16} />
        Previous
      </button>
      <span>
        Page {page.page} of {Math.max(1, page.totalPages)}
      </span>
      <button
        type="button"
        className="button secondary"
        disabled={page.page >= page.totalPages}
        onClick={() => onPage(page.page + 1)}
      >
        Next
        <ChevronRight size={16} />
      </button>
    </nav>
  );
}

export function VoteButton({
  item,
  signedIn,
}: {
  item: FeedbackItem;
  signedIn: boolean;
}) {
  const queryClient = useQueryClient();
  const location = useLocation();
  const vote = useMutation({
    mutationFn: () =>
      api<Engagement>(
        `/feedback/${item.id}/vote`,
        item.viewerHasVoted ? 'DELETE' : 'PUT',
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['feedback'] }),
  });
  const icon = item.viewerHasVoted ? (
    <Check size={17} />
  ) : (
    <ArrowUp size={17} />
  );
  return (
    <div className="vote-wrap">
      {signedIn ? (
        <button
          type="button"
          className="vote-button"
          aria-pressed={item.viewerHasVoted}
          aria-label={`${item.viewerHasVoted ? 'Remove upvote' : 'Upvote'} (${item.voteCount} votes)`}
          disabled={vote.isPending}
          onClick={() => vote.mutate()}
        >
          {icon}
          <span>{item.voteCount}</span>
        </button>
      ) : (
        <Link
          className="vote-button"
          to="/login"
          state={{ from: location.pathname + location.search }}
          aria-label={`Sign in to upvote (${item.voteCount} votes)`}
        >
          {icon}
          <span>{item.voteCount}</span>
        </Link>
      )}
      {vote.error && (
        <span className="field-error vote-error" role="alert">
          {vote.error.message}
        </span>
      )}
    </div>
  );
}
