# Phase 1 UI/UX Preservation Register — 5 December 2026

## Authority and starting point

- Authoritative shared mobile baseline: `fd38f75f3a842aa3915403c84623f866ce05b3db` (`codex/android-unified-source-parity`).
- Frozen iOS functional ancestor: `7ebb4b745116210bc041775a66c3373eac7f3422`, tagged `fiteatsy-mind-composite-v1-frozen-2026-11-24`.
- Android native-validation ancestor: `46f9e210f70f063e39f36d290598e8785394a926`.
- Phase 1 branch: `codex/phase1-cross-platform-ux-parity`, created directly from `fd38f75…`.
- Starting validation: `npx tsc --noEmit` passed; Jest passed 92 suites / 523 tests.
- Physical-device acceptance: Android **NOT VERIFIED**; iOS **NOT VERIFIED**.

This register is the Phase 1 change boundary. It does not redefine any historical release, frozen tag, backend contract, calculation methodology, or accepted product flow.

## Worktree protection

- `/Users/l.paunikar/Desktop/fiteatsy-mobile` is a separate dirty worktree at `8eda760…`; it is not a Phase 1 source and must not be touched.
- `/private/tmp/fiteatsy-android-unified-source-parity` is the shared-release worktree. It has pre-existing uncommitted Android native changes created during an earlier EAS operation: removal of the `expo-channel-name: production` request-header metadata and newline normalization. That worktree remains untouched. The header removal is **not accepted** and must never be copied into Phase 1.
- The Phase 1 worktree is clean at the authoritative source commit before this register is added.

## Protected functionality inventory

| ID | Module | Status | Protected owner / boundary | Verification boundary |
| --- | --- | --- | --- | --- |
| `STARTUP_SPLASH` | Cold launch and bootstrap | FROZEN | `src/screens/auth/SplashScreen.tsx`, `App.tsx`, native Expo Updates configuration | `test/videoIntro.test.ts`, `test/acceptedProductBaseline.test.ts` |
| `AUTH_AND_ONBOARDING` | Registration, OTP, returning-user routing, PIN | FROZEN / ACCEPTED | `src/screens/auth/**`, `src/screens/onboarding/**`, `src/state/AppContext.tsx` | Auth, onboarding, session and relogin suites |
| `STAR_ORB_RECOVERY_CORE` | Journey Star Orb, Recovery Core, score animation and typography | FROZEN | `src/screens/home/HomeScreen.tsx`, `src/assets/fiteatsy-home/**`, score services | Star Orb, score-authority and recovery-trend suites; visual QA |
| `HEALTH_INGESTION` | HealthKit, Health Connect, local persistence, ingestion and upload | FROZEN | `src/services/appleHealthService.ts`, `src/services/healthConnectService.ts`, sync coordinator | Health platform, sync, aggregation and isolation suites |
| `MEDICATION_FUNCTION` | Schedule, dose actions, adherence and reminders | FROZEN | `src/services/medicationUtils.ts`, `src/services/medicationNotificationService.ts`, app state contracts | `test/medicationUtils.test.ts` and existing contract suites |
| `NUTRITION_FUNCTION` | Published plans, meal choice, log, skip, undo and API contracts | FROZEN / ACCEPTED | Nutrition services and backend contracts | Nutrition mobile and backend contract suites |
| `FOOD_PREFERENCES_FUNCTION` | Canonical search and preference persistence | FROZEN | Food Preferences screens and services | Onboarding / nutrition contract suites |
| `REPORTS_FUNCTION` | Upload, extraction, review, history and access | FROZEN | `ReportsScreen`, report services and backend | Reports / ownership / date-integrity suites |
| `ASSESSMENTS_FUNCTION` | PSS-10, Mind Check-in and wellness scoring | FROZEN | Assessment and Mind components/services | PSS-10 and Mind suites |
| `NAVIGATION` | Canonical five-tab footer and feature routes | FROZEN | `src/navigation/**`, `src/components/FloatingTabBar.tsx` | `test/globalMobileUiShell.test.ts`, baseline contracts |
| `NETWORK_AND_IDENTITY` | Session, account scope, retry and local state | FROZEN | auth, network and scoped-storage services | Auth, session, identity, network and isolation suites |
| `BACKEND_AND_CONSULTANT` | APIs, database, consultant access and tenancy | FROZEN / OUT OF SCOPE | `backend/**`, Consultant repository | Existing backend CI only; no Phase 1 edits |

## Authorised Phase 1 surfaces

1. Shared application typography, excluding the Star Orb / Recovery Core subtree.
2. Responsive presentation and shared visual components only after per-consumer impact review.
3. Medication Tracker and Journey medication-summary presentation, without payload, schedule, adherence or action changes.
4. Android-only Health Connect provider-discovery, installation and connection-state presentation, without ingestion or queue changes.
5. Nutrition, Food Preferences, Tracker, Wellness, Reports, Assessment, Profile, Settings, Notification, Subscription and issue-report presentation only.
6. Focused tests and documentation that preserve or strengthen existing coverage.

## Initial file classification

| Classification | Paths / rule |
| --- | --- |
| AUTHORISED UX CHANGE | `App.tsx`, `src/design/tokens.ts`, shared typography components, and explicitly audited affected screen presentation files |
| SHARED DEPENDENCY — IMPACT REVIEW | `src/components/Screen.tsx`, `KeyboardAwareFormScreen.tsx`, `FloatingTabBar.tsx`, `PageHeader.tsx`, `PrimaryButton.tsx`, `Card.tsx`, `SegmentedTabs.tsx` |
| FROZEN — PROTECTED | `src/screens/home/HomeScreen.tsx`, `src/assets/fiteatsy-home/**`, `src/services/canonicalHealthSyncCoordinator.ts`, health calculation and score-reconciliation services |
| FUNCTIONAL — OUT OF SCOPE | `backend/**`, migrations, API clients/contracts, ingestion/query implementations, medication service logic, nutrition persistence and Consultant code |
| NATIVE — PROTECTED EXCEPT APPROVED UX ENABLEMENT | `ios/**`, `android/**`, native HealthKit/Health Connect modules; no native regeneration or credential changes |

## Typography preservation rule

The source uses Exo 400/500/600/700. Phase 1 will preserve those numeric weights, sizes, line heights, spacing and hierarchy by bundling official local Lato 400 Regular, 500 Medium, 600 SemiBold and 700 Bold assets. The Star Orb and Recovery Core keep their current Exo rendering through a local protected typography boundary.

## Deferred functional issue register

Functional defects discovered while changing presentation must be recorded here or in a subsequent issue register, not corrected incidentally. Initial deferred domains: health and nutrition sync latency, runtime cache propagation, food-search contract failures, score methodology/coverage, medication engine behaviour, report extraction/persistence, Mind trigger frequency, OTP/session logic, Consultant propagation and native ingestion.

## Acceptance evidence vocabulary

`PRESERVED — VERIFIED`, `PRESERVED — SOURCE LEVEL ONLY`, `PRESERVED — AUTOMATED VERIFICATION ONLY`, `NOT VERIFIED`, `BLOCKED`, and `REGRESSION DETECTED` are the only permitted final preservation states.
