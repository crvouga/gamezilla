import DbSchema

#print axioms DbSchema.step_refines
#print axioms DbSchema.run_refines
#print axioms DbSchema.run_supports
#print axioms DbSchema.run_preserves_cells
#print axioms DbSchema.unique_indexes_only_on_new_tables
#print axioms DbSchema.plan_idempotent
#print axioms DbSchema.satisfies_supports
#print axioms DbSchema.older_never_downgrades
#print axioms DbSchema.plan_rejects_unknown_column
#print axioms DbSchema.plan_rejects_type_change
#print axioms DbSchema.plan_rejects_unique_on_existing_table
#print axioms DbSchema.plan_never_drops_valid_index
#print axioms DbSchema.planTables_swap
#print axioms DbSchema.Evolves.trans
