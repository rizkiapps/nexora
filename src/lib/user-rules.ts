/** Pure rule, unit-tested: may `actor` assign or manage a user holding `role`? */
export function canManageRole(actor: { roleCode: string; roleLevel: number }, role: { code: string; level: number }) {
  if (actor.roleCode === "SUPER_ADMIN") return true;
  return role.level < actor.roleLevel;
}
