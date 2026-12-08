import { z } from 'zod';

const uuid = z.string().uuid();
const date = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format.')
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
  }, 'Enter a valid calendar date.');
const money = z.union([z.string(), z.number().finite()])
  .transform(String)
  .pipe(z.string().regex(/^\d{1,10}(?:\.\d{1,2})?$/, 'Enter an amount with at most two decimal places.'));
const pagination = {
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
};

export const schoolParamsSchema = z.object({ schoolId: uuid }).strict();
export const feeIdParamsSchema = z.object({ schoolId: uuid, feeId: uuid }).strict();
export const structureIdParamsSchema = z.object({ schoolId: uuid, structureId: uuid }).strict();

export const feeStructureListSchema = z.object({
  ...pagination,
  sessionId: uuid.optional(),
  classId: uuid.optional(),
  q: z.string().trim().max(120).optional(),
}).strict();
export const feeStructureInputSchema = z.object({
  academicSessionId: uuid,
  classId: uuid.nullable().optional(),
  name: z.string().trim().min(2).max(160),
  amount: money.refine((value) => Number(value) <= 9999999999.99, 'Amount is too large.'),
  dueDate: date.nullable().optional(),
}).strict();
export const feeStructureUpdateSchema = z.object({
  name: z.string().trim().min(2).max(160).optional(),
  amount: money.refine((value) => Number(value) <= 9999999999.99, 'Amount is too large.').optional(),
  dueDate: date.nullable().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, {
  message: 'At least one fee structure field must be provided.',
});

export const feeListSchema = z.object({
  ...pagination,
  status: z.enum(['all', 'pending', 'partial', 'paid']).default('all'),
  sessionId: uuid.optional(),
  classId: uuid.optional(),
  q: z.string().trim().max(120).optional(),
  dueBefore: date.optional(),
  dueAfter: date.optional(),
}).strict().refine((value) => !value.dueAfter || !value.dueBefore || value.dueAfter <= value.dueBefore, {
  path: ['dueAfter'],
  message: 'dueAfter must be on or before dueBefore.',
});

export const generateFeeSchema = z.object({
  feeStructureId: uuid,
  studentId: uuid,
}).strict();
export const generateBulkFeesSchema = z.object({ feeStructureId: uuid }).strict();
export const generateClassFeesSchema = z.object({
  feeStructureId: uuid,
  classId: uuid,
}).strict();
export const eligibleStudentsSchema = z.object({
  ...pagination,
  feeStructureId: uuid,
  q: z.string().trim().max(120).optional(),
}).strict();

export const paymentInputSchema = z.object({
  amount: money.refine((value) => Number(value) > 0 && Number(value) <= 9999999999.99, {
    message: 'Payment must be greater than zero and within the supported amount.',
  }),
  paymentMethod: z.enum(['cash', 'card', 'bank_transfer', 'online', 'other']),
  transactionReference: z.string().trim().max(160).nullable().optional(),
}).strict();

export const feeReportSchema = z.object({
  sessionId: uuid.optional(),
  classId: uuid.optional(),
}).strict();
