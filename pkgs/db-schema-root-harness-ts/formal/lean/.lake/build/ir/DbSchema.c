// Lean compiler output
// Module: DbSchema
// Imports: public import Init public meta import Init public import DbSchema.Model public import DbSchema.Compat public import DbSchema.Step public import DbSchema.Safety public import DbSchema.Contract public import DbSchema.Plan public import DbSchema.Converge public import DbSchema.Evolution public import DbSchema.FailClosed
#include <lean/lean.h>
#if defined(__clang__)
#pragma clang diagnostic ignored "-Wunused-parameter"
#pragma clang diagnostic ignored "-Wunused-label"
#elif defined(__GNUC__) && !defined(__CLANG__)
#pragma GCC diagnostic ignored "-Wunused-parameter"
#pragma GCC diagnostic ignored "-Wunused-label"
#pragma GCC diagnostic ignored "-Wunused-but-set-variable"
#endif
#ifdef __cplusplus
extern "C" {
#endif
lean_object* initialize_Init(uint8_t builtin);
lean_object* initialize_Init(uint8_t builtin);
lean_object* initialize_DbSchemaFormal_DbSchema_Model(uint8_t builtin);
lean_object* initialize_DbSchemaFormal_DbSchema_Compat(uint8_t builtin);
lean_object* initialize_DbSchemaFormal_DbSchema_Step(uint8_t builtin);
lean_object* initialize_DbSchemaFormal_DbSchema_Safety(uint8_t builtin);
lean_object* initialize_DbSchemaFormal_DbSchema_Contract(uint8_t builtin);
lean_object* initialize_DbSchemaFormal_DbSchema_Plan(uint8_t builtin);
lean_object* initialize_DbSchemaFormal_DbSchema_Converge(uint8_t builtin);
lean_object* initialize_DbSchemaFormal_DbSchema_Evolution(uint8_t builtin);
lean_object* initialize_DbSchemaFormal_DbSchema_FailClosed(uint8_t builtin);
void lean_initialize_runtime_module();
static bool _G_initialized = false;
LEAN_EXPORT lean_object* initialize_DbSchemaFormal_DbSchema(uint8_t builtin) {
lean_object * res;
if (_G_initialized) return lean_io_result_mk_ok(lean_box(0));
_G_initialized = true;
lean_initialize_runtime_module();
res = initialize_Init(builtin);
if (lean_io_result_is_error(res)) return res;
lean_dec_ref(res);
res = initialize_Init(builtin);
if (lean_io_result_is_error(res)) return res;
lean_dec_ref(res);
res = initialize_DbSchemaFormal_DbSchema_Model(builtin);
if (lean_io_result_is_error(res)) return res;
lean_dec_ref(res);
res = initialize_DbSchemaFormal_DbSchema_Compat(builtin);
if (lean_io_result_is_error(res)) return res;
lean_dec_ref(res);
res = initialize_DbSchemaFormal_DbSchema_Step(builtin);
if (lean_io_result_is_error(res)) return res;
lean_dec_ref(res);
res = initialize_DbSchemaFormal_DbSchema_Safety(builtin);
if (lean_io_result_is_error(res)) return res;
lean_dec_ref(res);
res = initialize_DbSchemaFormal_DbSchema_Contract(builtin);
if (lean_io_result_is_error(res)) return res;
lean_dec_ref(res);
res = initialize_DbSchemaFormal_DbSchema_Plan(builtin);
if (lean_io_result_is_error(res)) return res;
lean_dec_ref(res);
res = initialize_DbSchemaFormal_DbSchema_Converge(builtin);
if (lean_io_result_is_error(res)) return res;
lean_dec_ref(res);
res = initialize_DbSchemaFormal_DbSchema_Evolution(builtin);
if (lean_io_result_is_error(res)) return res;
lean_dec_ref(res);
res = initialize_DbSchemaFormal_DbSchema_FailClosed(builtin);
if (lean_io_result_is_error(res)) return res;
lean_dec_ref(res);
return lean_io_result_mk_ok(lean_box(0));
}
#ifdef __cplusplus
}
#endif
