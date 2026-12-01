// Lean compiler output
// Module: DbSchema.FailClosed
// Imports: public import Init public meta import Init public import DbSchema.Evolution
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
lean_object* l_List_lengthTR___redArg(lean_object*);
uint8_t lean_nat_dec_le(lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal___private_DbSchema_FailClosed_0__DbSchema_collect_match__3_splitter___redArg(lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal___private_DbSchema_FailClosed_0__DbSchema_collect_match__3_splitter(lean_object*, lean_object*, lean_object*, lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal___private_DbSchema_FailClosed_0__DbSchema_collect_match__1_splitter___redArg(lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal___private_DbSchema_FailClosed_0__DbSchema_collect_match__1_splitter(lean_object*, lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal___private_DbSchema_FailClosed_0__DbSchema_planTable_match__1_splitter___redArg(lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal___private_DbSchema_FailClosed_0__DbSchema_planTable_match__1_splitter(lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT uint8_t lp_DbSchemaFormal_DbSchema_admits(uint8_t, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_admits___boxed(lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal___private_DbSchema_FailClosed_0__DbSchema_collect_match__3_splitter___redArg(lean_object* v_x_1_, lean_object* v_x_2_, lean_object* v_h__1_3_, lean_object* v_h__2_4_){
_start:
{
if (lean_obj_tag(v_x_1_) == 0)
{
lean_object* v___x_5_; 
lean_dec(v_h__2_4_);
v___x_5_ = lean_apply_1(v_h__1_3_, v_x_2_);
return v___x_5_;
}
else
{
lean_object* v_head_6_; lean_object* v_tail_7_; lean_object* v___x_8_; 
lean_dec(v_h__1_3_);
v_head_6_ = lean_ctor_get(v_x_1_, 0);
lean_inc(v_head_6_);
v_tail_7_ = lean_ctor_get(v_x_1_, 1);
lean_inc(v_tail_7_);
lean_dec_ref_known(v_x_1_, 2);
v___x_8_ = lean_apply_3(v_h__2_4_, v_head_6_, v_tail_7_, v_x_2_);
return v___x_8_;
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal___private_DbSchema_FailClosed_0__DbSchema_collect_match__3_splitter(lean_object* v_00_u03b1_9_, lean_object* v_00_u03b2_10_, lean_object* v_motive_11_, lean_object* v_x_12_, lean_object* v_x_13_, lean_object* v_h__1_14_, lean_object* v_h__2_15_){
_start:
{
if (lean_obj_tag(v_x_12_) == 0)
{
lean_object* v___x_16_; 
lean_dec(v_h__2_15_);
v___x_16_ = lean_apply_1(v_h__1_14_, v_x_13_);
return v___x_16_;
}
else
{
lean_object* v_head_17_; lean_object* v_tail_18_; lean_object* v___x_19_; 
lean_dec(v_h__1_14_);
v_head_17_ = lean_ctor_get(v_x_12_, 0);
lean_inc(v_head_17_);
v_tail_18_ = lean_ctor_get(v_x_12_, 1);
lean_inc(v_tail_18_);
lean_dec_ref_known(v_x_12_, 2);
v___x_19_ = lean_apply_3(v_h__2_15_, v_head_17_, v_tail_18_, v_x_13_);
return v___x_19_;
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal___private_DbSchema_FailClosed_0__DbSchema_collect_match__1_splitter___redArg(lean_object* v_x_20_, lean_object* v_h__1_21_, lean_object* v_h__2_22_){
_start:
{
if (lean_obj_tag(v_x_20_) == 0)
{
lean_object* v___x_23_; lean_object* v___x_24_; 
lean_dec(v_h__2_22_);
v___x_23_ = lean_box(0);
v___x_24_ = lean_apply_1(v_h__1_21_, v___x_23_);
return v___x_24_;
}
else
{
lean_object* v_val_25_; lean_object* v___x_26_; 
lean_dec(v_h__1_21_);
v_val_25_ = lean_ctor_get(v_x_20_, 0);
lean_inc(v_val_25_);
lean_dec_ref_known(v_x_20_, 1);
v___x_26_ = lean_apply_1(v_h__2_22_, v_val_25_);
return v___x_26_;
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal___private_DbSchema_FailClosed_0__DbSchema_collect_match__1_splitter(lean_object* v_00_u03b2_27_, lean_object* v_motive_28_, lean_object* v_x_29_, lean_object* v_h__1_30_, lean_object* v_h__2_31_){
_start:
{
if (lean_obj_tag(v_x_29_) == 0)
{
lean_object* v___x_32_; lean_object* v___x_33_; 
lean_dec(v_h__2_31_);
v___x_32_ = lean_box(0);
v___x_33_ = lean_apply_1(v_h__1_30_, v___x_32_);
return v___x_33_;
}
else
{
lean_object* v_val_34_; lean_object* v___x_35_; 
lean_dec(v_h__1_30_);
v_val_34_ = lean_ctor_get(v_x_29_, 0);
lean_inc(v_val_34_);
lean_dec_ref_known(v_x_29_, 1);
v___x_35_ = lean_apply_1(v_h__2_31_, v_val_34_);
return v___x_35_;
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal___private_DbSchema_FailClosed_0__DbSchema_planTable_match__1_splitter___redArg(lean_object* v_x_36_, lean_object* v_h__1_37_, lean_object* v_h__2_38_){
_start:
{
if (lean_obj_tag(v_x_36_) == 0)
{
lean_object* v___x_39_; lean_object* v___x_40_; 
lean_dec(v_h__2_38_);
v___x_39_ = lean_box(0);
v___x_40_ = lean_apply_1(v_h__1_37_, v___x_39_);
return v___x_40_;
}
else
{
lean_object* v_val_41_; lean_object* v___x_42_; 
lean_dec(v_h__1_37_);
v_val_41_ = lean_ctor_get(v_x_36_, 0);
lean_inc(v_val_41_);
lean_dec_ref_known(v_x_36_, 1);
v___x_42_ = lean_apply_1(v_h__2_38_, v_val_41_);
return v___x_42_;
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal___private_DbSchema_FailClosed_0__DbSchema_planTable_match__1_splitter(lean_object* v_motive_43_, lean_object* v_x_44_, lean_object* v_h__1_45_, lean_object* v_h__2_46_){
_start:
{
if (lean_obj_tag(v_x_44_) == 0)
{
lean_object* v___x_47_; lean_object* v___x_48_; 
lean_dec(v_h__2_46_);
v___x_47_ = lean_box(0);
v___x_48_ = lean_apply_1(v_h__1_45_, v___x_47_);
return v___x_48_;
}
else
{
lean_object* v_val_49_; lean_object* v___x_50_; 
lean_dec(v_h__1_45_);
v_val_49_ = lean_ctor_get(v_x_44_, 0);
lean_inc(v_val_49_);
lean_dec_ref_known(v_x_44_, 1);
v___x_50_ = lean_apply_1(v_h__2_46_, v_val_49_);
return v___x_50_;
}
}
}
LEAN_EXPORT uint8_t lp_DbSchemaFormal_DbSchema_admits(uint8_t v_e_51_, lean_object* v_ops_52_){
_start:
{
if (v_e_51_ == 0)
{
lean_object* v___x_53_; lean_object* v___x_54_; uint8_t v___x_55_; 
v___x_53_ = l_List_lengthTR___redArg(v_ops_52_);
v___x_54_ = lean_unsigned_to_nat(1u);
v___x_55_ = lean_nat_dec_le(v___x_53_, v___x_54_);
lean_dec(v___x_53_);
return v___x_55_;
}
else
{
return v_e_51_;
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_admits___boxed(lean_object* v_e_56_, lean_object* v_ops_57_){
_start:
{
uint8_t v_e_boxed_58_; uint8_t v_res_59_; lean_object* v_r_60_; 
v_e_boxed_58_ = lean_unbox(v_e_56_);
v_res_59_ = lp_DbSchemaFormal_DbSchema_admits(v_e_boxed_58_, v_ops_57_);
lean_dec(v_ops_57_);
v_r_60_ = lean_box(v_res_59_);
return v_r_60_;
}
}
lean_object* initialize_Init(uint8_t builtin);
lean_object* initialize_Init(uint8_t builtin);
lean_object* initialize_DbSchemaFormal_DbSchema_Evolution(uint8_t builtin);
void lean_initialize_runtime_module();
static bool _G_initialized = false;
LEAN_EXPORT lean_object* initialize_DbSchemaFormal_DbSchema_FailClosed(uint8_t builtin) {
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
res = initialize_DbSchemaFormal_DbSchema_Evolution(builtin);
if (lean_io_result_is_error(res)) return res;
lean_dec_ref(res);
return lean_io_result_mk_ok(lean_box(0));
}
#ifdef __cplusplus
}
#endif
