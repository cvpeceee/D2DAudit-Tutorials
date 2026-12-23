# Architecture overview

> Public overview published from the D2D Audit product documentation (ARCHITECTURE.md). Example data only. Interactive version: [Architecture overview](https://cvpeceee.github.io/D2DAudit-Tutorials/docs.html?doc=ARCHITECTURE).


D2D Audit Services is a modular monolith. One API serves every tenant. Each tenant's business data lives in its own PostgreSQL database. The React app is the only UI. A public GitHub Pages build runs that same UI against an in-browser fake of the API.

## System context

```mermaid
flowchart LR
  user[Workspace user]
  auditor[External auditor]
  spa[React SPA]
  pages[GitHub Pages demo]
  api[ASP.NET Core API]
  control[(Control-plane Postgres)]
  tenant[(Tenant Postgres)]
  store[Object storage]
  temporal[Temporal]
  workos[WorkOS]
  clouds[AWS Azure GCP Google Microsoft GitHub]
  cspm[Cloud Security Engine: Exposure DSPM FinOps Attack Paths]
  ai[Grounded AI Assistant & Trust Receipts]
  jenkins[Self-Hosted Open-Source Jenkins CI/CD]

  user --> spa
  auditor --> spa
  spa -->|cookie session| api
  pages -->|in-browser fake| spa
  api --> control
  api --> tenant
  api --> store
  api --> temporal
  api --> workos
  api --> clouds
  api --> cspm
  api --> ai
  jenkins -.->|build, test, gitleaks, pages artifact| pages
```

## Layers and projects

Clean Architecture is enforced by NetArchTest in `D2DAudit.Tests`. Domain has no project references. Application does not reference Infrastructure or ASP.NET Core. Infrastructure does not reference the API. The API does not use Entity Framework directly.

```mermaid
flowchart TB
  api[D2DAudit.Api]
  app[D2DAudit.Application]
  infra[D2DAudit.Infrastructure]
  domain[D2DAudit.Domain]
  api --> app
  api --> infra
  infra --> app
  infra --> domain
  app --> domain
```

| Project | Role |
| --- | --- |
| `src/api/src/D2DAudit.Domain` | Entities, enums, and pure rules. No I/O. |
| `src/api/src/D2DAudit.Application` | Use-case interfaces, request and response records, `Result<T>`. |
| `src/api/src/D2DAudit.Infrastructure` | EF Core, identity, storage, collectors, catalog, seed. |
| `src/api/src/D2DAudit.Api` | Composition root. Minimal API groups, cookies, CSRF, SignalR. |
| `src/api/tests/D2DAudit.UnitTests` | Domain and application rules. No database. |
| `src/api/tests/D2DAudit.Tests` | Architecture checks and HTTP tests on Postgres. |
| `src/web` | React, TypeScript, Vite. Features under `src/web/src/features`. |
| `src/aspire/D2DAudit.AppHost` | Local Postgres, MinIO, Temporal, API, and Vite. |
| `src/api/content/frameworks` | Framework JSON embedded in the API. |
| `src/seed` | Harborline example client. `brand.json` plus generated `client.json`. |
| `infra/terraform` | Production AWS IaC (ECS Fargate, Multi-AZ RDS PostgreSQL 16, WORM S3 Object Lock, KMS, and optional EU `eu-central-1` data residency). |
| `render.yaml` | Turnkey Render.com Cloud Hosting Blueprint (Static Super App + documented full-stack Docker API & Postgres 16 profile in `docs/RENDER_DEPLOY.md`). |

HTTP is one `MapGroup` per feature. Endpoints stay thin and call an application interface. Expected failures return `Result<T>` or a validator error. Exceptions are for bugs and for startup misconfiguration.

## Request flow

```mermaid
sequenceDiagram
  participant Browser
  participant API
  participant Plane as Control plane
  participant DB as Tenant database

  Browser->>API: Cookie session, X-D2D-Request, X-Tenant-Id
  API->>API: Validate session and CSRF header
  API->>Plane: Membership and auditor grant
  API->>DB: Open only that tenant database
  API-->>Browser: JSON or a file
```

Mutating cookie-session requests send `X-D2D-Request: 1`. The session cookie is `d2d_session` (Lax). The refresh cookie is Strict and limited to `/api/v1/auth`. `X-Tenant-Id` selects the workspace. Programmatic clients authenticate with `Authorization: Bearer d2d_api_<tenantIdN>_<secret>`, which resolves the tenant directly from the API key and enforces its scopes. Tenant resolution runs only on endpoints marked tenant-scoped, so the public trust page does not need a session.

Roles are Admin, Control owner, Editor, Viewer, Employee, and Auditor. Auditors are read-only on customer records and excluded from internal operational routes via the `WorkspaceMember` authorization policy (`WorkspaceMemberRequirement`). They can request samples, accept a sample, record a finding, and export a package, and only inside the frameworks on their grant.

## Multi-tenancy

A control-plane database holds tenants, users, memberships, auditor grants, external provider account claims (`provider_claims`), and jobs. `DatabaseNames.ForTenant` derives a safe database name from the tenant id. The provisioner creates that database, migrates it, and loads framework content. Every business query uses a context opened for that database name. A user of one tenant cannot read another, and `provider_claims` prevents two non-example tenants from claiming the same external cloud/directory/GitHub account (`409 already_claimed`).

Retention is at least three years and can only grow. HIPAA tenants are expected to keep required documentation for at least six years. That floor is a product rule. The check constraint on the tenant row enforces the three-year minimum.

The database design is covered in [DATABASE_ARCHITECTURE.md](DATABASE_ARCHITECTURE.md): ER diagrams, isolation layers, the indexing strategy, append-only triggers, `xmin` concurrency, retention and partitioning, backup and DR, and the M11 review findings.

## Auth and WorkOS

`IIdentityProvider` is the boundary. Production and Staging require WorkOS. Development and Testing can use local identity, which signs tokens with a well-known development key and does not pretend to be Google, Microsoft, SSO, or MFA.

WorkOS is responsible for Google and Microsoft sign-in, enterprise SSO, directory sync, and email-password with an authenticator factor. The API validates the OIDC token. Users, roles, and auditor grants stay in the control plane. The login screen is the app's own UI.

## Background work and progress

```mermaid
flowchart LR
  apicall[API call]
  job[Job row]
  runner[In-process runner or Temporal]
  hub[SignalR /hubs/jobs]
  tray[Jobs tray]

  apicall --> job
  job --> runner
  runner --> hub
  hub --> tray
```

Collection uses Temporal when `TEMPORAL_ADDRESS` is set, and the same runner in-process when it is not. Production and Staging require Temporal. Tenant provisioning and the audit package record a job and advance real steps. The jobs hub pushes status to the signed-in tenant group. The tray shows queued, the current step, a percent when the step count is known, done, or failed with a reason. Progress is that state. It is not a timer painted on the client.

## Evidence

Each stored object is SHA-256 hashed with its metadata. The hash is linked to the previous chain head. Verify reads the objects back and does not change them. Automated checks write Parquet. Manual uploads store the original bytes. Object Lock is required in Production and Staging. Development uses a folder or MinIO through `IStorageProvider`.

The audit package zip includes the in-scope evidence files, a manifest, an integrity report for the whole chain, and the registers described in [FEATURES.md](FEATURES.md). When an auditor exports, evidence files are limited to the engagement's date range. Skipping a chain link would report a false break, so the integrity report still covers the full chain.

## Integrations

Collectors sit behind a small set of interfaces:

| Interface | What it does in this release |
| --- | --- |
| `ICloudProvider` | Read-only AWS (`AwsCloudProvider`), Azure (`AzureCloudProvider`), and GCP (`GcpCloudProvider`) collectors into normalized resources, plus 16 cross-cloud automated checks. |
| `ICloudSecurity` | Public Exposure & Open Ports analyzer (`ExposureAnalyzer`), SARIF 2.1.0 container/license/secret scanner (`SarifParser`), DSPM data risk register (`DspmScorer`), FinOps × Compliance correlation (`FinOpsAnalyzer`), and Blast-Radius Attack Path Graph (`AttackPathAnalyzer`). |
| `IWorkspaceDirectory` | Google Workspace and Microsoft 365 users with full pagination. |
| `ISourceControlProvider` | GitHub repositories and branch protection with `Link` header pagination. |
| `IIssueTracker` | Configurable Jira REST API v3 and Linear GraphQL adapter (`ConfigurableIssueTracker`), with development/example local fallback. |
| `INotifier` | Configurable Slack webhook, Microsoft Teams webhook, Resend Email, and SMTP TLS adapter (`ConfigurableNotifier`), with development/example local fallback. |
| `IApiKeyAuthenticator` | Validates `Bearer d2d_api_<tenantIdN>_<secret>` tokens against `ControlPlaneDbContext` + tenant `api_keys` in constant time and updates `LastUsedAt`. |
| `IWebhookDispatcher` | Dispatches HMAC-SHA256 signed JSON event payloads (`X-D2D-Signature: t=<unix>,v1=<hex>`) to tenant `webhooks` with SSRF + DNS rebinding protection. |

See CLASS_DIAGRAMS.md for domain and adapter class diagrams, and IMPLEMENTATION_LEDGER.md for the chronological milestone and decision ledger.

`AutomatedChecks` evaluates the normalized resources. A new framework does not add a collector. Framework content is JSON: clause numbers, short titles, and original summaries. Control mappings are many-to-many and may be partial.

## Demo mode

`VITE_DEMO=true` builds the Pages app. `installDemoFetch` replaces `window.fetch` for `/api`. `src/web/src/demo/backend.ts` routes the calls. `src/seed/client.json` and `src/web/src/demo/m6.ts` supply Harborline. Sign-in is local to the browser. Nothing is uploaded.

The fake keeps the same paths, roles, and error codes as the API so a screen that works in the demo works against the API.
