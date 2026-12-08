import assert from 'node:assert/strict';
import test from 'node:test';
import {
  feeStructureInputSchema,
  generateClassFeesSchema,
  paymentInputSchema,
} from '../src/modules/fees/fees.schema.js';
import { FeesService } from '../src/modules/fees/fees.service.js';
import { AuthError } from '../src/utils/authError.js';

const sessionId = '00000000-0000-4000-8000-000000000001';
const classId = '00000000-0000-4000-8000-000000000002';
const structureId = '00000000-0000-4000-8000-000000000003';
const feeId = '00000000-0000-4000-8000-000000000004';

test('fee structures accept valid decimal amounts and reject invalid money or dates', () => {
  const input = {
    academicSessionId: sessionId,
    classId,
    name: 'Annual tuition',
    amount: '12500.50',
    dueDate: '2026-12-31',
  };
  assert.equal(feeStructureInputSchema.safeParse(input).success, true);
  assert.equal(feeStructureInputSchema.safeParse({ ...input, amount: '10.999' }).success, false);
  assert.equal(feeStructureInputSchema.safeParse({ ...input, amount: '-1' }).success, false);
  assert.equal(feeStructureInputSchema.safeParse({ ...input, dueDate: '2026-02-30' }).success, false);
});

test('fee generation and payment inputs enforce valid references and positive cents', () => {
  assert.equal(generateClassFeesSchema.safeParse({ feeStructureId: structureId, classId }).success, true);
  assert.equal(paymentInputSchema.safeParse({
    amount: '12.25',
    paymentMethod: 'cash',
  }).success, true);
  assert.equal(paymentInputSchema.safeParse({
    amount: '0',
    paymentMethod: 'cash',
  }).success, false);
  assert.equal(paymentInputSchema.safeParse({
    amount: '10.001',
    paymentMethod: 'cash',
  }).success, false);
});

test('fee service maps an overpayment to a client error', async () => {
  const service = new FeesService({
    repositoryFactory: () => ({
      async recordPayment() {
        throw Object.assign(new Error('Payment exceeds balance.'), { code: 'PAYMENT_EXCEEDS_BALANCE' });
      },
    }),
  });
  await assert.rejects(
    service.recordPayment({}, feeId, { amount: '10.00' }, {
      user: { id: 'principal-id', role: 'principal', scope: 'school' },
    }),
    (error) => error instanceof AuthError
      && error.statusCode === 400
      && error.code === 'PAYMENT_EXCEEDS_BALANCE',
  );
});