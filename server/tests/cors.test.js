import assert from 'node:assert/strict';
import test from 'node:test';
import { createCorsOriginValidator } from '../src/config/cors.js';

function validateOrigin(validator, origin) {
  return new Promise((resolve) => {
    validator(origin, (error, allowed) => resolve({ error, allowed }));
  });
}

test('allows local Vite hostnames on the default and fallback ports during development', async () => {
  const validate = createCorsOriginValidator([], 'development');

  for (const origin of [
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost:5174',
    'http://127.0.0.1:5174',
  ]) {
    assert.deepEqual(await validateOrigin(validate, origin), { error: null, allowed: true });
  }
});

test('production CORS remains restricted to configured origins', async () => {
  const validate = createCorsOriginValidator(['https://schools.example.test'], 'production');
  const allowed = await validateOrigin(validate, 'https://schools.example.test');
  const rejected = await validateOrigin(validate, 'http://127.0.0.1:5173');

  assert.equal(allowed.allowed, true);
  assert.equal(rejected.allowed, undefined);
  assert.match(rejected.error.message, /not allowed by CORS/);
});
