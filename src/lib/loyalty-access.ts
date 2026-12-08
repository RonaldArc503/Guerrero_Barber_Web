export function loyaltyStaffRole(value: unknown): 'barber' | 'admin' | undefined {
  const role = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (role === 'barber' || role === 'admin') return role;
}
