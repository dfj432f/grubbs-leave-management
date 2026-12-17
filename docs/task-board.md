# Dated task board

## 2026-12-15 — initial plan

| ID | Task | Outcome / completion check | Status |
|---|---|---|---|
| T1 | Scaffold Docker services | PostgreSQL, Django, Next.js start together | Done |
| T2 | Implement authentication and roles | Three seeded users; employee and HR API rules tested | Done |
| T3 | Implement leave data workflow | Migration, create/list/approve/reject with persisted PostgreSQL data | Done |
| T4 | Build employee journey | Create request and see saved status/history | Done |
| T5 | Build HR journey | Review all requests and approve/reject with notes | Done |
| T6 | Execute cross-role QA | README table populated with pass/fail evidence | Done |
| T7 | Clean-checkout verification | Fresh Docker startup and seeded login instructions | Not run |
| I1 | Balance/calendar view | Useful idea; not implemented due to scope | Idea |
| I2 | Email notifications | Useful idea; not implemented because no mail provider requirement | Idea |
| I3 | Employee teams/manager assignment | Useful idea; not implemented; current product has one demo HR role | Idea |

## Initial plan

1. Map the two-role workflow and document assumptions.
2. Build PostgreSQL/Django API and migrations.
3. Build Next.js login and role-specific dashboard.
4. Seed data and exercise direct API plus browser flows.
5. Record QA evidence and clean-checkout results.

## Updated progress

- 2026-12-15: implementation, existing-volume Docker startup, and browser verification complete; a clean-checkout empty-volume run was not performed.
