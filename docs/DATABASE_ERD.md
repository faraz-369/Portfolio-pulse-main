# PortfolioPulse ERD

This Mermaid ER diagram reflects `backend/app/models.py`. `organization_id`
appears on all tables and is included in composite foreign keys where needed to
enforce same-tenant relationships. The diagram emphasizes principal
relationships; see [DATABASE_ARCHITECTURE.md](./DATABASE_ARCHITECTURE.md) for
all columns, constraints, and indexes.

```mermaid
erDiagram
    ORGANIZATIONS {
        string id PK
        string name
        string slug UK
        boolean is_active
        datetime created_at
    }

    USERS {
        string id PK
        string organization_id FK
        string company_id FK
        string email UK
        string role
        string password_hash
        boolean is_active
    }

    COMPANIES {
        string id PK
        string organization_id FK
        string identifier
        string slug UK
        string name
        string status
    }

    REPORTING_TEMPLATES {
        string id PK
        string organization_id FK
        string created_by FK
        string name
        int version
        boolean is_active
    }

    TEMPLATE_METRICS {
        string id PK
        string organization_id FK
        string template_id FK
        string metric_key
        string data_type
        string unit
    }

    REPORTING_PERIODS {
        string id PK
        string organization_id FK
        string template_id FK
        int year
        int month
        date start_date
        date end_date
        string status
    }

    REPORT_SUBMISSIONS {
        string id PK
        string organization_id FK
        string company_id FK
        string reporting_period_id FK
        string template_id FK
        string submitted_by FK
        string reviewed_by FK
        string decided_by FK
        string resubmission_of_id FK
        string submission_status
        string file_checksum
    }

    COMPANY_METRICS {
        string id PK
        string organization_id FK
        string company_id FK
        string reporting_period_id FK
        string report_submission_id FK
        decimal revenue
        decimal expenses
        int customer_count
        int new_customers
        int employee_count
        decimal cash_balance
    }

    SUBMISSION_EVENTS {
        string id PK
        string organization_id FK
        string submission_id FK
        string actor_id FK
        string previous_state
        string new_state
        datetime created_at
    }

    PROCESSING_LOGS {
        string id PK
        string organization_id FK
        string submission_id FK
        string event_type
        string severity
        datetime created_at
    }

    AUDIT_LOGS {
        string id PK
        string organization_id FK
        string user_id FK
        string action
        string entity_type
        string entity_id
        datetime created_at
    }

    ORGANIZATIONS ||--o{ USERS : contains
    ORGANIZATIONS ||--o{ COMPANIES : owns
    ORGANIZATIONS ||--o{ REPORTING_TEMPLATES : defines
    ORGANIZATIONS ||--o{ REPORTING_PERIODS : schedules
    ORGANIZATIONS ||--o{ REPORT_SUBMISSIONS : receives
    ORGANIZATIONS ||--o{ COMPANY_METRICS : scopes
    ORGANIZATIONS ||--o{ SUBMISSION_EVENTS : scopes
    ORGANIZATIONS ||--o{ PROCESSING_LOGS : scopes
    ORGANIZATIONS ||--o{ AUDIT_LOGS : scopes

    COMPANIES o|--o{ USERS : assigned_submitters
    USERS o|--o{ REPORTING_TEMPLATES : creates
    REPORTING_TEMPLATES ||--o{ TEMPLATE_METRICS : defines
    REPORTING_TEMPLATES ||--o{ REPORTING_PERIODS : selected_for
    REPORTING_TEMPLATES ||--o{ REPORT_SUBMISSIONS : validates

    COMPANIES o|--o{ REPORT_SUBMISSIONS : reported_by
    REPORTING_PERIODS o|--o{ REPORT_SUBMISSIONS : contains
    USERS ||--o{ REPORT_SUBMISSIONS : submits
    USERS o|--o{ REPORT_SUBMISSIONS : reviews
    USERS o|--o{ REPORT_SUBMISSIONS : decides
    REPORT_SUBMISSIONS o|--o{ REPORT_SUBMISSIONS : resubmission_chain

    REPORT_SUBMISSIONS ||--o{ COMPANY_METRICS : produces
    COMPANIES ||--o{ COMPANY_METRICS : measured_for
    REPORTING_PERIODS ||--o{ COMPANY_METRICS : measured_in
    REPORT_SUBMISSIONS ||--o{ SUBMISSION_EVENTS : transitions
    USERS ||--o{ SUBMISSION_EVENTS : acts
    REPORT_SUBMISSIONS ||--o{ PROCESSING_LOGS : logs
    USERS o|--o{ AUDIT_LOGS : performs
```

`company_id` and `reporting_period_id` on a submission are either both present
or both null. That pair is optional for unresolved failures; when present,
composite foreign keys ensure the company, period, template, submission, and
organization all belong together.
