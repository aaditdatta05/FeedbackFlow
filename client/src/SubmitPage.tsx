import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useForm, useWatch } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router';
import { z } from 'zod';
import { api, categories, types, useSession } from './data';
import type { Category, FeedbackDetail, FeedbackType } from './data';
import { useNotice } from './notice';
import { ErrorMessage, Field, Loading } from './ui';

const bugFields = {
  stepsToReproduce: 'Steps to reproduce',
  expectedBehavior: 'Expected behavior',
  actualBehavior: 'Actual behavior',
  environment: 'Browser or environment (optional)',
} as const;
const featureFields = {
  problem: 'Problem or use case',
  expectedBenefit: 'Expected benefit',
} as const;
const required = (label: string, limit: number) =>
  z.string().trim().min(1, `${label} is required.`).max(limit);
const draftSchema = z
  .object({
    type: z.enum(Object.keys(types) as FeedbackType[]),
    category: z.enum(Object.keys(categories) as Category[]),
    title: required('Title', 120),
    description: required('Description', 3000),
    stepsToReproduce: z.string().trim().max(2000),
    expectedBehavior: z.string().trim().max(1000),
    actualBehavior: z.string().trim().max(1000),
    environment: z.string().trim().max(300),
    problem: z.string().trim().max(1500),
    expectedBenefit: z.string().trim().max(1500),
  })
  .superRefine((draft, context) => {
    const fields =
      draft.type === 'bug-report'
        ? (['stepsToReproduce', 'expectedBehavior', 'actualBehavior'] as const)
        : draft.type === 'feature-request'
          ? (['problem', 'expectedBenefit'] as const)
          : [];
    for (const field of fields)
      if (!draft[field])
        context.addIssue({
          code: 'custom',
          path: [field],
          message: `${{ ...bugFields, ...featureFields }[field]} is required.`,
        });
  });
type Draft = z.input<typeof draftSchema>;

function draftFor(item?: FeedbackDetail): Draft {
  return {
    type: item?.type ?? 'feature-request',
    category: item?.category ?? 'other',
    title: item?.title ?? '',
    description: item?.description ?? '',
    stepsToReproduce: item?.bugDetails?.stepsToReproduce ?? '',
    expectedBehavior: item?.bugDetails?.expectedBehavior ?? '',
    actualBehavior: item?.bugDetails?.actualBehavior ?? '',
    environment: item?.bugDetails?.environment ?? '',
    problem: item?.featureDetails?.problem ?? '',
    expectedBenefit: item?.featureDetails?.expectedBenefit ?? '',
  };
}

function feedbackPayload(draft: Draft, initial?: Draft) {
  function collect(keys: (keyof Draft)[]) {
    return Object.fromEntries(
      keys
        .filter((key) => !initial || initial[key] !== draft[key])
        .map((key) => [key, draft[key]]),
    );
  }
  const details =
    draft.type === 'bug-report'
      ? collect([
          'stepsToReproduce',
          'expectedBehavior',
          'actualBehavior',
          'environment',
        ])
      : draft.type === 'feature-request'
        ? collect(['problem', 'expectedBenefit'])
        : {};
  const key = draft.type === 'bug-report' ? 'bugDetails' : 'featureDetails';
  return {
    ...(!initial ? { type: draft.type } : {}),
    ...collect(['title', 'description', 'category']),
    ...(Object.keys(details).length ? { [key]: details } : {}),
  };
}

function SubmissionForm({ item }: { item?: FeedbackDetail }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const announce = useNotice();
  const initial = draftFor(item);
  const cancel = item ? `/feedback/${item.id}` : '/';
  const {
    register,
    handleSubmit,
    control,
    formState: { errors },
  } = useForm<Draft>({
    defaultValues: initial,
    resolver: zodResolver(draftSchema),
  });
  const type = useWatch({ control, name: 'type' });
  const save = useMutation({
    mutationFn: (draft: Draft) => {
      const body = feedbackPayload(draft, item ? initial : undefined);
      if (item && Object.keys(body).length === 0) return Promise.resolve(item);
      return api<FeedbackDetail>(
        item ? `/feedback/${item.id}` : '/feedback',
        item ? 'PATCH' : 'POST',
        body,
      );
    },
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: ['feedback'] });
      navigate(`/feedback/${result.id}`);
      announce(item ? 'Feedback updated.' : 'Feedback submitted.');
    },
  });

  const textArea = (
    field: keyof typeof bugFields | keyof typeof featureFields | 'description',
    label: string,
    rows = 3,
  ) => (
    <Field key={field} id={field} label={label} error={errors[field]?.message}>
      <textarea
        id={field}
        rows={rows}
        aria-invalid={Boolean(errors[field])}
        aria-describedby={errors[field] ? `${field}-error` : undefined}
        {...register(field)}
      />
    </Field>
  );
  const typeOptions = Object.entries(types).map(([value, label]) => (
    <option key={value} value={value}>
      {label}
    </option>
  ));

  return (
    <div className="page narrow-page">
      <Link className="back-link" to={cancel}>
        <ArrowLeft size={16} />
        {item ? 'Back to feedback' : 'Feedback board'}
      </Link>
      <header className="page-heading">
        <div>
          <h1>{item ? 'Edit feedback' : 'Submit feedback'}</h1>
          <p>
            {item
              ? 'Update the details of your submission.'
              : 'Share a feature idea, report a bug, or tell us what’s working.'}
          </p>
        </div>
      </header>
      <form
        className="panel form-panel form-stack"
        noValidate
        onSubmit={handleSubmit((draft) => save.mutate(draft))}
      >
        <div className="form-grid">
          <Field id="type" label="Type" error={errors.type?.message}>
            {item ? (
              <>
                <input type="hidden" {...register('type')} />
                <select id="type" disabled value={item.type}>
                  {typeOptions}
                </select>
              </>
            ) : (
              <select id="type" {...register('type')}>
                {typeOptions}
              </select>
            )}
          </Field>
          <Field
            id="category"
            label="Category"
            error={errors.category?.message}
          >
            <select id="category" {...register('category')}>
              {Object.entries(categories).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field id="title" label="Title" error={errors.title?.message}>
          <input
            id="title"
            placeholder="Give your feedback a clear title"
            aria-invalid={Boolean(errors.title)}
            aria-describedby={errors.title ? 'title-error' : undefined}
            {...register('title')}
          />
        </Field>
        {textArea('description', 'Description')}
        {type === 'bug-report' && (
          <fieldset className="form-stack">
            <legend>Bug details</legend>
            {(Object.keys(bugFields) as (keyof typeof bugFields)[])
              .filter((field) => field !== 'environment')
              .map((field) => textArea(field, bugFields[field]))}
            <Field
              id="environment"
              label={bugFields.environment}
              error={errors.environment?.message}
            >
              <input id="environment" {...register('environment')} />
            </Field>
          </fieldset>
        )}
        {type === 'feature-request' && (
          <fieldset className="form-stack">
            <legend>Feature details</legend>
            {(Object.keys(featureFields) as (keyof typeof featureFields)[]).map(
              (field) => textArea(field, featureFields[field]),
            )}
          </fieldset>
        )}
        {save.error && <ErrorMessage error={save.error} />}
        <div className="form-actions">
          <Link to={cancel} className="button secondary">
            Cancel
          </Link>
          <button className="button primary" disabled={save.isPending}>
            {save.isPending
              ? 'Saving…'
              : item
                ? 'Save changes'
                : 'Submit feedback'}
            <ArrowRight size={17} />
          </button>
        </div>
      </form>
    </div>
  );
}

export function SubmitPage({ editing = false }: { editing?: boolean }) {
  const session = useSession();
  const { id } = useParams();
  const detail = useQuery({
    queryKey: ['feedback', 'detail', id, session.data?.id ?? null],
    queryFn: ({ signal }) =>
      api<FeedbackDetail>(`/feedback/${id}`, 'GET', undefined, signal),
    enabled: editing && Boolean(id),
  });
  if (!editing) return <SubmissionForm />;
  if (detail.error)
    return (
      <div className="page">
        <ErrorMessage
          error={detail.error}
          retry={() => void detail.refetch()}
        />
      </div>
    );
  if (!detail.data)
    return (
      <div className="page">
        <Loading label="Loading submission…" />
      </div>
    );
  if (
    detail.data.author.id !== session.data?.id ||
    detail.data.status !== 'submitted'
  )
    return (
      <div className="page narrow-page">
        <section className="panel empty">
          <h1>Feedback can’t be edited</h1>
          <p>
            Only the author can edit a submission while its status is Submitted.
          </p>
          <Link className="button secondary" to={`/feedback/${id}`}>
            Back to feedback
          </Link>
        </section>
      </div>
    );
  return <SubmissionForm key={detail.data.id} item={detail.data} />;
}
