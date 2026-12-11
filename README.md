# RBAC Admin — Frontend

React 19 + TypeScript + Vite + Tailwind CSS + Redux Toolkit.

```powershell
copy .env.example .env
npm install
npm run dev        # http://localhost:5173 (proxies /api to http://localhost:5000)
npm run typecheck
npm test           # Vitest + Testing Library (43 tests)
npm run build
```

| Phase | Docs |
|---|---|
| 6 — Foundation: auth, token refresh, guards, dynamic sidebar | [../docs/phase-6-frontend-foundation.md](../docs/phase-6-frontend-foundation.md) |
| 7 — Reusable components, Users & Roles screens, permission matrix | [../docs/phase-7-users-roles-ui.md](../docs/phase-7-users-roles-ui.md) |
| 8 — Permissions, Modules, Menus (sidebar builder), Audit logs + CSV, Dashboard chart, Profile | [../docs/phase-8-catalog-audit-dashboard-profile.md](../docs/phase-8-catalog-audit-dashboard-profile.md) |
| 9 — Automated tests (`npm test`), API reference, integration & deployment guides | [../docs/phase-9-testing-and-docs.md](../docs/phase-9-testing-and-docs.md) |

Architecture: [../docs/ARCHITECTURE.md](../docs/ARCHITECTURE.md)
