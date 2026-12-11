import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useLocation } from 'react-router';
import { z } from 'zod';
import { api, useSession } from './data';
import type { User } from './data';
import { useNotice } from './notice';
import { ErrorMessage, Field } from './ui';

const password = z
  .string()
  .min(1, 'Enter your password.')
  .refine(
    (value) => new TextEncoder().encode(value).length <= 72,
    'Use at most 72 UTF-8 bytes.',
  );
const credentials = z.object({
  email: z
    .string()
    .trim()
    .max(254)
    .pipe(z.email('Enter a valid email address.')),
  password,
  name: z.string().optional(),
});
const signup = credentials.extend({
  name: z.string().trim().min(1, 'Enter your name.').max(80),
  password: password.refine(
    (value) => value.length >= 12,
    'Use at least 12 characters.',
  ),
});
type Values = z.input<typeof credentials>;

export function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const session = useSession();
  const client = useQueryClient();
  const announce = useNotice();
  const location = useLocation();
  const registering = mode === 'register';
  const from: unknown = location.state?.from;
  const destination =
    typeof from === 'string' &&
    from.startsWith('/') &&
    !from.startsWith('//') &&
    !from.startsWith('/\\') &&
    !/^\/(?:login|register)(?:[/?#]|$)/.test(from)
      ? from
      : '/';
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(registering ? signup : credentials),
  });
  const action = useMutation({
    mutationFn: (values: Values) =>
      api<User>(
        `/auth/${mode}`,
        'POST',
        registering
          ? values
          : { email: values.email, password: values.password },
      ),
    onSuccess: async (user) => {
      await client.cancelQueries({ queryKey: ['session'] });
      client.setQueryData(['session'], user);
      announce(registering ? 'Your account is ready.' : 'You signed in.');
    },
  });
  if (session.data) return <Navigate to={destination} replace />;

  return (
    <div className="auth-page">
      <Link className="back-link" to="/">
        <ArrowLeft size={16} />
        Feedback board
      </Link>
      <section className="panel form-panel">
        <h1>{registering ? 'Create your account' : 'Sign in'}</h1>
        <p className="muted">
          {registering
            ? 'Join the conversation and help shape what comes next.'
            : 'Sign in to submit feedback, vote, and join discussions.'}
        </p>
        <form
          className="form-stack"
          noValidate
          onSubmit={handleSubmit((values) => action.mutate(values))}
        >
          {registering && (
            <Field id="name" label="Name" error={errors.name?.message}>
              <input
                id="name"
                autoComplete="name"
                aria-invalid={Boolean(errors.name)}
                aria-describedby={errors.name ? 'name-error' : undefined}
                {...register('name')}
              />
            </Field>
          )}
          <Field id="email" label="Email address" error={errors.email?.message}>
            <input
              id="email"
              type="email"
              autoComplete="email"
              aria-invalid={Boolean(errors.email)}
              aria-describedby={errors.email ? 'email-error' : undefined}
              {...register('email')}
            />
          </Field>
          <Field
            id="password"
            label="Password"
            error={errors.password?.message}
          >
            <input
              id="password"
              type="password"
              autoComplete={registering ? 'new-password' : 'current-password'}
              aria-invalid={Boolean(errors.password)}
              aria-describedby={errors.password ? 'password-error' : undefined}
              {...register('password')}
            />
          </Field>
          {action.error && <ErrorMessage error={action.error} />}
          <button
            className="button primary full-width"
            disabled={action.isPending}
          >
            {action.isPending
              ? 'Please wait…'
              : registering
                ? 'Create account'
                : 'Sign in'}
            <ArrowRight size={17} />
          </button>
        </form>
        <p className="auth-footer">
          {registering ? 'Already have an account?' : 'New to FeedbackFlow?'}{' '}
          <Link
            to={registering ? '/login' : '/register'}
            state={{ from: destination }}
          >
            {registering ? 'Sign in' : 'Create an account'}
          </Link>
        </p>
      </section>
    </div>
  );
}
