import { z } from 'zod';

// PostgreSQL accepts canonical UUID text even when legacy identities do not
// carry an RFC version/variant nibble. These authoritative IDs must round-trip
// unchanged; malformed or non-canonical values remain rejected.
export const postgresUuidSchema = z.string().trim().regex(
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  'Must be a canonical PostgreSQL UUID.',
);

// External Consultant identities are provisioned by the external signup
// lifecycle and intentionally live in the text-backed users namespace. Keep
// this contract separate from internal assignment identifiers so Senior and
// internal Consultant assignment remains canonical-UUID-only.
export const externalProfessionalIdSchema = z.string().trim().regex(
  /^ext_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  'Must be an established External Consultant identifier.',
);

export const professionalAssignmentSchema = z.object({
  clientUserId: postgresUuidSchema,
  professionalUserId: postgresUuidSchema,
  professionalType: z.enum(['CONSULTANT', 'PRACTITIONER', 'MENTOR']),
  relationshipType: z.string().trim().min(2).max(80),
  reason: z.string().trim().max(240).optional(),
  allowReassignment: z.boolean().optional().default(false),
}).strict();

export const professionalAssignmentBatchSchema = professionalAssignmentSchema
  .omit({ clientUserId: true })
  .extend({
    clientUserIds: z.array(postgresUuidSchema).min(1).max(100)
      .transform((values) => [...new Set(values)]),
  })
  .strict();

export const externalPracticeReferralSchema = z.object({
  clientUserId: postgresUuidSchema,
  professionalUserId: externalProfessionalIdSchema,
  reason: z.string().trim().max(240).optional(),
  allowReassignment: z.boolean().optional().default(false),
}).strict();

export const platformConsultantReferralSchema = z.object({
  clientUserId: postgresUuidSchema,
  authIdentityId: postgresUuidSchema,
  displayName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(180).nullable().optional(),
  professionalType: z.string().trim().max(180).nullable().optional(),
  reason: z.string().trim().max(240).optional(),
  allowReassignment: z.boolean().optional().default(false),
}).strict();

export const assignmentValidationDetails = (error: z.ZodError) => ({
  fieldErrors: error.flatten().fieldErrors,
  formErrors: error.flatten().formErrors,
  issues: error.issues.map((issue) => ({
    path: issue.path.map(String).join('.'),
    code: issue.code,
    message: issue.message,
  })),
});
