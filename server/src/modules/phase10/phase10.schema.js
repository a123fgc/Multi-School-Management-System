import { z } from 'zod';

const uuid = z.string().uuid();
const date = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format.')
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
  }, 'Enter a valid calendar date.');
const pagination = {
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
};

export const schoolParamsSchema = z.object({ schoolId: uuid }).strict();
export const announcementParamsSchema = z.object({
  schoolId: uuid,
  announcementId: uuid,
}).strict();
export const notificationParamsSchema = z.object({
  schoolId: uuid,
  notificationId: uuid,
}).strict();
export const auditParamsSchema = z.object({
  ...pagination,
  q: z.string().trim().max(120).optional(),
  action: z.string().trim().regex(/^[a-z][a-z0-9._-]{1,99}$/).optional(),
}).strict();
export const announcementListSchema = z.object({
  ...pagination,
  q: z.string().trim().max(120).optional(),
}).strict();
export const announcementInputSchema = z.object({
  title: z.string().trim().min(2).max(160),
  body: z.string().trim().min(1).max(10000),
  audience: z.enum(['all', 'principals', 'teachers', 'students']),
  expiresAt: z.string().datetime({ offset: true }).nullable().optional(),
}).strict();
export const announcementUpdateSchema = announcementInputSchema.partial()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'At least one announcement field must be provided.',
  });
export const notificationListSchema = z.object({
  ...pagination,
  unreadOnly: z.enum(['true', 'false']).default('false'),
}).strict();
export const notificationReadSchema = z.object({
  read: z.boolean().default(true),
}).strict();
export const reportQuerySchema = z.object({
  fromDate: date.optional(),
  toDate: date.optional(),
  sessionId: uuid.optional(),
  classId: uuid.optional(),
}).strict().refine((value) => !value.fromDate || !value.toDate || value.fromDate <= value.toDate, {
  message: 'fromDate must be on or before toDate.',
  path: ['fromDate'],
}).refine((value) => {
  if (!value.fromDate || !value.toDate) return true;
  return (Date.parse(`${value.toDate}T00:00:00Z`) - Date.parse(`${value.fromDate}T00:00:00Z`)) / 86400000 <= 365;
}, {
  message: 'Report date ranges cannot exceed 366 days.',
  path: ['toDate'],
});
export const schoolSettingsSchema = z.object({
  contactEmail: z.union([z.literal(''), z.string().trim().email().max(254), z.null()]).transform((value) => value || null),
  contactPhone: z.string().trim().max(32).regex(/^[+0-9(). -]*$/).nullable(),
  address: z.string().trim().max(500).nullable(),
  website: z.union([z.literal(''), z.string().trim().url().max(2048), z.null()]).transform((value) => value || null),
  timezone: z.string().trim().min(1).max(64).refine((value) => {
    try {
      new Intl.DateTimeFormat('en', { timeZone: value });
      return true;
    } catch {
      return false;
    }
  }, 'Enter a valid IANA time zone.'),
  currency: z.string().regex(/^[A-Z]{3}$/),
  dateFormat: z.enum(['YYYY-MM-DD', 'DD/MM/YYYY', 'MM/DD/YYYY']),
}).strict();
