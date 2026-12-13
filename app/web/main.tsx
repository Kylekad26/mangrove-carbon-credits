import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { setSession, useSession, type Role } from './api.ts';
import Home from './pages/Home.tsx';
import Login from './pages/Login.tsx';
import Registry, { Verify } from './pages/Registry.tsx';
import './style.css';

const Estimate = lazy(() => import('./pages/Estimate.tsx'));
const Review = lazy(() => import('./pages/Review.tsx'));

function Guard({ roles, children }: { roles: Role[]; children: React.ReactNode }) {
  const session = useSession();
  const { pathname } = useLocation();
  if (!session) return <Navigate to="/login" state={{ from: pathname }} replace />;
  if (!roles.includes(session.role)) {
    return <main className="narrow"><h1>Regulators only</h1><p>Sign in with the admin account to open this page.</p></main>;
  }
  return children;
}

function App() {
  const session = useSession();
  return (
    <>
      <header className="top">
        <Link to="/" className="brand"><span className="mark" />BlueChain</Link>
        <nav>
          <NavLink to="/estimate">Estimate</NavLink>
          <NavLink to="/registry">Registry</NavLink>
          {session?.role === 'admin' && <NavLink to="/review">Review</NavLink>}
        </nav>
        {session
          ? <button className="ghost" onClick={() => setSession(null)}>Sign out ({session.role})</button>
          : <Link to="/login" className="button ghost">Sign in</Link>}
      </header>
      <Suspense fallback={<main className="narrow"><p>Loading…</p></main>}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<Login />} />
          <Route path="/estimate" element={<Guard roles={['company', 'admin']}><Estimate /></Guard>} />
          <Route path="/review" element={<Guard roles={['admin']}><Review /></Guard>} />
          <Route path="/registry" element={<Registry />} />
          <Route path="/verify/:siteId" element={<Verify />} />
          <Route path="*" element={<main className="narrow"><h1>Page not found</h1><Link to="/">Go home</Link></main>} />
        </Routes>
      </Suspense>
      <footer>Prototype for Smart India Hackathon PS-25038. Figures are model estimates, not certified measurements.</footer>
    </>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode><BrowserRouter><App /></BrowserRouter></StrictMode>,
);
