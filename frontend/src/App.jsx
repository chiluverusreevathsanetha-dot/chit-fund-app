import { Routes, Route } from 'react-router-dom';
import { NAV_ITEMS } from './constants/routes';

function BootstrapPlaceholder() {
  return (
    <main className="min-h-screen bg-canvas p-8 text-ink-primary">
      <div className="mx-auto max-w-3xl rounded-card border border-border bg-surface p-6 shadow-card">
        <h1 className="text-xl font-semibold text-ink-primary">ChitManager</h1>
        <p className="mt-2 text-sm text-ink-secondary">
          Phase 1 project scaffold initialized. Design system and dashboard will be implemented in Phase 2.
        </p>
        <div className="mt-4 border-t border-border pt-4">
          <p className="text-xs font-medium text-ink-secondary">Planned navigation routes ({NAV_ITEMS.length})</p>
          <ul className="mt-2 grid grid-cols-2 gap-2 text-sm text-ink-primary sm:grid-cols-3">
            {NAV_ITEMS.map((item) => (
              <li key={item.key} className="rounded-control border border-border px-3 py-2">
                {item.label}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </main>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="*" element={<BootstrapPlaceholder />} />
    </Routes>
  );
}
