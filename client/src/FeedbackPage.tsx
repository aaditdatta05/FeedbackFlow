import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Pencil } from 'lucide-react';
import { useEffect } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import {
  api,
  categories,
  formatDate,
  priorities,
  severities,
  statuses,
  useSession,
} from './data';
import type { FeedbackDetail } from './data';
import { Discussion } from './Discussion';
import { FeedbackManagement } from './FeedbackManagement';
import { ErrorMessage, Loading, Tags, VoteButton } from './ui';

function Information({ item }: { item: FeedbackDetail }) {
  const bug = item.bugDetails;
  const feature = item.featureDetails;
  if (!bug && !feature) return null;
  const fields = bug
    ? [
        ['Steps to reproduce', bug.stepsToReproduce],
        ['Expected behavior', bug.expectedBehavior],
        ['Actual behavior', bug.actualBehavior],
        ['Browser or environment', bug.environment],
      ]
    : [
        ['Problem or use case', feature?.problem],
        ['Expected benefit', feature?.expectedBenefit],
      ];
  return (
    <section className="detail-information">
      <h2>{bug ? 'Bug details' : 'Feature details'}</h2>
      <dl>
        {fields.map(
          ([label, value]) =>
            value && (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ),
        )}
      </dl>
    </section>
  );
}

export function FeedbackPage() {
  const { id } = useParams();
  const { hash } = useLocation();
  const session = useSession();
  const detail = useQuery({
    queryKey: ['feedback', 'detail', id, session.data?.id ?? null],
    queryFn: ({ signal }) =>
      api<FeedbackDetail>(`/feedback/${id}`, 'GET', undefined, signal),
  });
  const isReady = Boolean(detail.data);
  const management = detail.data?.management;
  useEffect(() => {
    if (isReady && (hash === '#discussion' || (management && hash === '#management')))
      document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash, management, isReady]);
  const user = session.data ?? undefined;
  const item = detail.data;

  return (
    <div className="page detail-page">
      <Link className="back-link" to="/">
        <ArrowLeft size={16} />
        Feedback board
      </Link>
      {detail.isPending && <Loading label="Loading feedback…" />}
      {detail.error && (
        <ErrorMessage
          error={detail.error}
          retry={() => void detail.refetch()}
        />
      )}
      {item && (
        <div className="detail-layout">
          <article className="panel detail-card">
            <Tags item={item} />
            <h1>{item.title}</h1>
            <div className="row-meta">
              <span>{item.author.name ?? 'Former member'}</span>
              <time dateTime={item.createdAt}>
                {formatDate(item.createdAt)}
              </time>
            </div>
            <p className="detail-description">{item.description}</p>
            <Information item={item} />
          </article>
          <aside
            className="panel detail-sidebar"
            aria-label="Submission information"
          >
            <div className="detail-vote">
              <VoteButton item={item} signedIn={Boolean(user)} />
              <div>
                <strong>
                  {item.voteCount === 1
                    ? '1 upvote'
                    : `${item.voteCount} upvotes`}
                </strong>
                <small>
                  {item.viewerHasVoted
                    ? 'You voted for this'
                    : 'Show your support'}
                </small>
              </div>
            </div>
            <dl className="fact-list">
              <div>
                <dt>Status</dt>
                <dd>{statuses[item.status]}</dd>
              </div>
              <div>
                <dt>Category</dt>
                <dd>{categories[item.category]}</dd>
              </div>
              {item.priority && (
                <div>
                  <dt>Priority</dt>
                  <dd>{priorities[item.priority]}</dd>
                </div>
              )}
              {item.severity && (
                <div>
                  <dt>Severity</dt>
                  <dd>{severities[item.severity]}</dd>
                </div>
              )}
            </dl>
            {user?.id === item.author.id && item.status === 'submitted' && (
              <Link
                className="button secondary full-width"
                to={`/feedback/${item.id}/edit`}
              >
                <Pencil size={15} />
                Edit feedback
              </Link>
            )}
          </aside>
          <div className="detail-followup">
            {management && (
              <FeedbackManagement
                key={`${item.id}:${management.revision}`}
                item={item}
                management={management}
              />
            )}
            <Discussion key={item.id} feedbackId={item.id} user={user} />
          </div>
        </div>
      )}
    </div>
  );
}
