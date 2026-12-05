import { describe, expect, test } from 'bun:test';
import {
  SQLITE_JSON_INSTALL_STATEMENTS,
  SQLITE_JSON_VALID_SQL_FOR_MEM,
  sqliteJsonInstallStatementsForMockingbirdPostgres,
} from '@pkgs/postgres-sqlite-compat-shared-ts/json-functions-sql';

describe('postgres-sqlite-compat SQL definitions', () => {
  test('unwraps JSON strings via #>> instead of quote trimming', () => {
    const atomFn = SQLITE_JSON_INSTALL_STATEMENTS.find((sql) =>
      sql.includes('sqlite_json_atom_text(v jsonb)')
    );
    expect(atomFn).toBeDefined();
    expect(atomFn).toContain("v #>> '{}'");
    expect(atomFn).not.toContain('trim(both');
  });

  test('json_type and json_each distinguish false booleans and integer vs real numbers', () => {
    const typeFn = SQLITE_JSON_INSTALL_STATEMENTS.find((sql) =>
      sql.includes('json_type(p_text text, p_path text)')
    );
    const eachFn = SQLITE_JSON_INSTALL_STATEMENTS.find((sql) =>
      sql.includes('json_each(p_text text, p_path text)')
    );
    for (const fn of [typeFn, eachFn]) {
      expect(fn).toBeDefined();
      expect(fn).toContain("'integer'");
      expect(fn).toContain("'real'");
      expect(fn).toContain("'true'");
      expect(fn).toContain("'false'");
    }
  });

  test('mockingbird adapter swaps plpgsql json_valid for pure SQL json_valid', () => {
    const adapted = sqliteJsonInstallStatementsForMockingbirdPostgres();
    expect(adapted).toHaveLength(SQLITE_JSON_INSTALL_STATEMENTS.length);
    expect(adapted).toContain(SQLITE_JSON_VALID_SQL_FOR_MEM);
    expect(adapted.some((sql) => sql.includes('LANGUAGE plpgsql'))).toBe(false);
  });
});
