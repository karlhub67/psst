# Setup

Requirements: Node.js 20 or newer, Git.

```bash
npm install
npm run dev        # opens http://localhost:5173
npm run typecheck
npm run build
```

Open http://localhost:5173. Local D1 is simulated automatically.

Local secrets: copy `.dev.vars.example` to `.dev.vars` and replace every `replace-me` with a random 32+ character value (never commit it).

`npm test` runs the API tests (Node 22.6+).

Deploying: see docs/DEPLOYMENT.md.
