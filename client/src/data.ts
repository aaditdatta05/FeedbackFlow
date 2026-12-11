import { useQuery } from '@tanstack/react-query';

export const types = {
  'feature-request': 'Feature request',
  'bug-report': 'Bug report',
  'general-feedback': 'General feedback',
};
export const categories = {
  account: 'Account',
  dashboard: 'Dashboard',
  integrations: 'Integrations',
  reporting: 'Reporting',
  usability: 'Usability',
  other: 'Other',
};
export const statuses = {
  submitted: 'Submitted',
  'under-review': 'Under review',
  planned: 'Planned',
  'in-progress': 'In progress',
  completed: 'Completed',
  rejected: 'Rejected',
};
export const priorities = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  urgent: 'Urgent',
};
export const severities = {
  minor: 'Minor',
  moderate: 'Moderate',
  major: 'Major',
  critical: 'Critical',
};

export type FeedbackType = keyof typeof types;
export type Category = keyof typeof categories;
export type Person = { id: string; name: string | null };
export type User = Person & {
  name: string;
  email: string;
  role: 'user' | 'admin';
};
export type Engagement = {
  voteCount: number;
  commentCount: number;
  viewerHasVoted: boolean;
};
export type FeedbackItem = Engagement & {
  id: string;
  title: string;
  description: string;
  type: FeedbackType;
  category: Category;
  status: keyof typeof statuses;
  priority?: keyof typeof priorities;
  severity?: keyof typeof severities;
  createdAt: string;
  updatedAt: string;
};
export type BugDetails = {
  stepsToReproduce: string;
  expectedBehavior: string;
  actualBehavior: string;
  environment?: string;
};
export type FeatureDetails = { problem: string; expectedBenefit: string };
export type FeedbackDetail = FeedbackItem & {
  author: Person;
  management?: {
    allowedNextStatuses: FeedbackItem['status'][];
    revision: number;
  };
  bugDetails?: BugDetails;
  featureDetails?: FeatureDetails;
};
export type Comment = {
  id: string;
  feedbackId: string;
  content: string;
  author: Person | null;
  createdAt: string;
  updatedAt: string;
};
export type Page = {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
};

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function request<T>(
  path: string,
  method = 'GET',
  body?: unknown,
  signal?: AbortSignal,
) {
  const response = await fetch(`/api/v1${path}`, {
    method,
    signal,
    credentials: 'same-origin',
    headers:
      body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.success) {
    throw new ApiError(
      result?.error?.message ?? 'The service is temporarily unavailable.',
      response.status,
    );
  }
  return result as T;
}

export async function api<T>(
  path: string,
  method?: string,
  body?: unknown,
  signal?: AbortSignal,
) {
  return (await request<{ data: T }>(path, method, body, signal)).data;
}

export function getPage<T>(path: string, signal?: AbortSignal) {
  return request<{ data: T[]; meta: Page }>(path, 'GET', undefined, signal);
}

export function useSession() {
  return useQuery({
    queryKey: ['session'],
    queryFn: async ({ signal }) => {
      try {
        return await api<User>('/auth/me', 'GET', undefined, signal);
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null;
        throw error;
      }
    },
    retry: false,
  });
}

const dates = new Intl.DateTimeFormat(undefined, {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
});
export function formatDate(value: string) {
  return dates.format(new Date(value));
}
