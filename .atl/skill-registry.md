# Skill Registry

**Delegator use only.** Any agent that launches sub-agents reads this registry to resolve compact rules, then injects them directly into sub-agent prompts. Sub-agents do NOT read this registry or individual SKILL.md files.

See `_shared/skill-resolver.md` for the full resolution protocol.

## User Skills

| Trigger | Skill | Path |
|---------|-------|------|
| When user asks about libraries, frameworks, API references | context7-mcp | C:/Users/lucsadev/.agents/skills/context7-mcp/SKILL.md |
| When user asks to find/install skills | find-skills | C:/Users/lucsadev/.agents/skills/find-skills/SKILL.md |
| Adversarial code review | judgment-day | C:/Users/lucsadev/.config/opencode/skills/judgment-day/SKILL.md |
| Creating pull requests | branch-pr | C:/Users/lucsadev/.config/opencode/skills/branch-pr/SKILL.md |
| Creating GitHub issues | issue-creation | C:/Users/lucsadev/.config/opencode/skills/issue-creation/SKILL.md |
| Supabase / Postgres / auth / realtime work | supabase | C:/Users/lucsadev/.agents/skills/supabase/SKILL.md |

## Compact Rules

### context7-mcp
- Use `resolve-library-id` first, then `query-docs` with the selected library ID
- Be specific: pass the user's full question as the query for better relevance
- Version awareness: use version-specific IDs when the user mentions a version

### judgment-day
- Launch TWO judges in parallel via `delegate` (async) — never sequential
- Synthesize verdict: confirmed (both agree), suspect (one only), contradiction (disagree)
- WARNING classification: "Can a normal user trigger this?" YES → real, NO → theoretical
- After 2 fix iterations: ASK user before continuing (escalate or stop)

## Project Conventions

| File | Path | Notes |
|------|------|-------|
| Agent instructions | D:\IA Project\krear\AGENTS.md | Index — references Supabase stack patterns |
| Project entry point | D:\IA Project\krear\CLAUDE.md | Alias for AGENTS.md |
| ESLint config | D:\IA Project\krear\eslint.config.mjs | Next.js core-web-vitals + TypeScript |
| TypeScript config | D:\IA Project\krear\tsconfig.json | Strict mode, path alias `@/*` |
| Env config | D:\IA Project\krear\.env.local | NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY (server-only) |
| MCP config | D:\IA Project\krear\opencode.json | No MCP servers configured |