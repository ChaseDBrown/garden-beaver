# GardenBeaver

- **Domain language**: Read [GLOSSARY.md](GLOSSARY.md) before naming types, UI labels, or docs. Use canonical terms and avoid listed `_Avoid_` synonyms. Single-context layout; see `docs/agents/domain.md`.
- **Architecture decisions**: Read [docs/adr/](docs/adr/) before changing geometry, solar modeling, vision extraction, scenario persistence, or workspace layout.
- **Plant catalog**: Read [docs/plant-catalog.md](docs/plant-catalog.md) before adding or changing starter Plant Species.
- **UX reference**: Branch `prototype/phase-1` archives the validated Phase 1 throwaway prototype (summarized in ADR-0005). Treat it as visual and interaction reference only; build production code cleanly from scratch.
- **Git object format**: This repository uses SHA-256 Git objects (`--object-format=sha256`). CI workflows initialize `--object-format=sha256` directly (since `actions/checkout@v4` fails on SHA-256), and GitHub branch protection/rulesets return `HTTP 403` while private on the free plan.
- **Protected `main` workflow**: Direct pushes to `main` are forbidden — all code changes must go through a feature branch and pull request (overrides global git rules). Fresh clones should enable the local pre-push guard with `git config core.hooksPath .githooks`.
- **Hosted build**: `main` deploys `dist/` to GitHub Pages (`.github/workflows/pages.yml`). The vision proxy runs only under Vite dev/preview, so hosted builds have no `/api/vision/*` (see ADR-0003; custom Plant Species lookup falls back to direct BYOK, catalog, and iNaturalist/Wikipedia). `npm run build` fails on root-absolute asset URLs.
- **Pre-push**: the hook runs `npm run check` (~20s); allow for it when pushing, and batch multi-branch pushes (`git push -u origin <b1> <b2> ...`) so the hook runs once. CI ([.github/workflows/ci.yml](.github/workflows/ci.yml)) also runs `npm run build` and `npm run test:ui` (Playwright in `e2e/`); run both before opening a PR when changing UI, modals, or first-load behavior.
- **Multi-subagent worktrees**: `Workspace: "branch"` worktrees share the parent `.git` object store, so branches committed by subagents are already present locally in `refs/heads/*` — merge or fast-forward by branch name directly instead of `git fetch <worktree>`. Run all mutating `git` commands (`checkout`, `commit`, `merge`, `push`) directly with `BypassSandbox: true` (`.git` is read-only inside the sandbox), and pass `--no-edit` on non-interactive `git merge`.
- **Review standards**: Read [CODING_STANDARDS.md](CODING_STANDARDS.md) during code review for security and domain invariants not enforced by linters.

## Agent skills

### Issue tracker

Issues and specs are tracked in GitHub Issues (`ChaseDBrown/garden-beaver` via `gh`). See `docs/agents/issue-tracker.md`.

### Triage labels

Uses the five default canonical triage labels (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.
