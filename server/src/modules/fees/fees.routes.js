import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { requirePrincipalPermission } from '../../middleware/requirePrincipalPermission.js';
import { tenantResolver } from '../../middleware/tenantResolver.js';
import { validate } from '../../middleware/validate.js';
import { feesController as controller } from './fees.controller.js';
import {
  eligibleStudentsSchema,
  feeIdParamsSchema,
  feeListSchema,
  feeReportSchema,
  feeStructureInputSchema,
  feeStructureListSchema,
  feeStructureUpdateSchema,
  generateBulkFeesSchema,
  generateClassFeesSchema,
  generateFeeSchema,
  schoolParamsSchema,
  structureIdParamsSchema,
  paymentInputSchema,
} from './fees.schema.js';

const router = Router();

function feeScope(paramsSchema = schoolParamsSchema) {
  return [
    authenticate,
    validate(paramsSchema, 'params'),
    authorize('admin', 'principal'),
    tenantResolver,
    requirePrincipalPermission('manageFees'),
  ];
}

const schoolFees = feeScope();
const structureParams = feeScope(structureIdParamsSchema);
const feeParams = feeScope(feeIdParamsSchema);

router.get('/schools/:schoolId/fees/reports', ...schoolFees, validate(feeReportSchema, 'query'), controller.report);
router.get('/schools/:schoolId/fees/options', ...schoolFees, controller.options);
router.get(
  '/schools/:schoolId/fees/eligible-students',
  ...schoolFees,
  validate(eligibleStudentsSchema, 'query'),
  controller.eligibleStudents,
);
router.get('/schools/:schoolId/fees/structures', ...schoolFees, validate(feeStructureListSchema, 'query'), controller.listStructures);
router.post('/schools/:schoolId/fees/structures', ...schoolFees, validate(feeStructureInputSchema), controller.createStructure);
router.patch(
  '/schools/:schoolId/fees/structures/:structureId',
  ...structureParams,
  validate(feeStructureUpdateSchema),
  controller.updateStructure,
);
router.delete('/schools/:schoolId/fees/structures/:structureId', ...structureParams, controller.deleteStructure);

router.post('/schools/:schoolId/fees/generate', ...schoolFees, validate(generateFeeSchema), controller.generateForStudent);
router.post('/schools/:schoolId/fees/generate/bulk', ...schoolFees, validate(generateBulkFeesSchema), controller.generateBulk);
router.post('/schools/:schoolId/fees/generate/class', ...schoolFees, validate(generateClassFeesSchema), controller.generateForClass);
router.get('/schools/:schoolId/fees', ...schoolFees, validate(feeListSchema, 'query'), controller.listFees);
router.post(
  '/schools/:schoolId/fees/:feeId/payments',
  ...feeParams,
  validate(paymentInputSchema),
  controller.recordPayment,
);
router.get('/schools/:schoolId/fees/:feeId/payments', ...feeParams, controller.paymentHistory);

export default router;
