# Contextual Feature Discovery Engine

## Baseline and preservation

- Source baseline: `7ebb4b745116210bc041775a66c3373eac7f3422`
- Protected tag: `fiteatsy-mind-composite-v1-frozen-2026-11-24`
- Isolated worktree: `/private/tmp/fiteatsy-contextual-discovery`
- Branch: `codex/contextual-circular-discovery`
- The dirty primary checkout is not modified.

## Verified application inventory

The frozen application uses React Navigation with the Journey, Tracker, Nutrition,
Care and Profile bottom tabs. The Journey screen contains the actual Recovery Star,
Health/Fitness, Reports and Cycle controls. Nutrition is an existing tab. Help &
Support is an existing Profile route. React Native `Animated`, `react-native-svg`,
AsyncStorage and safe-area support are already available.

The historical Assist and Plans home controls are not present in the frozen baseline,
so they are not registered as targets. No simulated controls are introduced.

## Architecture

The implementation is additive under `src/features/discovery`:

- typed flow and step registry;
- deterministic state machine;
- account-scoped AsyncStorage progress;
- durable account-global, once-per-local-day automatic scheduling for at most three incomplete exposure days;
- real-anchor measurement with bounded retry and graceful pause;
- circular masked coach mark, spotlight and ripple animation;
- reduced-motion and accessibility announcements;
- actual-interaction completion events;
- manual replay API;
- privacy-safe analytics callback containing only flow/step identifiers.

The overlay never duplicates the target or calls its business handler. The original
control remains visible through the SVG mask and receives the original touch. Raw
touch-end, drag, scroll and cancelled gestures are ignored; existing confirmed route
or domain events establish completion.

## Authorised protected integration

Product Owner approval MP-CFD-002 authorises minimal integration in:

1. `src/navigation/AppNavigation.tsx` — mount the provider and report the active route.
2. `src/screens/home/HomeScreen.tsx` — wrap the existing Recovery panel with an anchor.
3. `src/components/FloatingTabBar.tsx` — wrap only the existing Nutrition tab control.
4. `src/screens/profile/HelpSupportScreen.tsx` — add the manual replay entry.

These are integration hooks only. They do not change navigation, business handlers,
health calculations, Nutrition behaviour or visual layout. The Recovery Star uses
acknowledgement by interaction with its existing metric controls; no synthetic
destination or press handler is introduced. Nutrition completion is confirmed by the
existing `Nutrition` route becoming visible after the original tab handler runs.

## Actual feature inventory

| Feature | Route | Existing component/action | Proposed anchor and trigger | Eligibility | Completion | Classification |
| --- | --- | --- | --- | --- | --- | --- |
| Recovery Star | `Journey` | `RecoveryPanel`; select an existing domain | `home.recovery-star`; first eligible Home visit | Authenticated account, measurable target | Existing metric selection handler emits confirmed domain event | `INTEGRATED` |
| Nutrition | `Nutrition` | `FloatingTabBar`; open Nutrition hub and meal tracking | `tabs.nutrition`; second initial-flow step | Authenticated account, measurable tab | `Nutrition` route visible | `INTEGRATED` |
| Manual replay | `HelpSupport` → `Journey` | Help row; replays initial guidance | Existing Help row | Authenticated account | Starts manual flow without exposure mutation | `INTEGRATED` |
| Health data connections | `HealthData`, `ConnectedHealth` | Existing sync/connect controls | Health connection CTA | Platform available and not connected | Existing successful connection event | `SEALED_INTEGRATION_REQUIRES_APPROVAL` |
| Activity | `Tracker`, `TrackerDetail` | Existing Activity tab/card | Activity tab/card | Canonical activity data or supported empty state | Existing route/tab event | `SEALED_INTEGRATION_REQUIRES_APPROVAL` |
| Sleep | `Tracker`, `TrackerDetail` | Existing Sleep tab/card | Sleep tab/card | Supported platform | Existing route/tab event | `SEALED_INTEGRATION_REQUIRES_APPROVAL` |
| Food logging | `Nutrition` | Existing meal option/log controls | First eligible meal action | Published plan available | Existing successful log event | `SEALED_INTEGRATION_REQUIRES_APPROVAL` |
| Cycle | `Cycle`, `CycleCalendar`, `CycleInsights` | Existing Cycle action and screens | Home Cycle action | Existing platform eligibility | `Cycle` route visible | `SEALED_INTEGRATION_REQUIRES_APPROVAL` |
| Health Reports | `Reports`, `ReportComparison`, `ReportsChat` | Existing Health Reports action | Home Health Reports action | Authenticated account | `Reports` route visible | `SEALED_INTEGRATION_REQUIRES_APPROVAL` |
| Medication | `MedicationCalendar`, `MedicationForm` | Existing medication card/log controls | Medication card | Medication feature available | Existing route or successful log event | `SEALED_INTEGRATION_REQUIRES_APPROVAL` |
| Wellness sessions | `BreathingSession`, `FocusSession`, `MovementSession`, `HydrationSession` | Existing session CTAs | Relevant session CTA | Feature available | Existing session start/success event | `SEALED_INTEGRATION_REQUIRES_APPROVAL` |
| Profile and security | `Profile`, `MyProfile`, `Security` | Existing Profile tab/rows | Profile tab | Authenticated account | Existing route event | `AVAILABLE_PENDING_INTEGRATION` |
| Consultant care | `Care`, `ConsultantBooking` | Existing Care tab | Care tab | Existing assignment/access rules | Existing route event | `AVAILABLE_PENDING_INTEGRATION` |
| Biomarkers | `HealthMetricDetail`, `ConnectedMetrics` | Existing metric cards | Metric card | Metric present | Detail route visible | `SEALED_INTEGRATION_REQUIRES_APPROVAL` |
| Health history/progress | `TrackerDetail`, `HealthMetricDetail` | Existing charts | Existing history card | Historical records available | Detail route visible | `SEALED_INTEGRATION_REQUIRES_APPROVAL` |
| Historical Assist/Plans controls | none in this baseline | Not registered | none | none | none | `NOT_AVAILABLE` |

No additional feature is registered without a real target and explicit frozen-file
approval. This prevents discovery configuration from implying a missing business
feature or changing an existing workflow.

## Failure isolation

Unavailable routes or anchors pause the session. Measurement is retried a bounded
number of times. Storage failures, malformed persisted state and analytics failures
do not block startup or the host feature. Account changes immediately clear the
visible target and reload only the new account's progress.

Progress is local and account-scoped in AsyncStorage. It survives ordinary process
termination and restart, but cross-device and reinstall enforcement are not
guaranteed because MP-CFD-002 prohibits a backend contract or migration.

The daily automatic-session claim is also durable and account-scoped. It serialises
concurrent triggers within one running JavaScript process and survives remounts and
process restart. As local-only state, it cannot coordinate two devices and is lost
when application storage is removed.

## Feature flag

The engine defaults disabled. Only
`EXPO_PUBLIC_CONTEXTUAL_DISCOVERY_ENABLED=true` enables automatic and manual
sessions. When disabled, the provider performs no progress or daily-session writes,
renders no overlay or animation, and the original target handlers remain the sole
source of business and navigation actions.

## Visual reference status

The implementation uses Fiteatsy's existing palette and typography tokens with a
large circular brand-coloured field, circular spotlight, concentric ripple, in-circle
copy and “Skip for today”. The Product Owner screenshot referenced by MP-CFD-002 was
not present as an inspectable image attachment in this task, so pixel-level screenshot
parity remains unverified pending Product Owner runtime acceptance.
