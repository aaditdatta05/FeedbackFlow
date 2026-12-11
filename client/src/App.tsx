import {
  QueryClient,
  QueryClientProvider,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import {
  ChartNoAxesColumn,
  Check,
  ClipboardList,
  Columns3,
  LogIn,
  LogOut,
  MessageSquareText,
  ListOrdered,
  Shield,
  X,
} from 'lucide-react';
import { useState } from 'react';
import {
  BrowserRouter,
  Link,
  Navigate,
  NavLink,
  Outlet,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router';
import { Analytics } from './Analytics';
import { AuthPage } from './AuthPage';
import { Board } from './Board';
import { FeedbackPage } from './FeedbackPage';
import { Prioritization } from './Prioritization';
import { Roadmap } from './Roadmap';
import { SubmitPage } from './SubmitPage';
import { api, ApiError, useSession } from './data';
import { NoticeContext, useNotice } from './notice';
import { ErrorMessage, Loading } from './ui';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 20_000,
      retry: (count, error) =>
        count < 1 && !(error instanceof ApiError && error.status < 500),
    },
  },
});

function Layout() {
  const session = useSession();
  const client = useQueryClient();
  const location = useLocation();
  const navigate = useNavigate();
  const announce = useNotice();
  const logout = useMutation({
    mutationFn: () => api('/auth/logout', 'POST'),
    onSuccess: () => {
      client.setQueryData(['session'], null);
      client.removeQueries({ queryKey: ['feedback'] });
      navigate('/');
      announce('You signed out.');
    },
  });
  return (
    <div className="workspace">
      <a href="#content" className="skip-link">
        Skip to content
      </a>
      <aside className="sidebar">
        <Link className="brand" to="/">
          <span className="brand-mark">
            <MessageSquareText size={19} strokeWidth={2.4} />
          </span>
          FeedbackFlow
        </Link>
        <nav className="sidebar-nav" aria-label="Workspace">
          <span className="nav-label">Workspace</span>
          <NavLink to="/" end>
            <MessageSquareText size={17} />
            <span>Feedback board</span>
          </NavLink>
          <NavLink to="/my-submissions">
            <ClipboardList size={17} />
            <span>My submissions</span>
          </NavLink>
          <NavLink to="/roadmap">
            <Columns3 size={17} />
            <span>Roadmap</span>
          </NavLink>
          {session.data?.role === 'admin' && (
            <>
              <NavLink to="/admin" end>
                <Shield size={17} />
                <span>Manage feedback</span>
              </NavLink>
              <NavLink to="/admin/prioritization">
                <ListOrdered size={17} />
                <span>Prioritization</span>
              </NavLink>
              <NavLink to="/admin/analytics">
                <ChartNoAxesColumn size={17} />
                <span>Analytics</span>
              </NavLink>
            </>
          )}
        </nav>
        <div className="sidebar-account">
          {session.data ? (
            <>
              <div className="identity">
                <span className="avatar">
                  {session.data.name.trim().slice(0, 1).toUpperCase()}
                </span>
                <span className="identity-text">
                  <strong>{session.data.name}</strong>
                  <small>{session.data.email}</small>
                </span>
              </div>
              <button
                className="button icon-button"
                type="button"
                onClick={() => logout.mutate()}
                disabled={logout.isPending}
                aria-label="Sign out"
                title="Sign out"
              >
                <LogOut size={17} />
              </button>
            </>
          ) : session.isPending ? null : (
            <Link
              className="button secondary sidebar-signin"
              to="/login"
              state={{ from: location.pathname + location.search }}
            >
              <LogIn size={17} />
              Sign in
            </Link>
          )}
          {logout.error && <ErrorMessage error={logout.error} />}
        </div>
      </aside>
      <main id="content" className="main-content" tabIndex={-1}>
        <Outlet />
      </main>
    </div>
  );
}

function RequireSession({ admin = false }: { admin?: boolean }) {
  const session = useSession();
  const location = useLocation();
  if (session.isPending) return <Loading label="Checking your session…" />;
  if (session.error)
    return (
      <ErrorMessage
        error={session.error}
        retry={() => void session.refetch()}
      />
    );
  if (!session.data)
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: location.pathname + location.search }}
      />
    );
  if (admin && session.data.role !== 'admin') {
    return (
      <section className="page">
        <div className="panel empty">
          <h1>Administrator access required</h1>
          <Link to="/" className="button secondary">Back to feedback</Link>
        </div>
      </section>
    );
  }
  return <Outlet />;
}

export function App() {
  const [notice, setNotice] = useState('');
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <NoticeContext.Provider value={setNotice}>
          <Routes>
            <Route element={<Layout />}>
              <Route index element={<Board />} />
              <Route
                path="login"
                element={<AuthPage key="login" mode="login" />}
              />
              <Route
                path="register"
                element={<AuthPage key="register" mode="register" />}
              />
              <Route path="feedback/:id" element={<FeedbackPage />} />
              <Route path="roadmap" element={<Roadmap />} />
              <Route element={<RequireSession admin />}>
                <Route path="admin" element={<Board admin />} />
                <Route path="admin/prioritization" element={<Prioritization />} />
                <Route path="admin/analytics" element={<Analytics />} />
              </Route>
              <Route element={<RequireSession />}>
                <Route path="my-submissions" element={<Board mine />} />
                <Route path="submit" element={<SubmitPage />} />
                <Route
                  path="feedback/:id/edit"
                  element={<SubmitPage editing />}
                />
              </Route>
              <Route
                path="*"
                element={
                  <section className="panel empty">
                    <h1>Page not found</h1>
                    <Link to="/" className="button primary">
                      Go to the feedback board
                    </Link>
                  </section>
                }
              />
            </Route>
          </Routes>
          {notice && (
            <div className="toast" role="status">
              <Check size={18} />
              <span>{notice}</span>
              <button
                type="button"
                className="button icon-button"
                onClick={() => setNotice('')}
                aria-label="Dismiss message"
              >
                <X size={16} />
              </button>
            </div>
          )}
        </NoticeContext.Provider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
