# Band Tab Studio (Tabulous) — agent instructions

Repository: `jfields-commits/band-tab-studio` (default branch `main`).
Live site: https://band-tab-studio.netlify.app (Netlify ID `cacfaf0b-fb61-43f2-9a2d-4c30954f554b`).
This is the Vite + TypeScript band tab editor, distinct from Fields Homebook.

## Required development workflow

Read this file and `CLAUDE.md` before modifying the repository. Preserve the owner’s established product decisions and repo-specific testing rules. The Claude agent names/models describe the Claude workflow; the routing below adapts it for ChatGPT/Codex. Use the same supervisor/worker approach irrespective of client.

### Supervisor and subagents — minimize usage without reducing quality

For every change, the main session is the single supervisor. Give Joe a brief routing decision (delegate or handle directly) before implementation. Prefer a strong model such as GPT-6.3 Astra for the supervisor, especially for architecture and complex features. Model selection for the main conversation is controlled by the client/user; do not claim to switch it automatically. If that model is unavailable, use the strongest suitable available main model.

Use the available model list rather than assuming model IDs exist. Preferred ChatGPT/Codex routing:

| Role | Preferred model | Reasoning / scope |
| --- | --- | --- |
| Supervisor | `gpt-6.3-astra` (or strongest suitable available main model) | Planning, architecture, tricky diagnosis, trade-offs, review, integration, final decisions |
| Code explorer | `gpt-6-luna` | Low; read-only targeted code navigation |
| Quick edit | `gpt-6-luna` | Low; precise edits, copy, CSS, one-line fixes, straightforward tests |
| Feature developer | `gpt-6.2-sol` | Low or medium for scoped, normal feature implementation and related tests |
| Checker | `gpt-6-luna` | Low; run relevant checks and report failures, no unrelated changes |

If a listed model is not offered, choose the lowest-cost suitable available model (e.g. a Luna-tier for mechanical work, Sol-tier for scoped implementation). Never assume these models have a fixed token price or savings. Use actual model overrides when the client supports them; otherwise keep work direct and report that lower-cost model delegation was unavailable. Do not spin up unnecessary agents. Skip delegation when a trivial task would cost more to brief and review than to do directly.

- Supervisor retains planning, architectural decisions, user questions, review of each subagent's diff, shared-state integrations, commits, Git pushes and any explicitly authorized deployment. Escalate complex issues or unsuccessful delegated diagnosis back to the supervisor.
- Give each worker a short brief: exact goal, permitted files or read-only scope, acceptance checks, and stop condition. Include only the needed context. Avoid duplicating the whole repository or long prompts; use compact context, bounded reasoning, and concise status reports.
- Never let workers spawn further agents, commit, push, merge, deploy, use production credentials, or modify files outside scope. Parallelize only independent non-overlapping work.
- Supervisor must review changes (e.g. `git diff`), resolve conflicts carefully, run or verify appropriate tests, and preserve other contributors' work. Don't retry failed cheap subagents indefinitely; escalate meaningful failures and explain blockers.

### GitHub first; live Netlify only with explicit permission

1. Verify the correct project and repository, inspect the latest GitHub `main` and local changes, and preserve concurrent changes by Joe, Claude or other contributors.
2. Implement and test agreed changes. Use the existing local/test preview workflow, without altering production services or live data.
3. Push completed, verified changes to GitHub `main` with `[skip netlify]` in every routine commit message, unless Joe explicitly asks for a different branch or local-only work. Report the commit and test result. If a merge is required, keep production auto-deploy protection in place.
4. **Never publish or update the live production Netlify site without Joe explicitly authorizing a live deployment of this specific app.** Requests to build a feature, fix a bug, commit, push to GitHub, preview or test, add Netlify credits, or approve a design are NOT production authorization. Do not infer consent from earlier releases.
5. Do not invoke production deployment commands, API calls, build hooks, publish/restore operations, or change settings that enable automatic production publishing unless Joe has explicitly requested that live action. Do not use a Netlify preview deployment to bypass this rule; only use explicitly authorized nonproduction preview workflows and verify the target is nonproduction.
6. When live deployment is explicitly authorized, verify repository, target site ID, tested commit/build, and safe release prerequisites first; deploy only that app, verify the resulting published version, and report what went live. Do not publish the other app.
7. Keep `netlify.toml` Git-triggered build guard (`ignore = "exit 0"`) intact. Never remove it or enable Git-triggered production deployment as a convenience.

Do not expose secrets, change credentials, or make destructive production changes as part of routine development.

## Project-specific checks

- Follow `CLAUDE.md` for architecture, established product decisions, audio engine cache/versioning, local test passcode, and collaboration rules.
- Run `npx tsc --noEmit -p .`, `npm test`, and `npm run build` for code changes; test affected behavior in a real browser before release. The Windows preview follows GitHub main. Never use the real band passcode for local testing.
- Leave existing preview infrastructure and production data untouched during ordinary changes.
- Use Spec Kit only for large new features or when Joe asks for it; ordinary change requests follow the lightweight supervisor workflow.
