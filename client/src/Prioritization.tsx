import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router';
import { ApiError, api, getPage, statuses, useSession } from './data';
import { useNotice } from './notice';
import { ErrorMessage, Field, Loading, Pagination } from './ui';

type RankedFeature = {
  id: string;
  title: string;
  status: keyof typeof statuses;
  voteCount: number;
  impact: number | null;
  effort: number | null;
  score: number | null;
};

function AssessmentForm({ item }: { item: RankedFeature }) {
  const queryClient = useQueryClient();
  const announce = useNotice();
  const save = useMutation({
    mutationFn: (assessment: { impact: number | null; effort: number | null }) =>
      api(`/admin/feedback/${item.id}/assessment`, 'PATCH', {
        ...assessment,
        expectedImpact: item.impact,
        expectedEffort: item.effort,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['feedback'] });
      announce('Feature assessment saved.');
    },
  });
  const conflict = save.error instanceof ApiError && save.error.status === 409;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const impact = form.get('impact');
    const effort = form.get('effort');
    save.mutate({ impact: impact ? Number(impact) : null, effort: effort ? Number(effort) : null });
  }

  return (
    <li className="panel form-panel form-stack">
      <div>
        <h2><Link to={`/feedback/${item.id}`}>{item.title}</Link></h2>
        <p className="muted">{statuses[item.status]} · {item.voteCount} {item.voteCount === 1 ? 'vote' : 'votes'}</p>
      </div>
      <p><strong>{item.score === null ? 'Not assessed' : `Score ${item.score.toFixed(2)}`}</strong></p>
      <form className="form-stack" onSubmit={submit}>
        <div className="form-grid">
          <Field id={`impact-${item.id}`} label="Impact">
            <input id={`impact-${item.id}`} name="impact" type="number" min="1" max="5" step="1" defaultValue={item.impact ?? ''} disabled={save.isPending} />
          </Field>
          <Field id={`effort-${item.id}`} label="Effort">
            <input id={`effort-${item.id}`} name="effort" type="number" min="1" max="5" step="1" defaultValue={item.effort ?? ''} disabled={save.isPending} />
          </Field>
        </div>
        {save.error && <ErrorMessage error={save.error} />}
        <div className="form-actions">
          {conflict && (
            <button
              type="button"
              className="button secondary"
              onClick={() => void queryClient.invalidateQueries({ queryKey: ['feedback', 'prioritization'] })}
            >
              Reload assessment
            </button>
          )}
          <button type="submit" className="button primary" disabled={save.isPending || conflict}>
            {save.isPending ? 'Saving…' : 'Save assessment'}
          </button>
        </div>
      </form>
    </li>
  );
}

export function Prioritization() {
  const [page, setPage] = useState(1);
  const session = useSession();
  const ranked = useQuery({
    queryKey: ['feedback', 'prioritization', page, session.data?.id],
    queryFn: ({ signal }) => getPage<RankedFeature>(`/admin/prioritization?page=${page}`, signal),
  });
  return (
    <div className="page narrow-page">
      <header className="page-heading">
        <div>
          <h1>Feature prioritization</h1>
          <p>Rank feature requests by impact, effort, and customer votes.</p>
        </div>
      </header>
      <div className="panel form-panel">
        <p><strong>Score = impact × (1 + ln(1 + votes)) ÷ effort</strong></p>
        <p className="muted">Use whole numbers from 1 to 5. Both inputs are required for a score.</p>
      </div>
      {ranked.isPending && <Loading label="Loading feature requests…" />}
      {ranked.error && <ErrorMessage error={ranked.error} retry={() => void ranked.refetch()} />}
      {ranked.data && (
        <>
          {ranked.data.meta.total === 0 && <p className="panel empty">No feature requests yet.</p>}
          <ol className="form-stack">
            {ranked.data.data.map((item) => (
              <AssessmentForm key={`${item.id}:${item.impact}:${item.effort}`} item={item} />
            ))}
          </ol>
          <Pagination page={ranked.data.meta} onPage={setPage} />
        </>
      )}
    </div>
  );
}
