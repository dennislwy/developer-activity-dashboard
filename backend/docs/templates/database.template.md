<!--
Database schema documentation template.

- Save or update as `docs/database.md`.
- Always update `**Last Updated: YYYY-MM-DD HH:mm:ss**` in bold directly below the main heading.
- Group similar tables under numbered sections (`## 1. ...`, `## 2. ...`).
- Keep `## Table of Contents` right before `## Connection & Pragmas` and keep every anchor in sync with section and table headings.
- Place the Mermaid `erDiagram` directly after the overview table inside `## Table Overview`.
- Bold `**Indexes:**` and `**Notes:**` labels.
- In `## Foreign Key Cascade Rules`, place `Parent Table.Column` first, followed by `Child Table.Column`, `On Delete`, and `Effect & Design Rationale`.
- Write in ASD-STE100 style: one idea per sentence, active voice, one term for one thing.
- Delete these HTML comments and every `<placeholder>` before you save.
-->

# <Service Name> Database Schema

**Last Updated: <YYYY-MM-DD HH:mm:ss>**

{{One-sentence overview of the relational schema, supported database engines (for example, SQLite and PostgreSQL), ORM layer, and Alembic/migration range (`path/to/migrations/0001_initial.py` through `XXXX_latest.py`).}}

## Table of Contents

- [ Database Schema](#-database-schema)
  - [Table of Contents](#table-of-contents)
  - [Connection \& Pragmas](#connection--pragmas)
  - [Table Overview](#table-overview)
  - [1. \<Section 1 Name\>](#1-section-1-name)
    - [`<table_1>`](#table_1)
    - [`<table_2>`](#table_2)
  - [2. \<Section 2 Name\>](#2-section-2-name)
    - [`<table_3>`](#table_3)
  - [Foreign Key Cascade Rules](#foreign-key-cascade-rules)

## Connection & Pragmas

<!-- List connection settings, engine pragmas, timezone handling, and enum/constraint conventions. -->

`<session/config module>` configures every connection with:

- `<PRAGMA / setting 1>` — <why this setting is used>.
- `<PRAGMA / setting 2>` — <why this setting is used>.

<State timestamp timezone storage rules and enum/check constraint conventions.>

## Table Overview

| Section          | Table       | Primary Key                | Purpose                                 |
| ---------------- | ----------- | -------------------------- | --------------------------------------- |
| <Section 1 Name> | `<table_1>` | `<pk_col>`                 | <One-line summary of the table's role.> |
| <Section 1 Name> | `<table_2>` | `<pk_col>`                 | <One-line summary of the table's role.> |
| <Section 2 Name> | `<table_3>` | `(<pk_col_1>, <pk_col_2>)` | <One-line summary of the table's role.> |

```mermaid
erDiagram
    table_1 {
        int id PK
        string external_id UK
        string state
        datetime updated_at
    }

    table_2 {
        string id PK
        int table_1_id FK
        text payload_json
        datetime created_at
    }

    table_3 {
        string parent_id PK,FK
        string child_id PK,FK
        string role
    }

    table_1 ||--o{ table_2 : "<relationship verb> (CASCADE)"
    table_1 ||--o{ table_3 : "<relationship verb> (CASCADE)"
    table_2 ||--o{ table_3 : "<relationship verb> (RESTRICT)"
```

---

## 1. <Section 1 Name>

### `<table_1>`

<!-- One or two sentences explaining what one row represents and which component owns writes. -->

<Brief description of `<table_1>`.>

| Column          | Type               | Nullable | Default / Constraint            | Purpose                          |
| --------------- | ------------------ | -------- | ------------------------------- | -------------------------------- |
| `<id>`          | `<INTEGER>`        | No       | `PK`, `<AUTOINCREMENT / CHECK>` | <What this column stores.>       |
| `<column_name>` | `<VARCHAR(128)>`   | No       | `UNIQUE`                        | <What this column stores.>       |
| `<state>`       | `<VARCHAR(32)>`    | No       | `<default>`, `CHECK`            | One of `<value_1>`, `<value_2>`. |
| `<updated_at>`  | `<DATETIME (UTC)>` | No       | `<default>`                     | Last modification timestamp.     |

**Indexes:**
- `<ix_table_1_col>` on `(<col_1>, <col_2>)` — <query pattern this index accelerates>.

### `<table_2>`

<Brief description of `<table_2>`.>

| Column         | Type               | Nullable | Default / Constraint                     | Purpose                             |
| -------------- | ------------------ | -------- | ---------------------------------------- | ----------------------------------- |
| `<id>`         | `<VARCHAR(36)>`    | No       | `PK`                                     | <What this column stores.>          |
| `<parent_id>`  | `<INTEGER>`        | No       | `FK -> <table_1>.<id> ON DELETE CASCADE` | <What this foreign key references.> |
| `<created_at>` | `<DATETIME (UTC)>` | No       | `<default>`                              | Creation timestamp.                 |

**Indexes:**
- `<ix_table_2_col>` on `(<col>)` — <query pattern this index accelerates>.

---

## 2. <Section 2 Name>

### `<table_3>`

<Brief description of `<table_3>`.>

| Column        | Type            | Nullable | Default / Constraint                            | Purpose                             |
| ------------- | --------------- | -------- | ----------------------------------------------- | ----------------------------------- |
| `<parent_id>` | `<VARCHAR(36)>` | No       | `PK`, `FK -> <table_1>.<id> ON DELETE CASCADE`  | <What this foreign key references.> |
| `<child_id>`  | `<VARCHAR(36)>` | No       | `PK`, `FK -> <table_2>.<id> ON DELETE RESTRICT` | <What this foreign key references.> |
| `<role>`      | `<VARCHAR(32)>` | No       | `CHECK`                                         | One of `<role_1>`, `<role_2>`.      |

**Indexes:**
- `<ix_table_3_child_id>` on `(<child_id>)` — <query pattern this index accelerates>.

---

## Foreign Key Cascade Rules

<!-- Document every foreign key constraint, its ON DELETE behavior, and why independent tables omit foreign keys. -->

<Database engine> enforces all foreign key constraints via `<pragma / engine behavior>`.

| Parent Table.Column | Child Table.Column      | `ON DELETE` Rule | Effect & Design Rationale                        |
| ------------------- | ----------------------- | ---------------- | ------------------------------------------------ |
| `<table_1>.<id>`    | `<table_2>.<parent_id>` | `CASCADE`        | <What deleting a parent row does and why.>       |
| `<table_1>.<id>`    | `<table_3>.<parent_id>` | `CASCADE`        | <What deleting a parent row does and why.>       |
| `<table_2>.<id>`    | `<table_3>.<child_id>`  | `RESTRICT`       | <What deleting a referenced row blocks and why.> |

**Notes:**
- <Explain soft-delete / state-transition cleanup order if rows are not hard-deleted immediately.>
- <List tables that intentionally have no foreign key constraints and why.>
