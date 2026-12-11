import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageCircle, Pencil, Send, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router';
import { api, formatDate, getPage } from './data';
import type { Comment, User } from './data';
import { useNotice } from './notice';
import { ErrorMessage, Field, Loading, Pagination } from './ui';

function CommentForm({
  id,
  initial = '',
  pending,
  submit,
  cancel,
}: {
  id: string;
  initial?: string;
  pending: boolean;
  submit: (value: string) => void;
  cancel?: () => void;
}) {
  const [value, setValue] = useState(initial);
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (value.trim()) submit(value.trim());
  };
  return (
    <form className="comment-form" onSubmit={save}>
      <Field id={id} label={cancel ? 'Edit comment' : 'Add a comment'}>
        <textarea
          required
          id={id}
          maxLength={2000}
          rows={3}
          value={value}
          placeholder="Share your thoughts…"
          onChange={(event) => setValue(event.target.value)}
        />
      </Field>
      <div className="form-actions">
        {cancel && (
          <button type="button" className="button secondary" onClick={cancel}>
            Cancel
          </button>
        )}
        <button className="button primary" disabled={pending || !value.trim()}>
          <Send size={15} />
          {pending ? 'Saving…' : cancel ? 'Save comment' : 'Post comment'}
        </button>
      </div>
    </form>
  );
}

function CommentRow({
  comment,
  user,
  onRemoved,
}: {
  comment: Comment;
  user?: User;
  onRemoved: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const queryClient = useQueryClient();
  const announce = useNotice();
  const edit = useMutation({
    mutationFn: (content: string) =>
      api(`/comments/${comment.id}`, 'PATCH', { content }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['feedback'] });
      setEditing(false);
      announce('Comment updated.');
    },
  });
  const remove = useMutation({
    mutationFn: () => api(`/comments/${comment.id}`, 'DELETE'),
    onSuccess: async () => {
      onRemoved();
      await queryClient.invalidateQueries({ queryKey: ['feedback'] });
      announce('Comment deleted.');
    },
  });
  const name = comment.author?.name ?? 'Former member';
  const own = Boolean(user && comment.author?.id === user.id);
  const error = edit.error ?? remove.error;
  return (
    <li className="comment-row">
      <span className="avatar comment-avatar" aria-hidden="true">
        {name.slice(0, 1).toUpperCase()}
      </span>
      <div className="comment-content">
        <div className="comment-top">
          <strong>{name}</strong>
          <time dateTime={comment.createdAt}>
            {formatDate(comment.createdAt)}
          </time>
        </div>
        {editing ? (
          <CommentForm
            id={`comment-${comment.id}`}
            initial={comment.content}
            pending={edit.isPending}
            submit={(value) => edit.mutate(value)}
            cancel={() => setEditing(false)}
          />
        ) : (
          <p>{comment.content}</p>
        )}
        {error && <ErrorMessage error={error} />}
      </div>
      {(own || user?.role === 'admin') && (
        <div className="comment-actions">
          {own && !editing && (
            <button
              className="button icon-button"
              type="button"
              aria-label="Edit comment"
              title="Edit comment"
              onClick={() => setEditing(true)}
            >
              <Pencil size={15} />
            </button>
          )}
          <button
            className="button icon-button"
            type="button"
            aria-label="Delete comment"
            title="Delete comment"
            disabled={remove.isPending || edit.isPending}
            onClick={() => {
              if (window.confirm('Delete this comment?')) remove.mutate();
            }}
          >
            <Trash2 size={15} />
          </button>
        </div>
      )}
    </li>
  );
}

export function Discussion({
  feedbackId,
  user,
}: {
  feedbackId: string;
  user?: User;
}) {
  const [page, setPage] = useState(1);
  const queryClient = useQueryClient();
  const announce = useNotice();
  const comments = useQuery({
    queryKey: ['feedback', 'comments', feedbackId, page],
    queryFn: ({ signal }) =>
      getPage<Comment>(`/feedback/${feedbackId}/comments?page=${page}`, signal),
  });
  const post = useMutation({
    mutationFn: (content: string) =>
      api<Comment>(`/feedback/${feedbackId}/comments`, 'POST', { content }),
    onSuccess: async () => {
      setPage(1);
      await queryClient.invalidateQueries({ queryKey: ['feedback'] });
      announce('Comment posted.');
    },
  });
  return (
    <section
      className="panel discussion"
      id="discussion"
      aria-labelledby="discussion-title"
    >
      <h2 id="discussion-title">
        <MessageCircle size={19} />
        Discussion
      </h2>
      {user ? (
        <CommentForm
          key={post.data?.id ?? 'new'}
          id="new-comment"
          pending={post.isPending}
          submit={(value) => post.mutate(value)}
        />
      ) : (
        <p className="muted">
          <Link
            className="text-link"
            to="/login"
            state={{ from: `/feedback/${feedbackId}#discussion` }}
          >
            Sign in
          </Link>{' '}
          to add a comment.
        </p>
      )}
      {post.error && <ErrorMessage error={post.error} />}
      {comments.isPending && <Loading label="Loading comments…" />}
      {comments.error && (
        <ErrorMessage
          error={comments.error}
          retry={() => void comments.refetch()}
        />
      )}
      {comments.data?.data.length === 0 && (
        <p className="muted discussion-empty">No comments yet.</p>
      )}
      {comments.data && (
        <>
          <ul className="comments-list">
            {comments.data.data.map((comment) => (
              <CommentRow
                key={comment.id}
                comment={comment}
                user={user}
                onRemoved={() => {
                  if (page > 1 && comments.data.data.length === 1)
                    setPage(page - 1);
                }}
              />
            ))}
          </ul>
          <Pagination page={comments.data.meta} onPage={setPage} />
        </>
      )}
    </section>
  );
}
