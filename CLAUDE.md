# CLAUDE.md

## About This Repo

**DevPilot**: an "AI SRE" / DevOps copilot, built as a **multi-tenant GitHub App**. Any company can install it on their GitHub org. When CI fails, the agent reads the logs and points to the cause and a fix. It reviews PRs, answers from runbooks and docs (RAG), and proposes fix PRs only after **human approval** (in the dashboard, Teams or Slack).

It runs in two ways:

1. **SaaS** on the Cloudflare free plan: a public demo that anyone can install.
2. **Self-hosted** with a Helm chart and Terraform on the company's own AWS/Kubernetes, for companies that don't want their code to leave.

Logan's flagship portfolio project. Target: **remote AI Engineer / AI Automation / Platform roles in Europe, the Middle East (UAE, Saudi, Qatar) and the West (US, UK, CA, AU).** India is not a target.

Rollout: (1) Logan's own repos → (2) a read-only demo at Logan's company (GitHub + GitHub Actions + **Teams** + AWS), deployed there only after approval → (3) public launch on GitHub Marketplace.

Previous project: `../ai-support-agent` (TS agent, RAG, evals, MCP). Its patterns (callLLM wrapper, guard, cost log, evals gate) get reused here.

---

## Claude ke liye rules ⚠️

1. **Simple Hinglish, short jawab.** Technical word aaye to ek line mein samjhao. Example pehle, theory baad mein.
2. **One step at a time.** Ek message mein ek chhota step, phir review, phir agla.
3. **Setup Claude karega**: packages, configs, folders, containers.
4. **App ka code Logan pehle khud try karega.** Claude function ka naam, uska kaam aur hints dega. Logan atke to Claude likhe, aur phir Logan ek line mein samjhaye ki code kya karta hai.
5. **YAML, Dockerfile, Helm aur Terraform ka pehla draft Logan likhega.** Claude hints dega aur review karega.
6. Review senior dev jaisa hoga: kya sahi hai, kya galat hai, aur kyun. Short mein.
7. Har milestone ke end mein **2–3 interview sawaal**, focus system design aur trade-offs pe.
8. Library ki API ya options batane se pehle docs check karo. Cloudflare aur GitHub ke free limits bhi har milestone pe dobara verify karo.
9. **Koi paid resource nahi.** AWS pe sirf free tier, budget alarm ke saath, aur `terraform destroy` turant. EKS paid hai, isliye cluster `kind` pe chalega.
10. Company ka code ya data **kabhi bhi** is public repo mein nahi aayega. Demo sirf Logan ke test repos pe.
11. **TypeScript first.** Logan ko Python nahi aata, isliye sab kuch TS mein banega. Python sirf optional hai, M10 mein ek chhota eval script, aur woh bhi Logan ke haan bolne pe.
12. **File structure: ek function = ek file NAHI.** Ek feature ya module ke related functions ek hi file mein rahenge (jaise `webhook.ts` mein verify, parse aur route sab). File tabhi todo jab woh ~300 lines se badi ho jaye ya uske andar do alag kaam ho rahe hon. `utils/` jaisa kachra-dabba folder nahi banana.
13. **DRY (Don't Repeat Yourself).** Ek logic do baar likha gaya to use ek shared function mein nikalo. Lekin pehle copy pe abstraction mat banao: teesri baar same code aaye tab nikalo, ya do baar aaye aur bilkul same ho tab.
14. **Har milestone pe concepts.** Milestone shuru hote hi 4 concepts do, ek-ek har area se: System Design, DevOps, JS/TS aur GenAI. Har concept ke saath 1 line mein woh kya hai, project mein kahan use hoga, aur YouTube pe search karne ke liye keywords. Logan inhe side-by-side YouTube lectures se seekhega.

---

## Tech Stack

| Area             | Tool                                                                                                                                                                                                                         |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| API / webhooks   | TypeScript + **Hono** (runs on Cloudflare Workers _and_ Node, so one codebase serves both modes)                                                                                                                             |
| AI / RAG / evals | **TypeScript**: log parsing, ingestion, RAG (pgvector), eval harness (Vitest). Python optional, only a small eval script in M10                                                                                              |
| Agent runtime    | TypeScript agent loop (no framework) + MCP server                                                                                                                                                                            |
| LLM              | Provider-agnostic `callLLM`. **Default: free open models** (Groq free tier / Workers AI; Ollama when self-hosted). **BYOK** per tenant: Anthropic API, AWS Bedrock, OpenAI, Azure OpenAI. Model from config, never hardcoded |
| DB               | PostgreSQL + **pgvector** everywhere (SaaS: serverless Postgres free tier; self-hosted: in-cluster)                                                                                                                          |
| Cache / queue    | Redis (self-hosted) · Cloudflare Queues / KV (SaaS), behind one small interface                                                                                                                                              |
| Frontend         | React + Vite + TypeScript, Tailwind, i18n (EN / DE / **AR with RTL**)                                                                                                                                                        |
| Integrations     | GitHub App (webhooks, Checks API), **Microsoft Teams** (Adaptive Cards), Slack                                                                                                                                               |
| Observability    | pino logs, OpenTelemetry traces, per-tenant cost and latency                                                                                                                                                                 |
| Testing          | Vitest (unit + evals), Playwright (UI e2e)                                                                                                                                                                                   |
| DevOps           | Docker, Compose, GitHub Actions, **Terraform** (Cloudflare + AWS providers), **Kubernetes** (kind) + **Helm**                                                                                                                |

---

## Architecture (short)

```
GitHub org ──webhook──▶ API (Hono) ──verify signature──▶ queue ──▶ worker
                                                                     │
          ┌──────────────────────────────────────────────────────────┘
          ▼
   Agent loop ── tools: getFailedJobLogs · readFile · searchCode · searchRunbooks (RAG) · gitBlame
          │
          ├─▶ comment on the PR / Check Run   (read-only mode)
          └─▶ "fix PR" proposal ──▶ human approval (dashboard / Teams / Slack) ──▶ open PR

Tenancy: every row has installation_id · per-tenant settings, BYOK keys (encrypted), quotas, audit log
Models:  default = free open model · tenant can switch to its own paid provider/key in Settings
Usage:   every LLM call logs tenant, repo, feature (triage/review/RAG), provider, model, tokens in/out, cost, latency
Privacy: secrets/PII redacted before any LLM call · logs trimmed · nothing stored longer than needed
```

**CI-agnostic core (Ports & Adapters).** The triage engine never imports GitHub code. Each CI/SCM is an adapter that maps its events into one `FailureEvent { repo, commit, job, logs, changedFiles }` and posts the resulting `Finding { cause, fix, confidence }` back:

- GitHub Actions: GitHub App + Checks API (built first)
- GitLab CI: pipeline webhooks → MR notes
- Jenkins: a `post { failure { ... } }` step sends logs → build page / Teams
- Anything else: `devpilot analyze --logs build.log` CLI (CircleCI, Azure DevOps, Bitbucket…)
- Prod incidents (AWS): CloudWatch alarm → SNS → webhook → `IncidentEvent { service, alarm, logs, recentDeploys }` → same agent loop → `Finding` to Teams. Read-only IAM role, no auto-remediation

Design the interfaces from M1, but only build the GitHub adapter (plus the CloudWatch adapter in M8b) until M15.

---

## Milestones

Each milestone = one feature + one DevOps / system-design concept.

| #   | Feature                                                                                                                                                                                         | DevOps / System design                                                          |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| M0  | Monorepo setup (TS, pnpm workspaces), lint/format/test                                                                                                                                          | CI (lint + typecheck + test), `main` ruleset                                    |
| M1  | GitHub App: webhook receiver, signature check, installations → tenants (DB schema)                                                                                                              | Docker Compose (api + postgres + redis), idempotent webhooks                    |
| M2  | **CI triage v1**: failed workflow → fetch logs → LLM explanation → PR/Check comment                                                                                                             | Queue + worker, retries, dead-letter                                            |
| M3  | Log pipeline (TS): trim, dedupe, **secret/PII redaction**                                                                                                                                       | Vitest in CI, labeled failure fixtures                                          |
| M4  | **Advanced RAG** over docs + runbooks: hybrid search, reranking, citations, "I don't know"                                                                                                      | Ingestion jobs, embeddings cache                                                |
| M5  | Agent loop with tools + MCP server · **model router**: free default ↔ tenant's own provider                                                                                                     | OpenTelemetry traces, `llm_usage` table (tokens, cost per tenant/feature)       |
| M6  | **Fix-PR proposals with human approval** (least-privilege permissions)                                                                                                                          | Security review, threat model doc                                               |
| M7  | PR review agent                                                                                                                                                                                 | Rate limiting, per-tenant quotas, backpressure                                  |
| M8  | **Microsoft Teams** + Slack: alerts and Approve/Reject buttons                                                                                                                                  | Outbound integrations, retries                                                  |
| M8b | **Prod incident triage**: CloudWatch alarm → fetch recent logs + recent deploys → likely cause (often "deploy X broke it") → Teams card. Read-only                                              | Event-driven alerting (SNS → HTTPS), alert dedupe/grouping, least-privilege IAM |
| M9  | Dashboard (React): incidents, triage history, approvals, **Settings (pick model / add own key)**, **Usage page (tokens + cost by day, model, repo, feature; monthly budget alert)**; i18n + RTL | Playwright e2e in CI                                                            |
| M10 | **Evals**: triage accuracy on labeled failures + RAG metrics (retrieval@k, faithfulness)                                                                                                        | Evals CI gate                                                                   |
| M11 | Multi-tenancy hardening: BYOK (encrypted), privacy mode, audit log, data export/delete                                                                                                          | Compliance notes (GDPR, UAE/KSA PDPL)                                           |
| M12 | **SaaS deploy** on Cloudflare (Workers, Pages, Queues) + serverless Postgres                                                                                                                    | **Terraform** (Cloudflare provider), auto deploy on `main`                      |
| M13 | **Self-hosted mode**: Helm chart                                                                                                                                                                | **Kubernetes** (kind in CI), **Terraform AWS** (free tier, apply/destroy)       |
| M14 | README, system design doc, demo video, landing page                                                                                                                                             | GitHub Marketplace listing, release pipeline                                    |
| M15 | **GitLab + Jenkins adapters + universal `devpilot` CLI**                                                                                                                                        | Adapter contract tests (same fixtures for every CI)                             |

**M8b notes (decide before building):**

1. **SNS signature verify** on every message, plus handle the one-time `SubscriptionConfirmation` handshake. Without it anyone can send a fake alarm.
2. **Tenant mapping:** SNS has no `installation_id`, so each tenant gets its own webhook URL with a secret token.
3. **AWS access:** a cross-account read-only IAM role with `ExternalId`, which prevents the confused-deputy attack (one tenant making our app read another tenant's AWS).
4. **`recentDeploys` source:** the tenant config maps service → repo, then the data comes from GitHub Actions runs / Deployments API.
5. **One agent, two events:** `type TriageEvent = FailureEvent | IncidentEvent` with a `kind` field. No duplicated agent logic.
6. **Free limits:** verify the CloudWatch (especially logs query cost) and SNS free tier before starting.

Status: M0 ✅ · M1 ✅ · Next: M2 🟡

---

## Security

- `.env` is never committed. Only `.env.example`.
- Webhook signatures are always verified, and the GitHub App asks for the minimum permissions.
- Tenant keys are encrypted at rest, and secrets/PII are redacted before every LLM call.
- Destructive actions (opening a PR, pushing) **never happen without approval**.
- SQL always uses parameters. Model output never goes into queries or shell commands.
