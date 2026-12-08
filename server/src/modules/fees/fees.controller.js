import { asyncHandler } from '../../middleware/asyncHandler.js';
import { feesService } from './fees.service.js';

function actor(request) {
  return { user: request.user, ipAddress: request.ip };
}

export function createFeesController(service = feesService) {
  return {
    options: asyncHandler(async (request, response) => {
      response.json(await service.options(request.tenantPool));
    }),
    listStructures: asyncHandler(async (request, response) => {
      response.json(await service.listStructures(request.tenantPool, request.query));
    }),
    createStructure: asyncHandler(async (request, response) => {
      response.status(201).json(await service.createStructure(request.tenantPool, request.body, actor(request)));
    }),
    updateStructure: asyncHandler(async (request, response) => {
      response.json(await service.updateStructure(
        request.tenantPool,
        request.params.structureId,
        request.body,
        actor(request),
      ));
    }),
    deleteStructure: asyncHandler(async (request, response) => {
      response.json(await service.deleteStructure(
        request.tenantPool,
        request.params.structureId,
        actor(request),
      ));
    }),
    eligibleStudents: asyncHandler(async (request, response) => {
      response.json(await service.eligibleStudents(request.tenantPool, request.query));
    }),
    listFees: asyncHandler(async (request, response) => {
      response.json(await service.listFees(request.tenantPool, request.query));
    }),
    generateForStudent: asyncHandler(async (request, response) => {
      response.status(201).json(await service.generateForStudent(
        request.tenantPool,
        request.body,
        actor(request),
      ));
    }),
    generateBulk: asyncHandler(async (request, response) => {
      response.status(201).json(await service.generateBulk(
        request.tenantPool,
        request.body,
        actor(request),
      ));
    }),
    generateForClass: asyncHandler(async (request, response) => {
      response.status(201).json(await service.generateForClass(
        request.tenantPool,
        request.body,
        actor(request),
      ));
    }),
    recordPayment: asyncHandler(async (request, response) => {
      response.status(201).json(await service.recordPayment(
        request.tenantPool,
        request.params.feeId,
        request.body,
        actor(request),
      ));
    }),
    paymentHistory: asyncHandler(async (request, response) => {
      response.json({ items: await service.paymentHistory(request.tenantPool, request.params.feeId) });
    }),
    report: asyncHandler(async (request, response) => {
      response.json(await service.report(request.tenantPool, request.query));
    }),
  };
}

export const feesController = createFeesController();
