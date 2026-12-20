import express from 'express';
import cors from 'cors';
import { pathToFileURL } from 'node:url';
import { env } from './config/env.js';
import {
  getDatabaseSchemaStatus,
  type DatabaseSchemaStatus
} from './db/migrator.js';
import { checkDatabaseReadiness } from './db/pool.js';
import { intelligenceRouter } from './modules/intelligence/intelligence.routes.js';
import { checkinsRouter } from './modules/checkins/checkins.routes.js';
import { nudgesRouter } from './modules/nudges/nudges.routes.js';
import { employerRouter } from './modules/employer/employer.routes.js';
import { wearablesRouter } from './modules/wearables/wearables.routes.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { reportsRouter } from './modules/reports/reports.routes.js';
import { platformRouter } from './modules/platform/platform.routes.js';
import { profileRouter } from './modules/profile/profile.routes.js';
import { healthRouter } from './modules/health/health.routes.js';
import { biomarkersRouter } from './modules/biomarkers/biomarkers.routes.js';
import { consultantWorkspaceContractRouter, consultantsRouter } from './modules/consultants/consultants.routes.js';
import { consultantClient360Router } from './modules/consultants/client360.routes.js';
import { consultantNutritionRouter, platformNutritionRouter, requireConsultantClientAssignment } from './modules/nutrition/nutrition.routes.js';
import { medicationsRouter } from './modules/medications/medications.routes.js';
import { assessmentsRouter } from './modules/assessments/assessments.routes.js';
import { adminRouter } from './modules/admin/admin.routes.js';
import { professionalAssignmentsRouter } from './modules/professional-assignments/professional-assignments.routes.js';
import { delegatedRouter } from './modules/admin/delegated.routes.js';
import { paymentsRouter, razorpayWebhookRouter, subscriptionsRouter } from './modules/subscriptions/subscriptions.routes.js';
import { bootstrapInitialAdminFromEnvironment } from './modules/admin/admin.service.js';
import { scheduleDeletedReportPurge } from './jobs/purge-deleted-reports.js';
import { scheduleHealthRecalculationProcessor } from './jobs/process-health-recalculations.js';
import { adminGrievancesRouter, grievancesRouter, profilePhotoRouter } from './modules/grievances/grievances.routes.js';
import { preferencesRouter } from './modules/preferences/preferences.routes.js';
import { requireAuthenticatedAccount } from './modules/auth/auth.middleware.js';
import { externalClientsRouter } from './modules/external-clients/external-clients.routes.js';
import { externalClientInvitationsRouter, externalIntakeRouter } from './modules/external-clients/external-client-invitations.routes.js';
import { externalConsultantsRouter } from './modules/external-consultants/external-consultants.routes.js';
import { externalConsultantAccessRouter } from './modules/external-consultants/external-consultant-access.routes.js';
import { careRouter } from './modules/care/care.routes.js';
import { scheduleClientDirectorySync } from './modules/client-directory/client-directory-sync.service.js';

type CreateAppOptions = {
  readinessCheck?: () => Promise<boolean>;
};

const REGISTERED_ROUTE_GROUPS = [
  'GET /',
  'GET /health',
  'GET /ready',
  'GET /v1/version',
  '/v1/intelligence',
  '/v1/checkins',
  '/v1/nudges',
  '/v1/employer',
  '/v1/wearables',
  '/v1/auth',
  '/v1/reports',
  '/v1/health',
  '/v1/biomarkers',
  '/v1/consultants',
  '/v1/consultants/medication-exceptions',
  '/v1/clients',
  '/v1/consultants/*/diet-plans',
  '/v1/admin',
  '/v1/admin/qa-identities',
  '/v1/internal/delegated',
  '/v1/subscriptions',
  '/v1/payments',
  '/v1/webhooks/razorpay',
  '/v1/platform',
  '/v1/platform/medications',
  '/v1/platform/nutrition-plan',
  '/v1/assessments',
  '/v1/profile'
  ,'/v1/preferences'
  ,'/v1/grievances'
  ,'/v1/admin/grievances'
  ,'/v1/external/clients'
  ,'/v1/external/intake'
  ,'/v1/external-consultants'
  ,'/v1/care'
  ,'/v1/internal/external-consultant-access'
];

const logStartupRoutes = () => {
  console.log('Fiteatsy backend startup', {
    service: env.serviceName,
    version: env.version,
    environment: env.environment,
    gitCommit: env.gitCommit,
    routeGroups: REGISTERED_ROUTE_GROUPS
  });
};

export const createApp = (options: CreateAppOptions = {}) => {
  const app = express();
  const readinessCheck = options.readinessCheck ?? checkDatabaseReadiness;
  const parseDietDraftUpdate = express.json({ limit: '512kb' });
  const parseHealthObservationBatch = express.json({ limit: '512kb' });

  app.use(cors());
  app.use('/v1/webhooks', razorpayWebhookRouter);
  app.use('/v1/consultants/clients/:clientId/diet-plans/:dietPlanId', (req, res, next) => {
    if (req.method !== 'PATCH') return next();
    return parseDietDraftUpdate(req, res, next);
  });
  // HealthKit backfills contain source provenance for every observation. Parse
  // this one bounded batch route with an explicit ceiling before the default
  // JSON middleware; the route still enforces its 1,000-item schema limit.
  app.use('/v1/health/observations:batch', parseHealthObservationBatch);
  app.use(express.json());

  app.get('/', (_req, res) => {
    res.json({
      ok: true,
      service: env.serviceName,
      version: env.version,
      environment: env.environment,
      git_commit: env.gitCommit,
      route_groups: REGISTERED_ROUTE_GROUPS
    });
  });

  app.get('/health', (_req, res) => {
    res.json({ ok: true, service: env.serviceName });
  });

  app.get('/ready', async (_req, res) => {
    try {
      const databaseReady = await readinessCheck();
      if (!databaseReady) {
        return res.status(503).json({
          ok: false,
          service: env.serviceName,
          checks: {
            database: 'not_ready'
          }
        });
      }

      return res.status(200).json({
        ok: true,
        service: env.serviceName,
        checks: {
          database: 'ready'
        }
      });
    } catch (error) {
      return res.status(503).json({
        ok: false,
        service: env.serviceName,
        checks: {
          database: 'not_ready'
        },
        message: error instanceof Error ? error.message : 'Database readiness check failed.'
      });
    }
  });

  app.get('/v1/version', (_req, res) => {
    const buildIdentity = env.buildIdentity;
    res.json({
      service: env.serviceName,
      version: env.version,
      environment: env.environment,
      git_commit: buildIdentity.commitSha,
      commitSha: buildIdentity.commitSha,
      identityStatus: buildIdentity.identityStatus,
      buildIdentityVersion: buildIdentity.buildIdentityVersion,
      identitySource: buildIdentity.source,
      builtAt: buildIdentity.builtAt,
      identityError: buildIdentity.identityError
    });
  });

  app.use('/v1/intelligence', intelligenceRouter);
  app.use('/v1/checkins', checkinsRouter);
  app.use('/v1/nudges', nudgesRouter);
  app.use('/v1/employer', employerRouter);
  app.use('/v1/wearables', wearablesRouter);
  app.use('/v1/auth', authRouter);
  app.use('/v1/reports', reportsRouter);
  app.use('/v1/health', healthRouter);
  app.use('/v1/biomarkers', biomarkersRouter);
  app.use('/v1/external/intake', externalIntakeRouter);
  app.use('/v1/external/clients/:clientId/invitations', externalClientInvitationsRouter);
  app.use('/v1/external/clients', externalClientsRouter);
  app.use('/v1/consultants/clients/:clientId',requireAuthenticatedAccount,requireConsultantClientAssignment);
  app.use('/v1/consultants', consultantClient360Router);
  app.use('/v1/consultants', consultantsRouter);
  app.use('/v1/consultants', consultantNutritionRouter);
  app.use('/v1/clients/:clientId',requireAuthenticatedAccount,requireConsultantClientAssignment);
  app.use('/v1/clients', consultantWorkspaceContractRouter);
  app.use('/v1/admin', adminRouter);
  app.use('/v1/admin/grievances', adminGrievancesRouter);
  app.use('/v1/grievances', grievancesRouter);
  app.use('/v1/professional-assignments', professionalAssignmentsRouter);
  app.use('/v1/internal/delegated', delegatedRouter);
  app.use('/v1/subscriptions', subscriptionsRouter);
  app.use('/v1/payments', paymentsRouter);
  app.use('/v1/platform/medications', medicationsRouter);
  app.use('/v1/platform', platformRouter);
  app.use('/v1/platform', platformNutritionRouter);
  app.use('/v1/assessments', assessmentsRouter);
  app.use('/v1/profile', profileRouter);
  app.use('/v1/profile', profilePhotoRouter);
  app.use('/v1/preferences', preferencesRouter);
  app.use('/v1/external-consultants', externalConsultantsRouter);
  app.use('/v1/care', careRouter);
  app.use('/v1/internal/external-consultant-access', externalConsultantAccessRouter);
  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const message = error instanceof Error ? error.message : 'Internal server error';
    return res.status(500).json({ error: 'INTERNAL_SERVER_ERROR', message });
  });

  return app;
};

export const app = createApp();

export class DatabaseMigrationRequiredError extends Error {
  readonly code = 'DATABASE_MIGRATION_REQUIRED';
  constructor(readonly schemaStatus: DatabaseSchemaStatus) {
    super('DATABASE_MIGRATION_REQUIRED');
    this.name = 'DatabaseMigrationRequiredError';
  }
}

type InitializeBackendOptions = {
  schemaStatusCheck?: () => Promise<DatabaseSchemaStatus>;
  adminBootstrap?: typeof bootstrapInitialAdminFromEnvironment;
  scheduleJobs?: boolean;
};

export const initializeBackend = async (options: InitializeBackendOptions = {}) => {
  const schemaStatus = await (options.schemaStatusCheck ?? getDatabaseSchemaStatus)();
  console.log('DATABASE_SCHEMA_STATUS', schemaStatus);
  if (schemaStatus.status !== 'CURRENT') {
    throw new DatabaseMigrationRequiredError(schemaStatus);
  }

  const adminBootstrap = await (options.adminBootstrap ?? bootstrapInitialAdminFromEnvironment)();
  console.log('Initial admin bootstrap status', {
    enabled: adminBootstrap.enabled,
    activeAdminExists: adminBootstrap.activeAdminExists,
    bootstrapAuditExists: adminBootstrap.bootstrapAuditExists,
    adminUserFound: adminBootstrap.adminUserFound,
    completed: adminBootstrap.completed,
    reason: 'reason' in adminBootstrap ? adminBootstrap.reason : undefined
  });
  if (adminBootstrap.status === 'bootstrapped') {
    console.log('Initial admin bootstrap completed.');
  }
  if (options.scheduleJobs ?? true) {
    scheduleDeletedReportPurge();
    scheduleHealthRecalculationProcessor();
    scheduleClientDirectorySync();
  }
};

export const startServer = async () => {
  await initializeBackend();
  logStartupRoutes();
  return app.listen(env.port, () => {
    console.log(`Fiteatsy backend listening on ${env.port}`);
  });
};

const isDirectRun =
  process.argv[1] != null && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  void startServer().catch((error) => {
    console.error(
      error instanceof Error
        ? `Failed to start Fiteatsy backend: ${error.message}`
        : 'Failed to start Fiteatsy backend.'
    );
    process.exitCode = 1;
  });
}
