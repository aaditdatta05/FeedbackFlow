import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { FormEvent } from 'react';
import { ApiError, api, categories, priorities, severities, statuses } from './data';
import type { FeedbackDetail } from './data';
import { useNotice } from './notice';
import { ErrorMessage, Field } from './ui';

export function FeedbackManagement({
  item,
  management,
}: {
  item: FeedbackDetail;
  management: NonNullable<FeedbackDetail['management']>;
}) {
  const queryClient = useQueryClient();
  const announce = useNotice();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['feedback'] });
  const save = useMutation({
    mutationFn: (changes: Record<string, string | null>) =>
      api(`/admin/feedback/${item.id}`, 'PATCH', {
        expectedStatus: item.status,
        expectedRevision: management.revision,
        ...changes,
      }),
    onSuccess: async () => {
      await refresh();
      announce('Feedback management updated.');
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const current = {
      status: item.status,
      category: item.category,
      priority: item.priority ?? '',
      severity: item.severity ?? '',
    };
    const changes: Record<string, string | null> = {};
    for (const [field, previous] of Object.entries(current)) {
      const value = fields.get(field);
      if (typeof value === 'string' && value !== previous) changes[field] = value || null;
    }
    if (Object.keys(changes).length) save.mutate(changes);
  }

  function select(
    id: string,
    label: string,
    value: string,
    options: Record<string, string>,
  ) {
    return (
      <Field id={`manage-${id}`} label={label}>
        <select id={`manage-${id}`} name={id} defaultValue={value} disabled={save.isPending}>
          {Object.entries(options).map(([key, text]) => (
            <option key={key} value={key}>{text}</option>
          ))}
        </select>
      </Field>
    );
  }

  const statusOptions = Object.fromEntries(
    [item.status, ...management.allowedNextStatuses].map((status) => [status, statuses[status]]),
  );
  const conflict = save.error instanceof ApiError && save.error.status === 409;
  return (
    <section className="panel discussion" id="management" aria-labelledby="management-title">
      <h2 id="management-title">Manage feedback</h2>
      <form className="form-stack" onSubmit={submit}>
        <div className="form-grid">
          {select('status', 'Status', item.status, statusOptions)}
          {select('category', 'Category', item.category, categories)}
          {select('priority', 'Manual priority', item.priority ?? '', { '': 'Unassigned', ...priorities })}
          {item.type === 'bug-report' &&
            select('severity', 'Bug severity', item.severity ?? '', { '': 'Unassigned', ...severities })}
        </div>
        {save.error && <ErrorMessage error={save.error} />}
        <div className="form-actions">
          {conflict && (
            <button type="button" className="button secondary" onClick={() => void refresh()}>
              Reload feedback
            </button>
          )}
          <button type="submit" className="button primary" disabled={save.isPending || conflict}>
            {save.isPending ? 'Saving…' : 'Save management changes'}
          </button>
        </div>
      </form>
    </section>
  );
}
