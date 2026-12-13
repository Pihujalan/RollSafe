import { useEffect } from "react";
import { Link, NavLink, Route, Routes, useLocation, useMatch } from "react-router";
import { Empty } from "./components/States";
import { CheckPage } from "./pages/CheckPage";
import { CollectionsPage } from "./pages/CollectionsPage";
import { HistoryPage } from "./pages/HistoryPage";
import { ResultPage } from "./pages/ResultPage";

export function App() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <>
      <Header />
      <main>
        <Routes>
          <Route path="/" element={<CollectionsPage />} />
          <Route path="/check" element={<CheckPage />} />
          <Route path="/runs/:id" element={<ResultPage />} />
          <Route path="/history" element={<HistoryPage />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
    </>
  );
}

function Header() {
  // There is no single result to link to, so the link shows only while one is open.
  const result = useMatch("/runs/:id");
  return (
    <header className="header">
      <Link className="logo" to="/">
        <svg viewBox="0 0 36 32" fill="none" stroke="#005b46" strokeWidth="4" aria-hidden="true">
          <path d="M4 16Q4 5 15 5H30L24 11M32 16Q32 27 21 27H6L12 21M12 16H24" />
        </svg>
        RollSafe
      </Link>
      <nav className="nav">
        <NavLink to="/" end>
          Collections
        </NavLink>
        {result && <NavLink to={result.pathname}>Result</NavLink>}
        <NavLink to="/history">History</NavLink>
      </nav>
      <Link className="primary" to="/check">
        ＋ New check
      </Link>
    </header>
  );
}

function NotFound() {
  return (
    <>
      <div className="page-head">
        <h1>Page not found</h1>
      </div>
      <Empty>
        <Link to="/">Back to collections</Link>
      </Empty>
    </>
  );
}
