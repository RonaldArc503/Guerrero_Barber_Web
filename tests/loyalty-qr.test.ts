import assert from 'node:assert/strict';
import test from 'node:test';
import { loyaltyQrToken } from '../src/lib/loyalty-qr.ts';
import { loyaltyStaffRole } from '../src/lib/loyalty-access.ts';

test('only accepts the QR format shared by the Android and web club cards', () => {
  const token = 'aB09_-'.repeat(7) + 'Z';
  assert.equal(loyaltyQrToken(` GBL1:${token}\n`), token);
  assert.equal(loyaltyQrToken(token), undefined);
  assert.equal(loyaltyQrToken(`GBL1:${token}Z`), undefined);
  assert.equal(loyaltyQrToken(`https://example.test/GBL1:${token}`), undefined);
});

test('web scanner recognizes the two staff roles authorized in Android and Firestore', () => {
  assert.equal(loyaltyStaffRole('ADMIN'), 'admin');
  assert.equal(loyaltyStaffRole('Barber'), 'barber');
  assert.equal(loyaltyStaffRole('client'), undefined);
  assert.equal(loyaltyStaffRole(null), undefined);
});
