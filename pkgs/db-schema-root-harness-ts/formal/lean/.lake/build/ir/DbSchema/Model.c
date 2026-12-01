// Lean compiler output
// Module: DbSchema.Model
// Imports: public import Init public meta import Init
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
lean_object* l_List_reverse___redArg(lean_object*);
uint8_t l_List_elem___at___00Lean_Meta_Occurrences_contains_spec__0(lean_object*, lean_object*);
uint8_t lean_nat_dec_eq(lean_object*, lean_object*);
uint8_t lean_nat_dec_le(lean_object*, lean_object*);
lean_object* lean_nat_add(lean_object*, lean_object*);
lean_object* l_Repr_addAppParen(lean_object*, lean_object*);
uint8_t lean_nat_dec_le(lean_object*, lean_object*);
lean_object* lean_nat_to_int(lean_object*);
lean_object* l_List_appendTR___redArg(lean_object*, lean_object*);
lean_object* l_Nat_decEq___boxed(lean_object*, lean_object*);
lean_object* l_List_eraseDupsBy___redArg(lean_object*, lean_object*);
lean_object* lean_obj_tag_nat(lean_object*);
lean_object* l_List_lengthTR___redArg(lean_object*);
uint8_t l_Option_decidableEqNone___redArg(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_ctorIdx___impl(uint8_t);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_ctorIdx___impl___boxed(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_ctorElim___redArg(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_ctorElim___redArg___boxed(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_ctorElim(lean_object*, lean_object*, uint8_t, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_ctorElim___boxed(lean_object*, lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_uuid_elim___redArg(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_uuid_elim___redArg___boxed(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_uuid_elim(lean_object*, uint8_t, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_uuid_elim___boxed(lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_text_elim___redArg(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_text_elim___redArg___boxed(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_text_elim(lean_object*, uint8_t, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_text_elim___boxed(lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_integer_elim___redArg(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_integer_elim___redArg___boxed(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_integer_elim(lean_object*, uint8_t, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_integer_elim___boxed(lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_boolean_elim___redArg(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_boolean_elim___redArg___boxed(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_boolean_elim(lean_object*, uint8_t, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_boolean_elim___boxed(lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_timestamp_elim___redArg(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_timestamp_elim___redArg___boxed(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_timestamp_elim(lean_object*, uint8_t, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_timestamp_elim___boxed(lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_json_elim___redArg(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_json_elim___redArg___boxed(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_json_elim(lean_object*, uint8_t, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_json_elim___boxed(lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_real_elim___redArg(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_real_elim___redArg___boxed(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_real_elim(lean_object*, uint8_t, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_real_elim___boxed(lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_blob_elim___redArg(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_blob_elim___redArg___boxed(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_blob_elim(lean_object*, uint8_t, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_blob_elim___boxed(lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_numeric_elim___redArg(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_numeric_elim___redArg___boxed(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_numeric_elim(lean_object*, uint8_t, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_numeric_elim___boxed(lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_date_elim___redArg(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_date_elim___redArg___boxed(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_date_elim(lean_object*, uint8_t, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_date_elim___boxed(lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT uint8_t lp_DbSchemaFormal_DbSchema_Ty_ofNat(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_ofNat___boxed(lean_object*);
LEAN_EXPORT uint8_t lp_DbSchemaFormal_DbSchema_instDecidableEqTy(uint8_t, uint8_t);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_instDecidableEqTy___boxed(lean_object*, lean_object*);
static const lean_string_object lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__0_value = {.m_header = {.m_rc = 0, .m_cs_sz = 0, .m_other = 0, .m_tag = 249}, .m_size = 17, .m_capacity = 17, .m_length = 16, .m_data = "DbSchema.Ty.uuid"};
static const lean_object* lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__0 = (const lean_object*)&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__0_value;
static const lean_ctor_object lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__1_value = {.m_header = {.m_rc = 0, .m_cs_sz = sizeof(lean_ctor_object) + sizeof(void*)*1 + 0, .m_other = 1, .m_tag = 3}, .m_objs = {((lean_object*)&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__0_value)}};
static const lean_object* lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__1 = (const lean_object*)&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__1_value;
static const lean_string_object lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__2_value = {.m_header = {.m_rc = 0, .m_cs_sz = 0, .m_other = 0, .m_tag = 249}, .m_size = 17, .m_capacity = 17, .m_length = 16, .m_data = "DbSchema.Ty.text"};
static const lean_object* lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__2 = (const lean_object*)&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__2_value;
static const lean_ctor_object lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__3_value = {.m_header = {.m_rc = 0, .m_cs_sz = sizeof(lean_ctor_object) + sizeof(void*)*1 + 0, .m_other = 1, .m_tag = 3}, .m_objs = {((lean_object*)&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__2_value)}};
static const lean_object* lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__3 = (const lean_object*)&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__3_value;
static const lean_string_object lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__4_value = {.m_header = {.m_rc = 0, .m_cs_sz = 0, .m_other = 0, .m_tag = 249}, .m_size = 20, .m_capacity = 20, .m_length = 19, .m_data = "DbSchema.Ty.integer"};
static const lean_object* lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__4 = (const lean_object*)&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__4_value;
static const lean_ctor_object lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__5_value = {.m_header = {.m_rc = 0, .m_cs_sz = sizeof(lean_ctor_object) + sizeof(void*)*1 + 0, .m_other = 1, .m_tag = 3}, .m_objs = {((lean_object*)&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__4_value)}};
static const lean_object* lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__5 = (const lean_object*)&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__5_value;
static const lean_string_object lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__6_value = {.m_header = {.m_rc = 0, .m_cs_sz = 0, .m_other = 0, .m_tag = 249}, .m_size = 20, .m_capacity = 20, .m_length = 19, .m_data = "DbSchema.Ty.boolean"};
static const lean_object* lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__6 = (const lean_object*)&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__6_value;
static const lean_ctor_object lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__7_value = {.m_header = {.m_rc = 0, .m_cs_sz = sizeof(lean_ctor_object) + sizeof(void*)*1 + 0, .m_other = 1, .m_tag = 3}, .m_objs = {((lean_object*)&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__6_value)}};
static const lean_object* lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__7 = (const lean_object*)&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__7_value;
static const lean_string_object lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__8_value = {.m_header = {.m_rc = 0, .m_cs_sz = 0, .m_other = 0, .m_tag = 249}, .m_size = 22, .m_capacity = 22, .m_length = 21, .m_data = "DbSchema.Ty.timestamp"};
static const lean_object* lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__8 = (const lean_object*)&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__8_value;
static const lean_ctor_object lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__9_value = {.m_header = {.m_rc = 0, .m_cs_sz = sizeof(lean_ctor_object) + sizeof(void*)*1 + 0, .m_other = 1, .m_tag = 3}, .m_objs = {((lean_object*)&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__8_value)}};
static const lean_object* lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__9 = (const lean_object*)&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__9_value;
static const lean_string_object lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__10_value = {.m_header = {.m_rc = 0, .m_cs_sz = 0, .m_other = 0, .m_tag = 249}, .m_size = 17, .m_capacity = 17, .m_length = 16, .m_data = "DbSchema.Ty.json"};
static const lean_object* lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__10 = (const lean_object*)&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__10_value;
static const lean_ctor_object lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__11_value = {.m_header = {.m_rc = 0, .m_cs_sz = sizeof(lean_ctor_object) + sizeof(void*)*1 + 0, .m_other = 1, .m_tag = 3}, .m_objs = {((lean_object*)&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__10_value)}};
static const lean_object* lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__11 = (const lean_object*)&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__11_value;
static const lean_string_object lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__12_value = {.m_header = {.m_rc = 0, .m_cs_sz = 0, .m_other = 0, .m_tag = 249}, .m_size = 17, .m_capacity = 17, .m_length = 16, .m_data = "DbSchema.Ty.real"};
static const lean_object* lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__12 = (const lean_object*)&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__12_value;
static const lean_ctor_object lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__13_value = {.m_header = {.m_rc = 0, .m_cs_sz = sizeof(lean_ctor_object) + sizeof(void*)*1 + 0, .m_other = 1, .m_tag = 3}, .m_objs = {((lean_object*)&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__12_value)}};
static const lean_object* lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__13 = (const lean_object*)&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__13_value;
static const lean_string_object lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__14_value = {.m_header = {.m_rc = 0, .m_cs_sz = 0, .m_other = 0, .m_tag = 249}, .m_size = 17, .m_capacity = 17, .m_length = 16, .m_data = "DbSchema.Ty.blob"};
static const lean_object* lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__14 = (const lean_object*)&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__14_value;
static const lean_ctor_object lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__15_value = {.m_header = {.m_rc = 0, .m_cs_sz = sizeof(lean_ctor_object) + sizeof(void*)*1 + 0, .m_other = 1, .m_tag = 3}, .m_objs = {((lean_object*)&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__14_value)}};
static const lean_object* lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__15 = (const lean_object*)&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__15_value;
static const lean_string_object lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__16_value = {.m_header = {.m_rc = 0, .m_cs_sz = 0, .m_other = 0, .m_tag = 249}, .m_size = 20, .m_capacity = 20, .m_length = 19, .m_data = "DbSchema.Ty.numeric"};
static const lean_object* lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__16 = (const lean_object*)&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__16_value;
static const lean_ctor_object lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__17_value = {.m_header = {.m_rc = 0, .m_cs_sz = sizeof(lean_ctor_object) + sizeof(void*)*1 + 0, .m_other = 1, .m_tag = 3}, .m_objs = {((lean_object*)&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__16_value)}};
static const lean_object* lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__17 = (const lean_object*)&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__17_value;
static const lean_string_object lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__18_value = {.m_header = {.m_rc = 0, .m_cs_sz = 0, .m_other = 0, .m_tag = 249}, .m_size = 17, .m_capacity = 17, .m_length = 16, .m_data = "DbSchema.Ty.date"};
static const lean_object* lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__18 = (const lean_object*)&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__18_value;
static const lean_ctor_object lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__19_value = {.m_header = {.m_rc = 0, .m_cs_sz = sizeof(lean_ctor_object) + sizeof(void*)*1 + 0, .m_other = 1, .m_tag = 3}, .m_objs = {((lean_object*)&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__18_value)}};
static const lean_object* lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__19 = (const lean_object*)&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__19_value;
static lean_once_cell_t lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__20_once = LEAN_ONCE_CELL_INITIALIZER;
static lean_object* lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__20;
static lean_once_cell_t lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__21_once = LEAN_ONCE_CELL_INITIALIZER;
static lean_object* lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__21;
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_instReprTy_repr(uint8_t, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_instReprTy_repr___boxed(lean_object*, lean_object*);
static const lean_closure_object lp_DbSchemaFormal_DbSchema_instReprTy___closed__0_value = {.m_header = {.m_rc = 0, .m_cs_sz = sizeof(lean_closure_object) + sizeof(void*)*0, .m_other = 0, .m_tag = 245}, .m_fun = (void*)lp_DbSchemaFormal_DbSchema_instReprTy_repr___boxed, .m_arity = 2, .m_num_fixed = 0, .m_objs = {} };
static const lean_object* lp_DbSchemaFormal_DbSchema_instReprTy___closed__0 = (const lean_object*)&lp_DbSchemaFormal_DbSchema_instReprTy___closed__0_value;
LEAN_EXPORT const lean_object* lp_DbSchemaFormal_DbSchema_instReprTy = (const lean_object*)&lp_DbSchemaFormal_DbSchema_instReprTy___closed__0_value;
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_idName;
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_createdAtName;
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_updatedAtName;
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_deletedAtName;
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_upd___redArg(lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_upd___redArg___boxed(lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_upd(lean_object*, lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_upd___boxed(lean_object*, lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn1_ctorIdx___impl(uint8_t);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn1_ctorIdx___impl___boxed(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn1_ctorElim___redArg(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn1_ctorElim___redArg___boxed(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn1_ctorElim(lean_object*, lean_object*, uint8_t, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn1_ctorElim___boxed(lean_object*, lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn1_trim_elim___redArg(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn1_trim_elim___redArg___boxed(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn1_trim_elim(lean_object*, uint8_t, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn1_trim_elim___boxed(lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn1_lower_elim___redArg(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn1_lower_elim___redArg___boxed(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn1_lower_elim(lean_object*, uint8_t, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn1_lower_elim___boxed(lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn1_upper_elim___redArg(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn1_upper_elim___redArg___boxed(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn1_upper_elim(lean_object*, uint8_t, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn1_upper_elim___boxed(lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT uint8_t lp_DbSchemaFormal_DbSchema_Fn1_ofNat(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn1_ofNat___boxed(lean_object*);
LEAN_EXPORT uint8_t lp_DbSchemaFormal_DbSchema_instDecidableEqFn1(uint8_t, uint8_t);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_instDecidableEqFn1___boxed(lean_object*, lean_object*);
static const lean_string_object lp_DbSchemaFormal_DbSchema_instReprFn1_repr___closed__0_value = {.m_header = {.m_rc = 0, .m_cs_sz = 0, .m_other = 0, .m_tag = 249}, .m_size = 18, .m_capacity = 18, .m_length = 17, .m_data = "DbSchema.Fn1.trim"};
static const lean_object* lp_DbSchemaFormal_DbSchema_instReprFn1_repr___closed__0 = (const lean_object*)&lp_DbSchemaFormal_DbSchema_instReprFn1_repr___closed__0_value;
static const lean_ctor_object lp_DbSchemaFormal_DbSchema_instReprFn1_repr___closed__1_value = {.m_header = {.m_rc = 0, .m_cs_sz = sizeof(lean_ctor_object) + sizeof(void*)*1 + 0, .m_other = 1, .m_tag = 3}, .m_objs = {((lean_object*)&lp_DbSchemaFormal_DbSchema_instReprFn1_repr___closed__0_value)}};
static const lean_object* lp_DbSchemaFormal_DbSchema_instReprFn1_repr___closed__1 = (const lean_object*)&lp_DbSchemaFormal_DbSchema_instReprFn1_repr___closed__1_value;
static const lean_string_object lp_DbSchemaFormal_DbSchema_instReprFn1_repr___closed__2_value = {.m_header = {.m_rc = 0, .m_cs_sz = 0, .m_other = 0, .m_tag = 249}, .m_size = 19, .m_capacity = 19, .m_length = 18, .m_data = "DbSchema.Fn1.lower"};
static const lean_object* lp_DbSchemaFormal_DbSchema_instReprFn1_repr___closed__2 = (const lean_object*)&lp_DbSchemaFormal_DbSchema_instReprFn1_repr___closed__2_value;
static const lean_ctor_object lp_DbSchemaFormal_DbSchema_instReprFn1_repr___closed__3_value = {.m_header = {.m_rc = 0, .m_cs_sz = sizeof(lean_ctor_object) + sizeof(void*)*1 + 0, .m_other = 1, .m_tag = 3}, .m_objs = {((lean_object*)&lp_DbSchemaFormal_DbSchema_instReprFn1_repr___closed__2_value)}};
static const lean_object* lp_DbSchemaFormal_DbSchema_instReprFn1_repr___closed__3 = (const lean_object*)&lp_DbSchemaFormal_DbSchema_instReprFn1_repr___closed__3_value;
static const lean_string_object lp_DbSchemaFormal_DbSchema_instReprFn1_repr___closed__4_value = {.m_header = {.m_rc = 0, .m_cs_sz = 0, .m_other = 0, .m_tag = 249}, .m_size = 19, .m_capacity = 19, .m_length = 18, .m_data = "DbSchema.Fn1.upper"};
static const lean_object* lp_DbSchemaFormal_DbSchema_instReprFn1_repr___closed__4 = (const lean_object*)&lp_DbSchemaFormal_DbSchema_instReprFn1_repr___closed__4_value;
static const lean_ctor_object lp_DbSchemaFormal_DbSchema_instReprFn1_repr___closed__5_value = {.m_header = {.m_rc = 0, .m_cs_sz = sizeof(lean_ctor_object) + sizeof(void*)*1 + 0, .m_other = 1, .m_tag = 3}, .m_objs = {((lean_object*)&lp_DbSchemaFormal_DbSchema_instReprFn1_repr___closed__4_value)}};
static const lean_object* lp_DbSchemaFormal_DbSchema_instReprFn1_repr___closed__5 = (const lean_object*)&lp_DbSchemaFormal_DbSchema_instReprFn1_repr___closed__5_value;
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_instReprFn1_repr(uint8_t, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_instReprFn1_repr___boxed(lean_object*, lean_object*);
static const lean_closure_object lp_DbSchemaFormal_DbSchema_instReprFn1___closed__0_value = {.m_header = {.m_rc = 0, .m_cs_sz = sizeof(lean_closure_object) + sizeof(void*)*0, .m_other = 0, .m_tag = 245}, .m_fun = (void*)lp_DbSchemaFormal_DbSchema_instReprFn1_repr___boxed, .m_arity = 2, .m_num_fixed = 0, .m_objs = {} };
static const lean_object* lp_DbSchemaFormal_DbSchema_instReprFn1___closed__0 = (const lean_object*)&lp_DbSchemaFormal_DbSchema_instReprFn1___closed__0_value;
LEAN_EXPORT const lean_object* lp_DbSchemaFormal_DbSchema_instReprFn1 = (const lean_object*)&lp_DbSchemaFormal_DbSchema_instReprFn1___closed__0_value;
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn2_ctorIdx___impl(uint8_t);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn2_ctorIdx___impl___boxed(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn2_ctorElim___redArg(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn2_ctorElim___redArg___boxed(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn2_ctorElim(lean_object*, lean_object*, uint8_t, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn2_ctorElim___boxed(lean_object*, lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn2_coalesce_elim___redArg(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn2_coalesce_elim___redArg___boxed(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn2_coalesce_elim(lean_object*, uint8_t, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn2_coalesce_elim___boxed(lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn2_concat_elim___redArg(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn2_concat_elim___redArg___boxed(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn2_concat_elim(lean_object*, uint8_t, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn2_concat_elim___boxed(lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT uint8_t lp_DbSchemaFormal_DbSchema_Fn2_ofNat(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn2_ofNat___boxed(lean_object*);
LEAN_EXPORT uint8_t lp_DbSchemaFormal_DbSchema_instDecidableEqFn2(uint8_t, uint8_t);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_instDecidableEqFn2___boxed(lean_object*, lean_object*);
static const lean_string_object lp_DbSchemaFormal_DbSchema_instReprFn2_repr___closed__0_value = {.m_header = {.m_rc = 0, .m_cs_sz = 0, .m_other = 0, .m_tag = 249}, .m_size = 22, .m_capacity = 22, .m_length = 21, .m_data = "DbSchema.Fn2.coalesce"};
static const lean_object* lp_DbSchemaFormal_DbSchema_instReprFn2_repr___closed__0 = (const lean_object*)&lp_DbSchemaFormal_DbSchema_instReprFn2_repr___closed__0_value;
static const lean_ctor_object lp_DbSchemaFormal_DbSchema_instReprFn2_repr___closed__1_value = {.m_header = {.m_rc = 0, .m_cs_sz = sizeof(lean_ctor_object) + sizeof(void*)*1 + 0, .m_other = 1, .m_tag = 3}, .m_objs = {((lean_object*)&lp_DbSchemaFormal_DbSchema_instReprFn2_repr___closed__0_value)}};
static const lean_object* lp_DbSchemaFormal_DbSchema_instReprFn2_repr___closed__1 = (const lean_object*)&lp_DbSchemaFormal_DbSchema_instReprFn2_repr___closed__1_value;
static const lean_string_object lp_DbSchemaFormal_DbSchema_instReprFn2_repr___closed__2_value = {.m_header = {.m_rc = 0, .m_cs_sz = 0, .m_other = 0, .m_tag = 249}, .m_size = 20, .m_capacity = 20, .m_length = 19, .m_data = "DbSchema.Fn2.concat"};
static const lean_object* lp_DbSchemaFormal_DbSchema_instReprFn2_repr___closed__2 = (const lean_object*)&lp_DbSchemaFormal_DbSchema_instReprFn2_repr___closed__2_value;
static const lean_ctor_object lp_DbSchemaFormal_DbSchema_instReprFn2_repr___closed__3_value = {.m_header = {.m_rc = 0, .m_cs_sz = sizeof(lean_ctor_object) + sizeof(void*)*1 + 0, .m_other = 1, .m_tag = 3}, .m_objs = {((lean_object*)&lp_DbSchemaFormal_DbSchema_instReprFn2_repr___closed__2_value)}};
static const lean_object* lp_DbSchemaFormal_DbSchema_instReprFn2_repr___closed__3 = (const lean_object*)&lp_DbSchemaFormal_DbSchema_instReprFn2_repr___closed__3_value;
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_instReprFn2_repr(uint8_t, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_instReprFn2_repr___boxed(lean_object*, lean_object*);
static const lean_closure_object lp_DbSchemaFormal_DbSchema_instReprFn2___closed__0_value = {.m_header = {.m_rc = 0, .m_cs_sz = sizeof(lean_closure_object) + sizeof(void*)*0, .m_other = 0, .m_tag = 245}, .m_fun = (void*)lp_DbSchemaFormal_DbSchema_instReprFn2_repr___boxed, .m_arity = 2, .m_num_fixed = 0, .m_objs = {} };
static const lean_object* lp_DbSchemaFormal_DbSchema_instReprFn2___closed__0 = (const lean_object*)&lp_DbSchemaFormal_DbSchema_instReprFn2___closed__0_value;
LEAN_EXPORT const lean_object* lp_DbSchemaFormal_DbSchema_instReprFn2 = (const lean_object*)&lp_DbSchemaFormal_DbSchema_instReprFn2___closed__0_value;
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Expr_ctorIdx___impl(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Expr_ctorIdx___impl___boxed(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Expr_ctorElim___redArg(lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Expr_ctorElim(lean_object*, lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Expr_ctorElim___boxed(lean_object*, lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Expr_const_elim___redArg(lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Expr_const_elim(lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Expr_col_elim___redArg(lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Expr_col_elim(lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Expr_app1_elim___redArg(lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Expr_app1_elim(lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Expr_app2_elim___redArg(lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Expr_app2_elim(lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn1_interp___redArg(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn1_interp___redArg___boxed(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn1_interp(uint8_t, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn1_interp___boxed(lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn2_interp(uint8_t, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn2_interp___boxed(lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Expr_eval(lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Expr_refs(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Expr_refs___boxed(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Op_ctorIdx___impl(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Op_ctorIdx___impl___boxed(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Op_ctorElim___redArg(lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Op_ctorElim(lean_object*, lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Op_ctorElim___boxed(lean_object*, lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Op_createTable_elim___redArg(lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Op_createTable_elim(lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Op_addColumn_elim___redArg(lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Op_addColumn_elim(lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Op_backfill_elim___redArg(lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Op_backfill_elim(lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Op_createIndex_elim___redArg(lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Op_createIndex_elim(lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Op_dropInvalidIndex_elim___redArg(lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Op_dropInvalidIndex_elim(lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Op_dropNotNull_elim___redArg(lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Op_dropNotNull_elim(lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Op_widenInteger_elim___redArg(lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Op_widenInteger_elim(lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Op_dropDefault_elim___redArg(lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Op_dropDefault_elim(lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Db_setTable___lam__0(lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Db_setTable___lam__0___boxed(lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Db_setTable(lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_newCol(uint8_t, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_newCol___boxed(lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_addedCol(uint8_t);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_addedCol___boxed(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_find_x3f___at___00DbSchema_colsOfList_spec__0(lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_find_x3f___at___00DbSchema_colsOfList_spec__0___boxed(lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_colsOfList(lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_colsOfList___boxed(lean_object*, lean_object*);
LEAN_EXPORT uint8_t lp_DbSchemaFormal_DbSchema_hasCol(lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_hasCol___boxed(lean_object*, lean_object*);
LEAN_EXPORT uint8_t lp_DbSchemaFormal_List_all___at___00DbSchema_allCols_spec__0(lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_all___at___00DbSchema_allCols_spec__0___boxed(lean_object*, lean_object*);
LEAN_EXPORT uint8_t lp_DbSchemaFormal_DbSchema_allCols(lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_allCols___boxed(lean_object*, lean_object*);
static const lean_closure_object lp_DbSchemaFormal_List_eraseDups___at___00DbSchema_uniqueNames_spec__1___closed__0_value = {.m_header = {.m_rc = 0, .m_cs_sz = sizeof(lean_closure_object) + sizeof(void*)*0, .m_other = 0, .m_tag = 245}, .m_fun = (void*)l_Nat_decEq___boxed, .m_arity = 2, .m_num_fixed = 0, .m_objs = {} };
static const lean_object* lp_DbSchemaFormal_List_eraseDups___at___00DbSchema_uniqueNames_spec__1___closed__0 = (const lean_object*)&lp_DbSchemaFormal_List_eraseDups___at___00DbSchema_uniqueNames_spec__1___closed__0_value;
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_eraseDups___at___00DbSchema_uniqueNames_spec__1(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_mapTR_loop___at___00DbSchema_uniqueNames_spec__0(lean_object*, lean_object*);
LEAN_EXPORT uint8_t lp_DbSchemaFormal_DbSchema_uniqueNames(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_uniqueNames___boxed(lean_object*);
LEAN_EXPORT uint8_t lp_DbSchemaFormal_List_all___at___00DbSchema_uniquesOk_spec__0(lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_all___at___00DbSchema_uniquesOk_spec__0___boxed(lean_object*, lean_object*);
LEAN_EXPORT uint8_t lp_DbSchemaFormal_List_all___at___00DbSchema_uniquesOk_spec__1(lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_all___at___00DbSchema_uniquesOk_spec__1___boxed(lean_object*, lean_object*);
LEAN_EXPORT uint8_t lp_DbSchemaFormal_DbSchema_uniquesOk(lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_uniquesOk___boxed(lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_updateCol___lam__0(lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_updateCol___lam__0___boxed(lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_updateCol(lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_modCol(lean_object*, lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_step___lam__0(uint8_t, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_step___lam__0___boxed(lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_step___lam__1(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_step___lam__2(lean_object*);
LEAN_EXPORT uint8_t lp_DbSchemaFormal_List_elem___at___00DbSchema_step_spec__0(lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_elem___at___00DbSchema_step_spec__0___boxed(lean_object*, lean_object*);
LEAN_EXPORT uint8_t lp_DbSchemaFormal_List_beq___at___00DbSchema_step_spec__2(lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_beq___at___00DbSchema_step_spec__2___boxed(lean_object*, lean_object*);
LEAN_EXPORT uint8_t lp_DbSchemaFormal_List_any___at___00DbSchema_step_spec__3(lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_any___at___00DbSchema_step_spec__3___boxed(lean_object*, lean_object*, lean_object*);
LEAN_EXPORT uint8_t lp_DbSchemaFormal_List_any___at___00DbSchema_step_spec__4(lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_any___at___00DbSchema_step_spec__4___boxed(lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_filterTR_loop___at___00DbSchema_step_spec__5(lean_object*, uint8_t, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_filterTR_loop___at___00DbSchema_step_spec__5___boxed(lean_object*, lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_mapTR_loop___at___00DbSchema_step_spec__1___lam__0(lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_mapTR_loop___at___00DbSchema_step_spec__1(lean_object*, lean_object*, lean_object*, lean_object*);
static const lean_closure_object lp_DbSchemaFormal_DbSchema_step___closed__0_value = {.m_header = {.m_rc = 0, .m_cs_sz = sizeof(lean_closure_object) + sizeof(void*)*1, .m_other = 0, .m_tag = 245}, .m_fun = (void*)lp_DbSchemaFormal_DbSchema_step___lam__0___boxed, .m_arity = 2, .m_num_fixed = 1, .m_objs = {((lean_object*)(((size_t)(1) << 1) | 1))} };
static const lean_object* lp_DbSchemaFormal_DbSchema_step___closed__0 = (const lean_object*)&lp_DbSchemaFormal_DbSchema_step___closed__0_value;
static const lean_closure_object lp_DbSchemaFormal_DbSchema_step___closed__1_value = {.m_header = {.m_rc = 0, .m_cs_sz = sizeof(lean_closure_object) + sizeof(void*)*0, .m_other = 0, .m_tag = 245}, .m_fun = (void*)lp_DbSchemaFormal_DbSchema_step___lam__1, .m_arity = 1, .m_num_fixed = 0, .m_objs = {} };
static const lean_object* lp_DbSchemaFormal_DbSchema_step___closed__1 = (const lean_object*)&lp_DbSchemaFormal_DbSchema_step___closed__1_value;
static const lean_closure_object lp_DbSchemaFormal_DbSchema_step___closed__2_value = {.m_header = {.m_rc = 0, .m_cs_sz = sizeof(lean_closure_object) + sizeof(void*)*0, .m_other = 0, .m_tag = 245}, .m_fun = (void*)lp_DbSchemaFormal_DbSchema_step___lam__2, .m_arity = 1, .m_num_fixed = 0, .m_objs = {} };
static const lean_object* lp_DbSchemaFormal_DbSchema_step___closed__2 = (const lean_object*)&lp_DbSchemaFormal_DbSchema_step___closed__2_value;
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_step(lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_run(lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_St_initial(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_ctorIdx___impl(uint8_t v_x_1_){
_start:
{
lean_object* v___x_2_; lean_object* v___x_3_; 
v___x_2_ = lean_box(v_x_1_);
v___x_3_ = lean_obj_tag_nat(v___x_2_);
lean_dec(v___x_2_);
return v___x_3_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_ctorIdx___impl___boxed(lean_object* v_x_4_){
_start:
{
uint8_t v_x_4__boxed_5_; lean_object* v_res_6_; 
v_x_4__boxed_5_ = lean_unbox(v_x_4_);
v_res_6_ = lp_DbSchemaFormal_DbSchema_Ty_ctorIdx___impl(v_x_4__boxed_5_);
return v_res_6_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_ctorElim___redArg(lean_object* v_k_7_){
_start:
{
lean_inc(v_k_7_);
return v_k_7_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_ctorElim___redArg___boxed(lean_object* v_k_8_){
_start:
{
lean_object* v_res_9_; 
v_res_9_ = lp_DbSchemaFormal_DbSchema_Ty_ctorElim___redArg(v_k_8_);
lean_dec(v_k_8_);
return v_res_9_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_ctorElim(lean_object* v_motive_10_, lean_object* v_ctorIdx_11_, uint8_t v_t_12_, lean_object* v_h_13_, lean_object* v_k_14_){
_start:
{
lean_inc(v_k_14_);
return v_k_14_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_ctorElim___boxed(lean_object* v_motive_15_, lean_object* v_ctorIdx_16_, lean_object* v_t_17_, lean_object* v_h_18_, lean_object* v_k_19_){
_start:
{
uint8_t v_t_boxed_20_; lean_object* v_res_21_; 
v_t_boxed_20_ = lean_unbox(v_t_17_);
v_res_21_ = lp_DbSchemaFormal_DbSchema_Ty_ctorElim(v_motive_15_, v_ctorIdx_16_, v_t_boxed_20_, v_h_18_, v_k_19_);
lean_dec(v_k_19_);
lean_dec(v_ctorIdx_16_);
return v_res_21_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_uuid_elim___redArg(lean_object* v_uuid_22_){
_start:
{
lean_inc(v_uuid_22_);
return v_uuid_22_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_uuid_elim___redArg___boxed(lean_object* v_uuid_23_){
_start:
{
lean_object* v_res_24_; 
v_res_24_ = lp_DbSchemaFormal_DbSchema_Ty_uuid_elim___redArg(v_uuid_23_);
lean_dec(v_uuid_23_);
return v_res_24_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_uuid_elim(lean_object* v_motive_25_, uint8_t v_t_26_, lean_object* v_h_27_, lean_object* v_uuid_28_){
_start:
{
lean_inc(v_uuid_28_);
return v_uuid_28_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_uuid_elim___boxed(lean_object* v_motive_29_, lean_object* v_t_30_, lean_object* v_h_31_, lean_object* v_uuid_32_){
_start:
{
uint8_t v_t_boxed_33_; lean_object* v_res_34_; 
v_t_boxed_33_ = lean_unbox(v_t_30_);
v_res_34_ = lp_DbSchemaFormal_DbSchema_Ty_uuid_elim(v_motive_29_, v_t_boxed_33_, v_h_31_, v_uuid_32_);
lean_dec(v_uuid_32_);
return v_res_34_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_text_elim___redArg(lean_object* v_text_35_){
_start:
{
lean_inc(v_text_35_);
return v_text_35_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_text_elim___redArg___boxed(lean_object* v_text_36_){
_start:
{
lean_object* v_res_37_; 
v_res_37_ = lp_DbSchemaFormal_DbSchema_Ty_text_elim___redArg(v_text_36_);
lean_dec(v_text_36_);
return v_res_37_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_text_elim(lean_object* v_motive_38_, uint8_t v_t_39_, lean_object* v_h_40_, lean_object* v_text_41_){
_start:
{
lean_inc(v_text_41_);
return v_text_41_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_text_elim___boxed(lean_object* v_motive_42_, lean_object* v_t_43_, lean_object* v_h_44_, lean_object* v_text_45_){
_start:
{
uint8_t v_t_boxed_46_; lean_object* v_res_47_; 
v_t_boxed_46_ = lean_unbox(v_t_43_);
v_res_47_ = lp_DbSchemaFormal_DbSchema_Ty_text_elim(v_motive_42_, v_t_boxed_46_, v_h_44_, v_text_45_);
lean_dec(v_text_45_);
return v_res_47_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_integer_elim___redArg(lean_object* v_integer_48_){
_start:
{
lean_inc(v_integer_48_);
return v_integer_48_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_integer_elim___redArg___boxed(lean_object* v_integer_49_){
_start:
{
lean_object* v_res_50_; 
v_res_50_ = lp_DbSchemaFormal_DbSchema_Ty_integer_elim___redArg(v_integer_49_);
lean_dec(v_integer_49_);
return v_res_50_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_integer_elim(lean_object* v_motive_51_, uint8_t v_t_52_, lean_object* v_h_53_, lean_object* v_integer_54_){
_start:
{
lean_inc(v_integer_54_);
return v_integer_54_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_integer_elim___boxed(lean_object* v_motive_55_, lean_object* v_t_56_, lean_object* v_h_57_, lean_object* v_integer_58_){
_start:
{
uint8_t v_t_boxed_59_; lean_object* v_res_60_; 
v_t_boxed_59_ = lean_unbox(v_t_56_);
v_res_60_ = lp_DbSchemaFormal_DbSchema_Ty_integer_elim(v_motive_55_, v_t_boxed_59_, v_h_57_, v_integer_58_);
lean_dec(v_integer_58_);
return v_res_60_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_boolean_elim___redArg(lean_object* v_boolean_61_){
_start:
{
lean_inc(v_boolean_61_);
return v_boolean_61_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_boolean_elim___redArg___boxed(lean_object* v_boolean_62_){
_start:
{
lean_object* v_res_63_; 
v_res_63_ = lp_DbSchemaFormal_DbSchema_Ty_boolean_elim___redArg(v_boolean_62_);
lean_dec(v_boolean_62_);
return v_res_63_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_boolean_elim(lean_object* v_motive_64_, uint8_t v_t_65_, lean_object* v_h_66_, lean_object* v_boolean_67_){
_start:
{
lean_inc(v_boolean_67_);
return v_boolean_67_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_boolean_elim___boxed(lean_object* v_motive_68_, lean_object* v_t_69_, lean_object* v_h_70_, lean_object* v_boolean_71_){
_start:
{
uint8_t v_t_boxed_72_; lean_object* v_res_73_; 
v_t_boxed_72_ = lean_unbox(v_t_69_);
v_res_73_ = lp_DbSchemaFormal_DbSchema_Ty_boolean_elim(v_motive_68_, v_t_boxed_72_, v_h_70_, v_boolean_71_);
lean_dec(v_boolean_71_);
return v_res_73_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_timestamp_elim___redArg(lean_object* v_timestamp_74_){
_start:
{
lean_inc(v_timestamp_74_);
return v_timestamp_74_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_timestamp_elim___redArg___boxed(lean_object* v_timestamp_75_){
_start:
{
lean_object* v_res_76_; 
v_res_76_ = lp_DbSchemaFormal_DbSchema_Ty_timestamp_elim___redArg(v_timestamp_75_);
lean_dec(v_timestamp_75_);
return v_res_76_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_timestamp_elim(lean_object* v_motive_77_, uint8_t v_t_78_, lean_object* v_h_79_, lean_object* v_timestamp_80_){
_start:
{
lean_inc(v_timestamp_80_);
return v_timestamp_80_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_timestamp_elim___boxed(lean_object* v_motive_81_, lean_object* v_t_82_, lean_object* v_h_83_, lean_object* v_timestamp_84_){
_start:
{
uint8_t v_t_boxed_85_; lean_object* v_res_86_; 
v_t_boxed_85_ = lean_unbox(v_t_82_);
v_res_86_ = lp_DbSchemaFormal_DbSchema_Ty_timestamp_elim(v_motive_81_, v_t_boxed_85_, v_h_83_, v_timestamp_84_);
lean_dec(v_timestamp_84_);
return v_res_86_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_json_elim___redArg(lean_object* v_json_87_){
_start:
{
lean_inc(v_json_87_);
return v_json_87_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_json_elim___redArg___boxed(lean_object* v_json_88_){
_start:
{
lean_object* v_res_89_; 
v_res_89_ = lp_DbSchemaFormal_DbSchema_Ty_json_elim___redArg(v_json_88_);
lean_dec(v_json_88_);
return v_res_89_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_json_elim(lean_object* v_motive_90_, uint8_t v_t_91_, lean_object* v_h_92_, lean_object* v_json_93_){
_start:
{
lean_inc(v_json_93_);
return v_json_93_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_json_elim___boxed(lean_object* v_motive_94_, lean_object* v_t_95_, lean_object* v_h_96_, lean_object* v_json_97_){
_start:
{
uint8_t v_t_boxed_98_; lean_object* v_res_99_; 
v_t_boxed_98_ = lean_unbox(v_t_95_);
v_res_99_ = lp_DbSchemaFormal_DbSchema_Ty_json_elim(v_motive_94_, v_t_boxed_98_, v_h_96_, v_json_97_);
lean_dec(v_json_97_);
return v_res_99_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_real_elim___redArg(lean_object* v_real_100_){
_start:
{
lean_inc(v_real_100_);
return v_real_100_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_real_elim___redArg___boxed(lean_object* v_real_101_){
_start:
{
lean_object* v_res_102_; 
v_res_102_ = lp_DbSchemaFormal_DbSchema_Ty_real_elim___redArg(v_real_101_);
lean_dec(v_real_101_);
return v_res_102_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_real_elim(lean_object* v_motive_103_, uint8_t v_t_104_, lean_object* v_h_105_, lean_object* v_real_106_){
_start:
{
lean_inc(v_real_106_);
return v_real_106_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_real_elim___boxed(lean_object* v_motive_107_, lean_object* v_t_108_, lean_object* v_h_109_, lean_object* v_real_110_){
_start:
{
uint8_t v_t_boxed_111_; lean_object* v_res_112_; 
v_t_boxed_111_ = lean_unbox(v_t_108_);
v_res_112_ = lp_DbSchemaFormal_DbSchema_Ty_real_elim(v_motive_107_, v_t_boxed_111_, v_h_109_, v_real_110_);
lean_dec(v_real_110_);
return v_res_112_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_blob_elim___redArg(lean_object* v_blob_113_){
_start:
{
lean_inc(v_blob_113_);
return v_blob_113_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_blob_elim___redArg___boxed(lean_object* v_blob_114_){
_start:
{
lean_object* v_res_115_; 
v_res_115_ = lp_DbSchemaFormal_DbSchema_Ty_blob_elim___redArg(v_blob_114_);
lean_dec(v_blob_114_);
return v_res_115_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_blob_elim(lean_object* v_motive_116_, uint8_t v_t_117_, lean_object* v_h_118_, lean_object* v_blob_119_){
_start:
{
lean_inc(v_blob_119_);
return v_blob_119_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_blob_elim___boxed(lean_object* v_motive_120_, lean_object* v_t_121_, lean_object* v_h_122_, lean_object* v_blob_123_){
_start:
{
uint8_t v_t_boxed_124_; lean_object* v_res_125_; 
v_t_boxed_124_ = lean_unbox(v_t_121_);
v_res_125_ = lp_DbSchemaFormal_DbSchema_Ty_blob_elim(v_motive_120_, v_t_boxed_124_, v_h_122_, v_blob_123_);
lean_dec(v_blob_123_);
return v_res_125_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_numeric_elim___redArg(lean_object* v_numeric_126_){
_start:
{
lean_inc(v_numeric_126_);
return v_numeric_126_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_numeric_elim___redArg___boxed(lean_object* v_numeric_127_){
_start:
{
lean_object* v_res_128_; 
v_res_128_ = lp_DbSchemaFormal_DbSchema_Ty_numeric_elim___redArg(v_numeric_127_);
lean_dec(v_numeric_127_);
return v_res_128_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_numeric_elim(lean_object* v_motive_129_, uint8_t v_t_130_, lean_object* v_h_131_, lean_object* v_numeric_132_){
_start:
{
lean_inc(v_numeric_132_);
return v_numeric_132_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_numeric_elim___boxed(lean_object* v_motive_133_, lean_object* v_t_134_, lean_object* v_h_135_, lean_object* v_numeric_136_){
_start:
{
uint8_t v_t_boxed_137_; lean_object* v_res_138_; 
v_t_boxed_137_ = lean_unbox(v_t_134_);
v_res_138_ = lp_DbSchemaFormal_DbSchema_Ty_numeric_elim(v_motive_133_, v_t_boxed_137_, v_h_135_, v_numeric_136_);
lean_dec(v_numeric_136_);
return v_res_138_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_date_elim___redArg(lean_object* v_date_139_){
_start:
{
lean_inc(v_date_139_);
return v_date_139_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_date_elim___redArg___boxed(lean_object* v_date_140_){
_start:
{
lean_object* v_res_141_; 
v_res_141_ = lp_DbSchemaFormal_DbSchema_Ty_date_elim___redArg(v_date_140_);
lean_dec(v_date_140_);
return v_res_141_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_date_elim(lean_object* v_motive_142_, uint8_t v_t_143_, lean_object* v_h_144_, lean_object* v_date_145_){
_start:
{
lean_inc(v_date_145_);
return v_date_145_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_date_elim___boxed(lean_object* v_motive_146_, lean_object* v_t_147_, lean_object* v_h_148_, lean_object* v_date_149_){
_start:
{
uint8_t v_t_boxed_150_; lean_object* v_res_151_; 
v_t_boxed_150_ = lean_unbox(v_t_147_);
v_res_151_ = lp_DbSchemaFormal_DbSchema_Ty_date_elim(v_motive_146_, v_t_boxed_150_, v_h_148_, v_date_149_);
lean_dec(v_date_149_);
return v_res_151_;
}
}
LEAN_EXPORT uint8_t lp_DbSchemaFormal_DbSchema_Ty_ofNat(lean_object* v_n_152_){
_start:
{
lean_object* v___x_153_; uint8_t v___x_154_; 
v___x_153_ = lean_unsigned_to_nat(4u);
v___x_154_ = lean_nat_dec_le(v_n_152_, v___x_153_);
if (v___x_154_ == 0)
{
lean_object* v___x_155_; uint8_t v___x_156_; 
v___x_155_ = lean_unsigned_to_nat(6u);
v___x_156_ = lean_nat_dec_le(v_n_152_, v___x_155_);
if (v___x_156_ == 0)
{
lean_object* v___x_157_; uint8_t v___x_158_; 
v___x_157_ = lean_unsigned_to_nat(7u);
v___x_158_ = lean_nat_dec_le(v_n_152_, v___x_157_);
if (v___x_158_ == 0)
{
lean_object* v___x_159_; uint8_t v___x_160_; 
v___x_159_ = lean_unsigned_to_nat(8u);
v___x_160_ = lean_nat_dec_le(v_n_152_, v___x_159_);
if (v___x_160_ == 0)
{
uint8_t v___x_161_; 
v___x_161_ = 9;
return v___x_161_;
}
else
{
uint8_t v___x_162_; 
v___x_162_ = 8;
return v___x_162_;
}
}
else
{
uint8_t v___x_163_; 
v___x_163_ = 7;
return v___x_163_;
}
}
else
{
lean_object* v___x_164_; uint8_t v___x_165_; 
v___x_164_ = lean_unsigned_to_nat(5u);
v___x_165_ = lean_nat_dec_le(v_n_152_, v___x_164_);
if (v___x_165_ == 0)
{
uint8_t v___x_166_; 
v___x_166_ = 6;
return v___x_166_;
}
else
{
uint8_t v___x_167_; 
v___x_167_ = 5;
return v___x_167_;
}
}
}
else
{
lean_object* v___x_168_; uint8_t v___x_169_; 
v___x_168_ = lean_unsigned_to_nat(1u);
v___x_169_ = lean_nat_dec_le(v_n_152_, v___x_168_);
if (v___x_169_ == 0)
{
lean_object* v___x_170_; uint8_t v___x_171_; 
v___x_170_ = lean_unsigned_to_nat(2u);
v___x_171_ = lean_nat_dec_le(v_n_152_, v___x_170_);
if (v___x_171_ == 0)
{
lean_object* v___x_172_; uint8_t v___x_173_; 
v___x_172_ = lean_unsigned_to_nat(3u);
v___x_173_ = lean_nat_dec_le(v_n_152_, v___x_172_);
if (v___x_173_ == 0)
{
uint8_t v___x_174_; 
v___x_174_ = 4;
return v___x_174_;
}
else
{
uint8_t v___x_175_; 
v___x_175_ = 3;
return v___x_175_;
}
}
else
{
uint8_t v___x_176_; 
v___x_176_ = 2;
return v___x_176_;
}
}
else
{
lean_object* v___x_177_; uint8_t v___x_178_; 
v___x_177_ = lean_unsigned_to_nat(0u);
v___x_178_ = lean_nat_dec_le(v_n_152_, v___x_177_);
if (v___x_178_ == 0)
{
uint8_t v___x_179_; 
v___x_179_ = 1;
return v___x_179_;
}
else
{
uint8_t v___x_180_; 
v___x_180_ = 0;
return v___x_180_;
}
}
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Ty_ofNat___boxed(lean_object* v_n_181_){
_start:
{
uint8_t v_res_182_; lean_object* v_r_183_; 
v_res_182_ = lp_DbSchemaFormal_DbSchema_Ty_ofNat(v_n_181_);
lean_dec(v_n_181_);
v_r_183_ = lean_box(v_res_182_);
return v_r_183_;
}
}
LEAN_EXPORT uint8_t lp_DbSchemaFormal_DbSchema_instDecidableEqTy(uint8_t v_x_184_, uint8_t v_y_185_){
_start:
{
lean_object* v___x_186_; lean_object* v___x_187_; lean_object* v___x_188_; lean_object* v___x_189_; uint8_t v___x_190_; 
v___x_186_ = lean_box(v_x_184_);
v___x_187_ = lean_obj_tag_nat(v___x_186_);
lean_dec(v___x_186_);
v___x_188_ = lean_box(v_y_185_);
v___x_189_ = lean_obj_tag_nat(v___x_188_);
lean_dec(v___x_188_);
v___x_190_ = lean_nat_dec_eq(v___x_187_, v___x_189_);
return v___x_190_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_instDecidableEqTy___boxed(lean_object* v_x_191_, lean_object* v_y_192_){
_start:
{
uint8_t v_x_23__boxed_193_; uint8_t v_y_24__boxed_194_; uint8_t v_res_195_; lean_object* v_r_196_; 
v_x_23__boxed_193_ = lean_unbox(v_x_191_);
v_y_24__boxed_194_ = lean_unbox(v_y_192_);
v_res_195_ = lp_DbSchemaFormal_DbSchema_instDecidableEqTy(v_x_23__boxed_193_, v_y_24__boxed_194_);
v_r_196_ = lean_box(v_res_195_);
return v_r_196_;
}
}
static lean_object* _init_lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__20(void){
_start:
{
lean_object* v___x_227_; lean_object* v___x_228_; 
v___x_227_ = lean_unsigned_to_nat(2u);
v___x_228_ = lean_nat_to_int(v___x_227_);
return v___x_228_;
}
}
static lean_object* _init_lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__21(void){
_start:
{
lean_object* v___x_229_; lean_object* v___x_230_; 
v___x_229_ = lean_unsigned_to_nat(1u);
v___x_230_ = lean_nat_to_int(v___x_229_);
return v___x_230_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_instReprTy_repr(uint8_t v_x_231_, lean_object* v_prec_232_){
_start:
{
lean_object* v___y_234_; lean_object* v___y_241_; lean_object* v___y_248_; lean_object* v___y_255_; lean_object* v___y_262_; lean_object* v___y_269_; lean_object* v___y_276_; lean_object* v___y_283_; lean_object* v___y_290_; lean_object* v___y_297_; 
switch(v_x_231_)
{
case 0:
{
lean_object* v___x_303_; uint8_t v___x_304_; 
v___x_303_ = lean_unsigned_to_nat(1024u);
v___x_304_ = lean_nat_dec_le(v___x_303_, v_prec_232_);
if (v___x_304_ == 0)
{
lean_object* v___x_305_; 
v___x_305_ = lean_obj_once(&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__20, &lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__20_once, _init_lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__20);
v___y_234_ = v___x_305_;
goto v___jp_233_;
}
else
{
lean_object* v___x_306_; 
v___x_306_ = lean_obj_once(&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__21, &lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__21_once, _init_lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__21);
v___y_234_ = v___x_306_;
goto v___jp_233_;
}
}
case 1:
{
lean_object* v___x_307_; uint8_t v___x_308_; 
v___x_307_ = lean_unsigned_to_nat(1024u);
v___x_308_ = lean_nat_dec_le(v___x_307_, v_prec_232_);
if (v___x_308_ == 0)
{
lean_object* v___x_309_; 
v___x_309_ = lean_obj_once(&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__20, &lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__20_once, _init_lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__20);
v___y_241_ = v___x_309_;
goto v___jp_240_;
}
else
{
lean_object* v___x_310_; 
v___x_310_ = lean_obj_once(&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__21, &lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__21_once, _init_lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__21);
v___y_241_ = v___x_310_;
goto v___jp_240_;
}
}
case 2:
{
lean_object* v___x_311_; uint8_t v___x_312_; 
v___x_311_ = lean_unsigned_to_nat(1024u);
v___x_312_ = lean_nat_dec_le(v___x_311_, v_prec_232_);
if (v___x_312_ == 0)
{
lean_object* v___x_313_; 
v___x_313_ = lean_obj_once(&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__20, &lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__20_once, _init_lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__20);
v___y_248_ = v___x_313_;
goto v___jp_247_;
}
else
{
lean_object* v___x_314_; 
v___x_314_ = lean_obj_once(&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__21, &lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__21_once, _init_lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__21);
v___y_248_ = v___x_314_;
goto v___jp_247_;
}
}
case 3:
{
lean_object* v___x_315_; uint8_t v___x_316_; 
v___x_315_ = lean_unsigned_to_nat(1024u);
v___x_316_ = lean_nat_dec_le(v___x_315_, v_prec_232_);
if (v___x_316_ == 0)
{
lean_object* v___x_317_; 
v___x_317_ = lean_obj_once(&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__20, &lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__20_once, _init_lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__20);
v___y_255_ = v___x_317_;
goto v___jp_254_;
}
else
{
lean_object* v___x_318_; 
v___x_318_ = lean_obj_once(&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__21, &lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__21_once, _init_lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__21);
v___y_255_ = v___x_318_;
goto v___jp_254_;
}
}
case 4:
{
lean_object* v___x_319_; uint8_t v___x_320_; 
v___x_319_ = lean_unsigned_to_nat(1024u);
v___x_320_ = lean_nat_dec_le(v___x_319_, v_prec_232_);
if (v___x_320_ == 0)
{
lean_object* v___x_321_; 
v___x_321_ = lean_obj_once(&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__20, &lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__20_once, _init_lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__20);
v___y_262_ = v___x_321_;
goto v___jp_261_;
}
else
{
lean_object* v___x_322_; 
v___x_322_ = lean_obj_once(&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__21, &lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__21_once, _init_lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__21);
v___y_262_ = v___x_322_;
goto v___jp_261_;
}
}
case 5:
{
lean_object* v___x_323_; uint8_t v___x_324_; 
v___x_323_ = lean_unsigned_to_nat(1024u);
v___x_324_ = lean_nat_dec_le(v___x_323_, v_prec_232_);
if (v___x_324_ == 0)
{
lean_object* v___x_325_; 
v___x_325_ = lean_obj_once(&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__20, &lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__20_once, _init_lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__20);
v___y_269_ = v___x_325_;
goto v___jp_268_;
}
else
{
lean_object* v___x_326_; 
v___x_326_ = lean_obj_once(&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__21, &lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__21_once, _init_lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__21);
v___y_269_ = v___x_326_;
goto v___jp_268_;
}
}
case 6:
{
lean_object* v___x_327_; uint8_t v___x_328_; 
v___x_327_ = lean_unsigned_to_nat(1024u);
v___x_328_ = lean_nat_dec_le(v___x_327_, v_prec_232_);
if (v___x_328_ == 0)
{
lean_object* v___x_329_; 
v___x_329_ = lean_obj_once(&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__20, &lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__20_once, _init_lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__20);
v___y_276_ = v___x_329_;
goto v___jp_275_;
}
else
{
lean_object* v___x_330_; 
v___x_330_ = lean_obj_once(&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__21, &lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__21_once, _init_lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__21);
v___y_276_ = v___x_330_;
goto v___jp_275_;
}
}
case 7:
{
lean_object* v___x_331_; uint8_t v___x_332_; 
v___x_331_ = lean_unsigned_to_nat(1024u);
v___x_332_ = lean_nat_dec_le(v___x_331_, v_prec_232_);
if (v___x_332_ == 0)
{
lean_object* v___x_333_; 
v___x_333_ = lean_obj_once(&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__20, &lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__20_once, _init_lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__20);
v___y_283_ = v___x_333_;
goto v___jp_282_;
}
else
{
lean_object* v___x_334_; 
v___x_334_ = lean_obj_once(&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__21, &lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__21_once, _init_lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__21);
v___y_283_ = v___x_334_;
goto v___jp_282_;
}
}
case 8:
{
lean_object* v___x_335_; uint8_t v___x_336_; 
v___x_335_ = lean_unsigned_to_nat(1024u);
v___x_336_ = lean_nat_dec_le(v___x_335_, v_prec_232_);
if (v___x_336_ == 0)
{
lean_object* v___x_337_; 
v___x_337_ = lean_obj_once(&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__20, &lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__20_once, _init_lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__20);
v___y_290_ = v___x_337_;
goto v___jp_289_;
}
else
{
lean_object* v___x_338_; 
v___x_338_ = lean_obj_once(&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__21, &lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__21_once, _init_lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__21);
v___y_290_ = v___x_338_;
goto v___jp_289_;
}
}
default: 
{
lean_object* v___x_339_; uint8_t v___x_340_; 
v___x_339_ = lean_unsigned_to_nat(1024u);
v___x_340_ = lean_nat_dec_le(v___x_339_, v_prec_232_);
if (v___x_340_ == 0)
{
lean_object* v___x_341_; 
v___x_341_ = lean_obj_once(&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__20, &lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__20_once, _init_lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__20);
v___y_297_ = v___x_341_;
goto v___jp_296_;
}
else
{
lean_object* v___x_342_; 
v___x_342_ = lean_obj_once(&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__21, &lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__21_once, _init_lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__21);
v___y_297_ = v___x_342_;
goto v___jp_296_;
}
}
}
v___jp_233_:
{
lean_object* v___x_235_; lean_object* v___x_236_; uint8_t v___x_237_; lean_object* v___x_238_; lean_object* v___x_239_; 
v___x_235_ = ((lean_object*)(lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__1));
lean_inc(v___y_234_);
v___x_236_ = lean_alloc_ctor(4, 2, 0);
lean_ctor_set(v___x_236_, 0, v___y_234_);
lean_ctor_set(v___x_236_, 1, v___x_235_);
v___x_237_ = 0;
v___x_238_ = lean_alloc_ctor(6, 1, 1);
lean_ctor_set(v___x_238_, 0, v___x_236_);
lean_ctor_set_uint8(v___x_238_, sizeof(void*)*1, v___x_237_);
v___x_239_ = l_Repr_addAppParen(v___x_238_, v_prec_232_);
return v___x_239_;
}
v___jp_240_:
{
lean_object* v___x_242_; lean_object* v___x_243_; uint8_t v___x_244_; lean_object* v___x_245_; lean_object* v___x_246_; 
v___x_242_ = ((lean_object*)(lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__3));
lean_inc(v___y_241_);
v___x_243_ = lean_alloc_ctor(4, 2, 0);
lean_ctor_set(v___x_243_, 0, v___y_241_);
lean_ctor_set(v___x_243_, 1, v___x_242_);
v___x_244_ = 0;
v___x_245_ = lean_alloc_ctor(6, 1, 1);
lean_ctor_set(v___x_245_, 0, v___x_243_);
lean_ctor_set_uint8(v___x_245_, sizeof(void*)*1, v___x_244_);
v___x_246_ = l_Repr_addAppParen(v___x_245_, v_prec_232_);
return v___x_246_;
}
v___jp_247_:
{
lean_object* v___x_249_; lean_object* v___x_250_; uint8_t v___x_251_; lean_object* v___x_252_; lean_object* v___x_253_; 
v___x_249_ = ((lean_object*)(lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__5));
lean_inc(v___y_248_);
v___x_250_ = lean_alloc_ctor(4, 2, 0);
lean_ctor_set(v___x_250_, 0, v___y_248_);
lean_ctor_set(v___x_250_, 1, v___x_249_);
v___x_251_ = 0;
v___x_252_ = lean_alloc_ctor(6, 1, 1);
lean_ctor_set(v___x_252_, 0, v___x_250_);
lean_ctor_set_uint8(v___x_252_, sizeof(void*)*1, v___x_251_);
v___x_253_ = l_Repr_addAppParen(v___x_252_, v_prec_232_);
return v___x_253_;
}
v___jp_254_:
{
lean_object* v___x_256_; lean_object* v___x_257_; uint8_t v___x_258_; lean_object* v___x_259_; lean_object* v___x_260_; 
v___x_256_ = ((lean_object*)(lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__7));
lean_inc(v___y_255_);
v___x_257_ = lean_alloc_ctor(4, 2, 0);
lean_ctor_set(v___x_257_, 0, v___y_255_);
lean_ctor_set(v___x_257_, 1, v___x_256_);
v___x_258_ = 0;
v___x_259_ = lean_alloc_ctor(6, 1, 1);
lean_ctor_set(v___x_259_, 0, v___x_257_);
lean_ctor_set_uint8(v___x_259_, sizeof(void*)*1, v___x_258_);
v___x_260_ = l_Repr_addAppParen(v___x_259_, v_prec_232_);
return v___x_260_;
}
v___jp_261_:
{
lean_object* v___x_263_; lean_object* v___x_264_; uint8_t v___x_265_; lean_object* v___x_266_; lean_object* v___x_267_; 
v___x_263_ = ((lean_object*)(lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__9));
lean_inc(v___y_262_);
v___x_264_ = lean_alloc_ctor(4, 2, 0);
lean_ctor_set(v___x_264_, 0, v___y_262_);
lean_ctor_set(v___x_264_, 1, v___x_263_);
v___x_265_ = 0;
v___x_266_ = lean_alloc_ctor(6, 1, 1);
lean_ctor_set(v___x_266_, 0, v___x_264_);
lean_ctor_set_uint8(v___x_266_, sizeof(void*)*1, v___x_265_);
v___x_267_ = l_Repr_addAppParen(v___x_266_, v_prec_232_);
return v___x_267_;
}
v___jp_268_:
{
lean_object* v___x_270_; lean_object* v___x_271_; uint8_t v___x_272_; lean_object* v___x_273_; lean_object* v___x_274_; 
v___x_270_ = ((lean_object*)(lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__11));
lean_inc(v___y_269_);
v___x_271_ = lean_alloc_ctor(4, 2, 0);
lean_ctor_set(v___x_271_, 0, v___y_269_);
lean_ctor_set(v___x_271_, 1, v___x_270_);
v___x_272_ = 0;
v___x_273_ = lean_alloc_ctor(6, 1, 1);
lean_ctor_set(v___x_273_, 0, v___x_271_);
lean_ctor_set_uint8(v___x_273_, sizeof(void*)*1, v___x_272_);
v___x_274_ = l_Repr_addAppParen(v___x_273_, v_prec_232_);
return v___x_274_;
}
v___jp_275_:
{
lean_object* v___x_277_; lean_object* v___x_278_; uint8_t v___x_279_; lean_object* v___x_280_; lean_object* v___x_281_; 
v___x_277_ = ((lean_object*)(lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__13));
lean_inc(v___y_276_);
v___x_278_ = lean_alloc_ctor(4, 2, 0);
lean_ctor_set(v___x_278_, 0, v___y_276_);
lean_ctor_set(v___x_278_, 1, v___x_277_);
v___x_279_ = 0;
v___x_280_ = lean_alloc_ctor(6, 1, 1);
lean_ctor_set(v___x_280_, 0, v___x_278_);
lean_ctor_set_uint8(v___x_280_, sizeof(void*)*1, v___x_279_);
v___x_281_ = l_Repr_addAppParen(v___x_280_, v_prec_232_);
return v___x_281_;
}
v___jp_282_:
{
lean_object* v___x_284_; lean_object* v___x_285_; uint8_t v___x_286_; lean_object* v___x_287_; lean_object* v___x_288_; 
v___x_284_ = ((lean_object*)(lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__15));
lean_inc(v___y_283_);
v___x_285_ = lean_alloc_ctor(4, 2, 0);
lean_ctor_set(v___x_285_, 0, v___y_283_);
lean_ctor_set(v___x_285_, 1, v___x_284_);
v___x_286_ = 0;
v___x_287_ = lean_alloc_ctor(6, 1, 1);
lean_ctor_set(v___x_287_, 0, v___x_285_);
lean_ctor_set_uint8(v___x_287_, sizeof(void*)*1, v___x_286_);
v___x_288_ = l_Repr_addAppParen(v___x_287_, v_prec_232_);
return v___x_288_;
}
v___jp_289_:
{
lean_object* v___x_291_; lean_object* v___x_292_; uint8_t v___x_293_; lean_object* v___x_294_; lean_object* v___x_295_; 
v___x_291_ = ((lean_object*)(lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__17));
lean_inc(v___y_290_);
v___x_292_ = lean_alloc_ctor(4, 2, 0);
lean_ctor_set(v___x_292_, 0, v___y_290_);
lean_ctor_set(v___x_292_, 1, v___x_291_);
v___x_293_ = 0;
v___x_294_ = lean_alloc_ctor(6, 1, 1);
lean_ctor_set(v___x_294_, 0, v___x_292_);
lean_ctor_set_uint8(v___x_294_, sizeof(void*)*1, v___x_293_);
v___x_295_ = l_Repr_addAppParen(v___x_294_, v_prec_232_);
return v___x_295_;
}
v___jp_296_:
{
lean_object* v___x_298_; lean_object* v___x_299_; uint8_t v___x_300_; lean_object* v___x_301_; lean_object* v___x_302_; 
v___x_298_ = ((lean_object*)(lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__19));
lean_inc(v___y_297_);
v___x_299_ = lean_alloc_ctor(4, 2, 0);
lean_ctor_set(v___x_299_, 0, v___y_297_);
lean_ctor_set(v___x_299_, 1, v___x_298_);
v___x_300_ = 0;
v___x_301_ = lean_alloc_ctor(6, 1, 1);
lean_ctor_set(v___x_301_, 0, v___x_299_);
lean_ctor_set_uint8(v___x_301_, sizeof(void*)*1, v___x_300_);
v___x_302_ = l_Repr_addAppParen(v___x_301_, v_prec_232_);
return v___x_302_;
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_instReprTy_repr___boxed(lean_object* v_x_343_, lean_object* v_prec_344_){
_start:
{
uint8_t v_x_549__boxed_345_; lean_object* v_res_346_; 
v_x_549__boxed_345_ = lean_unbox(v_x_343_);
v_res_346_ = lp_DbSchemaFormal_DbSchema_instReprTy_repr(v_x_549__boxed_345_, v_prec_344_);
lean_dec(v_prec_344_);
return v_res_346_;
}
}
static lean_object* _init_lp_DbSchemaFormal_DbSchema_idName(void){
_start:
{
lean_object* v___x_349_; 
v___x_349_ = lean_unsigned_to_nat(0u);
return v___x_349_;
}
}
static lean_object* _init_lp_DbSchemaFormal_DbSchema_createdAtName(void){
_start:
{
lean_object* v___x_350_; 
v___x_350_ = lean_unsigned_to_nat(1u);
return v___x_350_;
}
}
static lean_object* _init_lp_DbSchemaFormal_DbSchema_updatedAtName(void){
_start:
{
lean_object* v___x_351_; 
v___x_351_ = lean_unsigned_to_nat(2u);
return v___x_351_;
}
}
static lean_object* _init_lp_DbSchemaFormal_DbSchema_deletedAtName(void){
_start:
{
lean_object* v___x_352_; 
v___x_352_ = lean_unsigned_to_nat(3u);
return v___x_352_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_upd___redArg(lean_object* v_f_353_, lean_object* v_n_354_, lean_object* v_v_355_, lean_object* v_m_356_){
_start:
{
uint8_t v___x_357_; 
v___x_357_ = lean_nat_dec_eq(v_m_356_, v_n_354_);
if (v___x_357_ == 0)
{
lean_object* v___x_358_; 
v___x_358_ = lean_apply_1(v_f_353_, v_m_356_);
return v___x_358_;
}
else
{
lean_dec(v_m_356_);
lean_dec(v_f_353_);
lean_inc(v_v_355_);
return v_v_355_;
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_upd___redArg___boxed(lean_object* v_f_359_, lean_object* v_n_360_, lean_object* v_v_361_, lean_object* v_m_362_){
_start:
{
lean_object* v_res_363_; 
v_res_363_ = lp_DbSchemaFormal_DbSchema_upd___redArg(v_f_359_, v_n_360_, v_v_361_, v_m_362_);
lean_dec(v_v_361_);
lean_dec(v_n_360_);
return v_res_363_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_upd(lean_object* v_00_u03b2_364_, lean_object* v_f_365_, lean_object* v_n_366_, lean_object* v_v_367_, lean_object* v_m_368_){
_start:
{
lean_object* v___x_369_; 
v___x_369_ = lp_DbSchemaFormal_DbSchema_upd___redArg(v_f_365_, v_n_366_, v_v_367_, v_m_368_);
return v___x_369_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_upd___boxed(lean_object* v_00_u03b2_370_, lean_object* v_f_371_, lean_object* v_n_372_, lean_object* v_v_373_, lean_object* v_m_374_){
_start:
{
lean_object* v_res_375_; 
v_res_375_ = lp_DbSchemaFormal_DbSchema_upd(v_00_u03b2_370_, v_f_371_, v_n_372_, v_v_373_, v_m_374_);
lean_dec(v_v_373_);
lean_dec(v_n_372_);
return v_res_375_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn1_ctorIdx___impl(uint8_t v_x_376_){
_start:
{
lean_object* v___x_377_; lean_object* v___x_378_; 
v___x_377_ = lean_box(v_x_376_);
v___x_378_ = lean_obj_tag_nat(v___x_377_);
lean_dec(v___x_377_);
return v___x_378_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn1_ctorIdx___impl___boxed(lean_object* v_x_379_){
_start:
{
uint8_t v_x_4__boxed_380_; lean_object* v_res_381_; 
v_x_4__boxed_380_ = lean_unbox(v_x_379_);
v_res_381_ = lp_DbSchemaFormal_DbSchema_Fn1_ctorIdx___impl(v_x_4__boxed_380_);
return v_res_381_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn1_ctorElim___redArg(lean_object* v_k_382_){
_start:
{
lean_inc(v_k_382_);
return v_k_382_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn1_ctorElim___redArg___boxed(lean_object* v_k_383_){
_start:
{
lean_object* v_res_384_; 
v_res_384_ = lp_DbSchemaFormal_DbSchema_Fn1_ctorElim___redArg(v_k_383_);
lean_dec(v_k_383_);
return v_res_384_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn1_ctorElim(lean_object* v_motive_385_, lean_object* v_ctorIdx_386_, uint8_t v_t_387_, lean_object* v_h_388_, lean_object* v_k_389_){
_start:
{
lean_inc(v_k_389_);
return v_k_389_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn1_ctorElim___boxed(lean_object* v_motive_390_, lean_object* v_ctorIdx_391_, lean_object* v_t_392_, lean_object* v_h_393_, lean_object* v_k_394_){
_start:
{
uint8_t v_t_boxed_395_; lean_object* v_res_396_; 
v_t_boxed_395_ = lean_unbox(v_t_392_);
v_res_396_ = lp_DbSchemaFormal_DbSchema_Fn1_ctorElim(v_motive_390_, v_ctorIdx_391_, v_t_boxed_395_, v_h_393_, v_k_394_);
lean_dec(v_k_394_);
lean_dec(v_ctorIdx_391_);
return v_res_396_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn1_trim_elim___redArg(lean_object* v_trim_397_){
_start:
{
lean_inc(v_trim_397_);
return v_trim_397_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn1_trim_elim___redArg___boxed(lean_object* v_trim_398_){
_start:
{
lean_object* v_res_399_; 
v_res_399_ = lp_DbSchemaFormal_DbSchema_Fn1_trim_elim___redArg(v_trim_398_);
lean_dec(v_trim_398_);
return v_res_399_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn1_trim_elim(lean_object* v_motive_400_, uint8_t v_t_401_, lean_object* v_h_402_, lean_object* v_trim_403_){
_start:
{
lean_inc(v_trim_403_);
return v_trim_403_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn1_trim_elim___boxed(lean_object* v_motive_404_, lean_object* v_t_405_, lean_object* v_h_406_, lean_object* v_trim_407_){
_start:
{
uint8_t v_t_boxed_408_; lean_object* v_res_409_; 
v_t_boxed_408_ = lean_unbox(v_t_405_);
v_res_409_ = lp_DbSchemaFormal_DbSchema_Fn1_trim_elim(v_motive_404_, v_t_boxed_408_, v_h_406_, v_trim_407_);
lean_dec(v_trim_407_);
return v_res_409_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn1_lower_elim___redArg(lean_object* v_lower_410_){
_start:
{
lean_inc(v_lower_410_);
return v_lower_410_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn1_lower_elim___redArg___boxed(lean_object* v_lower_411_){
_start:
{
lean_object* v_res_412_; 
v_res_412_ = lp_DbSchemaFormal_DbSchema_Fn1_lower_elim___redArg(v_lower_411_);
lean_dec(v_lower_411_);
return v_res_412_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn1_lower_elim(lean_object* v_motive_413_, uint8_t v_t_414_, lean_object* v_h_415_, lean_object* v_lower_416_){
_start:
{
lean_inc(v_lower_416_);
return v_lower_416_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn1_lower_elim___boxed(lean_object* v_motive_417_, lean_object* v_t_418_, lean_object* v_h_419_, lean_object* v_lower_420_){
_start:
{
uint8_t v_t_boxed_421_; lean_object* v_res_422_; 
v_t_boxed_421_ = lean_unbox(v_t_418_);
v_res_422_ = lp_DbSchemaFormal_DbSchema_Fn1_lower_elim(v_motive_417_, v_t_boxed_421_, v_h_419_, v_lower_420_);
lean_dec(v_lower_420_);
return v_res_422_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn1_upper_elim___redArg(lean_object* v_upper_423_){
_start:
{
lean_inc(v_upper_423_);
return v_upper_423_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn1_upper_elim___redArg___boxed(lean_object* v_upper_424_){
_start:
{
lean_object* v_res_425_; 
v_res_425_ = lp_DbSchemaFormal_DbSchema_Fn1_upper_elim___redArg(v_upper_424_);
lean_dec(v_upper_424_);
return v_res_425_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn1_upper_elim(lean_object* v_motive_426_, uint8_t v_t_427_, lean_object* v_h_428_, lean_object* v_upper_429_){
_start:
{
lean_inc(v_upper_429_);
return v_upper_429_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn1_upper_elim___boxed(lean_object* v_motive_430_, lean_object* v_t_431_, lean_object* v_h_432_, lean_object* v_upper_433_){
_start:
{
uint8_t v_t_boxed_434_; lean_object* v_res_435_; 
v_t_boxed_434_ = lean_unbox(v_t_431_);
v_res_435_ = lp_DbSchemaFormal_DbSchema_Fn1_upper_elim(v_motive_430_, v_t_boxed_434_, v_h_432_, v_upper_433_);
lean_dec(v_upper_433_);
return v_res_435_;
}
}
LEAN_EXPORT uint8_t lp_DbSchemaFormal_DbSchema_Fn1_ofNat(lean_object* v_n_436_){
_start:
{
lean_object* v___x_437_; uint8_t v___x_438_; 
v___x_437_ = lean_unsigned_to_nat(0u);
v___x_438_ = lean_nat_dec_le(v_n_436_, v___x_437_);
if (v___x_438_ == 0)
{
lean_object* v___x_439_; uint8_t v___x_440_; 
v___x_439_ = lean_unsigned_to_nat(1u);
v___x_440_ = lean_nat_dec_le(v_n_436_, v___x_439_);
if (v___x_440_ == 0)
{
uint8_t v___x_441_; 
v___x_441_ = 2;
return v___x_441_;
}
else
{
uint8_t v___x_442_; 
v___x_442_ = 1;
return v___x_442_;
}
}
else
{
uint8_t v___x_443_; 
v___x_443_ = 0;
return v___x_443_;
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn1_ofNat___boxed(lean_object* v_n_444_){
_start:
{
uint8_t v_res_445_; lean_object* v_r_446_; 
v_res_445_ = lp_DbSchemaFormal_DbSchema_Fn1_ofNat(v_n_444_);
lean_dec(v_n_444_);
v_r_446_ = lean_box(v_res_445_);
return v_r_446_;
}
}
LEAN_EXPORT uint8_t lp_DbSchemaFormal_DbSchema_instDecidableEqFn1(uint8_t v_x_447_, uint8_t v_y_448_){
_start:
{
lean_object* v___x_449_; lean_object* v___x_450_; lean_object* v___x_451_; lean_object* v___x_452_; uint8_t v___x_453_; 
v___x_449_ = lean_box(v_x_447_);
v___x_450_ = lean_obj_tag_nat(v___x_449_);
lean_dec(v___x_449_);
v___x_451_ = lean_box(v_y_448_);
v___x_452_ = lean_obj_tag_nat(v___x_451_);
lean_dec(v___x_451_);
v___x_453_ = lean_nat_dec_eq(v___x_450_, v___x_452_);
return v___x_453_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_instDecidableEqFn1___boxed(lean_object* v_x_454_, lean_object* v_y_455_){
_start:
{
uint8_t v_x_23__boxed_456_; uint8_t v_y_24__boxed_457_; uint8_t v_res_458_; lean_object* v_r_459_; 
v_x_23__boxed_456_ = lean_unbox(v_x_454_);
v_y_24__boxed_457_ = lean_unbox(v_y_455_);
v_res_458_ = lp_DbSchemaFormal_DbSchema_instDecidableEqFn1(v_x_23__boxed_456_, v_y_24__boxed_457_);
v_r_459_ = lean_box(v_res_458_);
return v_r_459_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_instReprFn1_repr(uint8_t v_x_469_, lean_object* v_prec_470_){
_start:
{
lean_object* v___y_472_; lean_object* v___y_479_; lean_object* v___y_486_; 
switch(v_x_469_)
{
case 0:
{
lean_object* v___x_492_; uint8_t v___x_493_; 
v___x_492_ = lean_unsigned_to_nat(1024u);
v___x_493_ = lean_nat_dec_le(v___x_492_, v_prec_470_);
if (v___x_493_ == 0)
{
lean_object* v___x_494_; 
v___x_494_ = lean_obj_once(&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__20, &lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__20_once, _init_lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__20);
v___y_472_ = v___x_494_;
goto v___jp_471_;
}
else
{
lean_object* v___x_495_; 
v___x_495_ = lean_obj_once(&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__21, &lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__21_once, _init_lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__21);
v___y_472_ = v___x_495_;
goto v___jp_471_;
}
}
case 1:
{
lean_object* v___x_496_; uint8_t v___x_497_; 
v___x_496_ = lean_unsigned_to_nat(1024u);
v___x_497_ = lean_nat_dec_le(v___x_496_, v_prec_470_);
if (v___x_497_ == 0)
{
lean_object* v___x_498_; 
v___x_498_ = lean_obj_once(&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__20, &lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__20_once, _init_lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__20);
v___y_479_ = v___x_498_;
goto v___jp_478_;
}
else
{
lean_object* v___x_499_; 
v___x_499_ = lean_obj_once(&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__21, &lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__21_once, _init_lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__21);
v___y_479_ = v___x_499_;
goto v___jp_478_;
}
}
default: 
{
lean_object* v___x_500_; uint8_t v___x_501_; 
v___x_500_ = lean_unsigned_to_nat(1024u);
v___x_501_ = lean_nat_dec_le(v___x_500_, v_prec_470_);
if (v___x_501_ == 0)
{
lean_object* v___x_502_; 
v___x_502_ = lean_obj_once(&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__20, &lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__20_once, _init_lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__20);
v___y_486_ = v___x_502_;
goto v___jp_485_;
}
else
{
lean_object* v___x_503_; 
v___x_503_ = lean_obj_once(&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__21, &lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__21_once, _init_lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__21);
v___y_486_ = v___x_503_;
goto v___jp_485_;
}
}
}
v___jp_471_:
{
lean_object* v___x_473_; lean_object* v___x_474_; uint8_t v___x_475_; lean_object* v___x_476_; lean_object* v___x_477_; 
v___x_473_ = ((lean_object*)(lp_DbSchemaFormal_DbSchema_instReprFn1_repr___closed__1));
lean_inc(v___y_472_);
v___x_474_ = lean_alloc_ctor(4, 2, 0);
lean_ctor_set(v___x_474_, 0, v___y_472_);
lean_ctor_set(v___x_474_, 1, v___x_473_);
v___x_475_ = 0;
v___x_476_ = lean_alloc_ctor(6, 1, 1);
lean_ctor_set(v___x_476_, 0, v___x_474_);
lean_ctor_set_uint8(v___x_476_, sizeof(void*)*1, v___x_475_);
v___x_477_ = l_Repr_addAppParen(v___x_476_, v_prec_470_);
return v___x_477_;
}
v___jp_478_:
{
lean_object* v___x_480_; lean_object* v___x_481_; uint8_t v___x_482_; lean_object* v___x_483_; lean_object* v___x_484_; 
v___x_480_ = ((lean_object*)(lp_DbSchemaFormal_DbSchema_instReprFn1_repr___closed__3));
lean_inc(v___y_479_);
v___x_481_ = lean_alloc_ctor(4, 2, 0);
lean_ctor_set(v___x_481_, 0, v___y_479_);
lean_ctor_set(v___x_481_, 1, v___x_480_);
v___x_482_ = 0;
v___x_483_ = lean_alloc_ctor(6, 1, 1);
lean_ctor_set(v___x_483_, 0, v___x_481_);
lean_ctor_set_uint8(v___x_483_, sizeof(void*)*1, v___x_482_);
v___x_484_ = l_Repr_addAppParen(v___x_483_, v_prec_470_);
return v___x_484_;
}
v___jp_485_:
{
lean_object* v___x_487_; lean_object* v___x_488_; uint8_t v___x_489_; lean_object* v___x_490_; lean_object* v___x_491_; 
v___x_487_ = ((lean_object*)(lp_DbSchemaFormal_DbSchema_instReprFn1_repr___closed__5));
lean_inc(v___y_486_);
v___x_488_ = lean_alloc_ctor(4, 2, 0);
lean_ctor_set(v___x_488_, 0, v___y_486_);
lean_ctor_set(v___x_488_, 1, v___x_487_);
v___x_489_ = 0;
v___x_490_ = lean_alloc_ctor(6, 1, 1);
lean_ctor_set(v___x_490_, 0, v___x_488_);
lean_ctor_set_uint8(v___x_490_, sizeof(void*)*1, v___x_489_);
v___x_491_ = l_Repr_addAppParen(v___x_490_, v_prec_470_);
return v___x_491_;
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_instReprFn1_repr___boxed(lean_object* v_x_504_, lean_object* v_prec_505_){
_start:
{
uint8_t v_x_167__boxed_506_; lean_object* v_res_507_; 
v_x_167__boxed_506_ = lean_unbox(v_x_504_);
v_res_507_ = lp_DbSchemaFormal_DbSchema_instReprFn1_repr(v_x_167__boxed_506_, v_prec_505_);
lean_dec(v_prec_505_);
return v_res_507_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn2_ctorIdx___impl(uint8_t v_x_510_){
_start:
{
lean_object* v___x_511_; lean_object* v___x_512_; 
v___x_511_ = lean_box(v_x_510_);
v___x_512_ = lean_obj_tag_nat(v___x_511_);
lean_dec(v___x_511_);
return v___x_512_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn2_ctorIdx___impl___boxed(lean_object* v_x_513_){
_start:
{
uint8_t v_x_4__boxed_514_; lean_object* v_res_515_; 
v_x_4__boxed_514_ = lean_unbox(v_x_513_);
v_res_515_ = lp_DbSchemaFormal_DbSchema_Fn2_ctorIdx___impl(v_x_4__boxed_514_);
return v_res_515_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn2_ctorElim___redArg(lean_object* v_k_516_){
_start:
{
lean_inc(v_k_516_);
return v_k_516_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn2_ctorElim___redArg___boxed(lean_object* v_k_517_){
_start:
{
lean_object* v_res_518_; 
v_res_518_ = lp_DbSchemaFormal_DbSchema_Fn2_ctorElim___redArg(v_k_517_);
lean_dec(v_k_517_);
return v_res_518_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn2_ctorElim(lean_object* v_motive_519_, lean_object* v_ctorIdx_520_, uint8_t v_t_521_, lean_object* v_h_522_, lean_object* v_k_523_){
_start:
{
lean_inc(v_k_523_);
return v_k_523_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn2_ctorElim___boxed(lean_object* v_motive_524_, lean_object* v_ctorIdx_525_, lean_object* v_t_526_, lean_object* v_h_527_, lean_object* v_k_528_){
_start:
{
uint8_t v_t_boxed_529_; lean_object* v_res_530_; 
v_t_boxed_529_ = lean_unbox(v_t_526_);
v_res_530_ = lp_DbSchemaFormal_DbSchema_Fn2_ctorElim(v_motive_524_, v_ctorIdx_525_, v_t_boxed_529_, v_h_527_, v_k_528_);
lean_dec(v_k_528_);
lean_dec(v_ctorIdx_525_);
return v_res_530_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn2_coalesce_elim___redArg(lean_object* v_coalesce_531_){
_start:
{
lean_inc(v_coalesce_531_);
return v_coalesce_531_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn2_coalesce_elim___redArg___boxed(lean_object* v_coalesce_532_){
_start:
{
lean_object* v_res_533_; 
v_res_533_ = lp_DbSchemaFormal_DbSchema_Fn2_coalesce_elim___redArg(v_coalesce_532_);
lean_dec(v_coalesce_532_);
return v_res_533_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn2_coalesce_elim(lean_object* v_motive_534_, uint8_t v_t_535_, lean_object* v_h_536_, lean_object* v_coalesce_537_){
_start:
{
lean_inc(v_coalesce_537_);
return v_coalesce_537_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn2_coalesce_elim___boxed(lean_object* v_motive_538_, lean_object* v_t_539_, lean_object* v_h_540_, lean_object* v_coalesce_541_){
_start:
{
uint8_t v_t_boxed_542_; lean_object* v_res_543_; 
v_t_boxed_542_ = lean_unbox(v_t_539_);
v_res_543_ = lp_DbSchemaFormal_DbSchema_Fn2_coalesce_elim(v_motive_538_, v_t_boxed_542_, v_h_540_, v_coalesce_541_);
lean_dec(v_coalesce_541_);
return v_res_543_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn2_concat_elim___redArg(lean_object* v_concat_544_){
_start:
{
lean_inc(v_concat_544_);
return v_concat_544_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn2_concat_elim___redArg___boxed(lean_object* v_concat_545_){
_start:
{
lean_object* v_res_546_; 
v_res_546_ = lp_DbSchemaFormal_DbSchema_Fn2_concat_elim___redArg(v_concat_545_);
lean_dec(v_concat_545_);
return v_res_546_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn2_concat_elim(lean_object* v_motive_547_, uint8_t v_t_548_, lean_object* v_h_549_, lean_object* v_concat_550_){
_start:
{
lean_inc(v_concat_550_);
return v_concat_550_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn2_concat_elim___boxed(lean_object* v_motive_551_, lean_object* v_t_552_, lean_object* v_h_553_, lean_object* v_concat_554_){
_start:
{
uint8_t v_t_boxed_555_; lean_object* v_res_556_; 
v_t_boxed_555_ = lean_unbox(v_t_552_);
v_res_556_ = lp_DbSchemaFormal_DbSchema_Fn2_concat_elim(v_motive_551_, v_t_boxed_555_, v_h_553_, v_concat_554_);
lean_dec(v_concat_554_);
return v_res_556_;
}
}
LEAN_EXPORT uint8_t lp_DbSchemaFormal_DbSchema_Fn2_ofNat(lean_object* v_n_557_){
_start:
{
lean_object* v___x_558_; uint8_t v___x_559_; 
v___x_558_ = lean_unsigned_to_nat(0u);
v___x_559_ = lean_nat_dec_le(v_n_557_, v___x_558_);
if (v___x_559_ == 0)
{
uint8_t v___x_560_; 
v___x_560_ = 1;
return v___x_560_;
}
else
{
uint8_t v___x_561_; 
v___x_561_ = 0;
return v___x_561_;
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn2_ofNat___boxed(lean_object* v_n_562_){
_start:
{
uint8_t v_res_563_; lean_object* v_r_564_; 
v_res_563_ = lp_DbSchemaFormal_DbSchema_Fn2_ofNat(v_n_562_);
lean_dec(v_n_562_);
v_r_564_ = lean_box(v_res_563_);
return v_r_564_;
}
}
LEAN_EXPORT uint8_t lp_DbSchemaFormal_DbSchema_instDecidableEqFn2(uint8_t v_x_565_, uint8_t v_y_566_){
_start:
{
lean_object* v___x_567_; lean_object* v___x_568_; lean_object* v___x_569_; lean_object* v___x_570_; uint8_t v___x_571_; 
v___x_567_ = lean_box(v_x_565_);
v___x_568_ = lean_obj_tag_nat(v___x_567_);
lean_dec(v___x_567_);
v___x_569_ = lean_box(v_y_566_);
v___x_570_ = lean_obj_tag_nat(v___x_569_);
lean_dec(v___x_569_);
v___x_571_ = lean_nat_dec_eq(v___x_568_, v___x_570_);
return v___x_571_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_instDecidableEqFn2___boxed(lean_object* v_x_572_, lean_object* v_y_573_){
_start:
{
uint8_t v_x_23__boxed_574_; uint8_t v_y_24__boxed_575_; uint8_t v_res_576_; lean_object* v_r_577_; 
v_x_23__boxed_574_ = lean_unbox(v_x_572_);
v_y_24__boxed_575_ = lean_unbox(v_y_573_);
v_res_576_ = lp_DbSchemaFormal_DbSchema_instDecidableEqFn2(v_x_23__boxed_574_, v_y_24__boxed_575_);
v_r_577_ = lean_box(v_res_576_);
return v_r_577_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_instReprFn2_repr(uint8_t v_x_584_, lean_object* v_prec_585_){
_start:
{
lean_object* v___y_587_; lean_object* v___y_594_; 
if (v_x_584_ == 0)
{
lean_object* v___x_600_; uint8_t v___x_601_; 
v___x_600_ = lean_unsigned_to_nat(1024u);
v___x_601_ = lean_nat_dec_le(v___x_600_, v_prec_585_);
if (v___x_601_ == 0)
{
lean_object* v___x_602_; 
v___x_602_ = lean_obj_once(&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__20, &lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__20_once, _init_lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__20);
v___y_587_ = v___x_602_;
goto v___jp_586_;
}
else
{
lean_object* v___x_603_; 
v___x_603_ = lean_obj_once(&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__21, &lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__21_once, _init_lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__21);
v___y_587_ = v___x_603_;
goto v___jp_586_;
}
}
else
{
lean_object* v___x_604_; uint8_t v___x_605_; 
v___x_604_ = lean_unsigned_to_nat(1024u);
v___x_605_ = lean_nat_dec_le(v___x_604_, v_prec_585_);
if (v___x_605_ == 0)
{
lean_object* v___x_606_; 
v___x_606_ = lean_obj_once(&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__20, &lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__20_once, _init_lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__20);
v___y_594_ = v___x_606_;
goto v___jp_593_;
}
else
{
lean_object* v___x_607_; 
v___x_607_ = lean_obj_once(&lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__21, &lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__21_once, _init_lp_DbSchemaFormal_DbSchema_instReprTy_repr___closed__21);
v___y_594_ = v___x_607_;
goto v___jp_593_;
}
}
v___jp_586_:
{
lean_object* v___x_588_; lean_object* v___x_589_; uint8_t v___x_590_; lean_object* v___x_591_; lean_object* v___x_592_; 
v___x_588_ = ((lean_object*)(lp_DbSchemaFormal_DbSchema_instReprFn2_repr___closed__1));
lean_inc(v___y_587_);
v___x_589_ = lean_alloc_ctor(4, 2, 0);
lean_ctor_set(v___x_589_, 0, v___y_587_);
lean_ctor_set(v___x_589_, 1, v___x_588_);
v___x_590_ = 0;
v___x_591_ = lean_alloc_ctor(6, 1, 1);
lean_ctor_set(v___x_591_, 0, v___x_589_);
lean_ctor_set_uint8(v___x_591_, sizeof(void*)*1, v___x_590_);
v___x_592_ = l_Repr_addAppParen(v___x_591_, v_prec_585_);
return v___x_592_;
}
v___jp_593_:
{
lean_object* v___x_595_; lean_object* v___x_596_; uint8_t v___x_597_; lean_object* v___x_598_; lean_object* v___x_599_; 
v___x_595_ = ((lean_object*)(lp_DbSchemaFormal_DbSchema_instReprFn2_repr___closed__3));
lean_inc(v___y_594_);
v___x_596_ = lean_alloc_ctor(4, 2, 0);
lean_ctor_set(v___x_596_, 0, v___y_594_);
lean_ctor_set(v___x_596_, 1, v___x_595_);
v___x_597_ = 0;
v___x_598_ = lean_alloc_ctor(6, 1, 1);
lean_ctor_set(v___x_598_, 0, v___x_596_);
lean_ctor_set_uint8(v___x_598_, sizeof(void*)*1, v___x_597_);
v___x_599_ = l_Repr_addAppParen(v___x_598_, v_prec_585_);
return v___x_599_;
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_instReprFn2_repr___boxed(lean_object* v_x_608_, lean_object* v_prec_609_){
_start:
{
uint8_t v_x_113__boxed_610_; lean_object* v_res_611_; 
v_x_113__boxed_610_ = lean_unbox(v_x_608_);
v_res_611_ = lp_DbSchemaFormal_DbSchema_instReprFn2_repr(v_x_113__boxed_610_, v_prec_609_);
lean_dec(v_prec_609_);
return v_res_611_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Expr_ctorIdx___impl(lean_object* v_x_614_){
_start:
{
lean_object* v___x_615_; 
v___x_615_ = lean_obj_tag_nat(v_x_614_);
return v___x_615_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Expr_ctorIdx___impl___boxed(lean_object* v_x_616_){
_start:
{
lean_object* v_res_617_; 
v_res_617_ = lp_DbSchemaFormal_DbSchema_Expr_ctorIdx___impl(v_x_616_);
lean_dec_ref(v_x_616_);
return v_res_617_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Expr_ctorElim___redArg(lean_object* v_t_618_, lean_object* v_k_619_){
_start:
{
switch(lean_obj_tag(v_t_618_))
{
case 2:
{
uint8_t v_f_620_; lean_object* v_e_621_; lean_object* v___x_622_; lean_object* v___x_623_; 
v_f_620_ = lean_ctor_get_uint8(v_t_618_, sizeof(void*)*1);
v_e_621_ = lean_ctor_get(v_t_618_, 0);
lean_inc_ref(v_e_621_);
lean_dec_ref_known(v_t_618_, 1);
v___x_622_ = lean_box(v_f_620_);
v___x_623_ = lean_apply_2(v_k_619_, v___x_622_, v_e_621_);
return v___x_623_;
}
case 3:
{
uint8_t v_f_624_; lean_object* v_a_625_; lean_object* v_b_626_; lean_object* v___x_627_; lean_object* v___x_628_; 
v_f_624_ = lean_ctor_get_uint8(v_t_618_, sizeof(void*)*2);
v_a_625_ = lean_ctor_get(v_t_618_, 0);
lean_inc_ref(v_a_625_);
v_b_626_ = lean_ctor_get(v_t_618_, 1);
lean_inc_ref(v_b_626_);
lean_dec_ref_known(v_t_618_, 2);
v___x_627_ = lean_box(v_f_624_);
v___x_628_ = lean_apply_3(v_k_619_, v___x_627_, v_a_625_, v_b_626_);
return v___x_628_;
}
default: 
{
lean_object* v_v_629_; lean_object* v___x_630_; 
v_v_629_ = lean_ctor_get(v_t_618_, 0);
lean_inc(v_v_629_);
lean_dec_ref(v_t_618_);
v___x_630_ = lean_apply_1(v_k_619_, v_v_629_);
return v___x_630_;
}
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Expr_ctorElim(lean_object* v_motive_631_, lean_object* v_ctorIdx_632_, lean_object* v_t_633_, lean_object* v_h_634_, lean_object* v_k_635_){
_start:
{
lean_object* v___x_636_; 
v___x_636_ = lp_DbSchemaFormal_DbSchema_Expr_ctorElim___redArg(v_t_633_, v_k_635_);
return v___x_636_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Expr_ctorElim___boxed(lean_object* v_motive_637_, lean_object* v_ctorIdx_638_, lean_object* v_t_639_, lean_object* v_h_640_, lean_object* v_k_641_){
_start:
{
lean_object* v_res_642_; 
v_res_642_ = lp_DbSchemaFormal_DbSchema_Expr_ctorElim(v_motive_637_, v_ctorIdx_638_, v_t_639_, v_h_640_, v_k_641_);
lean_dec(v_ctorIdx_638_);
return v_res_642_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Expr_const_elim___redArg(lean_object* v_t_643_, lean_object* v_const_644_){
_start:
{
lean_object* v___x_645_; 
v___x_645_ = lp_DbSchemaFormal_DbSchema_Expr_ctorElim___redArg(v_t_643_, v_const_644_);
return v___x_645_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Expr_const_elim(lean_object* v_motive_646_, lean_object* v_t_647_, lean_object* v_h_648_, lean_object* v_const_649_){
_start:
{
lean_object* v___x_650_; 
v___x_650_ = lp_DbSchemaFormal_DbSchema_Expr_ctorElim___redArg(v_t_647_, v_const_649_);
return v___x_650_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Expr_col_elim___redArg(lean_object* v_t_651_, lean_object* v_col_652_){
_start:
{
lean_object* v___x_653_; 
v___x_653_ = lp_DbSchemaFormal_DbSchema_Expr_ctorElim___redArg(v_t_651_, v_col_652_);
return v___x_653_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Expr_col_elim(lean_object* v_motive_654_, lean_object* v_t_655_, lean_object* v_h_656_, lean_object* v_col_657_){
_start:
{
lean_object* v___x_658_; 
v___x_658_ = lp_DbSchemaFormal_DbSchema_Expr_ctorElim___redArg(v_t_655_, v_col_657_);
return v___x_658_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Expr_app1_elim___redArg(lean_object* v_t_659_, lean_object* v_app1_660_){
_start:
{
lean_object* v___x_661_; 
v___x_661_ = lp_DbSchemaFormal_DbSchema_Expr_ctorElim___redArg(v_t_659_, v_app1_660_);
return v___x_661_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Expr_app1_elim(lean_object* v_motive_662_, lean_object* v_t_663_, lean_object* v_h_664_, lean_object* v_app1_665_){
_start:
{
lean_object* v___x_666_; 
v___x_666_ = lp_DbSchemaFormal_DbSchema_Expr_ctorElim___redArg(v_t_663_, v_app1_665_);
return v___x_666_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Expr_app2_elim___redArg(lean_object* v_t_667_, lean_object* v_app2_668_){
_start:
{
lean_object* v___x_669_; 
v___x_669_ = lp_DbSchemaFormal_DbSchema_Expr_ctorElim___redArg(v_t_667_, v_app2_668_);
return v___x_669_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Expr_app2_elim(lean_object* v_motive_670_, lean_object* v_t_671_, lean_object* v_h_672_, lean_object* v_app2_673_){
_start:
{
lean_object* v___x_674_; 
v___x_674_ = lp_DbSchemaFormal_DbSchema_Expr_ctorElim___redArg(v_t_671_, v_app2_673_);
return v___x_674_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn1_interp___redArg(lean_object* v_x_675_){
_start:
{
lean_inc(v_x_675_);
return v_x_675_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn1_interp___redArg___boxed(lean_object* v_x_676_){
_start:
{
lean_object* v_res_677_; 
v_res_677_ = lp_DbSchemaFormal_DbSchema_Fn1_interp___redArg(v_x_676_);
lean_dec(v_x_676_);
return v_res_677_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn1_interp(uint8_t v_x_678_, lean_object* v_x_679_){
_start:
{
lean_inc(v_x_679_);
return v_x_679_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn1_interp___boxed(lean_object* v_x_680_, lean_object* v_x_681_){
_start:
{
uint8_t v_x_14__boxed_682_; lean_object* v_res_683_; 
v_x_14__boxed_682_ = lean_unbox(v_x_680_);
v_res_683_ = lp_DbSchemaFormal_DbSchema_Fn1_interp(v_x_14__boxed_682_, v_x_681_);
lean_dec(v_x_681_);
return v_res_683_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn2_interp(uint8_t v_x_684_, lean_object* v_x_685_, lean_object* v_x_686_){
_start:
{
if (v_x_684_ == 0)
{
if (lean_obj_tag(v_x_685_) == 0)
{
return v_x_686_;
}
else
{
lean_dec(v_x_686_);
lean_inc_ref(v_x_685_);
return v_x_685_;
}
}
else
{
if (lean_obj_tag(v_x_685_) == 0)
{
lean_dec(v_x_686_);
return v_x_685_;
}
else
{
if (lean_obj_tag(v_x_686_) == 0)
{
return v_x_686_;
}
else
{
lean_object* v_val_687_; lean_object* v_val_688_; lean_object* v___x_690_; uint8_t v_isShared_691_; uint8_t v_isSharedCheck_696_; 
v_val_687_ = lean_ctor_get(v_x_685_, 0);
v_val_688_ = lean_ctor_get(v_x_686_, 0);
v_isSharedCheck_696_ = !lean_is_exclusive(v_x_686_);
if (v_isSharedCheck_696_ == 0)
{
v___x_690_ = v_x_686_;
v_isShared_691_ = v_isSharedCheck_696_;
goto v_resetjp_689_;
}
else
{
lean_inc(v_val_688_);
lean_dec(v_x_686_);
v___x_690_ = lean_box(0);
v_isShared_691_ = v_isSharedCheck_696_;
goto v_resetjp_689_;
}
v_resetjp_689_:
{
lean_object* v___x_692_; lean_object* v___x_694_; 
v___x_692_ = lean_nat_add(v_val_687_, v_val_688_);
lean_dec(v_val_688_);
if (v_isShared_691_ == 0)
{
lean_ctor_set(v___x_690_, 0, v___x_692_);
v___x_694_ = v___x_690_;
goto v_reusejp_693_;
}
else
{
lean_object* v_reuseFailAlloc_695_; 
v_reuseFailAlloc_695_ = lean_alloc_ctor(1, 1, 0);
lean_ctor_set(v_reuseFailAlloc_695_, 0, v___x_692_);
v___x_694_ = v_reuseFailAlloc_695_;
goto v_reusejp_693_;
}
v_reusejp_693_:
{
return v___x_694_;
}
}
}
}
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Fn2_interp___boxed(lean_object* v_x_697_, lean_object* v_x_698_, lean_object* v_x_699_){
_start:
{
uint8_t v_x_72__boxed_700_; lean_object* v_res_701_; 
v_x_72__boxed_700_ = lean_unbox(v_x_697_);
v_res_701_ = lp_DbSchemaFormal_DbSchema_Fn2_interp(v_x_72__boxed_700_, v_x_698_, v_x_699_);
lean_dec(v_x_698_);
return v_res_701_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Expr_eval(lean_object* v_x_702_, lean_object* v_x_703_){
_start:
{
switch(lean_obj_tag(v_x_702_))
{
case 0:
{
lean_object* v_v_704_; lean_object* v___x_706_; uint8_t v_isShared_707_; uint8_t v_isSharedCheck_711_; 
lean_dec_ref(v_x_703_);
v_v_704_ = lean_ctor_get(v_x_702_, 0);
v_isSharedCheck_711_ = !lean_is_exclusive(v_x_702_);
if (v_isSharedCheck_711_ == 0)
{
v___x_706_ = v_x_702_;
v_isShared_707_ = v_isSharedCheck_711_;
goto v_resetjp_705_;
}
else
{
lean_inc(v_v_704_);
lean_dec(v_x_702_);
v___x_706_ = lean_box(0);
v_isShared_707_ = v_isSharedCheck_711_;
goto v_resetjp_705_;
}
v_resetjp_705_:
{
lean_object* v___x_709_; 
if (v_isShared_707_ == 0)
{
lean_ctor_set_tag(v___x_706_, 1);
v___x_709_ = v___x_706_;
goto v_reusejp_708_;
}
else
{
lean_object* v_reuseFailAlloc_710_; 
v_reuseFailAlloc_710_ = lean_alloc_ctor(1, 1, 0);
lean_ctor_set(v_reuseFailAlloc_710_, 0, v_v_704_);
v___x_709_ = v_reuseFailAlloc_710_;
goto v_reusejp_708_;
}
v_reusejp_708_:
{
return v___x_709_;
}
}
}
case 1:
{
lean_object* v_c_712_; lean_object* v___x_713_; 
v_c_712_ = lean_ctor_get(v_x_702_, 0);
lean_inc(v_c_712_);
lean_dec_ref_known(v_x_702_, 1);
v___x_713_ = lean_apply_1(v_x_703_, v_c_712_);
return v___x_713_;
}
case 2:
{
lean_object* v_e_714_; 
v_e_714_ = lean_ctor_get(v_x_702_, 0);
lean_inc_ref(v_e_714_);
lean_dec_ref_known(v_x_702_, 1);
v_x_702_ = v_e_714_;
goto _start;
}
default: 
{
uint8_t v_f_716_; lean_object* v_a_717_; lean_object* v_b_718_; lean_object* v___x_719_; lean_object* v___x_720_; lean_object* v___x_721_; 
v_f_716_ = lean_ctor_get_uint8(v_x_702_, sizeof(void*)*2);
v_a_717_ = lean_ctor_get(v_x_702_, 0);
lean_inc_ref(v_a_717_);
v_b_718_ = lean_ctor_get(v_x_702_, 1);
lean_inc_ref(v_b_718_);
lean_dec_ref_known(v_x_702_, 2);
lean_inc_ref(v_x_703_);
v___x_719_ = lp_DbSchemaFormal_DbSchema_Expr_eval(v_a_717_, v_x_703_);
v___x_720_ = lp_DbSchemaFormal_DbSchema_Expr_eval(v_b_718_, v_x_703_);
v___x_721_ = lp_DbSchemaFormal_DbSchema_Fn2_interp(v_f_716_, v___x_719_, v___x_720_);
lean_dec(v___x_719_);
return v___x_721_;
}
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Expr_refs(lean_object* v_x_722_){
_start:
{
switch(lean_obj_tag(v_x_722_))
{
case 0:
{
lean_object* v___x_723_; 
v___x_723_ = lean_box(0);
return v___x_723_;
}
case 1:
{
lean_object* v_c_724_; lean_object* v___x_725_; lean_object* v___x_726_; 
v_c_724_ = lean_ctor_get(v_x_722_, 0);
v___x_725_ = lean_box(0);
lean_inc(v_c_724_);
v___x_726_ = lean_alloc_ctor(1, 2, 0);
lean_ctor_set(v___x_726_, 0, v_c_724_);
lean_ctor_set(v___x_726_, 1, v___x_725_);
return v___x_726_;
}
case 2:
{
lean_object* v_e_727_; 
v_e_727_ = lean_ctor_get(v_x_722_, 0);
v_x_722_ = v_e_727_;
goto _start;
}
default: 
{
lean_object* v_a_729_; lean_object* v_b_730_; lean_object* v___x_731_; lean_object* v___x_732_; lean_object* v___x_733_; 
v_a_729_ = lean_ctor_get(v_x_722_, 0);
v_b_730_ = lean_ctor_get(v_x_722_, 1);
v___x_731_ = lp_DbSchemaFormal_DbSchema_Expr_refs(v_a_729_);
v___x_732_ = lp_DbSchemaFormal_DbSchema_Expr_refs(v_b_730_);
v___x_733_ = l_List_appendTR___redArg(v___x_731_, v___x_732_);
return v___x_733_;
}
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Expr_refs___boxed(lean_object* v_x_734_){
_start:
{
lean_object* v_res_735_; 
v_res_735_ = lp_DbSchemaFormal_DbSchema_Expr_refs(v_x_734_);
lean_dec_ref(v_x_734_);
return v_res_735_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Op_ctorIdx___impl(lean_object* v_x_736_){
_start:
{
lean_object* v___x_737_; 
v___x_737_ = lean_obj_tag_nat(v_x_736_);
return v___x_737_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Op_ctorIdx___impl___boxed(lean_object* v_x_738_){
_start:
{
lean_object* v_res_739_; 
v_res_739_ = lp_DbSchemaFormal_DbSchema_Op_ctorIdx___impl(v_x_738_);
lean_dec_ref(v_x_738_);
return v_res_739_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Op_ctorElim___redArg(lean_object* v_t_740_, lean_object* v_k_741_){
_start:
{
switch(lean_obj_tag(v_t_740_))
{
case 0:
{
lean_object* v_t_742_; lean_object* v_cols_743_; lean_object* v_uniques_744_; lean_object* v___x_745_; 
v_t_742_ = lean_ctor_get(v_t_740_, 0);
lean_inc(v_t_742_);
v_cols_743_ = lean_ctor_get(v_t_740_, 1);
lean_inc(v_cols_743_);
v_uniques_744_ = lean_ctor_get(v_t_740_, 2);
lean_inc(v_uniques_744_);
lean_dec_ref_known(v_t_740_, 3);
v___x_745_ = lean_apply_3(v_k_741_, v_t_742_, v_cols_743_, v_uniques_744_);
return v___x_745_;
}
case 1:
{
lean_object* v_t_746_; lean_object* v_c_747_; uint8_t v_ty_748_; lean_object* v___x_749_; lean_object* v___x_750_; 
v_t_746_ = lean_ctor_get(v_t_740_, 0);
lean_inc(v_t_746_);
v_c_747_ = lean_ctor_get(v_t_740_, 1);
lean_inc(v_c_747_);
v_ty_748_ = lean_ctor_get_uint8(v_t_740_, sizeof(void*)*2);
lean_dec_ref_known(v_t_740_, 2);
v___x_749_ = lean_box(v_ty_748_);
v___x_750_ = lean_apply_3(v_k_741_, v_t_746_, v_c_747_, v___x_749_);
return v___x_750_;
}
case 2:
{
lean_object* v_t_751_; lean_object* v_c_752_; lean_object* v_e_753_; lean_object* v___x_754_; 
v_t_751_ = lean_ctor_get(v_t_740_, 0);
lean_inc(v_t_751_);
v_c_752_ = lean_ctor_get(v_t_740_, 1);
lean_inc(v_c_752_);
v_e_753_ = lean_ctor_get(v_t_740_, 2);
lean_inc_ref(v_e_753_);
lean_dec_ref_known(v_t_740_, 3);
v___x_754_ = lean_apply_3(v_k_741_, v_t_751_, v_c_752_, v_e_753_);
return v___x_754_;
}
default: 
{
lean_object* v_t_755_; lean_object* v_cols_756_; lean_object* v___x_757_; 
v_t_755_ = lean_ctor_get(v_t_740_, 0);
lean_inc(v_t_755_);
v_cols_756_ = lean_ctor_get(v_t_740_, 1);
lean_inc(v_cols_756_);
lean_dec_ref(v_t_740_);
v___x_757_ = lean_apply_2(v_k_741_, v_t_755_, v_cols_756_);
return v___x_757_;
}
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Op_ctorElim(lean_object* v_motive_758_, lean_object* v_ctorIdx_759_, lean_object* v_t_760_, lean_object* v_h_761_, lean_object* v_k_762_){
_start:
{
lean_object* v___x_763_; 
v___x_763_ = lp_DbSchemaFormal_DbSchema_Op_ctorElim___redArg(v_t_760_, v_k_762_);
return v___x_763_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Op_ctorElim___boxed(lean_object* v_motive_764_, lean_object* v_ctorIdx_765_, lean_object* v_t_766_, lean_object* v_h_767_, lean_object* v_k_768_){
_start:
{
lean_object* v_res_769_; 
v_res_769_ = lp_DbSchemaFormal_DbSchema_Op_ctorElim(v_motive_764_, v_ctorIdx_765_, v_t_766_, v_h_767_, v_k_768_);
lean_dec(v_ctorIdx_765_);
return v_res_769_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Op_createTable_elim___redArg(lean_object* v_t_770_, lean_object* v_createTable_771_){
_start:
{
lean_object* v___x_772_; 
v___x_772_ = lp_DbSchemaFormal_DbSchema_Op_ctorElim___redArg(v_t_770_, v_createTable_771_);
return v___x_772_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Op_createTable_elim(lean_object* v_motive_773_, lean_object* v_t_774_, lean_object* v_h_775_, lean_object* v_createTable_776_){
_start:
{
lean_object* v___x_777_; 
v___x_777_ = lp_DbSchemaFormal_DbSchema_Op_ctorElim___redArg(v_t_774_, v_createTable_776_);
return v___x_777_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Op_addColumn_elim___redArg(lean_object* v_t_778_, lean_object* v_addColumn_779_){
_start:
{
lean_object* v___x_780_; 
v___x_780_ = lp_DbSchemaFormal_DbSchema_Op_ctorElim___redArg(v_t_778_, v_addColumn_779_);
return v___x_780_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Op_addColumn_elim(lean_object* v_motive_781_, lean_object* v_t_782_, lean_object* v_h_783_, lean_object* v_addColumn_784_){
_start:
{
lean_object* v___x_785_; 
v___x_785_ = lp_DbSchemaFormal_DbSchema_Op_ctorElim___redArg(v_t_782_, v_addColumn_784_);
return v___x_785_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Op_backfill_elim___redArg(lean_object* v_t_786_, lean_object* v_backfill_787_){
_start:
{
lean_object* v___x_788_; 
v___x_788_ = lp_DbSchemaFormal_DbSchema_Op_ctorElim___redArg(v_t_786_, v_backfill_787_);
return v___x_788_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Op_backfill_elim(lean_object* v_motive_789_, lean_object* v_t_790_, lean_object* v_h_791_, lean_object* v_backfill_792_){
_start:
{
lean_object* v___x_793_; 
v___x_793_ = lp_DbSchemaFormal_DbSchema_Op_ctorElim___redArg(v_t_790_, v_backfill_792_);
return v___x_793_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Op_createIndex_elim___redArg(lean_object* v_t_794_, lean_object* v_createIndex_795_){
_start:
{
lean_object* v___x_796_; 
v___x_796_ = lp_DbSchemaFormal_DbSchema_Op_ctorElim___redArg(v_t_794_, v_createIndex_795_);
return v___x_796_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Op_createIndex_elim(lean_object* v_motive_797_, lean_object* v_t_798_, lean_object* v_h_799_, lean_object* v_createIndex_800_){
_start:
{
lean_object* v___x_801_; 
v___x_801_ = lp_DbSchemaFormal_DbSchema_Op_ctorElim___redArg(v_t_798_, v_createIndex_800_);
return v___x_801_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Op_dropInvalidIndex_elim___redArg(lean_object* v_t_802_, lean_object* v_dropInvalidIndex_803_){
_start:
{
lean_object* v___x_804_; 
v___x_804_ = lp_DbSchemaFormal_DbSchema_Op_ctorElim___redArg(v_t_802_, v_dropInvalidIndex_803_);
return v___x_804_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Op_dropInvalidIndex_elim(lean_object* v_motive_805_, lean_object* v_t_806_, lean_object* v_h_807_, lean_object* v_dropInvalidIndex_808_){
_start:
{
lean_object* v___x_809_; 
v___x_809_ = lp_DbSchemaFormal_DbSchema_Op_ctorElim___redArg(v_t_806_, v_dropInvalidIndex_808_);
return v___x_809_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Op_dropNotNull_elim___redArg(lean_object* v_t_810_, lean_object* v_dropNotNull_811_){
_start:
{
lean_object* v___x_812_; 
v___x_812_ = lp_DbSchemaFormal_DbSchema_Op_ctorElim___redArg(v_t_810_, v_dropNotNull_811_);
return v___x_812_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Op_dropNotNull_elim(lean_object* v_motive_813_, lean_object* v_t_814_, lean_object* v_h_815_, lean_object* v_dropNotNull_816_){
_start:
{
lean_object* v___x_817_; 
v___x_817_ = lp_DbSchemaFormal_DbSchema_Op_ctorElim___redArg(v_t_814_, v_dropNotNull_816_);
return v___x_817_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Op_widenInteger_elim___redArg(lean_object* v_t_818_, lean_object* v_widenInteger_819_){
_start:
{
lean_object* v___x_820_; 
v___x_820_ = lp_DbSchemaFormal_DbSchema_Op_ctorElim___redArg(v_t_818_, v_widenInteger_819_);
return v___x_820_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Op_widenInteger_elim(lean_object* v_motive_821_, lean_object* v_t_822_, lean_object* v_h_823_, lean_object* v_widenInteger_824_){
_start:
{
lean_object* v___x_825_; 
v___x_825_ = lp_DbSchemaFormal_DbSchema_Op_ctorElim___redArg(v_t_822_, v_widenInteger_824_);
return v___x_825_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Op_dropDefault_elim___redArg(lean_object* v_t_826_, lean_object* v_dropDefault_827_){
_start:
{
lean_object* v___x_828_; 
v___x_828_ = lp_DbSchemaFormal_DbSchema_Op_ctorElim___redArg(v_t_826_, v_dropDefault_827_);
return v___x_828_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Op_dropDefault_elim(lean_object* v_motive_829_, lean_object* v_t_830_, lean_object* v_h_831_, lean_object* v_dropDefault_832_){
_start:
{
lean_object* v___x_833_; 
v___x_833_ = lp_DbSchemaFormal_DbSchema_Op_ctorElim___redArg(v_t_830_, v_dropDefault_832_);
return v___x_833_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Db_setTable___lam__0(lean_object* v_t_834_, lean_object* v_tables_835_, lean_object* v_tb_836_, lean_object* v_u_837_){
_start:
{
uint8_t v___x_838_; 
v___x_838_ = lean_nat_dec_eq(v_u_837_, v_t_834_);
if (v___x_838_ == 0)
{
lean_object* v___x_839_; 
lean_dec_ref(v_tb_836_);
v___x_839_ = lean_apply_1(v_tables_835_, v_u_837_);
return v___x_839_;
}
else
{
lean_object* v___x_840_; 
lean_dec(v_u_837_);
lean_dec_ref(v_tables_835_);
v___x_840_ = lean_alloc_ctor(1, 1, 0);
lean_ctor_set(v___x_840_, 0, v_tb_836_);
return v___x_840_;
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Db_setTable___lam__0___boxed(lean_object* v_t_841_, lean_object* v_tables_842_, lean_object* v_tb_843_, lean_object* v_u_844_){
_start:
{
lean_object* v_res_845_; 
v_res_845_ = lp_DbSchemaFormal_DbSchema_Db_setTable___lam__0(v_t_841_, v_tables_842_, v_tb_843_, v_u_844_);
lean_dec(v_t_841_);
return v_res_845_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_Db_setTable(lean_object* v_db_846_, lean_object* v_t_847_, lean_object* v_tb_848_){
_start:
{
lean_object* v_tables_849_; lean_object* v_indexes_850_; lean_object* v___x_852_; uint8_t v_isShared_853_; uint8_t v_isSharedCheck_858_; 
v_tables_849_ = lean_ctor_get(v_db_846_, 0);
v_indexes_850_ = lean_ctor_get(v_db_846_, 1);
v_isSharedCheck_858_ = !lean_is_exclusive(v_db_846_);
if (v_isSharedCheck_858_ == 0)
{
v___x_852_ = v_db_846_;
v_isShared_853_ = v_isSharedCheck_858_;
goto v_resetjp_851_;
}
else
{
lean_inc(v_indexes_850_);
lean_inc(v_tables_849_);
lean_dec(v_db_846_);
v___x_852_ = lean_box(0);
v_isShared_853_ = v_isSharedCheck_858_;
goto v_resetjp_851_;
}
v_resetjp_851_:
{
lean_object* v___f_854_; lean_object* v___x_856_; 
v___f_854_ = lean_alloc_closure((void*)(lp_DbSchemaFormal_DbSchema_Db_setTable___lam__0___boxed), 4, 3);
lean_closure_set(v___f_854_, 0, v_t_847_);
lean_closure_set(v___f_854_, 1, v_tables_849_);
lean_closure_set(v___f_854_, 2, v_tb_848_);
if (v_isShared_853_ == 0)
{
lean_ctor_set(v___x_852_, 0, v___f_854_);
v___x_856_ = v___x_852_;
goto v_reusejp_855_;
}
else
{
lean_object* v_reuseFailAlloc_857_; 
v_reuseFailAlloc_857_ = lean_alloc_ctor(0, 2, 0);
lean_ctor_set(v_reuseFailAlloc_857_, 0, v___f_854_);
lean_ctor_set(v_reuseFailAlloc_857_, 1, v_indexes_850_);
v___x_856_ = v_reuseFailAlloc_857_;
goto v_reusejp_855_;
}
v_reusejp_855_:
{
return v___x_856_;
}
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_newCol(uint8_t v_ty_859_, lean_object* v_n_860_){
_start:
{
uint8_t v___y_862_; lean_object* v___x_865_; uint8_t v___x_866_; 
v___x_865_ = lean_unsigned_to_nat(0u);
v___x_866_ = lean_nat_dec_eq(v_n_860_, v___x_865_);
if (v___x_866_ == 0)
{
uint8_t v___x_867_; 
v___x_867_ = 1;
v___y_862_ = v___x_867_;
goto v___jp_861_;
}
else
{
uint8_t v___x_868_; 
v___x_868_ = 0;
v___y_862_ = v___x_868_;
goto v___jp_861_;
}
v___jp_861_:
{
uint8_t v___x_863_; lean_object* v___x_864_; 
v___x_863_ = 0;
v___x_864_ = lean_alloc_ctor(0, 0, 4);
lean_ctor_set_uint8(v___x_864_, 0, v_ty_859_);
lean_ctor_set_uint8(v___x_864_, 1, v___y_862_);
lean_ctor_set_uint8(v___x_864_, 2, v___x_863_);
lean_ctor_set_uint8(v___x_864_, 3, v___x_863_);
return v___x_864_;
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_newCol___boxed(lean_object* v_ty_869_, lean_object* v_n_870_){
_start:
{
uint8_t v_ty_boxed_871_; lean_object* v_res_872_; 
v_ty_boxed_871_ = lean_unbox(v_ty_869_);
v_res_872_ = lp_DbSchemaFormal_DbSchema_newCol(v_ty_boxed_871_, v_n_870_);
lean_dec(v_n_870_);
return v_res_872_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_addedCol(uint8_t v_ty_873_){
_start:
{
uint8_t v___x_874_; uint8_t v___x_875_; lean_object* v___x_876_; 
v___x_874_ = 1;
v___x_875_ = 0;
v___x_876_ = lean_alloc_ctor(0, 0, 4);
lean_ctor_set_uint8(v___x_876_, 0, v_ty_873_);
lean_ctor_set_uint8(v___x_876_, 1, v___x_874_);
lean_ctor_set_uint8(v___x_876_, 2, v___x_875_);
lean_ctor_set_uint8(v___x_876_, 3, v___x_875_);
return v___x_876_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_addedCol___boxed(lean_object* v_ty_877_){
_start:
{
uint8_t v_ty_boxed_878_; lean_object* v_res_879_; 
v_ty_boxed_878_ = lean_unbox(v_ty_877_);
v_res_879_ = lp_DbSchemaFormal_DbSchema_addedCol(v_ty_boxed_878_);
return v_res_879_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_find_x3f___at___00DbSchema_colsOfList_spec__0(lean_object* v_n_880_, lean_object* v_x_881_){
_start:
{
if (lean_obj_tag(v_x_881_) == 0)
{
lean_object* v___x_882_; 
v___x_882_ = lean_box(0);
return v___x_882_;
}
else
{
lean_object* v_head_883_; lean_object* v_tail_884_; lean_object* v_fst_885_; uint8_t v___x_886_; 
v_head_883_ = lean_ctor_get(v_x_881_, 0);
v_tail_884_ = lean_ctor_get(v_x_881_, 1);
v_fst_885_ = lean_ctor_get(v_head_883_, 0);
v___x_886_ = lean_nat_dec_eq(v_fst_885_, v_n_880_);
if (v___x_886_ == 0)
{
v_x_881_ = v_tail_884_;
goto _start;
}
else
{
lean_object* v___x_888_; 
lean_inc(v_head_883_);
v___x_888_ = lean_alloc_ctor(1, 1, 0);
lean_ctor_set(v___x_888_, 0, v_head_883_);
return v___x_888_;
}
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_find_x3f___at___00DbSchema_colsOfList_spec__0___boxed(lean_object* v_n_889_, lean_object* v_x_890_){
_start:
{
lean_object* v_res_891_; 
v_res_891_ = lp_DbSchemaFormal_List_find_x3f___at___00DbSchema_colsOfList_spec__0(v_n_889_, v_x_890_);
lean_dec(v_x_890_);
lean_dec(v_n_889_);
return v_res_891_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_colsOfList(lean_object* v_cols_892_, lean_object* v_n_893_){
_start:
{
lean_object* v___x_894_; 
v___x_894_ = lp_DbSchemaFormal_List_find_x3f___at___00DbSchema_colsOfList_spec__0(v_n_893_, v_cols_892_);
if (lean_obj_tag(v___x_894_) == 0)
{
lean_object* v___x_895_; 
v___x_895_ = lean_box(0);
return v___x_895_;
}
else
{
lean_object* v_val_896_; lean_object* v___x_898_; uint8_t v_isShared_899_; uint8_t v_isSharedCheck_906_; 
v_val_896_ = lean_ctor_get(v___x_894_, 0);
v_isSharedCheck_906_ = !lean_is_exclusive(v___x_894_);
if (v_isSharedCheck_906_ == 0)
{
v___x_898_ = v___x_894_;
v_isShared_899_ = v_isSharedCheck_906_;
goto v_resetjp_897_;
}
else
{
lean_inc(v_val_896_);
lean_dec(v___x_894_);
v___x_898_ = lean_box(0);
v_isShared_899_ = v_isSharedCheck_906_;
goto v_resetjp_897_;
}
v_resetjp_897_:
{
lean_object* v_snd_900_; uint8_t v___x_901_; lean_object* v___x_902_; lean_object* v___x_904_; 
v_snd_900_ = lean_ctor_get(v_val_896_, 1);
lean_inc(v_snd_900_);
lean_dec(v_val_896_);
v___x_901_ = lean_unbox(v_snd_900_);
lean_dec(v_snd_900_);
v___x_902_ = lp_DbSchemaFormal_DbSchema_newCol(v___x_901_, v_n_893_);
if (v_isShared_899_ == 0)
{
lean_ctor_set(v___x_898_, 0, v___x_902_);
v___x_904_ = v___x_898_;
goto v_reusejp_903_;
}
else
{
lean_object* v_reuseFailAlloc_905_; 
v_reuseFailAlloc_905_ = lean_alloc_ctor(1, 1, 0);
lean_ctor_set(v_reuseFailAlloc_905_, 0, v___x_902_);
v___x_904_ = v_reuseFailAlloc_905_;
goto v_reusejp_903_;
}
v_reusejp_903_:
{
return v___x_904_;
}
}
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_colsOfList___boxed(lean_object* v_cols_907_, lean_object* v_n_908_){
_start:
{
lean_object* v_res_909_; 
v_res_909_ = lp_DbSchemaFormal_DbSchema_colsOfList(v_cols_907_, v_n_908_);
lean_dec(v_n_908_);
lean_dec(v_cols_907_);
return v_res_909_;
}
}
LEAN_EXPORT uint8_t lp_DbSchemaFormal_DbSchema_hasCol(lean_object* v_tb_910_, lean_object* v_c_911_){
_start:
{
lean_object* v_cols_912_; lean_object* v___x_913_; 
v_cols_912_ = lean_ctor_get(v_tb_910_, 0);
lean_inc_ref(v_cols_912_);
lean_dec_ref(v_tb_910_);
v___x_913_ = lean_apply_1(v_cols_912_, v_c_911_);
if (lean_obj_tag(v___x_913_) == 0)
{
uint8_t v___x_914_; 
v___x_914_ = 0;
return v___x_914_;
}
else
{
uint8_t v___x_915_; 
lean_dec_ref_known(v___x_913_, 1);
v___x_915_ = 1;
return v___x_915_;
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_hasCol___boxed(lean_object* v_tb_916_, lean_object* v_c_917_){
_start:
{
uint8_t v_res_918_; lean_object* v_r_919_; 
v_res_918_ = lp_DbSchemaFormal_DbSchema_hasCol(v_tb_916_, v_c_917_);
v_r_919_ = lean_box(v_res_918_);
return v_r_919_;
}
}
LEAN_EXPORT uint8_t lp_DbSchemaFormal_List_all___at___00DbSchema_allCols_spec__0(lean_object* v_tb_920_, lean_object* v_x_921_){
_start:
{
if (lean_obj_tag(v_x_921_) == 0)
{
uint8_t v___x_922_; 
lean_dec_ref(v_tb_920_);
v___x_922_ = 1;
return v___x_922_;
}
else
{
lean_object* v_head_923_; lean_object* v_tail_924_; uint8_t v___x_925_; 
v_head_923_ = lean_ctor_get(v_x_921_, 0);
lean_inc(v_head_923_);
v_tail_924_ = lean_ctor_get(v_x_921_, 1);
lean_inc(v_tail_924_);
lean_dec_ref_known(v_x_921_, 2);
lean_inc_ref(v_tb_920_);
v___x_925_ = lp_DbSchemaFormal_DbSchema_hasCol(v_tb_920_, v_head_923_);
if (v___x_925_ == 0)
{
lean_dec(v_tail_924_);
lean_dec_ref(v_tb_920_);
return v___x_925_;
}
else
{
v_x_921_ = v_tail_924_;
goto _start;
}
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_all___at___00DbSchema_allCols_spec__0___boxed(lean_object* v_tb_927_, lean_object* v_x_928_){
_start:
{
uint8_t v_res_929_; lean_object* v_r_930_; 
v_res_929_ = lp_DbSchemaFormal_List_all___at___00DbSchema_allCols_spec__0(v_tb_927_, v_x_928_);
v_r_930_ = lean_box(v_res_929_);
return v_r_930_;
}
}
LEAN_EXPORT uint8_t lp_DbSchemaFormal_DbSchema_allCols(lean_object* v_tb_931_, lean_object* v_ns_932_){
_start:
{
uint8_t v___x_933_; 
v___x_933_ = lp_DbSchemaFormal_List_all___at___00DbSchema_allCols_spec__0(v_tb_931_, v_ns_932_);
return v___x_933_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_allCols___boxed(lean_object* v_tb_934_, lean_object* v_ns_935_){
_start:
{
uint8_t v_res_936_; lean_object* v_r_937_; 
v_res_936_ = lp_DbSchemaFormal_DbSchema_allCols(v_tb_934_, v_ns_935_);
v_r_937_ = lean_box(v_res_936_);
return v_r_937_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_eraseDups___at___00DbSchema_uniqueNames_spec__1(lean_object* v_as_939_){
_start:
{
lean_object* v___f_940_; lean_object* v___x_941_; 
v___f_940_ = ((lean_object*)(lp_DbSchemaFormal_List_eraseDups___at___00DbSchema_uniqueNames_spec__1___closed__0));
v___x_941_ = l_List_eraseDupsBy___redArg(v___f_940_, v_as_939_);
return v___x_941_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_mapTR_loop___at___00DbSchema_uniqueNames_spec__0(lean_object* v_a_942_, lean_object* v_a_943_){
_start:
{
if (lean_obj_tag(v_a_942_) == 0)
{
lean_object* v___x_944_; 
v___x_944_ = l_List_reverse___redArg(v_a_943_);
return v___x_944_;
}
else
{
lean_object* v_head_945_; lean_object* v_tail_946_; lean_object* v___x_948_; uint8_t v_isShared_949_; uint8_t v_isSharedCheck_955_; 
v_head_945_ = lean_ctor_get(v_a_942_, 0);
v_tail_946_ = lean_ctor_get(v_a_942_, 1);
v_isSharedCheck_955_ = !lean_is_exclusive(v_a_942_);
if (v_isSharedCheck_955_ == 0)
{
v___x_948_ = v_a_942_;
v_isShared_949_ = v_isSharedCheck_955_;
goto v_resetjp_947_;
}
else
{
lean_inc(v_tail_946_);
lean_inc(v_head_945_);
lean_dec(v_a_942_);
v___x_948_ = lean_box(0);
v_isShared_949_ = v_isSharedCheck_955_;
goto v_resetjp_947_;
}
v_resetjp_947_:
{
lean_object* v_fst_950_; lean_object* v___x_952_; 
v_fst_950_ = lean_ctor_get(v_head_945_, 0);
lean_inc(v_fst_950_);
lean_dec(v_head_945_);
if (v_isShared_949_ == 0)
{
lean_ctor_set(v___x_948_, 1, v_a_943_);
lean_ctor_set(v___x_948_, 0, v_fst_950_);
v___x_952_ = v___x_948_;
goto v_reusejp_951_;
}
else
{
lean_object* v_reuseFailAlloc_954_; 
v_reuseFailAlloc_954_ = lean_alloc_ctor(1, 2, 0);
lean_ctor_set(v_reuseFailAlloc_954_, 0, v_fst_950_);
lean_ctor_set(v_reuseFailAlloc_954_, 1, v_a_943_);
v___x_952_ = v_reuseFailAlloc_954_;
goto v_reusejp_951_;
}
v_reusejp_951_:
{
v_a_942_ = v_tail_946_;
v_a_943_ = v___x_952_;
goto _start;
}
}
}
}
}
LEAN_EXPORT uint8_t lp_DbSchemaFormal_DbSchema_uniqueNames(lean_object* v_cols_956_){
_start:
{
lean_object* v___x_957_; lean_object* v___x_958_; lean_object* v___x_959_; lean_object* v___x_960_; lean_object* v___x_961_; uint8_t v___x_962_; 
v___x_957_ = lean_box(0);
lean_inc(v_cols_956_);
v___x_958_ = lp_DbSchemaFormal_List_mapTR_loop___at___00DbSchema_uniqueNames_spec__0(v_cols_956_, v___x_957_);
v___x_959_ = lp_DbSchemaFormal_List_eraseDups___at___00DbSchema_uniqueNames_spec__1(v___x_958_);
v___x_960_ = l_List_lengthTR___redArg(v___x_959_);
lean_dec(v___x_959_);
v___x_961_ = l_List_lengthTR___redArg(v_cols_956_);
lean_dec(v_cols_956_);
v___x_962_ = lean_nat_dec_eq(v___x_960_, v___x_961_);
lean_dec(v___x_961_);
lean_dec(v___x_960_);
return v___x_962_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_uniqueNames___boxed(lean_object* v_cols_963_){
_start:
{
uint8_t v_res_964_; lean_object* v_r_965_; 
v_res_964_ = lp_DbSchemaFormal_DbSchema_uniqueNames(v_cols_963_);
v_r_965_ = lean_box(v_res_964_);
return v_r_965_;
}
}
LEAN_EXPORT uint8_t lp_DbSchemaFormal_List_all___at___00DbSchema_uniquesOk_spec__0(lean_object* v_cols_966_, lean_object* v_x_967_){
_start:
{
if (lean_obj_tag(v_x_967_) == 0)
{
uint8_t v___x_968_; 
lean_dec(v_cols_966_);
v___x_968_ = 1;
return v___x_968_;
}
else
{
lean_object* v_head_969_; lean_object* v_tail_970_; lean_object* v___x_971_; lean_object* v___x_972_; uint8_t v___x_973_; 
v_head_969_ = lean_ctor_get(v_x_967_, 0);
v_tail_970_ = lean_ctor_get(v_x_967_, 1);
v___x_971_ = lean_box(0);
lean_inc(v_cols_966_);
v___x_972_ = lp_DbSchemaFormal_List_mapTR_loop___at___00DbSchema_uniqueNames_spec__0(v_cols_966_, v___x_971_);
v___x_973_ = l_List_elem___at___00Lean_Meta_Occurrences_contains_spec__0(v_head_969_, v___x_972_);
lean_dec(v___x_972_);
if (v___x_973_ == 0)
{
lean_dec(v_cols_966_);
return v___x_973_;
}
else
{
v_x_967_ = v_tail_970_;
goto _start;
}
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_all___at___00DbSchema_uniquesOk_spec__0___boxed(lean_object* v_cols_975_, lean_object* v_x_976_){
_start:
{
uint8_t v_res_977_; lean_object* v_r_978_; 
v_res_977_ = lp_DbSchemaFormal_List_all___at___00DbSchema_uniquesOk_spec__0(v_cols_975_, v_x_976_);
lean_dec(v_x_976_);
v_r_978_ = lean_box(v_res_977_);
return v_r_978_;
}
}
LEAN_EXPORT uint8_t lp_DbSchemaFormal_List_all___at___00DbSchema_uniquesOk_spec__1(lean_object* v_cols_979_, lean_object* v_x_980_){
_start:
{
if (lean_obj_tag(v_x_980_) == 0)
{
uint8_t v___x_981_; 
lean_dec(v_cols_979_);
v___x_981_ = 1;
return v___x_981_;
}
else
{
lean_object* v_head_982_; lean_object* v_tail_983_; uint8_t v___x_984_; 
v_head_982_ = lean_ctor_get(v_x_980_, 0);
v_tail_983_ = lean_ctor_get(v_x_980_, 1);
lean_inc(v_cols_979_);
v___x_984_ = lp_DbSchemaFormal_List_all___at___00DbSchema_uniquesOk_spec__0(v_cols_979_, v_head_982_);
if (v___x_984_ == 0)
{
lean_dec(v_cols_979_);
return v___x_984_;
}
else
{
v_x_980_ = v_tail_983_;
goto _start;
}
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_all___at___00DbSchema_uniquesOk_spec__1___boxed(lean_object* v_cols_986_, lean_object* v_x_987_){
_start:
{
uint8_t v_res_988_; lean_object* v_r_989_; 
v_res_988_ = lp_DbSchemaFormal_List_all___at___00DbSchema_uniquesOk_spec__1(v_cols_986_, v_x_987_);
lean_dec(v_x_987_);
v_r_989_ = lean_box(v_res_988_);
return v_r_989_;
}
}
LEAN_EXPORT uint8_t lp_DbSchemaFormal_DbSchema_uniquesOk(lean_object* v_cols_990_, lean_object* v_uniques_991_){
_start:
{
uint8_t v___x_992_; 
v___x_992_ = lp_DbSchemaFormal_List_all___at___00DbSchema_uniquesOk_spec__1(v_cols_990_, v_uniques_991_);
return v___x_992_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_uniquesOk___boxed(lean_object* v_cols_993_, lean_object* v_uniques_994_){
_start:
{
uint8_t v_res_995_; lean_object* v_r_996_; 
v_res_995_ = lp_DbSchemaFormal_DbSchema_uniquesOk(v_cols_993_, v_uniques_994_);
lean_dec(v_uniques_994_);
v_r_996_ = lean_box(v_res_995_);
return v_r_996_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_updateCol___lam__0(lean_object* v_c_997_, lean_object* v_cols_998_, lean_object* v_f_999_, lean_object* v_n_1000_){
_start:
{
uint8_t v___x_1001_; 
v___x_1001_ = lean_nat_dec_eq(v_n_1000_, v_c_997_);
if (v___x_1001_ == 0)
{
lean_object* v___x_1002_; 
lean_dec_ref(v_f_999_);
v___x_1002_ = lean_apply_1(v_cols_998_, v_n_1000_);
return v___x_1002_;
}
else
{
lean_object* v___x_1003_; 
v___x_1003_ = lean_apply_1(v_cols_998_, v_n_1000_);
if (lean_obj_tag(v___x_1003_) == 0)
{
lean_dec_ref(v_f_999_);
return v___x_1003_;
}
else
{
lean_object* v_val_1004_; lean_object* v___x_1006_; uint8_t v_isShared_1007_; uint8_t v_isSharedCheck_1012_; 
v_val_1004_ = lean_ctor_get(v___x_1003_, 0);
v_isSharedCheck_1012_ = !lean_is_exclusive(v___x_1003_);
if (v_isSharedCheck_1012_ == 0)
{
v___x_1006_ = v___x_1003_;
v_isShared_1007_ = v_isSharedCheck_1012_;
goto v_resetjp_1005_;
}
else
{
lean_inc(v_val_1004_);
lean_dec(v___x_1003_);
v___x_1006_ = lean_box(0);
v_isShared_1007_ = v_isSharedCheck_1012_;
goto v_resetjp_1005_;
}
v_resetjp_1005_:
{
lean_object* v___x_1008_; lean_object* v___x_1010_; 
v___x_1008_ = lean_apply_1(v_f_999_, v_val_1004_);
if (v_isShared_1007_ == 0)
{
lean_ctor_set(v___x_1006_, 0, v___x_1008_);
v___x_1010_ = v___x_1006_;
goto v_reusejp_1009_;
}
else
{
lean_object* v_reuseFailAlloc_1011_; 
v_reuseFailAlloc_1011_ = lean_alloc_ctor(1, 1, 0);
lean_ctor_set(v_reuseFailAlloc_1011_, 0, v___x_1008_);
v___x_1010_ = v_reuseFailAlloc_1011_;
goto v_reusejp_1009_;
}
v_reusejp_1009_:
{
return v___x_1010_;
}
}
}
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_updateCol___lam__0___boxed(lean_object* v_c_1013_, lean_object* v_cols_1014_, lean_object* v_f_1015_, lean_object* v_n_1016_){
_start:
{
lean_object* v_res_1017_; 
v_res_1017_ = lp_DbSchemaFormal_DbSchema_updateCol___lam__0(v_c_1013_, v_cols_1014_, v_f_1015_, v_n_1016_);
lean_dec(v_c_1013_);
return v_res_1017_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_updateCol(lean_object* v_tb_1018_, lean_object* v_c_1019_, lean_object* v_f_1020_){
_start:
{
lean_object* v_cols_1021_; lean_object* v_rows_1022_; lean_object* v_uniques_1023_; lean_object* v___x_1025_; uint8_t v_isShared_1026_; uint8_t v_isSharedCheck_1031_; 
v_cols_1021_ = lean_ctor_get(v_tb_1018_, 0);
v_rows_1022_ = lean_ctor_get(v_tb_1018_, 1);
v_uniques_1023_ = lean_ctor_get(v_tb_1018_, 2);
v_isSharedCheck_1031_ = !lean_is_exclusive(v_tb_1018_);
if (v_isSharedCheck_1031_ == 0)
{
v___x_1025_ = v_tb_1018_;
v_isShared_1026_ = v_isSharedCheck_1031_;
goto v_resetjp_1024_;
}
else
{
lean_inc(v_uniques_1023_);
lean_inc(v_rows_1022_);
lean_inc(v_cols_1021_);
lean_dec(v_tb_1018_);
v___x_1025_ = lean_box(0);
v_isShared_1026_ = v_isSharedCheck_1031_;
goto v_resetjp_1024_;
}
v_resetjp_1024_:
{
lean_object* v___f_1027_; lean_object* v___x_1029_; 
v___f_1027_ = lean_alloc_closure((void*)(lp_DbSchemaFormal_DbSchema_updateCol___lam__0___boxed), 4, 3);
lean_closure_set(v___f_1027_, 0, v_c_1019_);
lean_closure_set(v___f_1027_, 1, v_cols_1021_);
lean_closure_set(v___f_1027_, 2, v_f_1020_);
if (v_isShared_1026_ == 0)
{
lean_ctor_set(v___x_1025_, 0, v___f_1027_);
v___x_1029_ = v___x_1025_;
goto v_reusejp_1028_;
}
else
{
lean_object* v_reuseFailAlloc_1030_; 
v_reuseFailAlloc_1030_ = lean_alloc_ctor(0, 3, 0);
lean_ctor_set(v_reuseFailAlloc_1030_, 0, v___f_1027_);
lean_ctor_set(v_reuseFailAlloc_1030_, 1, v_rows_1022_);
lean_ctor_set(v_reuseFailAlloc_1030_, 2, v_uniques_1023_);
v___x_1029_ = v_reuseFailAlloc_1030_;
goto v_reusejp_1028_;
}
v_reusejp_1028_:
{
return v___x_1029_;
}
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_modCol(lean_object* v_db_1032_, lean_object* v_t_1033_, lean_object* v_tb_1034_, lean_object* v_c_1035_, lean_object* v_f_1036_){
_start:
{
lean_object* v___x_1037_; lean_object* v___x_1038_; 
v___x_1037_ = lp_DbSchemaFormal_DbSchema_updateCol(v_tb_1034_, v_c_1035_, v_f_1036_);
v___x_1038_ = lp_DbSchemaFormal_DbSchema_Db_setTable(v_db_1032_, v_t_1033_, v___x_1037_);
return v___x_1038_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_step___lam__0(uint8_t v___x_1039_, lean_object* v_x_1040_){
_start:
{
uint8_t v_ty_1041_; uint8_t v_narrow_1042_; uint8_t v_hasDefault_1043_; lean_object* v___x_1045_; uint8_t v_isShared_1046_; uint8_t v_isSharedCheck_1050_; 
v_ty_1041_ = lean_ctor_get_uint8(v_x_1040_, 0);
v_narrow_1042_ = lean_ctor_get_uint8(v_x_1040_, 2);
v_hasDefault_1043_ = lean_ctor_get_uint8(v_x_1040_, 3);
v_isSharedCheck_1050_ = !lean_is_exclusive(v_x_1040_);
if (v_isSharedCheck_1050_ == 0)
{
v___x_1045_ = v_x_1040_;
v_isShared_1046_ = v_isSharedCheck_1050_;
goto v_resetjp_1044_;
}
else
{
lean_dec(v_x_1040_);
v___x_1045_ = lean_box(0);
v_isShared_1046_ = v_isSharedCheck_1050_;
goto v_resetjp_1044_;
}
v_resetjp_1044_:
{
lean_object* v___x_1048_; 
if (v_isShared_1046_ == 0)
{
v___x_1048_ = v___x_1045_;
goto v_reusejp_1047_;
}
else
{
lean_object* v_reuseFailAlloc_1049_; 
v_reuseFailAlloc_1049_ = lean_alloc_ctor(0, 0, 4);
lean_ctor_set_uint8(v_reuseFailAlloc_1049_, 0, v_ty_1041_);
lean_ctor_set_uint8(v_reuseFailAlloc_1049_, 2, v_narrow_1042_);
lean_ctor_set_uint8(v_reuseFailAlloc_1049_, 3, v_hasDefault_1043_);
v___x_1048_ = v_reuseFailAlloc_1049_;
goto v_reusejp_1047_;
}
v_reusejp_1047_:
{
lean_ctor_set_uint8(v___x_1048_, 1, v___x_1039_);
return v___x_1048_;
}
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_step___lam__0___boxed(lean_object* v___x_1051_, lean_object* v_x_1052_){
_start:
{
uint8_t v___x_2788__boxed_1053_; lean_object* v_res_1054_; 
v___x_2788__boxed_1053_ = lean_unbox(v___x_1051_);
v_res_1054_ = lp_DbSchemaFormal_DbSchema_step___lam__0(v___x_2788__boxed_1053_, v_x_1052_);
return v_res_1054_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_step___lam__1(lean_object* v_x_1055_){
_start:
{
uint8_t v_ty_1056_; uint8_t v_nullable_1057_; uint8_t v_hasDefault_1058_; lean_object* v___x_1060_; uint8_t v_isShared_1061_; uint8_t v_isSharedCheck_1066_; 
v_ty_1056_ = lean_ctor_get_uint8(v_x_1055_, 0);
v_nullable_1057_ = lean_ctor_get_uint8(v_x_1055_, 1);
v_hasDefault_1058_ = lean_ctor_get_uint8(v_x_1055_, 3);
v_isSharedCheck_1066_ = !lean_is_exclusive(v_x_1055_);
if (v_isSharedCheck_1066_ == 0)
{
v___x_1060_ = v_x_1055_;
v_isShared_1061_ = v_isSharedCheck_1066_;
goto v_resetjp_1059_;
}
else
{
lean_dec(v_x_1055_);
v___x_1060_ = lean_box(0);
v_isShared_1061_ = v_isSharedCheck_1066_;
goto v_resetjp_1059_;
}
v_resetjp_1059_:
{
uint8_t v___x_1062_; lean_object* v___x_1064_; 
v___x_1062_ = 0;
if (v_isShared_1061_ == 0)
{
v___x_1064_ = v___x_1060_;
goto v_reusejp_1063_;
}
else
{
lean_object* v_reuseFailAlloc_1065_; 
v_reuseFailAlloc_1065_ = lean_alloc_ctor(0, 0, 4);
lean_ctor_set_uint8(v_reuseFailAlloc_1065_, 0, v_ty_1056_);
lean_ctor_set_uint8(v_reuseFailAlloc_1065_, 1, v_nullable_1057_);
lean_ctor_set_uint8(v_reuseFailAlloc_1065_, 3, v_hasDefault_1058_);
v___x_1064_ = v_reuseFailAlloc_1065_;
goto v_reusejp_1063_;
}
v_reusejp_1063_:
{
lean_ctor_set_uint8(v___x_1064_, 2, v___x_1062_);
return v___x_1064_;
}
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_step___lam__2(lean_object* v_x_1067_){
_start:
{
uint8_t v_ty_1068_; uint8_t v_nullable_1069_; uint8_t v_narrow_1070_; lean_object* v___x_1072_; uint8_t v_isShared_1073_; uint8_t v_isSharedCheck_1078_; 
v_ty_1068_ = lean_ctor_get_uint8(v_x_1067_, 0);
v_nullable_1069_ = lean_ctor_get_uint8(v_x_1067_, 1);
v_narrow_1070_ = lean_ctor_get_uint8(v_x_1067_, 2);
v_isSharedCheck_1078_ = !lean_is_exclusive(v_x_1067_);
if (v_isSharedCheck_1078_ == 0)
{
v___x_1072_ = v_x_1067_;
v_isShared_1073_ = v_isSharedCheck_1078_;
goto v_resetjp_1071_;
}
else
{
lean_dec(v_x_1067_);
v___x_1072_ = lean_box(0);
v_isShared_1073_ = v_isSharedCheck_1078_;
goto v_resetjp_1071_;
}
v_resetjp_1071_:
{
uint8_t v___x_1074_; lean_object* v___x_1076_; 
v___x_1074_ = 0;
if (v_isShared_1073_ == 0)
{
v___x_1076_ = v___x_1072_;
goto v_reusejp_1075_;
}
else
{
lean_object* v_reuseFailAlloc_1077_; 
v_reuseFailAlloc_1077_ = lean_alloc_ctor(0, 0, 4);
lean_ctor_set_uint8(v_reuseFailAlloc_1077_, 0, v_ty_1068_);
lean_ctor_set_uint8(v_reuseFailAlloc_1077_, 1, v_nullable_1069_);
lean_ctor_set_uint8(v_reuseFailAlloc_1077_, 2, v_narrow_1070_);
v___x_1076_ = v_reuseFailAlloc_1077_;
goto v_reusejp_1075_;
}
v_reusejp_1075_:
{
lean_ctor_set_uint8(v___x_1076_, 3, v___x_1074_);
return v___x_1076_;
}
}
}
}
LEAN_EXPORT uint8_t lp_DbSchemaFormal_List_elem___at___00DbSchema_step_spec__0(lean_object* v_a_1079_, lean_object* v_x_1080_){
_start:
{
if (lean_obj_tag(v_x_1080_) == 0)
{
uint8_t v___x_1081_; 
v___x_1081_ = 0;
return v___x_1081_;
}
else
{
lean_object* v_head_1082_; lean_object* v_tail_1083_; lean_object* v_fst_1084_; lean_object* v_snd_1085_; lean_object* v_fst_1086_; lean_object* v_snd_1087_; uint8_t v___x_1088_; 
v_head_1082_ = lean_ctor_get(v_x_1080_, 0);
v_tail_1083_ = lean_ctor_get(v_x_1080_, 1);
v_fst_1084_ = lean_ctor_get(v_a_1079_, 0);
v_snd_1085_ = lean_ctor_get(v_a_1079_, 1);
v_fst_1086_ = lean_ctor_get(v_head_1082_, 0);
v_snd_1087_ = lean_ctor_get(v_head_1082_, 1);
v___x_1088_ = lean_nat_dec_eq(v_fst_1084_, v_fst_1086_);
if (v___x_1088_ == 0)
{
v_x_1080_ = v_tail_1083_;
goto _start;
}
else
{
uint8_t v___x_1090_; 
v___x_1090_ = lean_nat_dec_eq(v_snd_1085_, v_snd_1087_);
if (v___x_1090_ == 0)
{
v_x_1080_ = v_tail_1083_;
goto _start;
}
else
{
return v___x_1090_;
}
}
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_elem___at___00DbSchema_step_spec__0___boxed(lean_object* v_a_1092_, lean_object* v_x_1093_){
_start:
{
uint8_t v_res_1094_; lean_object* v_r_1095_; 
v_res_1094_ = lp_DbSchemaFormal_List_elem___at___00DbSchema_step_spec__0(v_a_1092_, v_x_1093_);
lean_dec(v_x_1093_);
lean_dec_ref(v_a_1092_);
v_r_1095_ = lean_box(v_res_1094_);
return v_r_1095_;
}
}
LEAN_EXPORT uint8_t lp_DbSchemaFormal_List_beq___at___00DbSchema_step_spec__2(lean_object* v_x_1096_, lean_object* v_x_1097_){
_start:
{
if (lean_obj_tag(v_x_1096_) == 0)
{
if (lean_obj_tag(v_x_1097_) == 0)
{
uint8_t v___x_1098_; 
v___x_1098_ = 1;
return v___x_1098_;
}
else
{
uint8_t v___x_1099_; 
v___x_1099_ = 0;
return v___x_1099_;
}
}
else
{
if (lean_obj_tag(v_x_1097_) == 0)
{
uint8_t v___x_1100_; 
v___x_1100_ = 0;
return v___x_1100_;
}
else
{
lean_object* v_head_1101_; lean_object* v_tail_1102_; lean_object* v_head_1103_; lean_object* v_tail_1104_; uint8_t v___x_1105_; 
v_head_1101_ = lean_ctor_get(v_x_1096_, 0);
v_tail_1102_ = lean_ctor_get(v_x_1096_, 1);
v_head_1103_ = lean_ctor_get(v_x_1097_, 0);
v_tail_1104_ = lean_ctor_get(v_x_1097_, 1);
v___x_1105_ = lean_nat_dec_eq(v_head_1101_, v_head_1103_);
if (v___x_1105_ == 0)
{
return v___x_1105_;
}
else
{
v_x_1096_ = v_tail_1102_;
v_x_1097_ = v_tail_1104_;
goto _start;
}
}
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_beq___at___00DbSchema_step_spec__2___boxed(lean_object* v_x_1107_, lean_object* v_x_1108_){
_start:
{
uint8_t v_res_1109_; lean_object* v_r_1110_; 
v_res_1109_ = lp_DbSchemaFormal_List_beq___at___00DbSchema_step_spec__2(v_x_1107_, v_x_1108_);
lean_dec(v_x_1108_);
lean_dec(v_x_1107_);
v_r_1110_ = lean_box(v_res_1109_);
return v_r_1110_;
}
}
LEAN_EXPORT uint8_t lp_DbSchemaFormal_List_any___at___00DbSchema_step_spec__3(lean_object* v_t_1111_, lean_object* v_cols_1112_, lean_object* v_x_1113_){
_start:
{
if (lean_obj_tag(v_x_1113_) == 0)
{
uint8_t v___x_1114_; 
v___x_1114_ = 0;
return v___x_1114_;
}
else
{
lean_object* v_head_1115_; lean_object* v_tail_1116_; lean_object* v_table_1117_; lean_object* v_cols_1118_; uint8_t v___x_1119_; 
v_head_1115_ = lean_ctor_get(v_x_1113_, 0);
v_tail_1116_ = lean_ctor_get(v_x_1113_, 1);
v_table_1117_ = lean_ctor_get(v_head_1115_, 0);
v_cols_1118_ = lean_ctor_get(v_head_1115_, 1);
v___x_1119_ = lean_nat_dec_eq(v_table_1117_, v_t_1111_);
if (v___x_1119_ == 0)
{
v_x_1113_ = v_tail_1116_;
goto _start;
}
else
{
uint8_t v___x_1121_; 
v___x_1121_ = lp_DbSchemaFormal_List_beq___at___00DbSchema_step_spec__2(v_cols_1118_, v_cols_1112_);
if (v___x_1121_ == 0)
{
v_x_1113_ = v_tail_1116_;
goto _start;
}
else
{
return v___x_1121_;
}
}
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_any___at___00DbSchema_step_spec__3___boxed(lean_object* v_t_1123_, lean_object* v_cols_1124_, lean_object* v_x_1125_){
_start:
{
uint8_t v_res_1126_; lean_object* v_r_1127_; 
v_res_1126_ = lp_DbSchemaFormal_List_any___at___00DbSchema_step_spec__3(v_t_1123_, v_cols_1124_, v_x_1125_);
lean_dec(v_x_1125_);
lean_dec(v_cols_1124_);
lean_dec(v_t_1123_);
v_r_1127_ = lean_box(v_res_1126_);
return v_r_1127_;
}
}
LEAN_EXPORT uint8_t lp_DbSchemaFormal_List_any___at___00DbSchema_step_spec__4(lean_object* v_t_1128_, lean_object* v_cols_1129_, lean_object* v_x_1130_){
_start:
{
if (lean_obj_tag(v_x_1130_) == 0)
{
uint8_t v___x_1131_; 
v___x_1131_ = 0;
return v___x_1131_;
}
else
{
lean_object* v_head_1132_; lean_object* v_tail_1133_; lean_object* v_table_1134_; lean_object* v_cols_1135_; uint8_t v_valid_1136_; uint8_t v___x_1137_; 
v_head_1132_ = lean_ctor_get(v_x_1130_, 0);
v_tail_1133_ = lean_ctor_get(v_x_1130_, 1);
v_table_1134_ = lean_ctor_get(v_head_1132_, 0);
v_cols_1135_ = lean_ctor_get(v_head_1132_, 1);
v_valid_1136_ = lean_ctor_get_uint8(v_head_1132_, sizeof(void*)*2);
v___x_1137_ = lean_nat_dec_eq(v_table_1134_, v_t_1128_);
if (v___x_1137_ == 0)
{
v_x_1130_ = v_tail_1133_;
goto _start;
}
else
{
uint8_t v___x_1139_; 
v___x_1139_ = lp_DbSchemaFormal_List_beq___at___00DbSchema_step_spec__2(v_cols_1135_, v_cols_1129_);
if (v___x_1139_ == 0)
{
v_x_1130_ = v_tail_1133_;
goto _start;
}
else
{
if (v_valid_1136_ == 0)
{
return v___x_1139_;
}
else
{
v_x_1130_ = v_tail_1133_;
goto _start;
}
}
}
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_any___at___00DbSchema_step_spec__4___boxed(lean_object* v_t_1142_, lean_object* v_cols_1143_, lean_object* v_x_1144_){
_start:
{
uint8_t v_res_1145_; lean_object* v_r_1146_; 
v_res_1145_ = lp_DbSchemaFormal_List_any___at___00DbSchema_step_spec__4(v_t_1142_, v_cols_1143_, v_x_1144_);
lean_dec(v_x_1144_);
lean_dec(v_cols_1143_);
lean_dec(v_t_1142_);
v_r_1146_ = lean_box(v_res_1145_);
return v_r_1146_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_filterTR_loop___at___00DbSchema_step_spec__5(lean_object* v_t_1147_, uint8_t v___x_1148_, lean_object* v_cols_1149_, lean_object* v_a_1150_, lean_object* v_a_1151_){
_start:
{
if (lean_obj_tag(v_a_1150_) == 0)
{
lean_object* v___x_1152_; 
v___x_1152_ = l_List_reverse___redArg(v_a_1151_);
return v___x_1152_;
}
else
{
lean_object* v_head_1153_; lean_object* v_tail_1154_; lean_object* v___x_1156_; uint8_t v_isShared_1157_; uint8_t v_isSharedCheck_1170_; 
v_head_1153_ = lean_ctor_get(v_a_1150_, 0);
v_tail_1154_ = lean_ctor_get(v_a_1150_, 1);
v_isSharedCheck_1170_ = !lean_is_exclusive(v_a_1150_);
if (v_isSharedCheck_1170_ == 0)
{
v___x_1156_ = v_a_1150_;
v_isShared_1157_ = v_isSharedCheck_1170_;
goto v_resetjp_1155_;
}
else
{
lean_inc(v_tail_1154_);
lean_inc(v_head_1153_);
lean_dec(v_a_1150_);
v___x_1156_ = lean_box(0);
v_isShared_1157_ = v_isSharedCheck_1170_;
goto v_resetjp_1155_;
}
v_resetjp_1155_:
{
uint8_t v___y_1159_; lean_object* v_table_1165_; lean_object* v_cols_1166_; uint8_t v___x_1167_; 
v_table_1165_ = lean_ctor_get(v_head_1153_, 0);
v_cols_1166_ = lean_ctor_get(v_head_1153_, 1);
v___x_1167_ = lean_nat_dec_eq(v_table_1165_, v_t_1147_);
if (v___x_1167_ == 0)
{
v___y_1159_ = v___x_1148_;
goto v___jp_1158_;
}
else
{
uint8_t v___x_1168_; 
v___x_1168_ = lp_DbSchemaFormal_List_beq___at___00DbSchema_step_spec__2(v_cols_1166_, v_cols_1149_);
if (v___x_1168_ == 0)
{
v___y_1159_ = v___x_1148_;
goto v___jp_1158_;
}
else
{
lean_del_object(v___x_1156_);
lean_dec(v_head_1153_);
v_a_1150_ = v_tail_1154_;
goto _start;
}
}
v___jp_1158_:
{
if (v___y_1159_ == 0)
{
lean_del_object(v___x_1156_);
lean_dec(v_head_1153_);
v_a_1150_ = v_tail_1154_;
goto _start;
}
else
{
lean_object* v___x_1162_; 
if (v_isShared_1157_ == 0)
{
lean_ctor_set(v___x_1156_, 1, v_a_1151_);
v___x_1162_ = v___x_1156_;
goto v_reusejp_1161_;
}
else
{
lean_object* v_reuseFailAlloc_1164_; 
v_reuseFailAlloc_1164_ = lean_alloc_ctor(1, 2, 0);
lean_ctor_set(v_reuseFailAlloc_1164_, 0, v_head_1153_);
lean_ctor_set(v_reuseFailAlloc_1164_, 1, v_a_1151_);
v___x_1162_ = v_reuseFailAlloc_1164_;
goto v_reusejp_1161_;
}
v_reusejp_1161_:
{
v_a_1150_ = v_tail_1154_;
v_a_1151_ = v___x_1162_;
goto _start;
}
}
}
}
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_filterTR_loop___at___00DbSchema_step_spec__5___boxed(lean_object* v_t_1171_, lean_object* v___x_1172_, lean_object* v_cols_1173_, lean_object* v_a_1174_, lean_object* v_a_1175_){
_start:
{
uint8_t v___x_2937__boxed_1176_; lean_object* v_res_1177_; 
v___x_2937__boxed_1176_ = lean_unbox(v___x_1172_);
v_res_1177_ = lp_DbSchemaFormal_List_filterTR_loop___at___00DbSchema_step_spec__5(v_t_1171_, v___x_2937__boxed_1176_, v_cols_1173_, v_a_1174_, v_a_1175_);
lean_dec(v_cols_1173_);
lean_dec(v_t_1171_);
return v_res_1177_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_mapTR_loop___at___00DbSchema_step_spec__1___lam__0(lean_object* v_head_1178_, lean_object* v_c_1179_, lean_object* v_e_1180_, lean_object* v___y_1181_){
_start:
{
lean_object* v___x_1182_; 
lean_inc_ref(v_head_1178_);
lean_inc(v_c_1179_);
v___x_1182_ = lean_apply_1(v_head_1178_, v_c_1179_);
if (lean_obj_tag(v___x_1182_) == 0)
{
lean_object* v___x_1183_; lean_object* v___x_1184_; 
lean_inc_ref(v_head_1178_);
v___x_1183_ = lp_DbSchemaFormal_DbSchema_Expr_eval(v_e_1180_, v_head_1178_);
v___x_1184_ = lp_DbSchemaFormal_DbSchema_upd___redArg(v_head_1178_, v_c_1179_, v___x_1183_, v___y_1181_);
lean_dec(v___x_1183_);
lean_dec(v_c_1179_);
return v___x_1184_;
}
else
{
lean_object* v___x_1185_; 
lean_dec_ref_known(v___x_1182_, 1);
lean_dec_ref(v_e_1180_);
lean_dec(v_c_1179_);
v___x_1185_ = lean_apply_1(v_head_1178_, v___y_1181_);
return v___x_1185_;
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_mapTR_loop___at___00DbSchema_step_spec__1(lean_object* v_c_1186_, lean_object* v_e_1187_, lean_object* v_a_1188_, lean_object* v_a_1189_){
_start:
{
if (lean_obj_tag(v_a_1188_) == 0)
{
lean_object* v___x_1190_; 
lean_dec_ref(v_e_1187_);
lean_dec(v_c_1186_);
v___x_1190_ = l_List_reverse___redArg(v_a_1189_);
return v___x_1190_;
}
else
{
lean_object* v_head_1191_; lean_object* v_tail_1192_; lean_object* v___x_1194_; uint8_t v_isShared_1195_; uint8_t v_isSharedCheck_1201_; 
v_head_1191_ = lean_ctor_get(v_a_1188_, 0);
v_tail_1192_ = lean_ctor_get(v_a_1188_, 1);
v_isSharedCheck_1201_ = !lean_is_exclusive(v_a_1188_);
if (v_isSharedCheck_1201_ == 0)
{
v___x_1194_ = v_a_1188_;
v_isShared_1195_ = v_isSharedCheck_1201_;
goto v_resetjp_1193_;
}
else
{
lean_inc(v_tail_1192_);
lean_inc(v_head_1191_);
lean_dec(v_a_1188_);
v___x_1194_ = lean_box(0);
v_isShared_1195_ = v_isSharedCheck_1201_;
goto v_resetjp_1193_;
}
v_resetjp_1193_:
{
lean_object* v___f_1196_; lean_object* v___x_1198_; 
lean_inc_ref(v_e_1187_);
lean_inc(v_c_1186_);
v___f_1196_ = lean_alloc_closure((void*)(lp_DbSchemaFormal_List_mapTR_loop___at___00DbSchema_step_spec__1___lam__0), 4, 3);
lean_closure_set(v___f_1196_, 0, v_head_1191_);
lean_closure_set(v___f_1196_, 1, v_c_1186_);
lean_closure_set(v___f_1196_, 2, v_e_1187_);
if (v_isShared_1195_ == 0)
{
lean_ctor_set(v___x_1194_, 1, v_a_1189_);
lean_ctor_set(v___x_1194_, 0, v___f_1196_);
v___x_1198_ = v___x_1194_;
goto v_reusejp_1197_;
}
else
{
lean_object* v_reuseFailAlloc_1200_; 
v_reuseFailAlloc_1200_ = lean_alloc_ctor(1, 2, 0);
lean_ctor_set(v_reuseFailAlloc_1200_, 0, v___f_1196_);
lean_ctor_set(v_reuseFailAlloc_1200_, 1, v_a_1189_);
v___x_1198_ = v_reuseFailAlloc_1200_;
goto v_reusejp_1197_;
}
v_reusejp_1197_:
{
v_a_1188_ = v_tail_1192_;
v_a_1189_ = v___x_1198_;
goto _start;
}
}
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_step(lean_object* v_x_1207_, lean_object* v_x_1208_){
_start:
{
switch(lean_obj_tag(v_x_1207_))
{
case 0:
{
lean_object* v_db_1209_; lean_object* v_t_1210_; lean_object* v_cols_1211_; lean_object* v_uniques_1212_; lean_object* v___x_1214_; uint8_t v_isShared_1215_; uint8_t v_isSharedCheck_1246_; 
v_db_1209_ = lean_ctor_get(v_x_1208_, 0);
lean_inc_ref(v_db_1209_);
v_t_1210_ = lean_ctor_get(v_x_1207_, 0);
v_cols_1211_ = lean_ctor_get(v_x_1207_, 1);
v_uniques_1212_ = lean_ctor_get(v_x_1207_, 2);
v_isSharedCheck_1246_ = !lean_is_exclusive(v_x_1207_);
if (v_isSharedCheck_1246_ == 0)
{
v___x_1214_ = v_x_1207_;
v_isShared_1215_ = v_isSharedCheck_1246_;
goto v_resetjp_1213_;
}
else
{
lean_inc(v_uniques_1212_);
lean_inc(v_cols_1211_);
lean_inc(v_t_1210_);
lean_dec(v_x_1207_);
v___x_1214_ = lean_box(0);
v_isShared_1215_ = v_isSharedCheck_1246_;
goto v_resetjp_1213_;
}
v_resetjp_1213_:
{
lean_object* v_created_1216_; lean_object* v_added_1217_; lean_object* v___x_1219_; uint8_t v_isShared_1220_; uint8_t v_isSharedCheck_1244_; 
v_created_1216_ = lean_ctor_get(v_x_1208_, 1);
v_added_1217_ = lean_ctor_get(v_x_1208_, 2);
v_isSharedCheck_1244_ = !lean_is_exclusive(v_x_1208_);
if (v_isSharedCheck_1244_ == 0)
{
lean_object* v_unused_1245_; 
v_unused_1245_ = lean_ctor_get(v_x_1208_, 0);
lean_dec(v_unused_1245_);
v___x_1219_ = v_x_1208_;
v_isShared_1220_ = v_isSharedCheck_1244_;
goto v_resetjp_1218_;
}
else
{
lean_inc(v_added_1217_);
lean_inc(v_created_1216_);
lean_dec(v_x_1208_);
v___x_1219_ = lean_box(0);
v_isShared_1220_ = v_isSharedCheck_1244_;
goto v_resetjp_1218_;
}
v_resetjp_1218_:
{
lean_object* v_tables_1221_; lean_object* v___x_1222_; uint8_t v___x_1223_; 
v_tables_1221_ = lean_ctor_get(v_db_1209_, 0);
lean_inc_ref(v_tables_1221_);
lean_inc(v_t_1210_);
v___x_1222_ = lean_apply_1(v_tables_1221_, v_t_1210_);
v___x_1223_ = l_Option_decidableEqNone___redArg(v___x_1222_);
lean_dec(v___x_1222_);
if (v___x_1223_ == 0)
{
lean_object* v___x_1224_; 
lean_del_object(v___x_1219_);
lean_dec(v_added_1217_);
lean_dec(v_created_1216_);
lean_del_object(v___x_1214_);
lean_dec(v_uniques_1212_);
lean_dec(v_cols_1211_);
lean_dec(v_t_1210_);
lean_dec_ref(v_db_1209_);
v___x_1224_ = lean_box(0);
return v___x_1224_;
}
else
{
lean_object* v___x_1225_; lean_object* v___x_1226_; lean_object* v___x_1227_; uint8_t v___x_1228_; 
v___x_1225_ = lean_box(0);
lean_inc(v_cols_1211_);
v___x_1226_ = lp_DbSchemaFormal_List_mapTR_loop___at___00DbSchema_uniqueNames_spec__0(v_cols_1211_, v___x_1225_);
v___x_1227_ = lean_unsigned_to_nat(0u);
v___x_1228_ = l_List_elem___at___00Lean_Meta_Occurrences_contains_spec__0(v___x_1227_, v___x_1226_);
lean_dec(v___x_1226_);
if (v___x_1228_ == 0)
{
lean_object* v___x_1229_; 
lean_del_object(v___x_1219_);
lean_dec(v_added_1217_);
lean_dec(v_created_1216_);
lean_del_object(v___x_1214_);
lean_dec(v_uniques_1212_);
lean_dec(v_cols_1211_);
lean_dec(v_t_1210_);
lean_dec_ref(v_db_1209_);
v___x_1229_ = lean_box(0);
return v___x_1229_;
}
else
{
uint8_t v___x_1230_; 
lean_inc(v_cols_1211_);
v___x_1230_ = lp_DbSchemaFormal_DbSchema_uniqueNames(v_cols_1211_);
if (v___x_1230_ == 0)
{
lean_object* v___x_1231_; 
lean_del_object(v___x_1219_);
lean_dec(v_added_1217_);
lean_dec(v_created_1216_);
lean_del_object(v___x_1214_);
lean_dec(v_uniques_1212_);
lean_dec(v_cols_1211_);
lean_dec(v_t_1210_);
lean_dec_ref(v_db_1209_);
v___x_1231_ = lean_box(0);
return v___x_1231_;
}
else
{
uint8_t v___x_1232_; 
lean_inc(v_cols_1211_);
v___x_1232_ = lp_DbSchemaFormal_List_all___at___00DbSchema_uniquesOk_spec__1(v_cols_1211_, v_uniques_1212_);
if (v___x_1232_ == 0)
{
lean_object* v___x_1233_; 
lean_del_object(v___x_1219_);
lean_dec(v_added_1217_);
lean_dec(v_created_1216_);
lean_del_object(v___x_1214_);
lean_dec(v_uniques_1212_);
lean_dec(v_cols_1211_);
lean_dec(v_t_1210_);
lean_dec_ref(v_db_1209_);
v___x_1233_ = lean_box(0);
return v___x_1233_;
}
else
{
lean_object* v___x_1234_; lean_object* v___x_1236_; 
v___x_1234_ = lean_alloc_closure((void*)(lp_DbSchemaFormal_DbSchema_colsOfList___boxed), 2, 1);
lean_closure_set(v___x_1234_, 0, v_cols_1211_);
if (v_isShared_1215_ == 0)
{
lean_ctor_set(v___x_1214_, 1, v___x_1225_);
lean_ctor_set(v___x_1214_, 0, v___x_1234_);
v___x_1236_ = v___x_1214_;
goto v_reusejp_1235_;
}
else
{
lean_object* v_reuseFailAlloc_1243_; 
v_reuseFailAlloc_1243_ = lean_alloc_ctor(0, 3, 0);
lean_ctor_set(v_reuseFailAlloc_1243_, 0, v___x_1234_);
lean_ctor_set(v_reuseFailAlloc_1243_, 1, v___x_1225_);
lean_ctor_set(v_reuseFailAlloc_1243_, 2, v_uniques_1212_);
v___x_1236_ = v_reuseFailAlloc_1243_;
goto v_reusejp_1235_;
}
v_reusejp_1235_:
{
lean_object* v___x_1237_; lean_object* v___x_1238_; lean_object* v___x_1240_; 
lean_inc(v_t_1210_);
v___x_1237_ = lp_DbSchemaFormal_DbSchema_Db_setTable(v_db_1209_, v_t_1210_, v___x_1236_);
v___x_1238_ = lean_alloc_ctor(1, 2, 0);
lean_ctor_set(v___x_1238_, 0, v_t_1210_);
lean_ctor_set(v___x_1238_, 1, v_created_1216_);
if (v_isShared_1220_ == 0)
{
lean_ctor_set(v___x_1219_, 1, v___x_1238_);
lean_ctor_set(v___x_1219_, 0, v___x_1237_);
v___x_1240_ = v___x_1219_;
goto v_reusejp_1239_;
}
else
{
lean_object* v_reuseFailAlloc_1242_; 
v_reuseFailAlloc_1242_ = lean_alloc_ctor(0, 3, 0);
lean_ctor_set(v_reuseFailAlloc_1242_, 0, v___x_1237_);
lean_ctor_set(v_reuseFailAlloc_1242_, 1, v___x_1238_);
lean_ctor_set(v_reuseFailAlloc_1242_, 2, v_added_1217_);
v___x_1240_ = v_reuseFailAlloc_1242_;
goto v_reusejp_1239_;
}
v_reusejp_1239_:
{
lean_object* v___x_1241_; 
v___x_1241_ = lean_alloc_ctor(1, 1, 0);
lean_ctor_set(v___x_1241_, 0, v___x_1240_);
return v___x_1241_;
}
}
}
}
}
}
}
}
}
case 1:
{
lean_object* v_db_1247_; lean_object* v_t_1248_; lean_object* v_c_1249_; uint8_t v_ty_1250_; lean_object* v_created_1251_; lean_object* v_added_1252_; lean_object* v___x_1254_; uint8_t v_isShared_1255_; uint8_t v_isSharedCheck_1290_; 
v_db_1247_ = lean_ctor_get(v_x_1208_, 0);
lean_inc_ref(v_db_1247_);
v_t_1248_ = lean_ctor_get(v_x_1207_, 0);
lean_inc(v_t_1248_);
v_c_1249_ = lean_ctor_get(v_x_1207_, 1);
lean_inc(v_c_1249_);
v_ty_1250_ = lean_ctor_get_uint8(v_x_1207_, sizeof(void*)*2);
lean_dec_ref_known(v_x_1207_, 2);
v_created_1251_ = lean_ctor_get(v_x_1208_, 1);
v_added_1252_ = lean_ctor_get(v_x_1208_, 2);
v_isSharedCheck_1290_ = !lean_is_exclusive(v_x_1208_);
if (v_isSharedCheck_1290_ == 0)
{
lean_object* v_unused_1291_; 
v_unused_1291_ = lean_ctor_get(v_x_1208_, 0);
lean_dec(v_unused_1291_);
v___x_1254_ = v_x_1208_;
v_isShared_1255_ = v_isSharedCheck_1290_;
goto v_resetjp_1253_;
}
else
{
lean_inc(v_added_1252_);
lean_inc(v_created_1251_);
lean_dec(v_x_1208_);
v___x_1254_ = lean_box(0);
v_isShared_1255_ = v_isSharedCheck_1290_;
goto v_resetjp_1253_;
}
v_resetjp_1253_:
{
lean_object* v_tables_1256_; lean_object* v___x_1257_; 
v_tables_1256_ = lean_ctor_get(v_db_1247_, 0);
lean_inc_ref(v_tables_1256_);
lean_inc(v_t_1248_);
v___x_1257_ = lean_apply_1(v_tables_1256_, v_t_1248_);
if (lean_obj_tag(v___x_1257_) == 0)
{
lean_object* v___x_1258_; 
lean_del_object(v___x_1254_);
lean_dec(v_added_1252_);
lean_dec(v_created_1251_);
lean_dec(v_c_1249_);
lean_dec(v_t_1248_);
lean_dec_ref(v_db_1247_);
v___x_1258_ = lean_box(0);
return v___x_1258_;
}
else
{
lean_object* v_val_1259_; lean_object* v___x_1261_; uint8_t v_isShared_1262_; uint8_t v_isSharedCheck_1289_; 
v_val_1259_ = lean_ctor_get(v___x_1257_, 0);
v_isSharedCheck_1289_ = !lean_is_exclusive(v___x_1257_);
if (v_isSharedCheck_1289_ == 0)
{
v___x_1261_ = v___x_1257_;
v_isShared_1262_ = v_isSharedCheck_1289_;
goto v_resetjp_1260_;
}
else
{
lean_inc(v_val_1259_);
lean_dec(v___x_1257_);
v___x_1261_ = lean_box(0);
v_isShared_1262_ = v_isSharedCheck_1289_;
goto v_resetjp_1260_;
}
v_resetjp_1260_:
{
uint8_t v___x_1263_; 
v___x_1263_ = l_List_elem___at___00Lean_Meta_Occurrences_contains_spec__0(v_t_1248_, v_created_1251_);
if (v___x_1263_ == 0)
{
uint8_t v___x_1264_; 
lean_inc(v_c_1249_);
lean_inc(v_val_1259_);
v___x_1264_ = lp_DbSchemaFormal_DbSchema_hasCol(v_val_1259_, v_c_1249_);
if (v___x_1264_ == 0)
{
lean_object* v_cols_1265_; lean_object* v_rows_1266_; lean_object* v_uniques_1267_; lean_object* v___x_1269_; uint8_t v_isShared_1270_; uint8_t v_isSharedCheck_1286_; 
v_cols_1265_ = lean_ctor_get(v_val_1259_, 0);
v_rows_1266_ = lean_ctor_get(v_val_1259_, 1);
v_uniques_1267_ = lean_ctor_get(v_val_1259_, 2);
v_isSharedCheck_1286_ = !lean_is_exclusive(v_val_1259_);
if (v_isSharedCheck_1286_ == 0)
{
v___x_1269_ = v_val_1259_;
v_isShared_1270_ = v_isSharedCheck_1286_;
goto v_resetjp_1268_;
}
else
{
lean_inc(v_uniques_1267_);
lean_inc(v_rows_1266_);
lean_inc(v_cols_1265_);
lean_dec(v_val_1259_);
v___x_1269_ = lean_box(0);
v_isShared_1270_ = v_isSharedCheck_1286_;
goto v_resetjp_1268_;
}
v_resetjp_1268_:
{
lean_object* v___x_1271_; lean_object* v___x_1273_; 
v___x_1271_ = lp_DbSchemaFormal_DbSchema_addedCol(v_ty_1250_);
if (v_isShared_1262_ == 0)
{
lean_ctor_set(v___x_1261_, 0, v___x_1271_);
v___x_1273_ = v___x_1261_;
goto v_reusejp_1272_;
}
else
{
lean_object* v_reuseFailAlloc_1285_; 
v_reuseFailAlloc_1285_ = lean_alloc_ctor(1, 1, 0);
lean_ctor_set(v_reuseFailAlloc_1285_, 0, v___x_1271_);
v___x_1273_ = v_reuseFailAlloc_1285_;
goto v_reusejp_1272_;
}
v_reusejp_1272_:
{
lean_object* v___x_1274_; lean_object* v___x_1276_; 
lean_inc(v_c_1249_);
v___x_1274_ = lean_alloc_closure((void*)(lp_DbSchemaFormal_DbSchema_upd___boxed), 5, 4);
lean_closure_set(v___x_1274_, 0, lean_box(0));
lean_closure_set(v___x_1274_, 1, v_cols_1265_);
lean_closure_set(v___x_1274_, 2, v_c_1249_);
lean_closure_set(v___x_1274_, 3, v___x_1273_);
if (v_isShared_1270_ == 0)
{
lean_ctor_set(v___x_1269_, 0, v___x_1274_);
v___x_1276_ = v___x_1269_;
goto v_reusejp_1275_;
}
else
{
lean_object* v_reuseFailAlloc_1284_; 
v_reuseFailAlloc_1284_ = lean_alloc_ctor(0, 3, 0);
lean_ctor_set(v_reuseFailAlloc_1284_, 0, v___x_1274_);
lean_ctor_set(v_reuseFailAlloc_1284_, 1, v_rows_1266_);
lean_ctor_set(v_reuseFailAlloc_1284_, 2, v_uniques_1267_);
v___x_1276_ = v_reuseFailAlloc_1284_;
goto v_reusejp_1275_;
}
v_reusejp_1275_:
{
lean_object* v___x_1277_; lean_object* v___x_1278_; lean_object* v___x_1279_; lean_object* v___x_1281_; 
lean_inc(v_t_1248_);
v___x_1277_ = lp_DbSchemaFormal_DbSchema_Db_setTable(v_db_1247_, v_t_1248_, v___x_1276_);
v___x_1278_ = lean_alloc_ctor(0, 2, 0);
lean_ctor_set(v___x_1278_, 0, v_t_1248_);
lean_ctor_set(v___x_1278_, 1, v_c_1249_);
v___x_1279_ = lean_alloc_ctor(1, 2, 0);
lean_ctor_set(v___x_1279_, 0, v___x_1278_);
lean_ctor_set(v___x_1279_, 1, v_added_1252_);
if (v_isShared_1255_ == 0)
{
lean_ctor_set(v___x_1254_, 2, v___x_1279_);
lean_ctor_set(v___x_1254_, 0, v___x_1277_);
v___x_1281_ = v___x_1254_;
goto v_reusejp_1280_;
}
else
{
lean_object* v_reuseFailAlloc_1283_; 
v_reuseFailAlloc_1283_ = lean_alloc_ctor(0, 3, 0);
lean_ctor_set(v_reuseFailAlloc_1283_, 0, v___x_1277_);
lean_ctor_set(v_reuseFailAlloc_1283_, 1, v_created_1251_);
lean_ctor_set(v_reuseFailAlloc_1283_, 2, v___x_1279_);
v___x_1281_ = v_reuseFailAlloc_1283_;
goto v_reusejp_1280_;
}
v_reusejp_1280_:
{
lean_object* v___x_1282_; 
v___x_1282_ = lean_alloc_ctor(1, 1, 0);
lean_ctor_set(v___x_1282_, 0, v___x_1281_);
return v___x_1282_;
}
}
}
}
}
else
{
lean_object* v___x_1287_; 
lean_del_object(v___x_1261_);
lean_dec(v_val_1259_);
lean_del_object(v___x_1254_);
lean_dec(v_added_1252_);
lean_dec(v_created_1251_);
lean_dec(v_c_1249_);
lean_dec(v_t_1248_);
lean_dec_ref(v_db_1247_);
v___x_1287_ = lean_box(0);
return v___x_1287_;
}
}
else
{
lean_object* v___x_1288_; 
lean_del_object(v___x_1261_);
lean_dec(v_val_1259_);
lean_del_object(v___x_1254_);
lean_dec(v_added_1252_);
lean_dec(v_created_1251_);
lean_dec(v_c_1249_);
lean_dec(v_t_1248_);
lean_dec_ref(v_db_1247_);
v___x_1288_ = lean_box(0);
return v___x_1288_;
}
}
}
}
}
case 2:
{
lean_object* v_db_1292_; lean_object* v_t_1293_; lean_object* v_c_1294_; lean_object* v_e_1295_; lean_object* v_created_1296_; lean_object* v_added_1297_; lean_object* v___x_1299_; uint8_t v_isShared_1300_; uint8_t v_isSharedCheck_1338_; 
v_db_1292_ = lean_ctor_get(v_x_1208_, 0);
lean_inc_ref(v_db_1292_);
v_t_1293_ = lean_ctor_get(v_x_1207_, 0);
lean_inc(v_t_1293_);
v_c_1294_ = lean_ctor_get(v_x_1207_, 1);
lean_inc(v_c_1294_);
v_e_1295_ = lean_ctor_get(v_x_1207_, 2);
lean_inc_ref(v_e_1295_);
lean_dec_ref_known(v_x_1207_, 3);
v_created_1296_ = lean_ctor_get(v_x_1208_, 1);
v_added_1297_ = lean_ctor_get(v_x_1208_, 2);
v_isSharedCheck_1338_ = !lean_is_exclusive(v_x_1208_);
if (v_isSharedCheck_1338_ == 0)
{
lean_object* v_unused_1339_; 
v_unused_1339_ = lean_ctor_get(v_x_1208_, 0);
lean_dec(v_unused_1339_);
v___x_1299_ = v_x_1208_;
v_isShared_1300_ = v_isSharedCheck_1338_;
goto v_resetjp_1298_;
}
else
{
lean_inc(v_added_1297_);
lean_inc(v_created_1296_);
lean_dec(v_x_1208_);
v___x_1299_ = lean_box(0);
v_isShared_1300_ = v_isSharedCheck_1338_;
goto v_resetjp_1298_;
}
v_resetjp_1298_:
{
lean_object* v_tables_1301_; lean_object* v___x_1302_; 
v_tables_1301_ = lean_ctor_get(v_db_1292_, 0);
lean_inc_ref(v_tables_1301_);
lean_inc(v_t_1293_);
v___x_1302_ = lean_apply_1(v_tables_1301_, v_t_1293_);
if (lean_obj_tag(v___x_1302_) == 0)
{
lean_object* v___x_1303_; 
lean_del_object(v___x_1299_);
lean_dec(v_added_1297_);
lean_dec(v_created_1296_);
lean_dec_ref(v_e_1295_);
lean_dec(v_c_1294_);
lean_dec(v_t_1293_);
lean_dec_ref(v_db_1292_);
v___x_1303_ = lean_box(0);
return v___x_1303_;
}
else
{
lean_object* v_val_1304_; lean_object* v___x_1306_; uint8_t v_isShared_1307_; uint8_t v_isSharedCheck_1337_; 
v_val_1304_ = lean_ctor_get(v___x_1302_, 0);
v_isSharedCheck_1337_ = !lean_is_exclusive(v___x_1302_);
if (v_isSharedCheck_1337_ == 0)
{
v___x_1306_ = v___x_1302_;
v_isShared_1307_ = v_isSharedCheck_1337_;
goto v_resetjp_1305_;
}
else
{
lean_inc(v_val_1304_);
lean_dec(v___x_1302_);
v___x_1306_ = lean_box(0);
v_isShared_1307_ = v_isSharedCheck_1337_;
goto v_resetjp_1305_;
}
v_resetjp_1305_:
{
lean_object* v___x_1308_; uint8_t v___x_1309_; 
lean_inc(v_c_1294_);
lean_inc(v_t_1293_);
v___x_1308_ = lean_alloc_ctor(0, 2, 0);
lean_ctor_set(v___x_1308_, 0, v_t_1293_);
lean_ctor_set(v___x_1308_, 1, v_c_1294_);
v___x_1309_ = lp_DbSchemaFormal_List_elem___at___00DbSchema_step_spec__0(v___x_1308_, v_added_1297_);
lean_dec_ref_known(v___x_1308_, 2);
if (v___x_1309_ == 0)
{
lean_object* v___x_1310_; 
lean_del_object(v___x_1306_);
lean_dec(v_val_1304_);
lean_del_object(v___x_1299_);
lean_dec(v_added_1297_);
lean_dec(v_created_1296_);
lean_dec_ref(v_e_1295_);
lean_dec(v_c_1294_);
lean_dec(v_t_1293_);
lean_dec_ref(v_db_1292_);
v___x_1310_ = lean_box(0);
return v___x_1310_;
}
else
{
uint8_t v___x_1311_; 
lean_inc(v_c_1294_);
lean_inc(v_val_1304_);
v___x_1311_ = lp_DbSchemaFormal_DbSchema_hasCol(v_val_1304_, v_c_1294_);
if (v___x_1311_ == 0)
{
lean_object* v___x_1312_; 
lean_del_object(v___x_1306_);
lean_dec(v_val_1304_);
lean_del_object(v___x_1299_);
lean_dec(v_added_1297_);
lean_dec(v_created_1296_);
lean_dec_ref(v_e_1295_);
lean_dec(v_c_1294_);
lean_dec(v_t_1293_);
lean_dec_ref(v_db_1292_);
v___x_1312_ = lean_box(0);
return v___x_1312_;
}
else
{
lean_object* v___x_1313_; uint8_t v___x_1314_; 
v___x_1313_ = lp_DbSchemaFormal_DbSchema_Expr_refs(v_e_1295_);
lean_inc(v___x_1313_);
lean_inc(v_val_1304_);
v___x_1314_ = lp_DbSchemaFormal_List_all___at___00DbSchema_allCols_spec__0(v_val_1304_, v___x_1313_);
if (v___x_1314_ == 0)
{
lean_object* v___x_1315_; 
lean_dec(v___x_1313_);
lean_del_object(v___x_1306_);
lean_dec(v_val_1304_);
lean_del_object(v___x_1299_);
lean_dec(v_added_1297_);
lean_dec(v_created_1296_);
lean_dec_ref(v_e_1295_);
lean_dec(v_c_1294_);
lean_dec(v_t_1293_);
lean_dec_ref(v_db_1292_);
v___x_1315_ = lean_box(0);
return v___x_1315_;
}
else
{
uint8_t v___x_1316_; 
v___x_1316_ = l_List_elem___at___00Lean_Meta_Occurrences_contains_spec__0(v_c_1294_, v___x_1313_);
lean_dec(v___x_1313_);
if (v___x_1316_ == 0)
{
lean_object* v_cols_1317_; lean_object* v_rows_1318_; lean_object* v_uniques_1319_; lean_object* v___x_1321_; uint8_t v_isShared_1322_; uint8_t v_isSharedCheck_1335_; 
v_cols_1317_ = lean_ctor_get(v_val_1304_, 0);
v_rows_1318_ = lean_ctor_get(v_val_1304_, 1);
v_uniques_1319_ = lean_ctor_get(v_val_1304_, 2);
v_isSharedCheck_1335_ = !lean_is_exclusive(v_val_1304_);
if (v_isSharedCheck_1335_ == 0)
{
v___x_1321_ = v_val_1304_;
v_isShared_1322_ = v_isSharedCheck_1335_;
goto v_resetjp_1320_;
}
else
{
lean_inc(v_uniques_1319_);
lean_inc(v_rows_1318_);
lean_inc(v_cols_1317_);
lean_dec(v_val_1304_);
v___x_1321_ = lean_box(0);
v_isShared_1322_ = v_isSharedCheck_1335_;
goto v_resetjp_1320_;
}
v_resetjp_1320_:
{
lean_object* v___x_1323_; lean_object* v___x_1324_; lean_object* v___x_1326_; 
v___x_1323_ = lean_box(0);
v___x_1324_ = lp_DbSchemaFormal_List_mapTR_loop___at___00DbSchema_step_spec__1(v_c_1294_, v_e_1295_, v_rows_1318_, v___x_1323_);
if (v_isShared_1322_ == 0)
{
lean_ctor_set(v___x_1321_, 1, v___x_1324_);
v___x_1326_ = v___x_1321_;
goto v_reusejp_1325_;
}
else
{
lean_object* v_reuseFailAlloc_1334_; 
v_reuseFailAlloc_1334_ = lean_alloc_ctor(0, 3, 0);
lean_ctor_set(v_reuseFailAlloc_1334_, 0, v_cols_1317_);
lean_ctor_set(v_reuseFailAlloc_1334_, 1, v___x_1324_);
lean_ctor_set(v_reuseFailAlloc_1334_, 2, v_uniques_1319_);
v___x_1326_ = v_reuseFailAlloc_1334_;
goto v_reusejp_1325_;
}
v_reusejp_1325_:
{
lean_object* v___x_1327_; lean_object* v___x_1329_; 
v___x_1327_ = lp_DbSchemaFormal_DbSchema_Db_setTable(v_db_1292_, v_t_1293_, v___x_1326_);
if (v_isShared_1300_ == 0)
{
lean_ctor_set(v___x_1299_, 0, v___x_1327_);
v___x_1329_ = v___x_1299_;
goto v_reusejp_1328_;
}
else
{
lean_object* v_reuseFailAlloc_1333_; 
v_reuseFailAlloc_1333_ = lean_alloc_ctor(0, 3, 0);
lean_ctor_set(v_reuseFailAlloc_1333_, 0, v___x_1327_);
lean_ctor_set(v_reuseFailAlloc_1333_, 1, v_created_1296_);
lean_ctor_set(v_reuseFailAlloc_1333_, 2, v_added_1297_);
v___x_1329_ = v_reuseFailAlloc_1333_;
goto v_reusejp_1328_;
}
v_reusejp_1328_:
{
lean_object* v___x_1331_; 
if (v_isShared_1307_ == 0)
{
lean_ctor_set(v___x_1306_, 0, v___x_1329_);
v___x_1331_ = v___x_1306_;
goto v_reusejp_1330_;
}
else
{
lean_object* v_reuseFailAlloc_1332_; 
v_reuseFailAlloc_1332_ = lean_alloc_ctor(1, 1, 0);
lean_ctor_set(v_reuseFailAlloc_1332_, 0, v___x_1329_);
v___x_1331_ = v_reuseFailAlloc_1332_;
goto v_reusejp_1330_;
}
v_reusejp_1330_:
{
return v___x_1331_;
}
}
}
}
}
else
{
lean_object* v___x_1336_; 
lean_del_object(v___x_1306_);
lean_dec(v_val_1304_);
lean_del_object(v___x_1299_);
lean_dec(v_added_1297_);
lean_dec(v_created_1296_);
lean_dec_ref(v_e_1295_);
lean_dec(v_c_1294_);
lean_dec(v_t_1293_);
lean_dec_ref(v_db_1292_);
v___x_1336_ = lean_box(0);
return v___x_1336_;
}
}
}
}
}
}
}
}
case 3:
{
lean_object* v_db_1340_; lean_object* v_t_1341_; lean_object* v_cols_1342_; lean_object* v___x_1344_; uint8_t v_isShared_1345_; uint8_t v_isSharedCheck_1383_; 
v_db_1340_ = lean_ctor_get(v_x_1208_, 0);
lean_inc_ref(v_db_1340_);
v_t_1341_ = lean_ctor_get(v_x_1207_, 0);
v_cols_1342_ = lean_ctor_get(v_x_1207_, 1);
v_isSharedCheck_1383_ = !lean_is_exclusive(v_x_1207_);
if (v_isSharedCheck_1383_ == 0)
{
v___x_1344_ = v_x_1207_;
v_isShared_1345_ = v_isSharedCheck_1383_;
goto v_resetjp_1343_;
}
else
{
lean_inc(v_cols_1342_);
lean_inc(v_t_1341_);
lean_dec(v_x_1207_);
v___x_1344_ = lean_box(0);
v_isShared_1345_ = v_isSharedCheck_1383_;
goto v_resetjp_1343_;
}
v_resetjp_1343_:
{
lean_object* v_created_1346_; lean_object* v_added_1347_; lean_object* v___x_1349_; uint8_t v_isShared_1350_; uint8_t v_isSharedCheck_1381_; 
v_created_1346_ = lean_ctor_get(v_x_1208_, 1);
v_added_1347_ = lean_ctor_get(v_x_1208_, 2);
v_isSharedCheck_1381_ = !lean_is_exclusive(v_x_1208_);
if (v_isSharedCheck_1381_ == 0)
{
lean_object* v_unused_1382_; 
v_unused_1382_ = lean_ctor_get(v_x_1208_, 0);
lean_dec(v_unused_1382_);
v___x_1349_ = v_x_1208_;
v_isShared_1350_ = v_isSharedCheck_1381_;
goto v_resetjp_1348_;
}
else
{
lean_inc(v_added_1347_);
lean_inc(v_created_1346_);
lean_dec(v_x_1208_);
v___x_1349_ = lean_box(0);
v_isShared_1350_ = v_isSharedCheck_1381_;
goto v_resetjp_1348_;
}
v_resetjp_1348_:
{
lean_object* v_tables_1351_; lean_object* v_indexes_1352_; lean_object* v___x_1354_; uint8_t v_isShared_1355_; uint8_t v_isSharedCheck_1380_; 
v_tables_1351_ = lean_ctor_get(v_db_1340_, 0);
v_indexes_1352_ = lean_ctor_get(v_db_1340_, 1);
v_isSharedCheck_1380_ = !lean_is_exclusive(v_db_1340_);
if (v_isSharedCheck_1380_ == 0)
{
v___x_1354_ = v_db_1340_;
v_isShared_1355_ = v_isSharedCheck_1380_;
goto v_resetjp_1353_;
}
else
{
lean_inc(v_indexes_1352_);
lean_inc(v_tables_1351_);
lean_dec(v_db_1340_);
v___x_1354_ = lean_box(0);
v_isShared_1355_ = v_isSharedCheck_1380_;
goto v_resetjp_1353_;
}
v_resetjp_1353_:
{
lean_object* v___x_1356_; 
lean_inc_ref(v_tables_1351_);
lean_inc(v_t_1341_);
v___x_1356_ = lean_apply_1(v_tables_1351_, v_t_1341_);
if (lean_obj_tag(v___x_1356_) == 0)
{
lean_object* v___x_1357_; 
lean_del_object(v___x_1354_);
lean_dec(v_indexes_1352_);
lean_dec_ref(v_tables_1351_);
lean_del_object(v___x_1349_);
lean_dec(v_added_1347_);
lean_dec(v_created_1346_);
lean_del_object(v___x_1344_);
lean_dec(v_cols_1342_);
lean_dec(v_t_1341_);
v___x_1357_ = lean_box(0);
return v___x_1357_;
}
else
{
lean_object* v_val_1358_; lean_object* v___x_1360_; uint8_t v_isShared_1361_; uint8_t v_isSharedCheck_1379_; 
v_val_1358_ = lean_ctor_get(v___x_1356_, 0);
v_isSharedCheck_1379_ = !lean_is_exclusive(v___x_1356_);
if (v_isSharedCheck_1379_ == 0)
{
v___x_1360_ = v___x_1356_;
v_isShared_1361_ = v_isSharedCheck_1379_;
goto v_resetjp_1359_;
}
else
{
lean_inc(v_val_1358_);
lean_dec(v___x_1356_);
v___x_1360_ = lean_box(0);
v_isShared_1361_ = v_isSharedCheck_1379_;
goto v_resetjp_1359_;
}
v_resetjp_1359_:
{
uint8_t v___x_1362_; 
lean_inc(v_cols_1342_);
v___x_1362_ = lp_DbSchemaFormal_List_all___at___00DbSchema_allCols_spec__0(v_val_1358_, v_cols_1342_);
if (v___x_1362_ == 0)
{
lean_object* v___x_1363_; 
lean_del_object(v___x_1360_);
lean_del_object(v___x_1354_);
lean_dec(v_indexes_1352_);
lean_dec_ref(v_tables_1351_);
lean_del_object(v___x_1349_);
lean_dec(v_added_1347_);
lean_dec(v_created_1346_);
lean_del_object(v___x_1344_);
lean_dec(v_cols_1342_);
lean_dec(v_t_1341_);
v___x_1363_ = lean_box(0);
return v___x_1363_;
}
else
{
uint8_t v___x_1364_; 
v___x_1364_ = lp_DbSchemaFormal_List_any___at___00DbSchema_step_spec__3(v_t_1341_, v_cols_1342_, v_indexes_1352_);
if (v___x_1364_ == 0)
{
lean_object* v___x_1365_; lean_object* v___x_1367_; 
v___x_1365_ = lean_alloc_ctor(0, 2, 1);
lean_ctor_set(v___x_1365_, 0, v_t_1341_);
lean_ctor_set(v___x_1365_, 1, v_cols_1342_);
lean_ctor_set_uint8(v___x_1365_, sizeof(void*)*2, v___x_1362_);
if (v_isShared_1345_ == 0)
{
lean_ctor_set_tag(v___x_1344_, 1);
lean_ctor_set(v___x_1344_, 1, v_indexes_1352_);
lean_ctor_set(v___x_1344_, 0, v___x_1365_);
v___x_1367_ = v___x_1344_;
goto v_reusejp_1366_;
}
else
{
lean_object* v_reuseFailAlloc_1377_; 
v_reuseFailAlloc_1377_ = lean_alloc_ctor(1, 2, 0);
lean_ctor_set(v_reuseFailAlloc_1377_, 0, v___x_1365_);
lean_ctor_set(v_reuseFailAlloc_1377_, 1, v_indexes_1352_);
v___x_1367_ = v_reuseFailAlloc_1377_;
goto v_reusejp_1366_;
}
v_reusejp_1366_:
{
lean_object* v___x_1369_; 
if (v_isShared_1355_ == 0)
{
lean_ctor_set(v___x_1354_, 1, v___x_1367_);
v___x_1369_ = v___x_1354_;
goto v_reusejp_1368_;
}
else
{
lean_object* v_reuseFailAlloc_1376_; 
v_reuseFailAlloc_1376_ = lean_alloc_ctor(0, 2, 0);
lean_ctor_set(v_reuseFailAlloc_1376_, 0, v_tables_1351_);
lean_ctor_set(v_reuseFailAlloc_1376_, 1, v___x_1367_);
v___x_1369_ = v_reuseFailAlloc_1376_;
goto v_reusejp_1368_;
}
v_reusejp_1368_:
{
lean_object* v___x_1371_; 
if (v_isShared_1350_ == 0)
{
lean_ctor_set(v___x_1349_, 0, v___x_1369_);
v___x_1371_ = v___x_1349_;
goto v_reusejp_1370_;
}
else
{
lean_object* v_reuseFailAlloc_1375_; 
v_reuseFailAlloc_1375_ = lean_alloc_ctor(0, 3, 0);
lean_ctor_set(v_reuseFailAlloc_1375_, 0, v___x_1369_);
lean_ctor_set(v_reuseFailAlloc_1375_, 1, v_created_1346_);
lean_ctor_set(v_reuseFailAlloc_1375_, 2, v_added_1347_);
v___x_1371_ = v_reuseFailAlloc_1375_;
goto v_reusejp_1370_;
}
v_reusejp_1370_:
{
lean_object* v___x_1373_; 
if (v_isShared_1361_ == 0)
{
lean_ctor_set(v___x_1360_, 0, v___x_1371_);
v___x_1373_ = v___x_1360_;
goto v_reusejp_1372_;
}
else
{
lean_object* v_reuseFailAlloc_1374_; 
v_reuseFailAlloc_1374_ = lean_alloc_ctor(1, 1, 0);
lean_ctor_set(v_reuseFailAlloc_1374_, 0, v___x_1371_);
v___x_1373_ = v_reuseFailAlloc_1374_;
goto v_reusejp_1372_;
}
v_reusejp_1372_:
{
return v___x_1373_;
}
}
}
}
}
else
{
lean_object* v___x_1378_; 
lean_del_object(v___x_1360_);
lean_del_object(v___x_1354_);
lean_dec(v_indexes_1352_);
lean_dec_ref(v_tables_1351_);
lean_del_object(v___x_1349_);
lean_dec(v_added_1347_);
lean_dec(v_created_1346_);
lean_del_object(v___x_1344_);
lean_dec(v_cols_1342_);
lean_dec(v_t_1341_);
v___x_1378_ = lean_box(0);
return v___x_1378_;
}
}
}
}
}
}
}
}
case 4:
{
lean_object* v_db_1384_; lean_object* v_t_1385_; lean_object* v_cols_1386_; lean_object* v_created_1387_; lean_object* v_added_1388_; lean_object* v___x_1390_; uint8_t v_isShared_1391_; uint8_t v_isSharedCheck_1409_; 
v_db_1384_ = lean_ctor_get(v_x_1208_, 0);
lean_inc_ref(v_db_1384_);
v_t_1385_ = lean_ctor_get(v_x_1207_, 0);
lean_inc(v_t_1385_);
v_cols_1386_ = lean_ctor_get(v_x_1207_, 1);
lean_inc(v_cols_1386_);
lean_dec_ref_known(v_x_1207_, 2);
v_created_1387_ = lean_ctor_get(v_x_1208_, 1);
v_added_1388_ = lean_ctor_get(v_x_1208_, 2);
v_isSharedCheck_1409_ = !lean_is_exclusive(v_x_1208_);
if (v_isSharedCheck_1409_ == 0)
{
lean_object* v_unused_1410_; 
v_unused_1410_ = lean_ctor_get(v_x_1208_, 0);
lean_dec(v_unused_1410_);
v___x_1390_ = v_x_1208_;
v_isShared_1391_ = v_isSharedCheck_1409_;
goto v_resetjp_1389_;
}
else
{
lean_inc(v_added_1388_);
lean_inc(v_created_1387_);
lean_dec(v_x_1208_);
v___x_1390_ = lean_box(0);
v_isShared_1391_ = v_isSharedCheck_1409_;
goto v_resetjp_1389_;
}
v_resetjp_1389_:
{
lean_object* v_tables_1392_; lean_object* v_indexes_1393_; lean_object* v___x_1395_; uint8_t v_isShared_1396_; uint8_t v_isSharedCheck_1408_; 
v_tables_1392_ = lean_ctor_get(v_db_1384_, 0);
v_indexes_1393_ = lean_ctor_get(v_db_1384_, 1);
v_isSharedCheck_1408_ = !lean_is_exclusive(v_db_1384_);
if (v_isSharedCheck_1408_ == 0)
{
v___x_1395_ = v_db_1384_;
v_isShared_1396_ = v_isSharedCheck_1408_;
goto v_resetjp_1394_;
}
else
{
lean_inc(v_indexes_1393_);
lean_inc(v_tables_1392_);
lean_dec(v_db_1384_);
v___x_1395_ = lean_box(0);
v_isShared_1396_ = v_isSharedCheck_1408_;
goto v_resetjp_1394_;
}
v_resetjp_1394_:
{
uint8_t v___x_1397_; 
v___x_1397_ = lp_DbSchemaFormal_List_any___at___00DbSchema_step_spec__4(v_t_1385_, v_cols_1386_, v_indexes_1393_);
if (v___x_1397_ == 0)
{
lean_object* v___x_1398_; 
lean_del_object(v___x_1395_);
lean_dec(v_indexes_1393_);
lean_dec_ref(v_tables_1392_);
lean_del_object(v___x_1390_);
lean_dec(v_added_1388_);
lean_dec(v_created_1387_);
lean_dec(v_cols_1386_);
lean_dec(v_t_1385_);
v___x_1398_ = lean_box(0);
return v___x_1398_;
}
else
{
lean_object* v___x_1399_; lean_object* v___x_1400_; lean_object* v___x_1402_; 
v___x_1399_ = lean_box(0);
v___x_1400_ = lp_DbSchemaFormal_List_filterTR_loop___at___00DbSchema_step_spec__5(v_t_1385_, v___x_1397_, v_cols_1386_, v_indexes_1393_, v___x_1399_);
lean_dec(v_cols_1386_);
lean_dec(v_t_1385_);
if (v_isShared_1396_ == 0)
{
lean_ctor_set(v___x_1395_, 1, v___x_1400_);
v___x_1402_ = v___x_1395_;
goto v_reusejp_1401_;
}
else
{
lean_object* v_reuseFailAlloc_1407_; 
v_reuseFailAlloc_1407_ = lean_alloc_ctor(0, 2, 0);
lean_ctor_set(v_reuseFailAlloc_1407_, 0, v_tables_1392_);
lean_ctor_set(v_reuseFailAlloc_1407_, 1, v___x_1400_);
v___x_1402_ = v_reuseFailAlloc_1407_;
goto v_reusejp_1401_;
}
v_reusejp_1401_:
{
lean_object* v___x_1404_; 
if (v_isShared_1391_ == 0)
{
lean_ctor_set(v___x_1390_, 0, v___x_1402_);
v___x_1404_ = v___x_1390_;
goto v_reusejp_1403_;
}
else
{
lean_object* v_reuseFailAlloc_1406_; 
v_reuseFailAlloc_1406_ = lean_alloc_ctor(0, 3, 0);
lean_ctor_set(v_reuseFailAlloc_1406_, 0, v___x_1402_);
lean_ctor_set(v_reuseFailAlloc_1406_, 1, v_created_1387_);
lean_ctor_set(v_reuseFailAlloc_1406_, 2, v_added_1388_);
v___x_1404_ = v_reuseFailAlloc_1406_;
goto v_reusejp_1403_;
}
v_reusejp_1403_:
{
lean_object* v___x_1405_; 
v___x_1405_ = lean_alloc_ctor(1, 1, 0);
lean_ctor_set(v___x_1405_, 0, v___x_1404_);
return v___x_1405_;
}
}
}
}
}
}
case 5:
{
lean_object* v_db_1411_; lean_object* v_t_1412_; lean_object* v_c_1413_; lean_object* v_created_1414_; lean_object* v_added_1415_; lean_object* v___x_1417_; uint8_t v_isShared_1418_; uint8_t v_isSharedCheck_1444_; 
v_db_1411_ = lean_ctor_get(v_x_1208_, 0);
lean_inc_ref(v_db_1411_);
v_t_1412_ = lean_ctor_get(v_x_1207_, 0);
lean_inc(v_t_1412_);
v_c_1413_ = lean_ctor_get(v_x_1207_, 1);
lean_inc(v_c_1413_);
lean_dec_ref_known(v_x_1207_, 2);
v_created_1414_ = lean_ctor_get(v_x_1208_, 1);
v_added_1415_ = lean_ctor_get(v_x_1208_, 2);
v_isSharedCheck_1444_ = !lean_is_exclusive(v_x_1208_);
if (v_isSharedCheck_1444_ == 0)
{
lean_object* v_unused_1445_; 
v_unused_1445_ = lean_ctor_get(v_x_1208_, 0);
lean_dec(v_unused_1445_);
v___x_1417_ = v_x_1208_;
v_isShared_1418_ = v_isSharedCheck_1444_;
goto v_resetjp_1416_;
}
else
{
lean_inc(v_added_1415_);
lean_inc(v_created_1414_);
lean_dec(v_x_1208_);
v___x_1417_ = lean_box(0);
v_isShared_1418_ = v_isSharedCheck_1444_;
goto v_resetjp_1416_;
}
v_resetjp_1416_:
{
lean_object* v_tables_1419_; lean_object* v___x_1420_; 
v_tables_1419_ = lean_ctor_get(v_db_1411_, 0);
lean_inc_ref(v_tables_1419_);
lean_inc(v_t_1412_);
v___x_1420_ = lean_apply_1(v_tables_1419_, v_t_1412_);
if (lean_obj_tag(v___x_1420_) == 0)
{
lean_object* v___x_1421_; 
lean_del_object(v___x_1417_);
lean_dec(v_added_1415_);
lean_dec(v_created_1414_);
lean_dec(v_c_1413_);
lean_dec(v_t_1412_);
lean_dec_ref(v_db_1411_);
v___x_1421_ = lean_box(0);
return v___x_1421_;
}
else
{
lean_object* v_val_1422_; lean_object* v_cols_1423_; lean_object* v___x_1424_; 
v_val_1422_ = lean_ctor_get(v___x_1420_, 0);
lean_inc(v_val_1422_);
lean_dec_ref_known(v___x_1420_, 1);
v_cols_1423_ = lean_ctor_get(v_val_1422_, 0);
lean_inc_ref(v_cols_1423_);
lean_inc(v_c_1413_);
v___x_1424_ = lean_apply_1(v_cols_1423_, v_c_1413_);
if (lean_obj_tag(v___x_1424_) == 0)
{
lean_object* v___x_1425_; 
lean_dec(v_val_1422_);
lean_del_object(v___x_1417_);
lean_dec(v_added_1415_);
lean_dec(v_created_1414_);
lean_dec(v_c_1413_);
lean_dec(v_t_1412_);
lean_dec_ref(v_db_1411_);
v___x_1425_ = lean_box(0);
return v___x_1425_;
}
else
{
lean_object* v_val_1426_; lean_object* v___x_1428_; uint8_t v_isShared_1429_; uint8_t v_isSharedCheck_1443_; 
v_val_1426_ = lean_ctor_get(v___x_1424_, 0);
v_isSharedCheck_1443_ = !lean_is_exclusive(v___x_1424_);
if (v_isSharedCheck_1443_ == 0)
{
v___x_1428_ = v___x_1424_;
v_isShared_1429_ = v_isSharedCheck_1443_;
goto v_resetjp_1427_;
}
else
{
lean_inc(v_val_1426_);
lean_dec(v___x_1424_);
v___x_1428_ = lean_box(0);
v_isShared_1429_ = v_isSharedCheck_1443_;
goto v_resetjp_1427_;
}
v_resetjp_1427_:
{
lean_object* v___x_1430_; uint8_t v___x_1431_; 
v___x_1430_ = lean_unsigned_to_nat(0u);
v___x_1431_ = lean_nat_dec_eq(v_c_1413_, v___x_1430_);
if (v___x_1431_ == 0)
{
uint8_t v_nullable_1432_; 
v_nullable_1432_ = lean_ctor_get_uint8(v_val_1426_, 1);
lean_dec(v_val_1426_);
if (v_nullable_1432_ == 0)
{
lean_object* v___f_1433_; lean_object* v___x_1434_; lean_object* v___x_1436_; 
v___f_1433_ = ((lean_object*)(lp_DbSchemaFormal_DbSchema_step___closed__0));
v___x_1434_ = lp_DbSchemaFormal_DbSchema_modCol(v_db_1411_, v_t_1412_, v_val_1422_, v_c_1413_, v___f_1433_);
if (v_isShared_1418_ == 0)
{
lean_ctor_set(v___x_1417_, 0, v___x_1434_);
v___x_1436_ = v___x_1417_;
goto v_reusejp_1435_;
}
else
{
lean_object* v_reuseFailAlloc_1440_; 
v_reuseFailAlloc_1440_ = lean_alloc_ctor(0, 3, 0);
lean_ctor_set(v_reuseFailAlloc_1440_, 0, v___x_1434_);
lean_ctor_set(v_reuseFailAlloc_1440_, 1, v_created_1414_);
lean_ctor_set(v_reuseFailAlloc_1440_, 2, v_added_1415_);
v___x_1436_ = v_reuseFailAlloc_1440_;
goto v_reusejp_1435_;
}
v_reusejp_1435_:
{
lean_object* v___x_1438_; 
if (v_isShared_1429_ == 0)
{
lean_ctor_set(v___x_1428_, 0, v___x_1436_);
v___x_1438_ = v___x_1428_;
goto v_reusejp_1437_;
}
else
{
lean_object* v_reuseFailAlloc_1439_; 
v_reuseFailAlloc_1439_ = lean_alloc_ctor(1, 1, 0);
lean_ctor_set(v_reuseFailAlloc_1439_, 0, v___x_1436_);
v___x_1438_ = v_reuseFailAlloc_1439_;
goto v_reusejp_1437_;
}
v_reusejp_1437_:
{
return v___x_1438_;
}
}
}
else
{
lean_object* v___x_1441_; 
lean_del_object(v___x_1428_);
lean_dec(v_val_1422_);
lean_del_object(v___x_1417_);
lean_dec(v_added_1415_);
lean_dec(v_created_1414_);
lean_dec(v_c_1413_);
lean_dec(v_t_1412_);
lean_dec_ref(v_db_1411_);
v___x_1441_ = lean_box(0);
return v___x_1441_;
}
}
else
{
lean_object* v___x_1442_; 
lean_del_object(v___x_1428_);
lean_dec(v_val_1426_);
lean_dec(v_val_1422_);
lean_del_object(v___x_1417_);
lean_dec(v_added_1415_);
lean_dec(v_created_1414_);
lean_dec(v_c_1413_);
lean_dec(v_t_1412_);
lean_dec_ref(v_db_1411_);
v___x_1442_ = lean_box(0);
return v___x_1442_;
}
}
}
}
}
}
case 6:
{
lean_object* v_db_1446_; lean_object* v_t_1447_; lean_object* v_c_1448_; lean_object* v_created_1449_; lean_object* v_added_1450_; lean_object* v___x_1452_; uint8_t v_isShared_1453_; uint8_t v_isSharedCheck_1482_; 
v_db_1446_ = lean_ctor_get(v_x_1208_, 0);
lean_inc_ref(v_db_1446_);
v_t_1447_ = lean_ctor_get(v_x_1207_, 0);
lean_inc(v_t_1447_);
v_c_1448_ = lean_ctor_get(v_x_1207_, 1);
lean_inc(v_c_1448_);
lean_dec_ref_known(v_x_1207_, 2);
v_created_1449_ = lean_ctor_get(v_x_1208_, 1);
v_added_1450_ = lean_ctor_get(v_x_1208_, 2);
v_isSharedCheck_1482_ = !lean_is_exclusive(v_x_1208_);
if (v_isSharedCheck_1482_ == 0)
{
lean_object* v_unused_1483_; 
v_unused_1483_ = lean_ctor_get(v_x_1208_, 0);
lean_dec(v_unused_1483_);
v___x_1452_ = v_x_1208_;
v_isShared_1453_ = v_isSharedCheck_1482_;
goto v_resetjp_1451_;
}
else
{
lean_inc(v_added_1450_);
lean_inc(v_created_1449_);
lean_dec(v_x_1208_);
v___x_1452_ = lean_box(0);
v_isShared_1453_ = v_isSharedCheck_1482_;
goto v_resetjp_1451_;
}
v_resetjp_1451_:
{
lean_object* v_tables_1454_; lean_object* v___x_1455_; 
v_tables_1454_ = lean_ctor_get(v_db_1446_, 0);
lean_inc_ref(v_tables_1454_);
lean_inc(v_t_1447_);
v___x_1455_ = lean_apply_1(v_tables_1454_, v_t_1447_);
if (lean_obj_tag(v___x_1455_) == 0)
{
lean_object* v___x_1456_; 
lean_del_object(v___x_1452_);
lean_dec(v_added_1450_);
lean_dec(v_created_1449_);
lean_dec(v_c_1448_);
lean_dec(v_t_1447_);
lean_dec_ref(v_db_1446_);
v___x_1456_ = lean_box(0);
return v___x_1456_;
}
else
{
lean_object* v_val_1457_; lean_object* v_cols_1458_; lean_object* v___x_1459_; 
v_val_1457_ = lean_ctor_get(v___x_1455_, 0);
lean_inc(v_val_1457_);
lean_dec_ref_known(v___x_1455_, 1);
v_cols_1458_ = lean_ctor_get(v_val_1457_, 0);
lean_inc_ref(v_cols_1458_);
lean_inc(v_c_1448_);
v___x_1459_ = lean_apply_1(v_cols_1458_, v_c_1448_);
if (lean_obj_tag(v___x_1459_) == 0)
{
lean_object* v___x_1460_; 
lean_dec(v_val_1457_);
lean_del_object(v___x_1452_);
lean_dec(v_added_1450_);
lean_dec(v_created_1449_);
lean_dec(v_c_1448_);
lean_dec(v_t_1447_);
lean_dec_ref(v_db_1446_);
v___x_1460_ = lean_box(0);
return v___x_1460_;
}
else
{
lean_object* v_val_1461_; lean_object* v___x_1463_; uint8_t v_isShared_1464_; uint8_t v_isSharedCheck_1481_; 
v_val_1461_ = lean_ctor_get(v___x_1459_, 0);
v_isSharedCheck_1481_ = !lean_is_exclusive(v___x_1459_);
if (v_isSharedCheck_1481_ == 0)
{
v___x_1463_ = v___x_1459_;
v_isShared_1464_ = v_isSharedCheck_1481_;
goto v_resetjp_1462_;
}
else
{
lean_inc(v_val_1461_);
lean_dec(v___x_1459_);
v___x_1463_ = lean_box(0);
v_isShared_1464_ = v_isSharedCheck_1481_;
goto v_resetjp_1462_;
}
v_resetjp_1462_:
{
uint8_t v_ty_1465_; uint8_t v_narrow_1466_; lean_object* v___x_1467_; lean_object* v___x_1468_; lean_object* v___x_1469_; uint8_t v___x_1470_; 
v_ty_1465_ = lean_ctor_get_uint8(v_val_1461_, 0);
v_narrow_1466_ = lean_ctor_get_uint8(v_val_1461_, 2);
lean_dec(v_val_1461_);
v___x_1467_ = lean_box(v_ty_1465_);
v___x_1468_ = lean_obj_tag_nat(v___x_1467_);
lean_dec(v___x_1467_);
v___x_1469_ = lean_unsigned_to_nat(2u);
v___x_1470_ = lean_nat_dec_eq(v___x_1468_, v___x_1469_);
if (v___x_1470_ == 0)
{
lean_object* v___x_1471_; 
lean_del_object(v___x_1463_);
lean_dec(v_val_1457_);
lean_del_object(v___x_1452_);
lean_dec(v_added_1450_);
lean_dec(v_created_1449_);
lean_dec(v_c_1448_);
lean_dec(v_t_1447_);
lean_dec_ref(v_db_1446_);
v___x_1471_ = lean_box(0);
return v___x_1471_;
}
else
{
if (v_narrow_1466_ == 0)
{
lean_object* v___x_1472_; 
lean_del_object(v___x_1463_);
lean_dec(v_val_1457_);
lean_del_object(v___x_1452_);
lean_dec(v_added_1450_);
lean_dec(v_created_1449_);
lean_dec(v_c_1448_);
lean_dec(v_t_1447_);
lean_dec_ref(v_db_1446_);
v___x_1472_ = lean_box(0);
return v___x_1472_;
}
else
{
lean_object* v___f_1473_; lean_object* v___x_1474_; lean_object* v___x_1476_; 
v___f_1473_ = ((lean_object*)(lp_DbSchemaFormal_DbSchema_step___closed__1));
v___x_1474_ = lp_DbSchemaFormal_DbSchema_modCol(v_db_1446_, v_t_1447_, v_val_1457_, v_c_1448_, v___f_1473_);
if (v_isShared_1453_ == 0)
{
lean_ctor_set(v___x_1452_, 0, v___x_1474_);
v___x_1476_ = v___x_1452_;
goto v_reusejp_1475_;
}
else
{
lean_object* v_reuseFailAlloc_1480_; 
v_reuseFailAlloc_1480_ = lean_alloc_ctor(0, 3, 0);
lean_ctor_set(v_reuseFailAlloc_1480_, 0, v___x_1474_);
lean_ctor_set(v_reuseFailAlloc_1480_, 1, v_created_1449_);
lean_ctor_set(v_reuseFailAlloc_1480_, 2, v_added_1450_);
v___x_1476_ = v_reuseFailAlloc_1480_;
goto v_reusejp_1475_;
}
v_reusejp_1475_:
{
lean_object* v___x_1478_; 
if (v_isShared_1464_ == 0)
{
lean_ctor_set(v___x_1463_, 0, v___x_1476_);
v___x_1478_ = v___x_1463_;
goto v_reusejp_1477_;
}
else
{
lean_object* v_reuseFailAlloc_1479_; 
v_reuseFailAlloc_1479_ = lean_alloc_ctor(1, 1, 0);
lean_ctor_set(v_reuseFailAlloc_1479_, 0, v___x_1476_);
v___x_1478_ = v_reuseFailAlloc_1479_;
goto v_reusejp_1477_;
}
v_reusejp_1477_:
{
return v___x_1478_;
}
}
}
}
}
}
}
}
}
default: 
{
lean_object* v_db_1484_; lean_object* v_t_1485_; lean_object* v_c_1486_; lean_object* v_created_1487_; lean_object* v_added_1488_; lean_object* v___x_1490_; uint8_t v_isShared_1491_; uint8_t v_isSharedCheck_1522_; 
v_db_1484_ = lean_ctor_get(v_x_1208_, 0);
lean_inc_ref(v_db_1484_);
v_t_1485_ = lean_ctor_get(v_x_1207_, 0);
lean_inc(v_t_1485_);
v_c_1486_ = lean_ctor_get(v_x_1207_, 1);
lean_inc(v_c_1486_);
lean_dec_ref_known(v_x_1207_, 2);
v_created_1487_ = lean_ctor_get(v_x_1208_, 1);
v_added_1488_ = lean_ctor_get(v_x_1208_, 2);
v_isSharedCheck_1522_ = !lean_is_exclusive(v_x_1208_);
if (v_isSharedCheck_1522_ == 0)
{
lean_object* v_unused_1523_; 
v_unused_1523_ = lean_ctor_get(v_x_1208_, 0);
lean_dec(v_unused_1523_);
v___x_1490_ = v_x_1208_;
v_isShared_1491_ = v_isSharedCheck_1522_;
goto v_resetjp_1489_;
}
else
{
lean_inc(v_added_1488_);
lean_inc(v_created_1487_);
lean_dec(v_x_1208_);
v___x_1490_ = lean_box(0);
v_isShared_1491_ = v_isSharedCheck_1522_;
goto v_resetjp_1489_;
}
v_resetjp_1489_:
{
lean_object* v_tables_1492_; lean_object* v___x_1493_; 
v_tables_1492_ = lean_ctor_get(v_db_1484_, 0);
lean_inc_ref(v_tables_1492_);
lean_inc(v_t_1485_);
v___x_1493_ = lean_apply_1(v_tables_1492_, v_t_1485_);
if (lean_obj_tag(v___x_1493_) == 0)
{
lean_object* v___x_1494_; 
lean_del_object(v___x_1490_);
lean_dec(v_added_1488_);
lean_dec(v_created_1487_);
lean_dec(v_c_1486_);
lean_dec(v_t_1485_);
lean_dec_ref(v_db_1484_);
v___x_1494_ = lean_box(0);
return v___x_1494_;
}
else
{
lean_object* v_val_1495_; lean_object* v_cols_1496_; lean_object* v___x_1497_; 
v_val_1495_ = lean_ctor_get(v___x_1493_, 0);
lean_inc(v_val_1495_);
lean_dec_ref_known(v___x_1493_, 1);
v_cols_1496_ = lean_ctor_get(v_val_1495_, 0);
lean_inc_ref(v_cols_1496_);
lean_inc(v_c_1486_);
v___x_1497_ = lean_apply_1(v_cols_1496_, v_c_1486_);
if (lean_obj_tag(v___x_1497_) == 0)
{
lean_object* v___x_1498_; 
lean_dec(v_val_1495_);
lean_del_object(v___x_1490_);
lean_dec(v_added_1488_);
lean_dec(v_created_1487_);
lean_dec(v_c_1486_);
lean_dec(v_t_1485_);
lean_dec_ref(v_db_1484_);
v___x_1498_ = lean_box(0);
return v___x_1498_;
}
else
{
lean_object* v_val_1499_; lean_object* v___x_1501_; uint8_t v_isShared_1502_; uint8_t v_isSharedCheck_1521_; 
v_val_1499_ = lean_ctor_get(v___x_1497_, 0);
v_isSharedCheck_1521_ = !lean_is_exclusive(v___x_1497_);
if (v_isSharedCheck_1521_ == 0)
{
v___x_1501_ = v___x_1497_;
v_isShared_1502_ = v_isSharedCheck_1521_;
goto v_resetjp_1500_;
}
else
{
lean_inc(v_val_1499_);
lean_dec(v___x_1497_);
v___x_1501_ = lean_box(0);
v_isShared_1502_ = v_isSharedCheck_1521_;
goto v_resetjp_1500_;
}
v_resetjp_1500_:
{
lean_object* v___f_1503_; lean_object* v___x_1514_; uint8_t v___x_1515_; 
v___f_1503_ = ((lean_object*)(lp_DbSchemaFormal_DbSchema_step___closed__2));
v___x_1514_ = lean_unsigned_to_nat(0u);
v___x_1515_ = lean_nat_dec_eq(v_c_1486_, v___x_1514_);
if (v___x_1515_ == 0)
{
lean_object* v___x_1516_; uint8_t v___x_1517_; 
v___x_1516_ = lean_unsigned_to_nat(1u);
v___x_1517_ = lean_nat_dec_eq(v_c_1486_, v___x_1516_);
if (v___x_1517_ == 0)
{
lean_object* v___x_1518_; uint8_t v___x_1519_; 
v___x_1518_ = lean_unsigned_to_nat(2u);
v___x_1519_ = lean_nat_dec_eq(v_c_1486_, v___x_1518_);
if (v___x_1519_ == 0)
{
lean_object* v___x_1520_; 
lean_del_object(v___x_1501_);
lean_dec(v_val_1499_);
lean_dec(v_val_1495_);
lean_del_object(v___x_1490_);
lean_dec(v_added_1488_);
lean_dec(v_created_1487_);
lean_dec(v_c_1486_);
lean_dec(v_t_1485_);
lean_dec_ref(v_db_1484_);
v___x_1520_ = lean_box(0);
return v___x_1520_;
}
else
{
goto v___jp_1504_;
}
}
else
{
goto v___jp_1504_;
}
}
else
{
goto v___jp_1504_;
}
v___jp_1504_:
{
uint8_t v_hasDefault_1505_; 
v_hasDefault_1505_ = lean_ctor_get_uint8(v_val_1499_, 3);
lean_dec(v_val_1499_);
if (v_hasDefault_1505_ == 0)
{
lean_object* v___x_1506_; 
lean_del_object(v___x_1501_);
lean_dec(v_val_1495_);
lean_del_object(v___x_1490_);
lean_dec(v_added_1488_);
lean_dec(v_created_1487_);
lean_dec(v_c_1486_);
lean_dec(v_t_1485_);
lean_dec_ref(v_db_1484_);
v___x_1506_ = lean_box(0);
return v___x_1506_;
}
else
{
lean_object* v___x_1507_; lean_object* v___x_1509_; 
v___x_1507_ = lp_DbSchemaFormal_DbSchema_modCol(v_db_1484_, v_t_1485_, v_val_1495_, v_c_1486_, v___f_1503_);
if (v_isShared_1491_ == 0)
{
lean_ctor_set(v___x_1490_, 0, v___x_1507_);
v___x_1509_ = v___x_1490_;
goto v_reusejp_1508_;
}
else
{
lean_object* v_reuseFailAlloc_1513_; 
v_reuseFailAlloc_1513_ = lean_alloc_ctor(0, 3, 0);
lean_ctor_set(v_reuseFailAlloc_1513_, 0, v___x_1507_);
lean_ctor_set(v_reuseFailAlloc_1513_, 1, v_created_1487_);
lean_ctor_set(v_reuseFailAlloc_1513_, 2, v_added_1488_);
v___x_1509_ = v_reuseFailAlloc_1513_;
goto v_reusejp_1508_;
}
v_reusejp_1508_:
{
lean_object* v___x_1511_; 
if (v_isShared_1502_ == 0)
{
lean_ctor_set(v___x_1501_, 0, v___x_1509_);
v___x_1511_ = v___x_1501_;
goto v_reusejp_1510_;
}
else
{
lean_object* v_reuseFailAlloc_1512_; 
v_reuseFailAlloc_1512_ = lean_alloc_ctor(1, 1, 0);
lean_ctor_set(v_reuseFailAlloc_1512_, 0, v___x_1509_);
v___x_1511_ = v_reuseFailAlloc_1512_;
goto v_reusejp_1510_;
}
v_reusejp_1510_:
{
return v___x_1511_;
}
}
}
}
}
}
}
}
}
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_run(lean_object* v_x_1524_, lean_object* v_x_1525_){
_start:
{
if (lean_obj_tag(v_x_1524_) == 0)
{
lean_object* v___x_1526_; 
v___x_1526_ = lean_alloc_ctor(1, 1, 0);
lean_ctor_set(v___x_1526_, 0, v_x_1525_);
return v___x_1526_;
}
else
{
lean_object* v_head_1527_; lean_object* v_tail_1528_; lean_object* v___x_1529_; 
v_head_1527_ = lean_ctor_get(v_x_1524_, 0);
lean_inc(v_head_1527_);
v_tail_1528_ = lean_ctor_get(v_x_1524_, 1);
lean_inc(v_tail_1528_);
lean_dec_ref_known(v_x_1524_, 2);
v___x_1529_ = lp_DbSchemaFormal_DbSchema_step(v_head_1527_, v_x_1525_);
if (lean_obj_tag(v___x_1529_) == 0)
{
lean_dec(v_tail_1528_);
return v___x_1529_;
}
else
{
lean_object* v_val_1530_; 
v_val_1530_ = lean_ctor_get(v___x_1529_, 0);
lean_inc(v_val_1530_);
lean_dec_ref_known(v___x_1529_, 1);
v_x_1524_ = v_tail_1528_;
v_x_1525_ = v_val_1530_;
goto _start;
}
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_St_initial(lean_object* v_db_1532_){
_start:
{
lean_object* v___x_1533_; lean_object* v___x_1534_; 
v___x_1533_ = lean_box(0);
v___x_1534_ = lean_alloc_ctor(0, 3, 0);
lean_ctor_set(v___x_1534_, 0, v_db_1532_);
lean_ctor_set(v___x_1534_, 1, v___x_1533_);
lean_ctor_set(v___x_1534_, 2, v___x_1533_);
return v___x_1534_;
}
}
lean_object* initialize_Init(uint8_t builtin);
lean_object* initialize_Init(uint8_t builtin);
void lean_initialize_runtime_module();
static bool _G_initialized = false;
LEAN_EXPORT lean_object* initialize_DbSchemaFormal_DbSchema_Model(uint8_t builtin) {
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
lp_DbSchemaFormal_DbSchema_idName = _init_lp_DbSchemaFormal_DbSchema_idName();
lean_mark_persistent(lp_DbSchemaFormal_DbSchema_idName);
lp_DbSchemaFormal_DbSchema_createdAtName = _init_lp_DbSchemaFormal_DbSchema_createdAtName();
lean_mark_persistent(lp_DbSchemaFormal_DbSchema_createdAtName);
lp_DbSchemaFormal_DbSchema_updatedAtName = _init_lp_DbSchemaFormal_DbSchema_updatedAtName();
lean_mark_persistent(lp_DbSchemaFormal_DbSchema_updatedAtName);
lp_DbSchemaFormal_DbSchema_deletedAtName = _init_lp_DbSchemaFormal_DbSchema_deletedAtName();
lean_mark_persistent(lp_DbSchemaFormal_DbSchema_deletedAtName);
return lean_io_result_mk_ok(lean_box(0));
}
#ifdef __cplusplus
}
#endif
