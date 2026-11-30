/** Aggregate-only checks: never print personal data or saved game histories. */
export async function copyIntegrityProblems(
  read: (query: string) => Promise<readonly { readonly violations: string }[]>
): Promise<readonly string[]> {
  const problems: string[] = [];
  const checks = [
    {
      name: 'active saved attempts without their owned current position',
      query: `SELECT CAST(count(*) AS TEXT) AS violations
        FROM puzzle_content_attempts a
        LEFT JOIN puzzle_content_positions p ON p.id = a.current_position_id
          AND p.attempt_id = a.id AND p.owner_id = a.owner_id AND p.deleted_at IS NULL
        WHERE a.deleted_at IS NULL AND p.id IS NULL`,
    },
    {
      name: 'confirmed deletions with a usable account in the backup',
      query: `SELECT CAST(count(*) AS TEXT) AS violations
        FROM profile_deletion_receipts r
        JOIN auth_users u ON u.id = r.owner_id AND u.deleted_at IS NULL
        WHERE r.deleted_at IS NULL`,
    },
  ];
  for (const check of checks) {
    const [row] = await read(check.query);
    if (row === undefined || row.violations !== '0')
      problems.push(`${check.name}: ${row?.violations ?? 'not read'}`);
  }
  return problems;
}
