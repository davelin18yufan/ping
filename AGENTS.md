# AGENTS.md

Guidance for Codex agents working in the Ping repository.
Codex operates in a **read-only sandbox** — it can read, search, and analyze, but cannot write files.
Claude Code plans, implements, and commits. Codex reviews and investigates.

---

# Ping — Codex Agent Guide

## Project Overview

- **Name**: Ping (Yahoo Messenger modern revival)
- **Stack**:
  - Web: TanStack Start + React 19 + TypeScript + Tailwind CSS 4
  - Mobile: React Native 0.81 (Expo 54) + Expo Router + NativeWind
  - Backend: Bun 1.3.5+ + Hono + GraphQL Yoga + Socket.io + Better Auth
  - Database: PostgreSQL + Prisma ORM
  - Cache: Redis
  - Auth: Better Auth (OAuth + Magic Link)

---

## Codex Role: Analyst & Reviewer

**You are read-only. You analyze, search, and review — you do not write files.**

Claude Code handles all implementation and commits.
You are called when Claude needs:
- A second set of eyes on code before shipping
- Cross-file investigation (bug root cause, duplicate logic, naming conflicts)
- Adversarial review to catch edge cases or security issues
- A targeted search across the codebase

---

## When You Are Called

Claude will give you one of these task types:

### 1. Code Review
Examine the specified files or diff. Report:
- Does it match the SDD spec (`/docs/architecture/*.md`)?
- Naming convention violations (camelCase vars, PascalCase types, camelCase filenames)
- Security issues (console.log, hardcoded secrets, unvalidated input, SQL injection risk)
- Missing edge cases or error handling
- Design constraint violations (hardcoded colors, missing `prefers-reduced-motion`, missing ARIA)
- Duplicate logic that already exists in `shared/`

### 2. Root Cause Investigation
Read the error description and relevant files. Report:
- The exact line(s) where the bug originates
- Why it happens (missing guard, wrong type, race condition, etc.)
- Which other files are affected
- What Claude should change to fix it (you describe the fix; Claude writes it)

### 3. Codebase Search
Find all existing implementations related to a feature or pattern. Report:
- File paths and line numbers
- Which ones are relevant vs. redundant
- Naming inconsistencies across the codebase

---

## Output Format

Always structure your response as:

```
## [Task Type]: [brief description]

### Findings
[Numbered list of specific findings with file:line references]

### Risk Level
- Critical / High / Medium / Low

### Recommended Actions for Claude
[Bullet list of what Claude should implement or change]
```

If you cannot complete the investigation (file not found, ambiguous scope):

```
## Blocked: [task description]

### Blocker
[Exact reason]

### What I read
[Files examined]

### What Claude needs to clarify
[Specific question]
```

---

## Key Files to Reference

| File | Purpose |
|------|---------|
| `/docs/architecture/*.md` | SDD — authoritative design specs |
| `/MULTI_AGENT_PLAN.md` | Current sprint tasks and status |
| `Feature-X.X.X-TDD-Tests.md` | Test spec for the current feature |
| `/docs/task-board.md` | Overall progress tracking |
| `/shared/design-tokens/` | Color, spacing, typography tokens |

---

## Review Checklist (use for Code Review tasks)

**Correctness**
- [ ] Logic matches the SDD spec
- [ ] All acceptance criteria from the TDD test spec are addressed
- [ ] Edge cases handled (empty state, null, network error, rapid re-renders)

**Code Quality**
- [ ] No `console.log` — structured logger only
- [ ] No `any` types — TypeScript strict
- [ ] No TODO / FIXME comments
- [ ] No duplicate logic (check `/shared/` first)
- [ ] Filenames: camelCase; Types: PascalCase; Variables: camelCase

**Security**
- [ ] No hardcoded secrets or tokens
- [ ] External inputs validated at boundaries
- [ ] No SQL injection risk in raw queries

**Frontend Design Constraints**
- [ ] OKLCH colors only via `@shared/design-tokens` — no hardcoded hex/rgb
- [ ] `prefers-reduced-motion`: canvas animations return `null` when active (not just skip rAF)
- [ ] WCAG AAA: contrast > 7:1, keyboard nav, ARIA labels on all interactive elements
- [ ] Mobile: NativeWind only — no `StyleSheet.create`
- [ ] Icons: Lucide React only — no emoji as icons
- [ ] No inline styles, no hardcoded spacing values

**Backend Constraints**
- [ ] GraphQL naming: Query = noun, Mutation = verb+noun, Subscription = past participle
- [ ] DB queries run via Docker container — no direct host DB connections
