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

## Narrow Tracker typography exception

On 5 December 2026, the Product Owner explicitly authorised Lato font-family changes in TrackerScreen.tsx and TrackerDetailScreen.tsx on both platforms. This exception is limited to standard tab, CTA, heading, card-title, descriptive and recommendation text.

It excludes all particle-field labels, heart/sleep/recovery visualisation labels, score-ring labels, chart labels, metric-visualisation typography, dimensions, layouts, animations, score/data bindings and interaction behaviour. The implementation must retain the original Exo typography for those protected visualisation-specific text styles.

## Stage B evidence — Lato typography migration

- Bundled official local Lato 400 Regular, 500 Medium, 600 SemiBold and 700 Bold files, with the SIL Open Font License included alongside them.
- Registered Lato through the existing Expo font lifecycle while retaining the existing Exo assets for the Star Orb and protected Tracker visualisation-specific text.
- Preserved all semantic typography sizes, weights, line heights, spacing, colours and hierarchy.
- Source-level Star Orb boundary: unchanged.
- TypeScript: PASS.
- Mobile regression: PASS — 92 suites, 525 tests.
- Android physical rendering: NOT VERIFIED; iOS physical rendering: NOT VERIFIED. Builds and releases remain out of scope until separately approved.

## Stage D evidence — Medication presentation

- The shared Medication Tracker now uses the compact `Today` / `Medications` / `History` labels, avoiding a three-tab truncation on narrow viewports.
- The existing, already-calculated Taken, Pending and Missed values are shown as a readable status row. No medication status, schedule, adherence or action calculation changed.
- The Journey medication card centres the existing counters and keeps the Star Orb, Recovery Core and their styles outside the changed style boundary.
- TypeScript: PASS. Mobile regression: PASS — 93 suites, 527 tests.
- Physical Android and iOS rendering remains **NOT VERIFIED**; no native build, deployment or installation is authorised in this phase.

## Stage E evidence — Android Health Connect onboarding

- Added a read-only native provider-availability check for Android. It does not request permission, read a health record, start a sync or alter a checkpoint.
- Health Data and Connected Health now distinguish provider availability from actual connection state, and present Install, Update, unsupported-device and recheck guidance truthfully.
- Android foreground return rechecks provider availability and existing read-permission summary without asking the user to force-close the app.
- The existing iOS Apple Health path, canonical health synchronisation, native metric queries, upload queue, aggregates and score calculations are unchanged.
- TypeScript: PASS. Mobile regression: PASS — 94 suites, 529 tests.
- Android physical rendering: NOT VERIFIED; iOS physical rendering: NOT VERIFIED. Builds and releases remain out of scope until separately approved.

## Stage F evidence — Nutrition and Food Preferences presentation

- Existing Nutrition presentation already normalises technical meal-head identifiers from authoritative component names, retains `Food name unavailable` when identity is genuinely absent, and presents missing portions and nutrients as `Not reported`. No Nutrition service, calculation, meal-selection, logging, Skip or Undo path changed in this stage.
- Food Preferences now gives the shared onboarding and Profile screen an explicit initial, searching, results, no-match, temporarily-unavailable and request-failed presentation. A catalogue error is never shown as a successful empty result, and users can retry the existing search request.
- The canonical catalogue endpoint, food identity, preference classification, selected IDs and save payload are unchanged. No hardcoded foods were added.
- TypeScript: PASS. Mobile regression: PASS — 95 suites, 531 tests.
- Android physical rendering: NOT VERIFIED; iOS physical rendering: NOT VERIFIED. Builds and releases remain out of scope until separately approved.

## Stage G evidence — Mind, settings and support presentation

- The shared Mind Check-in sheet now uses the registered Lato family while preserving all existing text sizes, question content, answer values, local draft persistence, server submission, same-day update and Mind-score refresh behaviour.
- Mind Check-in progress, answer choices, saved confirmation and retryable error states have explicit accessibility semantics. The close affordance now has a 44-point target; no trigger-frequency or dismissal logic changed.
- Settings uses radio-group semantics for the existing theme choices and tells the user which existing language-and-unit configuration is selected. No preference state, theme persistence or navigation changed.
- Help & Support now makes the existing external email handoff explicit. The `mailto:` destination, issue form and issue-tracking routes are unchanged.
- Tracker and Tracker Detail were audited but not modified in Stage G because the narrow typography exception keeps their protected visualisation surfaces out of scope. Existing Health Reports, PSS-10, notifications and subscriptions already provide explicit loading, empty, unavailable and retry states; no safe presentation-only defect was established from source inspection.
- TypeScript: PASS. Mobile regression: PASS — 96 suites, 534 tests. Jest emitted its existing post-run asynchronous-handle warning after a successful exit; no test failed.
- Android physical rendering: NOT VERIFIED; iOS physical rendering: NOT VERIFIED. No native build, deployment or installation occurred.

## Deferred functional issue register

Functional defects discovered while changing presentation must be recorded here or in a subsequent issue register, not corrected incidentally. The dedicated register is [PHASE1_DEFERRED_FUNCTIONAL_ISSUES_2026-12-05.md](PHASE1_DEFERRED_FUNCTIONAL_ISSUES_2026-12-05.md). No deferred functional issue was changed in this phase.

## Acceptance evidence vocabulary

`PRESERVED — VERIFIED`, `PRESERVED — SOURCE LEVEL ONLY`, `PRESERVED — AUTOMATED VERIFICATION ONLY`, `NOT VERIFIED`, `BLOCKED`, and `REGRESSION DETECTED` are the only permitted final preservation states.
