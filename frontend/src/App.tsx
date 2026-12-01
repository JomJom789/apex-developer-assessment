import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { EmptyState, Loading } from './components/ui';

// Route-level code splitting: each app loads only when opened.
const DashboardPage = lazy(() => import('./features/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const ShopPage = lazy(() => import('./features/shop/ShopPage').then((m) => ({ default: m.ShopPage })));
const WorkOrderPage = lazy(() => import('./features/shop/WorkOrderPage').then((m) => ({ default: m.WorkOrderPage })));
const OtrPage = lazy(() => import('./features/otr/OtrPage').then((m) => ({ default: m.OtrPage })));
const RailPage = lazy(() => import('./features/rail/RailPage').then((m) => ({ default: m.RailPage })));
const AiPage = lazy(() => import('./features/ai/AiPage').then((m) => ({ default: m.AiPage })));
const FleetPage = lazy(() => import('./features/fleet/FleetPage').then((m) => ({ default: m.FleetPage })));
const UnitPage = lazy(() => import('./features/units/UnitPage').then((m) => ({ default: m.UnitPage })));
const ActivityPage = lazy(() => import('./features/activity/ActivityPage').then((m) => ({ default: m.ActivityPage })));

export function App() {
  return (
    <Routes>
      <Route
        element={
          <Suspense fallback={<Loading />}>
            <AppShell />
          </Suspense>
        }
      >
        <Route index element={<Lazy><DashboardPage /></Lazy>} />
        <Route path="shop" element={<Lazy><ShopPage /></Lazy>} />
        <Route path="shop/work-orders/:id" element={<Lazy><WorkOrderPage /></Lazy>} />
        <Route path="otr" element={<Lazy><OtrPage /></Lazy>} />
        <Route path="rail" element={<Lazy><RailPage /></Lazy>} />
        <Route path="ai" element={<Lazy><AiPage /></Lazy>} />
        <Route path="fleet" element={<Lazy><FleetPage /></Lazy>} />
        <Route path="units/:id" element={<Lazy><UnitPage /></Lazy>} />
        <Route path="activity" element={<Lazy><ActivityPage /></Lazy>} />
        <Route path="*" element={<EmptyState title="Page not found">Use the menu or search (Ctrl K) to find what you need.</EmptyState>} />
      </Route>
    </Routes>
  );
}

function Lazy({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<Loading />}>{children}</Suspense>;
}
