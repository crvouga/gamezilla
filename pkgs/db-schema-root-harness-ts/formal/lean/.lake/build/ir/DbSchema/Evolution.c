// Lean compiler output
// Module: DbSchema.Evolution
// Imports: public import Init public meta import Init public import DbSchema.Converge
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
lean_object* lean_mk_empty_array_with_capacity(lean_object*);
lean_object* l_List_reverse___redArg(lean_object*);
lean_object* l_List_range(lean_object*);
lean_object* lean_array_to_list(lean_object*);
lean_object* lp_DbSchemaFormal_DbSchema_DTable_desiredTy(lean_object*, lean_object*);
lean_object* lean_array_push(lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_filterMapTR_go___at___00DbSchema_appOf_spec__0(lean_object*, lean_object*, lean_object*);
static const lean_array_object lp_DbSchemaFormal_List_mapTR_loop___at___00DbSchema_appOf_spec__1___closed__0_value = {.m_header = {.m_rc = 0, .m_cs_sz = sizeof(lean_array_object) + sizeof(void*)*0, .m_other = 0, .m_tag = 246}, .m_size = 0, .m_capacity = 0, .m_data = {}};
static const lean_object* lp_DbSchemaFormal_List_mapTR_loop___at___00DbSchema_appOf_spec__1___closed__0 = (const lean_object*)&lp_DbSchemaFormal_List_mapTR_loop___at___00DbSchema_appOf_spec__1___closed__0_value;
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_mapTR_loop___at___00DbSchema_appOf_spec__1(lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_appOf(lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_filterMapTR_go___at___00DbSchema_appOf_spec__0(lean_object* v_d_1_, lean_object* v_a_2_, lean_object* v_a_3_){
_start:
{
if (lean_obj_tag(v_a_2_) == 0)
{
lean_object* v___x_4_; 
lean_dec_ref(v_d_1_);
v___x_4_ = lean_array_to_list(v_a_3_);
return v___x_4_;
}
else
{
lean_object* v_head_5_; lean_object* v_tail_6_; lean_object* v___x_8_; uint8_t v_isShared_9_; uint8_t v_isSharedCheck_18_; 
v_head_5_ = lean_ctor_get(v_a_2_, 0);
v_tail_6_ = lean_ctor_get(v_a_2_, 1);
v_isSharedCheck_18_ = !lean_is_exclusive(v_a_2_);
if (v_isSharedCheck_18_ == 0)
{
v___x_8_ = v_a_2_;
v_isShared_9_ = v_isSharedCheck_18_;
goto v_resetjp_7_;
}
else
{
lean_inc(v_tail_6_);
lean_inc(v_head_5_);
lean_dec(v_a_2_);
v___x_8_ = lean_box(0);
v_isShared_9_ = v_isSharedCheck_18_;
goto v_resetjp_7_;
}
v_resetjp_7_:
{
lean_object* v___x_10_; 
lean_inc(v_head_5_);
lean_inc_ref(v_d_1_);
v___x_10_ = lp_DbSchemaFormal_DbSchema_DTable_desiredTy(v_d_1_, v_head_5_);
if (lean_obj_tag(v___x_10_) == 0)
{
lean_del_object(v___x_8_);
lean_dec(v_head_5_);
v_a_2_ = v_tail_6_;
goto _start;
}
else
{
lean_object* v_val_12_; lean_object* v___x_14_; 
v_val_12_ = lean_ctor_get(v___x_10_, 0);
lean_inc(v_val_12_);
lean_dec_ref_known(v___x_10_, 1);
if (v_isShared_9_ == 0)
{
lean_ctor_set_tag(v___x_8_, 0);
lean_ctor_set(v___x_8_, 1, v_val_12_);
v___x_14_ = v___x_8_;
goto v_reusejp_13_;
}
else
{
lean_object* v_reuseFailAlloc_17_; 
v_reuseFailAlloc_17_ = lean_alloc_ctor(0, 2, 0);
lean_ctor_set(v_reuseFailAlloc_17_, 0, v_head_5_);
lean_ctor_set(v_reuseFailAlloc_17_, 1, v_val_12_);
v___x_14_ = v_reuseFailAlloc_17_;
goto v_reusejp_13_;
}
v_reusejp_13_:
{
lean_object* v___x_15_; 
v___x_15_ = lean_array_push(v_a_3_, v___x_14_);
v_a_2_ = v_tail_6_;
v_a_3_ = v___x_15_;
goto _start;
}
}
}
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_mapTR_loop___at___00DbSchema_appOf_spec__1(lean_object* v_N_21_, lean_object* v_a_22_, lean_object* v_a_23_){
_start:
{
if (lean_obj_tag(v_a_22_) == 0)
{
lean_object* v___x_24_; 
lean_dec(v_N_21_);
v___x_24_ = l_List_reverse___redArg(v_a_23_);
return v___x_24_;
}
else
{
lean_object* v_head_25_; lean_object* v_tail_26_; lean_object* v___x_28_; uint8_t v_isShared_29_; uint8_t v_isSharedCheck_39_; 
v_head_25_ = lean_ctor_get(v_a_22_, 0);
v_tail_26_ = lean_ctor_get(v_a_22_, 1);
v_isSharedCheck_39_ = !lean_is_exclusive(v_a_22_);
if (v_isSharedCheck_39_ == 0)
{
v___x_28_ = v_a_22_;
v_isShared_29_ = v_isSharedCheck_39_;
goto v_resetjp_27_;
}
else
{
lean_inc(v_tail_26_);
lean_inc(v_head_25_);
lean_dec(v_a_22_);
v___x_28_ = lean_box(0);
v_isShared_29_ = v_isSharedCheck_39_;
goto v_resetjp_27_;
}
v_resetjp_27_:
{
lean_object* v_name_30_; lean_object* v___x_31_; lean_object* v___x_32_; lean_object* v___x_33_; lean_object* v___x_34_; lean_object* v___x_36_; 
v_name_30_ = lean_ctor_get(v_head_25_, 0);
lean_inc(v_name_30_);
lean_inc(v_N_21_);
v___x_31_ = l_List_range(v_N_21_);
v___x_32_ = ((lean_object*)(lp_DbSchemaFormal_List_mapTR_loop___at___00DbSchema_appOf_spec__1___closed__0));
v___x_33_ = lp_DbSchemaFormal_List_filterMapTR_go___at___00DbSchema_appOf_spec__0(v_head_25_, v___x_31_, v___x_32_);
v___x_34_ = lean_alloc_ctor(0, 2, 0);
lean_ctor_set(v___x_34_, 0, v_name_30_);
lean_ctor_set(v___x_34_, 1, v___x_33_);
if (v_isShared_29_ == 0)
{
lean_ctor_set(v___x_28_, 1, v_a_23_);
lean_ctor_set(v___x_28_, 0, v___x_34_);
v___x_36_ = v___x_28_;
goto v_reusejp_35_;
}
else
{
lean_object* v_reuseFailAlloc_38_; 
v_reuseFailAlloc_38_ = lean_alloc_ctor(1, 2, 0);
lean_ctor_set(v_reuseFailAlloc_38_, 0, v___x_34_);
lean_ctor_set(v_reuseFailAlloc_38_, 1, v_a_23_);
v___x_36_ = v_reuseFailAlloc_38_;
goto v_reusejp_35_;
}
v_reusejp_35_:
{
v_a_22_ = v_tail_26_;
v_a_23_ = v___x_36_;
goto _start;
}
}
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_appOf(lean_object* v_N_40_, lean_object* v_decl_41_){
_start:
{
lean_object* v___x_42_; lean_object* v___x_43_; 
v___x_42_ = lean_box(0);
v___x_43_ = lp_DbSchemaFormal_List_mapTR_loop___at___00DbSchema_appOf_spec__1(v_N_40_, v_decl_41_, v___x_42_);
return v___x_43_;
}
}
lean_object* initialize_Init(uint8_t builtin);
lean_object* initialize_Init(uint8_t builtin);
lean_object* initialize_DbSchemaFormal_DbSchema_Converge(uint8_t builtin);
void lean_initialize_runtime_module();
static bool _G_initialized = false;
LEAN_EXPORT lean_object* initialize_DbSchemaFormal_DbSchema_Evolution(uint8_t builtin) {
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
res = initialize_DbSchemaFormal_DbSchema_Converge(builtin);
if (lean_io_result_is_error(res)) return res;
lean_dec_ref(res);
return lean_io_result_mk_ok(lean_box(0));
}
#ifdef __cplusplus
}
#endif
