import { Outlet } from '@tanstack/react-router'

// The theme is applied before paint by the inline script in __root.tsx and
// switched from the vault spine (see components/theme.ts).
export function AppShell() {
  return (
    <main className="app-shell">
      <Outlet />
    </main>
  )
}
