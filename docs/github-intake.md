# GitHub intake for Band Tab Studio

Use [New issue](https://github.com/jfields-commits/band-tab-studio/issues/new/choose) to report a bug, request a feature, or start a brainstorm. Each form collects the information the supervisor needs. The chooser uses the forms from the default branch.

| Issue | What to capture | What the supervisor does |
| --- | --- | --- |
| Bug report | Steps, expected and actual behavior, browser, and impact | Triage the bug. For a clear and small fix, implement directly with a regression check as appropriate. Use a spec when the fix changes a contract or needs a plan. |
| Feature request | Problem, desired outcome, and constraints | Start with a specification when asked, then plan and implement through Spec Kit as requested. |
| Brainstorm an idea | Idea, motivation, alternatives, and open questions | Discuss options and identify a small experiment. Promote a chosen option to a spec when asked. |

## Start from Codex or Claude Code

Use `$spec-supervisor` in Codex or `/spec-supervisor` in Claude Code. Replace `#123` with an issue number or paste a full issue URL.

```text
$spec-supervisor Triage #123 and tell me what information is missing.
$spec-supervisor Turn #123 into a Spec Kit specification. Stop after specify.
$spec-supervisor Brainstorm #123 and suggest the cheapest experiment.
$spec-supervisor File an idea issue about a practice loop that slows down on difficult bars.
```

The supervisor checks for matching issues before filing and looks for the issue URL in existing specs before creating a new spec. GitHub remains the place for discussion and decisions. The linked spec carries acceptance criteria and implementation details. Link the issue and spec in the implementation PR. Use GitHub's closing keyword only when the PR fully resolves the issue.

GitHub Issues are public for this repository. Keep passcodes, band member details, private songs, and unredacted logs out of issues and specs. Band members can still send feedback from the app menu. If you want an item from that feedback tracked on GitHub, file a sanitized summary and follow the existing feedback log process.
