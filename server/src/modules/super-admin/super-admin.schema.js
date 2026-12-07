import { z } from 'zod';

const uuid = z.string().uuid();
const email = z.string().trim().email().max(254).transform((value) => value.toLowerCase());
const fullName = z.string().trim().min(2).max(120);
const password = z.string()
  .min(12)
  .max(72)
  .refine((value) => Buffer.byteLength(value, 'utf8') <= 72, {
    message: 'Password must be no more than 72 UTF-8 bytes.',
  });
const pagination = {
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().trim().max(150).optional(),
  status: z.enum(['all', 'active', 'inactive']).default('all'),
};

export const listQuerySchema = z.object(pagination).strict();
export const auditQuerySchema = z.object({
  ...pagination,
  action: z.string().trim().max(100).optional(),
  resourceType: z.string().trim().max(100).optional(),
}).strict();

export const idParamsSchema = z.object({ id: uuid }).strict();
export const adminParamsSchema = z.object({ adminId: uuid }).strict();
export const schoolParamsSchema = z.object({ schoolId: uuid }).strict();
export const assignmentParamsSchema = z.object({
  schoolId: uuid,
  adminId: uuid,
}).strict();

export const createAdminSchema = z.object({
  email,
  fullName,
  password,
}).strict();

const phone = z.string().trim().max(32).optional();

export const createSchoolSchema = z.object({
  name: z.string().trim().min(2).max(160),
  address: z.string().trim().max(500).optional(),
  phone,
  email: email.optional(),
  adminId: uuid,
  principal: z.object({
    email,
    fullName,
    password,
    phone,
  }).strict().optional(),
}).strict();

export const updateAdminSchema = z.object({
  email: email.optional(),
  fullName: fullName.optional(),
}).strict().refine((value) => Object.keys(value).length > 0, {
  message: 'At least one admin field must be provided.',
});

export const activeStatusSchema = z.object({ isActive: z.boolean() }).strict();
export const deleteAdminSchema = z.object({
  confirmationEmail: email,
}).strict();
export const deleteSchoolSchema = z.object({
  confirmationCode: z.string().trim().min(1).max(52),
}).strict();
export const createAssignmentSchema = z.object({
  adminId: uuid,
  schoolId: uuid,
}).strict();
export const updateSettingsSchema = z.object({
  maxSchools: z.number().int().min(1).max(1000000),
}).strict();
