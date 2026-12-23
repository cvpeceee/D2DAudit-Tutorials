# Database overview

> Public overview published from the D2D Audit product documentation (DATABASE_ARCHITECTURE.md). Example data only. Interactive version: [Database overview](https://cvpeceee.github.io/D2DAudit-Tutorials/docs.html?doc=DATABASE_ARCHITECTURE).


This document explains how D2D Audit Services stores data in PostgreSQL, why it is shaped that way, and what was reviewed and changed in the M11 database review. It complements [ARCHITECTURE.md](ARCHITECTURE.md) (system shape) and CLASS_DIAGRAMS.md (C# types).

- Engine: PostgreSQL 16 (Amazon RDS in production, `infra/terraform/rds_postgres.tf`; local portable or Testcontainers in development and tests).
- Access: EF Core 10 with Npgsql 10 (`src/api/src/D2DAudit.Infrastructure/Persistence`).
- Contexts: `ControlPlaneDbContext` (one shared database) and `TenantDbContext` (one database **per tenant**).

## 1. Overview

```mermaid
flowchart LR
  api[ASP.NET Core API / runners]
  cp[(d2d_control<br/>ControlPlaneDbContext)]
  t1[(t_&lt;tenantA&gt;<br/>TenantDbContext)]
  t2[(t_&lt;tenantB&gt;<br/>TenantDbContext)]
  s3[(S3 Object Lock<br/>evidence bytes)]

  api -- identity, tenants, memberships, jobs, activity --> cp
  api -- "TenantDatabases.Create(DatabaseName)" --> t1
  api --> t2
  api -- Parquet / uploads --> s3
  t1 -. evidence_chain hashes reference .-> s3
```

| Store | What lives there | Why |
|---|---|---|
| Control plane (`ConnectionStrings:ControlPlane`) | Tenants, users, memberships, auditor grants, tenant domains, provider claims, jobs, activity (security audit) log, signup/invites, onboarding, subscriptions/billing, security settings (15 tables) | Data that must be read **before** a tenant is known (login, tenant switch, auditor grants, signup/invites) or that spans tenants (job tray, provider claim uniqueness, billing). |
| Tenant database (`t_<tenant-guid-N>`) | All customer business data: frameworks, controls, evidence metadata, evidence hash chain, policies, risks, people, vendors, vulnerabilities, incidents, insights, custom tests, evidence library, lifecycle, device agent, academy (99 tables) | Hard isolation, per-tenant backup/restore/export/delete, per-tenant data residency, no `TenantId` predicate to forget. |
| Object storage | Evidence payloads (Parquet, original uploads), audit packages | Large immutable blobs; Object Lock (WORM) is mandatory in Production/Staging. The DB stores only keys + SHA-256 hashes. |

## 2. The two contexts and why

### Database-per-tenant, not row-level tenancy

The tenant boundary is the **database**, not a `TenantId` column:

1. `TenantProvisioner` derives the name with `DatabaseNames.ForTenant(id)` → `t_<guid N>`, validates it with `^[a-z][a-z0-9_]{0,62}$` (`DatabaseNames.IsSafe`), runs `CREATE DATABASE`, applies `TenantDbContext` migrations and loads framework content.
2. Every request resolves the active tenant (`X-Tenant-Id` + membership/auditor grant in the control plane) into `TenantContext`, and portals open `TenantDatabases.Create(tenant.DatabaseName)`. There is no code path that can query tenant tables without first choosing a database.
3. `StartupInitializer` migrates the control plane and then every tenant database on startup.

Consequences:

- **No global query filters are needed** in `TenantDbContext`: a forgotten `Where(TenantId == …)` cannot leak across tenants because the other tenant's rows are not in the database.
- **PostgreSQL Row-Level Security is not applicable** to tenant tables (there is nothing to filter on). The equivalent defence-in-depth control is a **per-tenant database role** (see §4).
- Control-plane tables *are* multi-tenant rows (`TenantId` columns). Every control-plane read that is tenant-scoped must lead with `TenantId` and must be backed by a `TenantId`-leading index (§6).

## 3. Entity-relationship diagrams

Columns are abbreviated to keys and the fields that drive queries. PK = primary key (all `uuid` unless noted), FK = foreign key, UK = unique.

### 3.1 Control plane

```mermaid
erDiagram
  tenants ||--o{ memberships : has
  users ||--o{ memberships : has
  tenants ||--o{ tenant_domains : "verified domains"
  auditor_grants ||--|{ auditor_grant_frameworks : scopes
  tenants {
    uuid Id PK
    varchar Slug UK
    varchar DatabaseName
    varchar Status
    int RetentionYears "CHECK >= 3"
    xid xmin "concurrency token"
  }
  users {
    uuid Id PK
    varchar Subject UK
    varchar Email UK "plus lower(Email) index"
  }
  memberships {
    uuid Id PK
    uuid UserId FK
    uuid TenantId FK
    varchar Role
  }
  auditor_grants {
    uuid Id PK
    uuid UserId
    uuid TenantId "indexed"
    timestamptz ExpiresAt
  }
  auditor_grant_frameworks {
    uuid GrantId PK
    varchar FrameworkKey PK
  }
  tenant_domains {
    uuid Id PK
    varchar Domain UK
  }
  provider_claims {
    uuid Id PK
    varchar Provider
    varchar ExternalAccountId "UK with Provider"
    uuid TenantId
  }
  jobs {
    uuid Id PK
    uuid TenantId "index (TenantId, UpdatedAt)"
    varchar Kind
    varchar Status
    timestamptz UpdatedAt
  }
  activity_events {
    uuid Id PK
    uuid TenantId "index (TenantId, At)"
    timestamptz At
    varchar Action
    varchar Result
  }
```

`auditor_grants`, `provider_claims` and `jobs` reference tenants/users by id without a declared FK (they are written by trusted code paths; see finding F-16).

### 3.2 Tenant: frameworks, controls, evidence

```mermaid
erDiagram
  frameworks ||--|{ requirements : contains
  requirements ||--o{ requirements : parent
  controls ||--o{ control_requirements : maps
  requirements ||--o{ control_requirements : maps
  controls ||--o{ control_tests : "automated tests"
  controls ||--o{ evidence_items : "evidence (RESTRICT)"
  evidence_items ||--o| evidence_chain : "hash link"
  integration_connections ||--o{ resource_snapshots : collects
  controls {
    uuid Id PK
    varchar Code UK
    varchar Status
  }
  requirements {
    uuid Id PK
    uuid FrameworkId FK
    varchar Code "UK with FrameworkId"
  }
  control_tests {
    uuid Id PK
    uuid ControlId FK
    varchar TestKey "index (ControlId, TestKey)"
  }
  evidence_items {
    uuid Id PK
    uuid ControlId FK
    timestamptz CollectedAt "indexed"
    varchar Sha256
    varchar ObjectKey
    timestamptz LockedUntil
  }
  evidence_chain {
    uuid Id PK
    bigint Sequence UK
    uuid EvidenceId
    varchar ContentHash
    varchar PreviousHead
    varchar Head
  }
  integration_connections {
    uuid Id PK
    varchar Provider UK
  }
  resource_snapshots {
    uuid Id PK
    varchar Provider
    varchar Kind "indexed"
    varchar ExternalId "UK (Provider, Kind, ExternalId)"
    jsonb AttributesJson
  }
```

### 3.3 Tenant: governance (policies, risks, audits, people)

```mermaid
erDiagram
  policies ||--|{ policy_versions : versions
  policies ||--o{ policy_controls : links
  policy_versions ||--o{ policy_acknowledgements : "acknowledged by"
  risks ||--o{ risk_controls : mitigated_by
  sample_requests ||--o| sample_responses : answered_by
  findings ||--o{ finding_comments : discussion
  people ||--o{ person_tasks : onboarding
  people ||--o{ person_accounts : "SaaS/cloud accounts"
  training_modules ||--o{ training_completions : completed_by
  access_campaigns ||--o{ access_review_items : contains
  vendors ||--o{ vendor_documents : has
  vendors ||--o{ vendor_questions : has
  policy_acknowledgements {
    uuid PolicyVersionId FK
    varchar PersonEmail "UK with version; lower() index"
  }
  findings {
    uuid Id PK
    varchar Code UK
    xid xmin "concurrency token"
  }
  risks {
    uuid Id PK
    varchar Code UK
    xid xmin "concurrency token"
  }
  people {
    uuid Id PK
    varchar Email UK "plus lower(Email) index"
  }
  training_completions {
    uuid ModuleId FK
    varchar PersonEmail "UK with module; (ModuleId, lower) index"
  }
```

Also in this domain (no child tables): `audit_engagements`, `soa_entries`, `system_descriptions`, `organization_entities`, `privacy_assessments`, `ai_models`, `auditor_network`.

### 3.4 Tenant: operations and security

```mermaid
erDiagram
  incidents ||--o{ incident_events : timeline
  questionnaires ||--o{ questionnaire_answers : answers
  automation_rules ||--o{ automation_deliveries : "delivery log"
  vulnerabilities {
    uuid Id PK
    varchar Cve "UK (Cve, AssetName)"
    varchar Source "indexed"
  }
  sla_events {
    uuid Id PK
    timestamptz At "indexed"
  }
  automation_deliveries {
    uuid Id PK
    timestamptz At "indexed"
  }
  changes {
    uuid Id PK
    varchar Code UK
    varchar Source "index (Source, ExternalKey)"
    timestamptz OpenedAt "indexed"
  }
  notifications {
    uuid Id PK
    timestamptz At "indexed"
  }
  api_keys {
    uuid Id PK
    varchar KeyHash UK
  }
```

Also: `assets`, `computers`, `devices`, `work_tasks`, `check_weeks`, `vulnerability_policies`, `trust_profiles`, `trust_documents`, `trust_requests`, `webhooks`, `impact_analyses`, `continuity_plans`, `recovery_exercises`, `pentest_reports`, `exposure_findings`, `security_scan_findings`, `data_store_assets`, `cost_recommendations`, `phishing_campaigns`, `attack_surface_assets`, `remediation_pull_requests`. The authoritative list is `TenantDbContext.OnModelCreating` in `Persistence/DbContexts.cs`.

## 4. Tenancy model and isolation layers

| Layer | Mechanism | Where |
|---|---|---|
| 1. Authentication | Session cookie / API key → user | `Api/Security/ApiSecurity.cs` |
| 2. Tenant resolution | `X-Tenant-Id` must match an active membership or unexpired auditor grant | `TenantContext`, `ControlPlaneDirectory` |
| 3. Physical separation | One PostgreSQL database per tenant, name validated by regex before any connection | `DatabaseNames`, `TenantDatabases.Create` |
| 4. Scope inside a tenant | Auditor framework scope (`InScope`) and engagement window (`AuditWindow`) | `IntegrationQuery`, `AuditPortal` |
| 5. Object storage | Object keys prefixed with tenant id; downloads verify the prefix | `EvidenceWriter`, `IntegrationQuery.DownloadAsync` |
| 6. Integrity | Append-only `evidence_chain` + hash chain verification | §7 |

**RLS:** not applicable to tenant databases. If a future feature introduces *shared* multi-tenant tables in the control plane (e.g. analytics roll-ups), enable RLS there with `ALTER TABLE … ENABLE ROW LEVEL SECURITY; CREATE POLICY tenant_isolation ON … USING ("TenantId" = current_setting('d2d.tenant_id')::uuid);` and set `d2d.tenant_id` per transaction.

## 7. Integrity

- **Hash chain.** `EvidenceWriter.AppendAsync` computes `ContentHash = SHA-256(payload)`, `Head = SHA-256(previousHead \n contentHash \n canonical)` and appends a `ChainEntry` with the next `Sequence`. Appends are serialised per tenant in-process (`SemaphoreSlim`); across instances the unique `Sequence` index rejects a forked append. `VerifyAsync` re-reads every object and recomputes the chain (read-only, `AsNoTracking`).
- **Append-only enforcement (new).** Triggers `evidence_chain_append_only` / `evidence_chain_no_truncate` (tenant DBs) and `activity_events_append_only` / `activity_events_no_truncate` (control plane) call `d2d_append_only()`, which rejects `UPDATE`, `DELETE` and `TRUNCATE`. A future retention purge job may delete (never update) by running `SET LOCAL d2d.allow_purge = 'on'` inside its transaction. SQL lives in `Persistence/Migrations/HardeningSql.cs`. `DROP DATABASE` (tenant offboarding) is unaffected.
- **Referential integrity.** Child rows cascade with their aggregate (policy → versions, vendor → documents, …). `evidence_items → controls` is now `RESTRICT`: deleting a control can never silently delete evidence (F-07).
- **Check constraints.** `tenants.RetentionYears >= 3`.
- **Unique constraints** guard natural keys and idempotent upserts (see §6). Tenant DBs need no `TenantId` in unique keys — uniqueness is per tenant by construction.
- **Column limits.** Every string has `HasMaxLength`, enums are stored as strings (`HasConversion<string>()` with max length 16–32) so values are readable and reorder-safe. `resource_snapshots.AttributesJson` is now `jsonb` (was `varchar(4000)`, which made collection fail for resources with large attribute sets — F-06).
- **Timestamps.** `DateTimeOffset` → `timestamptz` (UTC on the wire), `DateOnly` → `date`. Npgsql 6+ rejects non-UTC offsets, so no local-time values can be stored.

## 11. Backup, disaster recovery and encryption

From `infra/terraform/rds_postgres.tf`:

- **Multi-AZ** RDS PostgreSQL 16 (synchronous standby, automatic failover).
- **Automated backups 35 days** → point-in-time recovery to any second in the window; `deletion_protection = true`; final snapshot on destroy.
- **Encryption at rest:** `storage_encrypted = true` with a customer-managed KMS key (data, backups, snapshots, replicas). Evidence payloads are additionally in an S3 Object Lock bucket (WORM, KMS).
- **Encryption in transit:** `rds.force_ssl = 1`; the API connection string uses `SSL Mode=VerifyFull` against the RDS CA.
- **Monitoring:** Performance Insights enabled; `log_connections` on.
- **Optional EU residency** replica/instance in `eu-central-1`.
