# Setup

Requirements: Node.js 20 or newer, Git.

```bash
npm install
npm run dev        # opens http://localhost:5173
npm run typecheck
npm run build
```

The page should show "Backend is responding."

Local secrets: copy `.dev.vars.example` to `.dev.vars` (never commit it).

Phase 1 note: all pages use sample data from `src/lib/sample.ts`. Demo routes: `/gift/demo`, `/chat/demo`. Sample claim code: PSST-DEMO.
