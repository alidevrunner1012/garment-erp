const { toPaise, fromPaise, addPaise } = require('../../src/modules/shared/money');
const { toBaseQty, fromBaseQty, ensureAtMost } = require('../../src/modules/shared/qty');
const { financialYear, toDateOnly } = require('../../src/modules/shared/dates');
const { permissions } = require('../../src/modules/shared/permissions');

test('money helpers use integer paise', () => {
  expect(toPaise('12.34')).toBe(1234);
  expect(fromPaise(1234)).toBe(12.34);
  expect(addPaise(100, 250)).toBe(350);
  expect(() => addPaise(1.5, 2)).toThrow();
});

test('quantity helpers use integer base units', () => {
  expect(toBaseQty(1.25, 100)).toBe(125);
  expect(fromBaseQty(125, 100)).toBe(1.25);
  expect(() => ensureAtMost(11, 10)).toThrow(expect.objectContaining({ code: 'QTY_EXCEEDS_ELIGIBLE' }));
});

test('date helpers return date-only and Indian financial year', () => {
  expect(toDateOnly('2026-11-30T12:00:00Z')).toBe('2026-11-30');
  expect(financialYear(new Date('2026-03-31T12:00:00Z'))).toBe('25-26');
  expect(financialYear(new Date('2026-04-01T18:30:00Z'))).toBe('26-27');
});

test('permission RBAC table includes every required factory department', () => {
  const required = [
    'purchase', 'store', 'lab_coordinator', 'quality', 'merchandiser', 'cutting',
    'production', 'jobwork_manager', 'finishing', 'packing', 'dispatch', 'accounts',
    'management', 'factory_admin',
  ];
  const permissionRoles = new Set(Object.values(permissions).flat());
  for (const role of required) {
    expect(permissionRoles.has(role)).toBe(true);
  }
});
