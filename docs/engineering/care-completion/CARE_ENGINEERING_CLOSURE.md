# Zestiva Care engineering closure

## Scope and authorities

This register records the cumulative Care implementation from the Fiteatsy/Zestiva and Nuetra sources. It is not production acceptance and does not alter any frozen calculation, identity, consent, assignment, HealthKit, Health Connect, nutrition, or payment contract.

- Mobile and Fiteatsy backend starting checkpoint: `5c97e2b453ee45c08325980dc15d5e63c6bfb1d2`
- Nuetra starting checkpoint: `bc4ea1819e6b97516cba4e7e0a60aa57a94f3bc3`
- Calculation authority: `backend/src/modules/care/care-calculations.ts`
- Care read API: `GET /v1/care/overview` and `GET /v1/care/evidence/:evidenceId`
- Message authority: Nuetra `external_fiteatsy_care_conversations`, `external_fiteatsy_care_messages`, quota and event tables from Alembic migration `0061_fiteatsy_care_messaging`

The machine-readable calculation and messaging register is [`CARE_CLOSURE_REGISTER.json`](CARE_CLOSURE_REGISTER.json).

## Delivered additive integration

1. Care refreshes after acknowledged Mind check-ins, report processing, profile-body updates, consultant connection changes, diet-plan selection, existing meal/water actions, and completed health uploads. It uses the existing Care refresh event and canonical health lifecycle rather than another synchronisation coordinator.
2. Care screen refresh requests are generation- and mount-guarded. A stale response cannot publish after a newer request or unmount.
3. Professional support renders the existing connected professional identity when available, distinguishes connected, assignment-pending, plan-selection and lookup-failure states, and uses existing navigation targets.
4. Both message consumers now use bounded cursor pagination, chronological history, unread acknowledgement, date separators, safe non-emergency language, governed templates and evidence references.
5. Client messages retain their existing four-message, 160-Unicode-code-point backend limit. Consultant messages can independently create the authoritative conversation and do not consume the client quota.
6. Client-originated messages create a safe Nuetra in-app notification. Consultant-originated messages attempt a delegated Fiteatsy in-app notification only after the message has committed. Notification errors do not roll back a message.
7. Client templates cover nutrition, hydration, medication, health reports, activity, recovery, sleep, calm, mind, stress, body measurements, lifestyle and general health. Consultant templates cover health-information requests, assessment, nutrition, medication, activity, recovery, sleep, mind, laboratory report, body measurement, recommendation and consultation follow-up. Each has a stable ID, category and `v1` version.

## Contract and data-flow matrix

| Area | Source authority | Consumer | Result | Execution status |
| --- | --- | --- | --- | --- |
| Care calculations CARE-001–025 | Fiteatsy persisted scores, aggregates, plans, medications, profile, reports and assessments | `CareScreen` | Existing calculation semantics exposed with evidence IDs | Source and existing backend API tests; isolated DB rerun required |
| Nutrition, hydration and medication propagation | Existing acknowledged mutation paths and Care refresh event | Active `CareScreen` | Refresh is requested without app restart | Mobile unit contract tests; device latency not measured |
| Client messaging | Fiteatsy route → Nuetra authoritative message service | `CareMessagesScreen` and Client 360 | Atomic quota, idempotency, evidence scope enforcement | Nuetra PostgreSQL integration test prepared; local DB unavailable |
| Consultant messaging | Nuetra professional route → authoritative message service → delegated Fiteatsy notification endpoint | Client 360 and mobile Care messages | Independent first message, history, unread state and safe in-app notification | Cross-service execution pending isolated services |
| Notification failure isolation | `practice_notifications`, Fiteatsy `notifications` with `source_key` idempotency | Existing notification UIs | Persisted message survives notification failure | Source and target tests; cross-service execution pending |

## Deliberately unfilled requirements

| Requirement | Status | Reason |
| --- | --- | --- |
| CARE-016 energy balance | NOT_APPLICABLE | No approved compatible intake/expenditure methodology exists; no calculation is fabricated. |
| CARE-020 longitudinal lifestyle consistency | PARTIALLY_IMPLEMENTED | A profile exists, but no approved longitudinal lifestyle authority exists. |
| `STALE` and `INSUFFICIENT` as API states | BLOCKED | Existing Care contract supports `AVAILABLE`, `PARTIAL` and `NOT_AVAILABLE`; threshold policy is not inferred. |
| Client-local-time daily reset | BLOCKED | The existing message authority does not hold an approved client timezone. The existing UTC boundary is retained and disclosed. |
| Notification retry worker and native push delivery | NOT VERIFIED | No existing approved retry worker or push transport is introduced by this scoped integration. |
| Professional cross-connection conversation inbox | PARTIALLY_IMPLEMENTED | The existing authorised Client 360 connection surface provides full history and initiation for each connection. A global cross-connection inbox would require a separately authorised tenant/assignment query and is not inferred. |

## Acceptance execution register

| ID | Scenario | Actual implementation path | Local status | Isolated PostgreSQL / cross-service status |
| --- | --- | --- | --- | --- |
| E2E-001 | Care without consultant | Authenticated Care overview and existing plan navigation | Automated API path present | NOT VERIFIED |
| E2E-002 | Nutrition propagation | Existing acknowledgement → Care refresh event → Care overview | Mobile contract path covered | NOT VERIFIED |
| E2E-003 | Medication propagation | Existing medication authority → Care overview | Existing API path | NOT VERIFIED |
| E2E-004 | Health observation propagation | Canonical health lifecycle upload timestamp → Care reload | Existing API path | NOT VERIFIED; not a native HealthKit/Connect claim |
| E2E-005 | Mind/stress propagation | Mind acknowledgment → Care refresh event | Mobile contract path covered | NOT VERIFIED |
| E2E-006 | Body propagation | Profile body save → Care refresh event | Source path covered | NOT VERIFIED |
| E2E-007 | Laboratory intelligence | Confirmed biomarker authority → Care evidence | Existing API path | NOT VERIFIED |
| E2E-008–E2E-010 | Both messaging directions and quota | Fiteatsy route ↔ Nuetra service | Nuetra integration test prepared | BLOCKED locally: PostgreSQL unavailable |
| E2E-011–E2E-012 | Evidence-linked communication | Care evidence references + Client 360 evidence chooser | Source and UI tests | NOT VERIFIED |
| E2E-013–E2E-017 | Concurrency, idempotency, bounds and reset | PostgreSQL lock, unique idempotency key, quota row | Source inspected | BLOCKED locally: PostgreSQL unavailable |
| E2E-018 | Notifications and read state | Message events and safe in-app notification endpoints | Source path and target tests | NOT VERIFIED cross-service |
| E2E-019–E2E-020 | Revocation and isolation | Existing connection, consent and tenant checks | Existing route enforcement | BLOCKED locally: PostgreSQL unavailable |
| E2E-021 | Persistence and reconnect | Authoritative conversation/message records and cursor history | Source path | BLOCKED locally: PostgreSQL unavailable |
| E2E-022 | Protected regression | Existing mobile/backend/professional test suites | To be recorded from final validation | To be recorded from exact-SHA CI |

## Required isolated CI execution

The existing GitHub PostgreSQL-enabled workflows must execute the exact pushed mobile and Nuetra commits. Required evidence is the workflow input, checked-out SHA, migrations, mobile and backend test counts, Nuetra PostgreSQL integration output, and no protected-regression failure. A local source test, static UI test, or mocked response is not a replacement for that evidence.

## Physical and production limits

No EAS build, native build, physical-device installation, OTA publication, Railway deployment, production database migration, production-data mutation, or store submission is authorised by this change. Physical device behaviour, notification delivery latency and production readiness remain pending separate authorisation.
