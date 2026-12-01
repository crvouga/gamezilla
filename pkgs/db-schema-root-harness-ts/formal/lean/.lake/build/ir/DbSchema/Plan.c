// Lean compiler output
// Module: DbSchema.Plan
// Imports: public import Init public meta import Init public import DbSchema.Contract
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
uint8_t lp_DbSchemaFormal_List_beq___at___00DbSchema_step_spec__2(lean_object*, lean_object*);
lean_object* l_List_reverse___redArg(lean_object*);
lean_object* l_List_range(lean_object*);
lean_object* lean_array_to_list(lean_object*);
lean_object* lean_array_push(lean_object*, lean_object*);
uint8_t lean_nat_dec_eq(lean_object*, lean_object*);
lean_object* lean_obj_tag_nat(lean_object*);
lean_object* l_List_foldl___at___00Array_appendList_spec__0___redArg(lean_object*, lean_object*);
lean_object* l_List_appendTR___redArg(lean_object*, lean_object*);
uint8_t lp_DbSchemaFormal_DbSchema_instDecidableEqTy(uint8_t, uint8_t);
static const lean_ctor_object lp_DbSchemaFormal_DbSchema_managedTy___closed__0_value = {.m_header = {.m_rc = 0, .m_cs_sz = sizeof(lean_ctor_object) + sizeof(void*)*1 + 0, .m_other = 1, .m_tag = 1}, .m_objs = {((lean_object*)(((size_t)(4) << 1) | 1))}};
static const lean_object* lp_DbSchemaFormal_DbSchema_managedTy___closed__0 = (const lean_object*)&lp_DbSchemaFormal_DbSchema_managedTy___closed__0_value;
static const lean_ctor_object lp_DbSchemaFormal_DbSchema_managedTy___closed__1_value = {.m_header = {.m_rc = 0, .m_cs_sz = sizeof(lean_ctor_object) + sizeof(void*)*1 + 0, .m_other = 1, .m_tag = 1}, .m_objs = {((lean_object*)(((size_t)(1) << 1) | 1))}};
static const lean_object* lp_DbSchemaFormal_DbSchema_managedTy___closed__1 = (const lean_object*)&lp_DbSchemaFormal_DbSchema_managedTy___closed__1_value;
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_managedTy(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_managedTy___boxed(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_DTable_desiredTy(lean_object*, lean_object*);
static const lean_ctor_object lp_DbSchemaFormal_DbSchema_collect___redArg___closed__0_value = {.m_header = {.m_rc = 0, .m_cs_sz = sizeof(lean_ctor_object) + sizeof(void*)*1 + 0, .m_other = 1, .m_tag = 1}, .m_objs = {((lean_object*)(((size_t)(0) << 1) | 1))}};
static const lean_object* lp_DbSchemaFormal_DbSchema_collect___redArg___closed__0 = (const lean_object*)&lp_DbSchemaFormal_DbSchema_collect___redArg___closed__0_value;
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_collect___redArg(lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_collect(lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_widenIf(lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_widenIf___boxed(lean_object*, lean_object*, lean_object*);
static const lean_ctor_object lp_DbSchemaFormal_DbSchema_colRepair___closed__0_value = {.m_header = {.m_rc = 0, .m_cs_sz = sizeof(lean_ctor_object) + sizeof(void*)*1 + 0, .m_other = 1, .m_tag = 1}, .m_objs = {((lean_object*)(((size_t)(0) << 1) | 1))}};
static const lean_object* lp_DbSchemaFormal_DbSchema_colRepair___closed__0 = (const lean_object*)&lp_DbSchemaFormal_DbSchema_colRepair___closed__0_value;
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_colRepair(lean_object*, lean_object*, lean_object*);
LEAN_EXPORT uint8_t lp_DbSchemaFormal_DbSchema_isDefaultName(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_isDefaultName___boxed(lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_colDefaultDrop(lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_colDefaultDrop___boxed(lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_retiredAdd(lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_declAdd(lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_declBackfill(lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_filterMapTR_go___at___00DbSchema_createCols_spec__0(lean_object*, lean_object*, lean_object*);
static const lean_array_object lp_DbSchemaFormal_DbSchema_createCols___closed__0_value = {.m_header = {.m_rc = 0, .m_cs_sz = sizeof(lean_array_object) + sizeof(void*)*0, .m_other = 0, .m_tag = 246}, .m_size = 0, .m_capacity = 0, .m_data = {}};
static const lean_object* lp_DbSchemaFormal_DbSchema_createCols___closed__0 = (const lean_object*)&lp_DbSchemaFormal_DbSchema_createCols___closed__0_value;
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_createCols(lean_object*, lean_object*);
LEAN_EXPORT uint8_t lp_DbSchemaFormal_List_elem___at___00DbSchema_uniqueDrift_spec__0(lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_elem___at___00DbSchema_uniqueDrift_spec__0___boxed(lean_object*, lean_object*);
LEAN_EXPORT uint8_t lp_DbSchemaFormal_List_any___at___00DbSchema_uniqueDrift_spec__1(lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_any___at___00DbSchema_uniqueDrift_spec__1___boxed(lean_object*, lean_object*);
LEAN_EXPORT uint8_t lp_DbSchemaFormal_DbSchema_uniqueDrift(lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_uniqueDrift___boxed(lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal___private_Init_Data_List_Impl_0__List_flatMapTR_go___at___00DbSchema_planTable_spec__2(lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal___private_Init_Data_List_Impl_0__List_flatMapTR_go___at___00DbSchema_planTable_spec__0(lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal___private_Init_Data_List_Impl_0__List_flatMapTR_go___at___00DbSchema_planTable_spec__0___boxed(lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal___private_Init_Data_List_Impl_0__List_flatMapTR_go___at___00DbSchema_planTable_spec__1(lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal___private_Init_Data_List_Impl_0__List_flatMapTR_go___at___00DbSchema_planTable_spec__3(lean_object*, lean_object*, lean_object*, lean_object*);
static const lean_array_object lp_DbSchemaFormal_DbSchema_planTable___closed__0_value = {.m_header = {.m_rc = 0, .m_cs_sz = sizeof(lean_array_object) + sizeof(void*)*0, .m_other = 0, .m_tag = 246}, .m_size = 0, .m_capacity = 0, .m_data = {}};
static const lean_object* lp_DbSchemaFormal_DbSchema_planTable___closed__0 = (const lean_object*)&lp_DbSchemaFormal_DbSchema_planTable___closed__0_value;
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_planTable(lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_planTables___lam__0(lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_planTables(lean_object*, lean_object*, lean_object*);
LEAN_EXPORT uint8_t lp_DbSchemaFormal_List_any___at___00DbSchema_indexPresent_spec__0(lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_any___at___00DbSchema_indexPresent_spec__0___boxed(lean_object*, lean_object*, lean_object*);
LEAN_EXPORT uint8_t lp_DbSchemaFormal_DbSchema_indexPresent(lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_indexPresent___boxed(lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_filterMapTR_go___at___00DbSchema_planIndexes_spec__1(lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_filterMapTR_go___at___00DbSchema_planIndexes_spec__1___boxed(lean_object*, lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal___private_Init_Data_List_Impl_0__List_flatMapTR_go___at___00DbSchema_planIndexes_spec__4(lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal___private_Init_Data_List_Impl_0__List_flatMapTR_go___at___00DbSchema_planIndexes_spec__4___boxed(lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_mapTR_loop___at___00DbSchema_planIndexes_spec__3(lean_object*, lean_object*);
LEAN_EXPORT uint8_t lp_DbSchemaFormal_List_any___at___00DbSchema_planIndexes_spec__0(lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_any___at___00DbSchema_planIndexes_spec__0___boxed(lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_filterTR_loop___at___00DbSchema_planIndexes_spec__2(lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_filterTR_loop___at___00DbSchema_planIndexes_spec__2___boxed(lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_planIndexes(lean_object*, lean_object*);
LEAN_EXPORT uint8_t lp_DbSchemaFormal_List_any___at___00DbSchema_planIndexOnly_spec__0(lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_any___at___00DbSchema_planIndexOnly_spec__0___boxed(lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_planIndexOnly(lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_planAll(lean_object*, lean_object*, lean_object*);
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_managedTy(lean_object* v_n_7_){
_start:
{
lean_object* v___x_10_; uint8_t v___x_11_; 
v___x_10_ = lean_unsigned_to_nat(0u);
v___x_11_ = lean_nat_dec_eq(v_n_7_, v___x_10_);
if (v___x_11_ == 0)
{
lean_object* v___x_12_; uint8_t v___x_13_; 
v___x_12_ = lean_unsigned_to_nat(1u);
v___x_13_ = lean_nat_dec_eq(v_n_7_, v___x_12_);
if (v___x_13_ == 0)
{
lean_object* v___x_14_; uint8_t v___x_15_; 
v___x_14_ = lean_unsigned_to_nat(2u);
v___x_15_ = lean_nat_dec_eq(v_n_7_, v___x_14_);
if (v___x_15_ == 0)
{
lean_object* v___x_16_; uint8_t v___x_17_; 
v___x_16_ = lean_unsigned_to_nat(3u);
v___x_17_ = lean_nat_dec_eq(v_n_7_, v___x_16_);
if (v___x_17_ == 0)
{
lean_object* v___x_18_; 
v___x_18_ = lean_box(0);
return v___x_18_;
}
else
{
goto v___jp_8_;
}
}
else
{
goto v___jp_8_;
}
}
else
{
goto v___jp_8_;
}
}
else
{
lean_object* v___x_19_; 
v___x_19_ = ((lean_object*)(lp_DbSchemaFormal_DbSchema_managedTy___closed__1));
return v___x_19_;
}
v___jp_8_:
{
lean_object* v___x_9_; 
v___x_9_ = ((lean_object*)(lp_DbSchemaFormal_DbSchema_managedTy___closed__0));
return v___x_9_;
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_managedTy___boxed(lean_object* v_n_20_){
_start:
{
lean_object* v_res_21_; 
v_res_21_ = lp_DbSchemaFormal_DbSchema_managedTy(v_n_20_);
lean_dec(v_n_20_);
return v_res_21_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_DTable_desiredTy(lean_object* v_d_22_, lean_object* v_n_23_){
_start:
{
lean_object* v___x_24_; 
v___x_24_ = lp_DbSchemaFormal_DbSchema_managedTy(v_n_23_);
if (lean_obj_tag(v___x_24_) == 0)
{
lean_object* v_cols_25_; lean_object* v___x_26_; 
v_cols_25_ = lean_ctor_get(v_d_22_, 1);
lean_inc_ref(v_cols_25_);
lean_dec_ref(v_d_22_);
v___x_26_ = lean_apply_1(v_cols_25_, v_n_23_);
if (lean_obj_tag(v___x_26_) == 0)
{
return v___x_24_;
}
else
{
lean_object* v_val_27_; lean_object* v___x_29_; uint8_t v_isShared_30_; uint8_t v_isSharedCheck_36_; 
v_val_27_ = lean_ctor_get(v___x_26_, 0);
v_isSharedCheck_36_ = !lean_is_exclusive(v___x_26_);
if (v_isSharedCheck_36_ == 0)
{
v___x_29_ = v___x_26_;
v_isShared_30_ = v_isSharedCheck_36_;
goto v_resetjp_28_;
}
else
{
lean_inc(v_val_27_);
lean_dec(v___x_26_);
v___x_29_ = lean_box(0);
v_isShared_30_ = v_isSharedCheck_36_;
goto v_resetjp_28_;
}
v_resetjp_28_:
{
uint8_t v_ty_31_; lean_object* v___x_32_; lean_object* v___x_34_; 
v_ty_31_ = lean_ctor_get_uint8(v_val_27_, sizeof(void*)*1);
lean_dec(v_val_27_);
v___x_32_ = lean_box(v_ty_31_);
if (v_isShared_30_ == 0)
{
lean_ctor_set(v___x_29_, 0, v___x_32_);
v___x_34_ = v___x_29_;
goto v_reusejp_33_;
}
else
{
lean_object* v_reuseFailAlloc_35_; 
v_reuseFailAlloc_35_ = lean_alloc_ctor(1, 1, 0);
lean_ctor_set(v_reuseFailAlloc_35_, 0, v___x_32_);
v___x_34_ = v_reuseFailAlloc_35_;
goto v_reusejp_33_;
}
v_reusejp_33_:
{
return v___x_34_;
}
}
}
}
else
{
lean_dec(v_n_23_);
lean_dec_ref(v_d_22_);
return v___x_24_;
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_collect___redArg(lean_object* v_x_39_, lean_object* v_x_40_){
_start:
{
if (lean_obj_tag(v_x_39_) == 0)
{
lean_object* v___x_41_; 
lean_dec_ref(v_x_40_);
v___x_41_ = ((lean_object*)(lp_DbSchemaFormal_DbSchema_collect___redArg___closed__0));
return v___x_41_;
}
else
{
lean_object* v_head_42_; lean_object* v_tail_43_; lean_object* v___x_44_; 
v_head_42_ = lean_ctor_get(v_x_39_, 0);
lean_inc(v_head_42_);
v_tail_43_ = lean_ctor_get(v_x_39_, 1);
lean_inc(v_tail_43_);
lean_dec_ref_known(v_x_39_, 2);
lean_inc_ref(v_x_40_);
v___x_44_ = lean_apply_1(v_x_40_, v_head_42_);
if (lean_obj_tag(v___x_44_) == 0)
{
lean_dec(v_tail_43_);
lean_dec_ref(v_x_40_);
return v___x_44_;
}
else
{
lean_object* v_val_45_; lean_object* v___x_46_; 
v_val_45_ = lean_ctor_get(v___x_44_, 0);
lean_inc(v_val_45_);
lean_dec_ref_known(v___x_44_, 1);
v___x_46_ = lp_DbSchemaFormal_DbSchema_collect___redArg(v_tail_43_, v_x_40_);
if (lean_obj_tag(v___x_46_) == 0)
{
lean_dec(v_val_45_);
return v___x_46_;
}
else
{
lean_object* v_val_47_; lean_object* v___x_49_; uint8_t v_isShared_50_; uint8_t v_isSharedCheck_55_; 
v_val_47_ = lean_ctor_get(v___x_46_, 0);
v_isSharedCheck_55_ = !lean_is_exclusive(v___x_46_);
if (v_isSharedCheck_55_ == 0)
{
v___x_49_ = v___x_46_;
v_isShared_50_ = v_isSharedCheck_55_;
goto v_resetjp_48_;
}
else
{
lean_inc(v_val_47_);
lean_dec(v___x_46_);
v___x_49_ = lean_box(0);
v_isShared_50_ = v_isSharedCheck_55_;
goto v_resetjp_48_;
}
v_resetjp_48_:
{
lean_object* v___x_51_; lean_object* v___x_53_; 
v___x_51_ = l_List_appendTR___redArg(v_val_45_, v_val_47_);
if (v_isShared_50_ == 0)
{
lean_ctor_set(v___x_49_, 0, v___x_51_);
v___x_53_ = v___x_49_;
goto v_reusejp_52_;
}
else
{
lean_object* v_reuseFailAlloc_54_; 
v_reuseFailAlloc_54_ = lean_alloc_ctor(1, 1, 0);
lean_ctor_set(v_reuseFailAlloc_54_, 0, v___x_51_);
v___x_53_ = v_reuseFailAlloc_54_;
goto v_reusejp_52_;
}
v_reusejp_52_:
{
return v___x_53_;
}
}
}
}
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_collect(lean_object* v_00_u03b1_56_, lean_object* v_00_u03b2_57_, lean_object* v_x_58_, lean_object* v_x_59_){
_start:
{
lean_object* v___x_60_; 
v___x_60_ = lp_DbSchemaFormal_DbSchema_collect___redArg(v_x_58_, v_x_59_);
return v___x_60_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_widenIf(lean_object* v_t_61_, lean_object* v_n_62_, lean_object* v_col_63_){
_start:
{
uint8_t v_ty_64_; uint8_t v_narrow_65_; lean_object* v___x_66_; lean_object* v___x_67_; lean_object* v___x_68_; uint8_t v___x_69_; 
v_ty_64_ = lean_ctor_get_uint8(v_col_63_, 0);
v_narrow_65_ = lean_ctor_get_uint8(v_col_63_, 2);
v___x_66_ = lean_box(v_ty_64_);
v___x_67_ = lean_obj_tag_nat(v___x_66_);
lean_dec(v___x_66_);
v___x_68_ = lean_unsigned_to_nat(2u);
v___x_69_ = lean_nat_dec_eq(v___x_67_, v___x_68_);
if (v___x_69_ == 0)
{
lean_object* v___x_70_; 
lean_dec(v_n_62_);
lean_dec(v_t_61_);
v___x_70_ = lean_box(0);
return v___x_70_;
}
else
{
if (v_narrow_65_ == 0)
{
lean_object* v___x_71_; 
lean_dec(v_n_62_);
lean_dec(v_t_61_);
v___x_71_ = lean_box(0);
return v___x_71_;
}
else
{
lean_object* v___x_72_; lean_object* v___x_73_; lean_object* v___x_74_; 
v___x_72_ = lean_alloc_ctor(6, 2, 0);
lean_ctor_set(v___x_72_, 0, v_t_61_);
lean_ctor_set(v___x_72_, 1, v_n_62_);
v___x_73_ = lean_box(0);
v___x_74_ = lean_alloc_ctor(1, 2, 0);
lean_ctor_set(v___x_74_, 0, v___x_72_);
lean_ctor_set(v___x_74_, 1, v___x_73_);
return v___x_74_;
}
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_widenIf___boxed(lean_object* v_t_75_, lean_object* v_n_76_, lean_object* v_col_77_){
_start:
{
lean_object* v_res_78_; 
v_res_78_ = lp_DbSchemaFormal_DbSchema_widenIf(v_t_75_, v_n_76_, v_col_77_);
lean_dec_ref(v_col_77_);
return v_res_78_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_colRepair(lean_object* v_d_81_, lean_object* v_tb_82_, lean_object* v_n_83_){
_start:
{
lean_object* v___y_85_; lean_object* v___y_86_; lean_object* v___y_90_; lean_object* v___y_93_; lean_object* v___y_94_; lean_object* v_cols_98_; lean_object* v___x_99_; 
v_cols_98_ = lean_ctor_get(v_tb_82_, 0);
lean_inc_ref(v_cols_98_);
lean_dec_ref(v_tb_82_);
lean_inc(v_n_83_);
v___x_99_ = lean_apply_1(v_cols_98_, v_n_83_);
if (lean_obj_tag(v___x_99_) == 0)
{
lean_object* v___x_100_; 
lean_dec(v_n_83_);
lean_dec_ref(v_d_81_);
v___x_100_ = ((lean_object*)(lp_DbSchemaFormal_DbSchema_colRepair___closed__0));
return v___x_100_;
}
else
{
lean_object* v_val_101_; lean_object* v___x_102_; 
v_val_101_ = lean_ctor_get(v___x_99_, 0);
lean_inc(v_val_101_);
lean_dec_ref_known(v___x_99_, 1);
lean_inc(v_n_83_);
lean_inc_ref(v_d_81_);
v___x_102_ = lp_DbSchemaFormal_DbSchema_DTable_desiredTy(v_d_81_, v_n_83_);
if (lean_obj_tag(v___x_102_) == 0)
{
lean_object* v_name_103_; lean_object* v_retired_104_; lean_object* v___x_105_; 
v_name_103_ = lean_ctor_get(v_d_81_, 0);
lean_inc(v_name_103_);
v_retired_104_ = lean_ctor_get(v_d_81_, 2);
lean_inc_ref(v_retired_104_);
lean_dec_ref(v_d_81_);
lean_inc(v_n_83_);
v___x_105_ = lean_apply_1(v_retired_104_, v_n_83_);
if (lean_obj_tag(v___x_105_) == 0)
{
lean_object* v___x_106_; 
lean_dec(v_name_103_);
lean_dec(v_val_101_);
lean_dec(v_n_83_);
v___x_106_ = lean_box(0);
return v___x_106_;
}
else
{
lean_object* v_val_107_; lean_object* v___x_109_; uint8_t v_isShared_110_; uint8_t v_isSharedCheck_130_; 
v_val_107_ = lean_ctor_get(v___x_105_, 0);
v_isSharedCheck_130_ = !lean_is_exclusive(v___x_105_);
if (v_isSharedCheck_130_ == 0)
{
v___x_109_ = v___x_105_;
v_isShared_110_ = v_isSharedCheck_130_;
goto v_resetjp_108_;
}
else
{
lean_inc(v_val_107_);
lean_dec(v___x_105_);
v___x_109_ = lean_box(0);
v_isShared_110_ = v_isSharedCheck_130_;
goto v_resetjp_108_;
}
v_resetjp_108_:
{
uint8_t v_ty_111_; uint8_t v_nullable_112_; uint8_t v___x_113_; uint8_t v___x_114_; 
v_ty_111_ = lean_ctor_get_uint8(v_val_101_, 0);
v_nullable_112_ = lean_ctor_get_uint8(v_val_101_, 1);
v___x_113_ = lean_unbox(v_val_107_);
lean_dec(v_val_107_);
v___x_114_ = lp_DbSchemaFormal_DbSchema_instDecidableEqTy(v_ty_111_, v___x_113_);
if (v___x_114_ == 0)
{
lean_object* v___x_115_; 
lean_del_object(v___x_109_);
lean_dec(v_name_103_);
lean_dec(v_val_101_);
lean_dec(v_n_83_);
v___x_115_ = lean_box(0);
return v___x_115_;
}
else
{
lean_object* v___x_116_; lean_object* v___y_118_; lean_object* v___x_125_; uint8_t v___x_126_; 
lean_inc(v_n_83_);
lean_inc(v_name_103_);
v___x_116_ = lp_DbSchemaFormal_DbSchema_widenIf(v_name_103_, v_n_83_, v_val_101_);
lean_dec(v_val_101_);
v___x_125_ = lean_unsigned_to_nat(0u);
v___x_126_ = lean_nat_dec_eq(v_n_83_, v___x_125_);
if (v___x_126_ == 0)
{
if (v_nullable_112_ == 0)
{
lean_object* v___x_127_; lean_object* v___x_128_; lean_object* v___x_129_; 
v___x_127_ = lean_alloc_ctor(5, 2, 0);
lean_ctor_set(v___x_127_, 0, v_name_103_);
lean_ctor_set(v___x_127_, 1, v_n_83_);
v___x_128_ = lean_box(0);
v___x_129_ = lean_alloc_ctor(1, 2, 0);
lean_ctor_set(v___x_129_, 0, v___x_127_);
lean_ctor_set(v___x_129_, 1, v___x_128_);
v___y_118_ = v___x_129_;
goto v___jp_117_;
}
else
{
lean_dec(v_name_103_);
lean_dec(v_n_83_);
goto v___jp_123_;
}
}
else
{
lean_dec(v_name_103_);
lean_dec(v_n_83_);
goto v___jp_123_;
}
v___jp_117_:
{
lean_object* v___x_119_; lean_object* v___x_121_; 
v___x_119_ = l_List_appendTR___redArg(v___x_116_, v___y_118_);
if (v_isShared_110_ == 0)
{
lean_ctor_set(v___x_109_, 0, v___x_119_);
v___x_121_ = v___x_109_;
goto v_reusejp_120_;
}
else
{
lean_object* v_reuseFailAlloc_122_; 
v_reuseFailAlloc_122_ = lean_alloc_ctor(1, 1, 0);
lean_ctor_set(v_reuseFailAlloc_122_, 0, v___x_119_);
v___x_121_ = v_reuseFailAlloc_122_;
goto v_reusejp_120_;
}
v_reusejp_120_:
{
return v___x_121_;
}
}
v___jp_123_:
{
lean_object* v___x_124_; 
v___x_124_ = lean_box(0);
v___y_118_ = v___x_124_;
goto v___jp_117_;
}
}
}
}
}
else
{
lean_object* v_val_131_; uint8_t v_ty_132_; uint8_t v_nullable_133_; uint8_t v___x_134_; uint8_t v___x_135_; 
v_val_131_ = lean_ctor_get(v___x_102_, 0);
lean_inc(v_val_131_);
lean_dec_ref_known(v___x_102_, 1);
v_ty_132_ = lean_ctor_get_uint8(v_val_101_, 0);
v_nullable_133_ = lean_ctor_get_uint8(v_val_101_, 1);
v___x_134_ = lean_unbox(v_val_131_);
lean_dec(v_val_131_);
v___x_135_ = lp_DbSchemaFormal_DbSchema_instDecidableEqTy(v_ty_132_, v___x_134_);
if (v___x_135_ == 0)
{
lean_object* v___x_136_; 
lean_dec(v_val_101_);
lean_dec(v_n_83_);
lean_dec_ref(v_d_81_);
v___x_136_ = lean_box(0);
return v___x_136_;
}
else
{
lean_object* v___x_137_; uint8_t v___x_138_; uint8_t v___y_140_; 
v___x_137_ = lean_unsigned_to_nat(0u);
v___x_138_ = lean_nat_dec_eq(v_n_83_, v___x_137_);
if (v___x_138_ == 0)
{
v___y_140_ = v___x_138_;
goto v___jp_139_;
}
else
{
if (v_nullable_133_ == 0)
{
v___y_140_ = v_nullable_133_;
goto v___jp_139_;
}
else
{
lean_object* v___x_143_; 
lean_dec(v_val_101_);
lean_dec(v_n_83_);
lean_dec_ref(v_d_81_);
v___x_143_ = lean_box(0);
return v___x_143_;
}
}
v___jp_139_:
{
lean_object* v_name_141_; lean_object* v___x_142_; 
v_name_141_ = lean_ctor_get(v_d_81_, 0);
lean_inc_n(v_name_141_, 2);
lean_dec_ref(v_d_81_);
lean_inc(v_n_83_);
v___x_142_ = lp_DbSchemaFormal_DbSchema_widenIf(v_name_141_, v_n_83_, v_val_101_);
lean_dec(v_val_101_);
if (v___x_138_ == 0)
{
if (v_nullable_133_ == 0)
{
v___y_93_ = v___x_142_;
v___y_94_ = v_name_141_;
goto v___jp_92_;
}
else
{
if (v___y_140_ == 0)
{
lean_dec(v_name_141_);
lean_dec(v_n_83_);
v___y_90_ = v___x_142_;
goto v___jp_89_;
}
else
{
v___y_93_ = v___x_142_;
v___y_94_ = v_name_141_;
goto v___jp_92_;
}
}
}
else
{
lean_dec(v_name_141_);
lean_dec(v_n_83_);
v___y_90_ = v___x_142_;
goto v___jp_89_;
}
}
}
}
}
v___jp_84_:
{
lean_object* v___x_87_; lean_object* v___x_88_; 
v___x_87_ = l_List_appendTR___redArg(v___y_85_, v___y_86_);
v___x_88_ = lean_alloc_ctor(1, 1, 0);
lean_ctor_set(v___x_88_, 0, v___x_87_);
return v___x_88_;
}
v___jp_89_:
{
lean_object* v___x_91_; 
v___x_91_ = lean_box(0);
v___y_85_ = v___y_90_;
v___y_86_ = v___x_91_;
goto v___jp_84_;
}
v___jp_92_:
{
lean_object* v___x_95_; lean_object* v___x_96_; lean_object* v___x_97_; 
v___x_95_ = lean_alloc_ctor(5, 2, 0);
lean_ctor_set(v___x_95_, 0, v___y_94_);
lean_ctor_set(v___x_95_, 1, v_n_83_);
v___x_96_ = lean_box(0);
v___x_97_ = lean_alloc_ctor(1, 2, 0);
lean_ctor_set(v___x_97_, 0, v___x_95_);
lean_ctor_set(v___x_97_, 1, v___x_96_);
v___y_85_ = v___y_93_;
v___y_86_ = v___x_97_;
goto v___jp_84_;
}
}
}
LEAN_EXPORT uint8_t lp_DbSchemaFormal_DbSchema_isDefaultName(lean_object* v_n_144_){
_start:
{
lean_object* v___x_145_; uint8_t v___x_146_; 
v___x_145_ = lean_unsigned_to_nat(0u);
v___x_146_ = lean_nat_dec_eq(v_n_144_, v___x_145_);
if (v___x_146_ == 0)
{
lean_object* v___x_147_; uint8_t v___x_148_; 
v___x_147_ = lean_unsigned_to_nat(1u);
v___x_148_ = lean_nat_dec_eq(v_n_144_, v___x_147_);
if (v___x_148_ == 0)
{
lean_object* v___x_149_; uint8_t v___x_150_; 
v___x_149_ = lean_unsigned_to_nat(2u);
v___x_150_ = lean_nat_dec_eq(v_n_144_, v___x_149_);
return v___x_150_;
}
else
{
return v___x_148_;
}
}
else
{
return v___x_146_;
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_isDefaultName___boxed(lean_object* v_n_151_){
_start:
{
uint8_t v_res_152_; lean_object* v_r_153_; 
v_res_152_ = lp_DbSchemaFormal_DbSchema_isDefaultName(v_n_151_);
lean_dec(v_n_151_);
v_r_153_ = lean_box(v_res_152_);
return v_r_153_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_colDefaultDrop(lean_object* v_d_154_, lean_object* v_tb_155_, lean_object* v_n_156_){
_start:
{
lean_object* v_cols_157_; lean_object* v___x_158_; 
v_cols_157_ = lean_ctor_get(v_tb_155_, 0);
lean_inc_ref(v_cols_157_);
lean_dec_ref(v_tb_155_);
lean_inc(v_n_156_);
v___x_158_ = lean_apply_1(v_cols_157_, v_n_156_);
if (lean_obj_tag(v___x_158_) == 0)
{
lean_object* v___x_159_; 
lean_dec(v_n_156_);
v___x_159_ = lean_box(0);
return v___x_159_;
}
else
{
lean_object* v_val_160_; uint8_t v___x_161_; 
v_val_160_ = lean_ctor_get(v___x_158_, 0);
lean_inc(v_val_160_);
lean_dec_ref_known(v___x_158_, 1);
v___x_161_ = lp_DbSchemaFormal_DbSchema_isDefaultName(v_n_156_);
if (v___x_161_ == 0)
{
lean_object* v___x_162_; 
lean_dec(v_val_160_);
lean_dec(v_n_156_);
v___x_162_ = lean_box(0);
return v___x_162_;
}
else
{
uint8_t v_hasDefault_163_; 
v_hasDefault_163_ = lean_ctor_get_uint8(v_val_160_, 3);
lean_dec(v_val_160_);
if (v_hasDefault_163_ == 0)
{
lean_object* v___x_164_; 
lean_dec(v_n_156_);
v___x_164_ = lean_box(0);
return v___x_164_;
}
else
{
lean_object* v_name_165_; lean_object* v___x_166_; lean_object* v___x_167_; lean_object* v___x_168_; 
v_name_165_ = lean_ctor_get(v_d_154_, 0);
lean_inc(v_name_165_);
v___x_166_ = lean_alloc_ctor(7, 2, 0);
lean_ctor_set(v___x_166_, 0, v_name_165_);
lean_ctor_set(v___x_166_, 1, v_n_156_);
v___x_167_ = lean_box(0);
v___x_168_ = lean_alloc_ctor(1, 2, 0);
lean_ctor_set(v___x_168_, 0, v___x_166_);
lean_ctor_set(v___x_168_, 1, v___x_167_);
return v___x_168_;
}
}
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_colDefaultDrop___boxed(lean_object* v_d_169_, lean_object* v_tb_170_, lean_object* v_n_171_){
_start:
{
lean_object* v_res_172_; 
v_res_172_ = lp_DbSchemaFormal_DbSchema_colDefaultDrop(v_d_169_, v_tb_170_, v_n_171_);
lean_dec_ref(v_d_169_);
return v_res_172_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_retiredAdd(lean_object* v_d_173_, lean_object* v_tb_174_, lean_object* v_n_175_){
_start:
{
lean_object* v_name_176_; lean_object* v_retired_177_; lean_object* v___x_178_; 
v_name_176_ = lean_ctor_get(v_d_173_, 0);
lean_inc(v_name_176_);
v_retired_177_ = lean_ctor_get(v_d_173_, 2);
lean_inc_ref(v_retired_177_);
lean_dec_ref(v_d_173_);
lean_inc(v_n_175_);
v___x_178_ = lean_apply_1(v_retired_177_, v_n_175_);
if (lean_obj_tag(v___x_178_) == 1)
{
lean_object* v_val_179_; lean_object* v_cols_180_; lean_object* v___x_181_; 
v_val_179_ = lean_ctor_get(v___x_178_, 0);
lean_inc(v_val_179_);
lean_dec_ref_known(v___x_178_, 1);
v_cols_180_ = lean_ctor_get(v_tb_174_, 0);
lean_inc_ref(v_cols_180_);
lean_dec_ref(v_tb_174_);
lean_inc(v_n_175_);
v___x_181_ = lean_apply_1(v_cols_180_, v_n_175_);
if (lean_obj_tag(v___x_181_) == 0)
{
lean_object* v___x_182_; uint8_t v___x_183_; lean_object* v___x_184_; lean_object* v___x_185_; 
v___x_182_ = lean_alloc_ctor(1, 2, 1);
lean_ctor_set(v___x_182_, 0, v_name_176_);
lean_ctor_set(v___x_182_, 1, v_n_175_);
v___x_183_ = lean_unbox(v_val_179_);
lean_dec(v_val_179_);
lean_ctor_set_uint8(v___x_182_, sizeof(void*)*2, v___x_183_);
v___x_184_ = lean_box(0);
v___x_185_ = lean_alloc_ctor(1, 2, 0);
lean_ctor_set(v___x_185_, 0, v___x_182_);
lean_ctor_set(v___x_185_, 1, v___x_184_);
return v___x_185_;
}
else
{
lean_object* v___x_186_; 
lean_dec(v___x_181_);
lean_dec(v_val_179_);
lean_dec(v_name_176_);
lean_dec(v_n_175_);
v___x_186_ = lean_box(0);
return v___x_186_;
}
}
else
{
lean_object* v___x_187_; 
lean_dec(v___x_178_);
lean_dec(v_name_176_);
lean_dec(v_n_175_);
lean_dec_ref(v_tb_174_);
v___x_187_ = lean_box(0);
return v___x_187_;
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_declAdd(lean_object* v_d_188_, lean_object* v_tb_189_, lean_object* v_n_190_){
_start:
{
lean_object* v___x_191_; 
lean_inc(v_n_190_);
lean_inc_ref(v_d_188_);
v___x_191_ = lp_DbSchemaFormal_DbSchema_DTable_desiredTy(v_d_188_, v_n_190_);
if (lean_obj_tag(v___x_191_) == 1)
{
lean_object* v_val_192_; lean_object* v_cols_193_; lean_object* v___x_194_; 
v_val_192_ = lean_ctor_get(v___x_191_, 0);
lean_inc(v_val_192_);
lean_dec_ref_known(v___x_191_, 1);
v_cols_193_ = lean_ctor_get(v_tb_189_, 0);
lean_inc_ref(v_cols_193_);
lean_dec_ref(v_tb_189_);
lean_inc(v_n_190_);
v___x_194_ = lean_apply_1(v_cols_193_, v_n_190_);
if (lean_obj_tag(v___x_194_) == 0)
{
lean_object* v_name_195_; lean_object* v___x_196_; uint8_t v___x_197_; lean_object* v___x_198_; lean_object* v___x_199_; 
v_name_195_ = lean_ctor_get(v_d_188_, 0);
lean_inc(v_name_195_);
lean_dec_ref(v_d_188_);
v___x_196_ = lean_alloc_ctor(1, 2, 1);
lean_ctor_set(v___x_196_, 0, v_name_195_);
lean_ctor_set(v___x_196_, 1, v_n_190_);
v___x_197_ = lean_unbox(v_val_192_);
lean_dec(v_val_192_);
lean_ctor_set_uint8(v___x_196_, sizeof(void*)*2, v___x_197_);
v___x_198_ = lean_box(0);
v___x_199_ = lean_alloc_ctor(1, 2, 0);
lean_ctor_set(v___x_199_, 0, v___x_196_);
lean_ctor_set(v___x_199_, 1, v___x_198_);
return v___x_199_;
}
else
{
lean_object* v___x_200_; 
lean_dec(v___x_194_);
lean_dec(v_val_192_);
lean_dec(v_n_190_);
lean_dec_ref(v_d_188_);
v___x_200_ = lean_box(0);
return v___x_200_;
}
}
else
{
lean_object* v___x_201_; 
lean_dec(v___x_191_);
lean_dec(v_n_190_);
lean_dec_ref(v_tb_189_);
lean_dec_ref(v_d_188_);
v___x_201_ = lean_box(0);
return v___x_201_;
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_declBackfill(lean_object* v_d_202_, lean_object* v_tb_203_, lean_object* v_n_204_){
_start:
{
lean_object* v_name_205_; lean_object* v_cols_206_; lean_object* v___x_207_; 
v_name_205_ = lean_ctor_get(v_d_202_, 0);
lean_inc(v_name_205_);
v_cols_206_ = lean_ctor_get(v_d_202_, 1);
lean_inc_ref(v_cols_206_);
lean_dec_ref(v_d_202_);
lean_inc(v_n_204_);
v___x_207_ = lean_apply_1(v_cols_206_, v_n_204_);
if (lean_obj_tag(v___x_207_) == 0)
{
lean_object* v___x_208_; 
lean_dec(v_name_205_);
lean_dec(v_n_204_);
lean_dec_ref(v_tb_203_);
v___x_208_ = lean_box(0);
return v___x_208_;
}
else
{
lean_object* v_val_209_; lean_object* v_fill_210_; 
v_val_209_ = lean_ctor_get(v___x_207_, 0);
lean_inc(v_val_209_);
lean_dec_ref_known(v___x_207_, 1);
v_fill_210_ = lean_ctor_get(v_val_209_, 0);
lean_inc(v_fill_210_);
lean_dec(v_val_209_);
if (lean_obj_tag(v_fill_210_) == 1)
{
lean_object* v_val_211_; lean_object* v_cols_212_; lean_object* v___x_214_; uint8_t v_isShared_215_; uint8_t v_isSharedCheck_223_; 
v_val_211_ = lean_ctor_get(v_fill_210_, 0);
lean_inc(v_val_211_);
lean_dec_ref_known(v_fill_210_, 1);
v_cols_212_ = lean_ctor_get(v_tb_203_, 0);
v_isSharedCheck_223_ = !lean_is_exclusive(v_tb_203_);
if (v_isSharedCheck_223_ == 0)
{
lean_object* v_unused_224_; lean_object* v_unused_225_; 
v_unused_224_ = lean_ctor_get(v_tb_203_, 2);
lean_dec(v_unused_224_);
v_unused_225_ = lean_ctor_get(v_tb_203_, 1);
lean_dec(v_unused_225_);
v___x_214_ = v_tb_203_;
v_isShared_215_ = v_isSharedCheck_223_;
goto v_resetjp_213_;
}
else
{
lean_inc(v_cols_212_);
lean_dec(v_tb_203_);
v___x_214_ = lean_box(0);
v_isShared_215_ = v_isSharedCheck_223_;
goto v_resetjp_213_;
}
v_resetjp_213_:
{
lean_object* v___x_216_; 
lean_inc(v_n_204_);
v___x_216_ = lean_apply_1(v_cols_212_, v_n_204_);
if (lean_obj_tag(v___x_216_) == 0)
{
lean_object* v___x_218_; 
if (v_isShared_215_ == 0)
{
lean_ctor_set_tag(v___x_214_, 2);
lean_ctor_set(v___x_214_, 2, v_val_211_);
lean_ctor_set(v___x_214_, 1, v_n_204_);
lean_ctor_set(v___x_214_, 0, v_name_205_);
v___x_218_ = v___x_214_;
goto v_reusejp_217_;
}
else
{
lean_object* v_reuseFailAlloc_221_; 
v_reuseFailAlloc_221_ = lean_alloc_ctor(2, 3, 0);
lean_ctor_set(v_reuseFailAlloc_221_, 0, v_name_205_);
lean_ctor_set(v_reuseFailAlloc_221_, 1, v_n_204_);
lean_ctor_set(v_reuseFailAlloc_221_, 2, v_val_211_);
v___x_218_ = v_reuseFailAlloc_221_;
goto v_reusejp_217_;
}
v_reusejp_217_:
{
lean_object* v___x_219_; lean_object* v___x_220_; 
v___x_219_ = lean_box(0);
v___x_220_ = lean_alloc_ctor(1, 2, 0);
lean_ctor_set(v___x_220_, 0, v___x_218_);
lean_ctor_set(v___x_220_, 1, v___x_219_);
return v___x_220_;
}
}
else
{
lean_object* v___x_222_; 
lean_dec(v___x_216_);
lean_del_object(v___x_214_);
lean_dec(v_val_211_);
lean_dec(v_name_205_);
lean_dec(v_n_204_);
v___x_222_ = lean_box(0);
return v___x_222_;
}
}
}
else
{
lean_object* v___x_226_; 
lean_dec(v_fill_210_);
lean_dec(v_name_205_);
lean_dec(v_n_204_);
lean_dec_ref(v_tb_203_);
v___x_226_ = lean_box(0);
return v___x_226_;
}
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_filterMapTR_go___at___00DbSchema_createCols_spec__0(lean_object* v_d_227_, lean_object* v_a_228_, lean_object* v_a_229_){
_start:
{
if (lean_obj_tag(v_a_228_) == 0)
{
lean_object* v___x_230_; 
lean_dec_ref(v_d_227_);
v___x_230_ = lean_array_to_list(v_a_229_);
return v___x_230_;
}
else
{
lean_object* v_head_231_; lean_object* v_tail_232_; lean_object* v___x_234_; uint8_t v_isShared_235_; uint8_t v_isSharedCheck_252_; 
v_head_231_ = lean_ctor_get(v_a_228_, 0);
v_tail_232_ = lean_ctor_get(v_a_228_, 1);
v_isSharedCheck_252_ = !lean_is_exclusive(v_a_228_);
if (v_isSharedCheck_252_ == 0)
{
v___x_234_ = v_a_228_;
v_isShared_235_ = v_isSharedCheck_252_;
goto v_resetjp_233_;
}
else
{
lean_inc(v_tail_232_);
lean_inc(v_head_231_);
lean_dec(v_a_228_);
v___x_234_ = lean_box(0);
v_isShared_235_ = v_isSharedCheck_252_;
goto v_resetjp_233_;
}
v_resetjp_233_:
{
lean_object* v_val_237_; lean_object* v___x_240_; 
lean_inc(v_head_231_);
lean_inc_ref(v_d_227_);
v___x_240_ = lp_DbSchemaFormal_DbSchema_DTable_desiredTy(v_d_227_, v_head_231_);
if (lean_obj_tag(v___x_240_) == 0)
{
lean_object* v_retired_241_; lean_object* v___x_242_; 
v_retired_241_ = lean_ctor_get(v_d_227_, 2);
lean_inc_ref(v_retired_241_);
lean_inc(v_head_231_);
v___x_242_ = lean_apply_1(v_retired_241_, v_head_231_);
if (lean_obj_tag(v___x_242_) == 0)
{
lean_del_object(v___x_234_);
lean_dec(v_head_231_);
v_a_228_ = v_tail_232_;
goto _start;
}
else
{
lean_object* v_val_244_; lean_object* v___x_246_; 
v_val_244_ = lean_ctor_get(v___x_242_, 0);
lean_inc(v_val_244_);
lean_dec_ref_known(v___x_242_, 1);
if (v_isShared_235_ == 0)
{
lean_ctor_set_tag(v___x_234_, 0);
lean_ctor_set(v___x_234_, 1, v_val_244_);
v___x_246_ = v___x_234_;
goto v_reusejp_245_;
}
else
{
lean_object* v_reuseFailAlloc_247_; 
v_reuseFailAlloc_247_ = lean_alloc_ctor(0, 2, 0);
lean_ctor_set(v_reuseFailAlloc_247_, 0, v_head_231_);
lean_ctor_set(v_reuseFailAlloc_247_, 1, v_val_244_);
v___x_246_ = v_reuseFailAlloc_247_;
goto v_reusejp_245_;
}
v_reusejp_245_:
{
v_val_237_ = v___x_246_;
goto v___jp_236_;
}
}
}
else
{
lean_object* v_val_248_; lean_object* v___x_250_; 
v_val_248_ = lean_ctor_get(v___x_240_, 0);
lean_inc(v_val_248_);
lean_dec_ref_known(v___x_240_, 1);
if (v_isShared_235_ == 0)
{
lean_ctor_set_tag(v___x_234_, 0);
lean_ctor_set(v___x_234_, 1, v_val_248_);
v___x_250_ = v___x_234_;
goto v_reusejp_249_;
}
else
{
lean_object* v_reuseFailAlloc_251_; 
v_reuseFailAlloc_251_ = lean_alloc_ctor(0, 2, 0);
lean_ctor_set(v_reuseFailAlloc_251_, 0, v_head_231_);
lean_ctor_set(v_reuseFailAlloc_251_, 1, v_val_248_);
v___x_250_ = v_reuseFailAlloc_251_;
goto v_reusejp_249_;
}
v_reusejp_249_:
{
v_val_237_ = v___x_250_;
goto v___jp_236_;
}
}
v___jp_236_:
{
lean_object* v___x_238_; 
v___x_238_ = lean_array_push(v_a_229_, v_val_237_);
v_a_228_ = v_tail_232_;
v_a_229_ = v___x_238_;
goto _start;
}
}
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_createCols(lean_object* v_d_255_, lean_object* v_N_256_){
_start:
{
lean_object* v___x_257_; lean_object* v___x_258_; lean_object* v___x_259_; 
v___x_257_ = l_List_range(v_N_256_);
v___x_258_ = ((lean_object*)(lp_DbSchemaFormal_DbSchema_createCols___closed__0));
v___x_259_ = lp_DbSchemaFormal_List_filterMapTR_go___at___00DbSchema_createCols_spec__0(v_d_255_, v___x_257_, v___x_258_);
return v___x_259_;
}
}
LEAN_EXPORT uint8_t lp_DbSchemaFormal_List_elem___at___00DbSchema_uniqueDrift_spec__0(lean_object* v_a_260_, lean_object* v_x_261_){
_start:
{
if (lean_obj_tag(v_x_261_) == 0)
{
uint8_t v___x_262_; 
v___x_262_ = 0;
return v___x_262_;
}
else
{
lean_object* v_head_263_; lean_object* v_tail_264_; uint8_t v___x_265_; 
v_head_263_ = lean_ctor_get(v_x_261_, 0);
v_tail_264_ = lean_ctor_get(v_x_261_, 1);
v___x_265_ = lp_DbSchemaFormal_List_beq___at___00DbSchema_step_spec__2(v_a_260_, v_head_263_);
if (v___x_265_ == 0)
{
v_x_261_ = v_tail_264_;
goto _start;
}
else
{
return v___x_265_;
}
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_elem___at___00DbSchema_uniqueDrift_spec__0___boxed(lean_object* v_a_267_, lean_object* v_x_268_){
_start:
{
uint8_t v_res_269_; lean_object* v_r_270_; 
v_res_269_ = lp_DbSchemaFormal_List_elem___at___00DbSchema_uniqueDrift_spec__0(v_a_267_, v_x_268_);
lean_dec(v_x_268_);
lean_dec(v_a_267_);
v_r_270_ = lean_box(v_res_269_);
return v_r_270_;
}
}
LEAN_EXPORT uint8_t lp_DbSchemaFormal_List_any___at___00DbSchema_uniqueDrift_spec__1(lean_object* v_tb_271_, lean_object* v_x_272_){
_start:
{
if (lean_obj_tag(v_x_272_) == 0)
{
uint8_t v___x_273_; 
v___x_273_ = 0;
return v___x_273_;
}
else
{
lean_object* v_head_274_; lean_object* v_tail_275_; lean_object* v_uniques_276_; uint8_t v___x_277_; 
v_head_274_ = lean_ctor_get(v_x_272_, 0);
v_tail_275_ = lean_ctor_get(v_x_272_, 1);
v_uniques_276_ = lean_ctor_get(v_tb_271_, 2);
v___x_277_ = lp_DbSchemaFormal_List_elem___at___00DbSchema_uniqueDrift_spec__0(v_head_274_, v_uniques_276_);
if (v___x_277_ == 0)
{
uint8_t v___x_278_; 
v___x_278_ = 1;
return v___x_278_;
}
else
{
v_x_272_ = v_tail_275_;
goto _start;
}
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_any___at___00DbSchema_uniqueDrift_spec__1___boxed(lean_object* v_tb_280_, lean_object* v_x_281_){
_start:
{
uint8_t v_res_282_; lean_object* v_r_283_; 
v_res_282_ = lp_DbSchemaFormal_List_any___at___00DbSchema_uniqueDrift_spec__1(v_tb_280_, v_x_281_);
lean_dec(v_x_281_);
lean_dec_ref(v_tb_280_);
v_r_283_ = lean_box(v_res_282_);
return v_r_283_;
}
}
LEAN_EXPORT uint8_t lp_DbSchemaFormal_DbSchema_uniqueDrift(lean_object* v_d_284_, lean_object* v_tb_285_){
_start:
{
lean_object* v_uniques_286_; uint8_t v___x_287_; 
v_uniques_286_ = lean_ctor_get(v_d_284_, 3);
v___x_287_ = lp_DbSchemaFormal_List_any___at___00DbSchema_uniqueDrift_spec__1(v_tb_285_, v_uniques_286_);
return v___x_287_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_uniqueDrift___boxed(lean_object* v_d_288_, lean_object* v_tb_289_){
_start:
{
uint8_t v_res_290_; lean_object* v_r_291_; 
v_res_290_ = lp_DbSchemaFormal_DbSchema_uniqueDrift(v_d_288_, v_tb_289_);
lean_dec_ref(v_tb_289_);
lean_dec_ref(v_d_288_);
v_r_291_ = lean_box(v_res_290_);
return v_r_291_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal___private_Init_Data_List_Impl_0__List_flatMapTR_go___at___00DbSchema_planTable_spec__2(lean_object* v_d_292_, lean_object* v_val_293_, lean_object* v_a_294_, lean_object* v_a_295_){
_start:
{
if (lean_obj_tag(v_a_294_) == 0)
{
lean_object* v___x_296_; 
lean_dec_ref(v_val_293_);
lean_dec_ref(v_d_292_);
v___x_296_ = lean_array_to_list(v_a_295_);
return v___x_296_;
}
else
{
lean_object* v_head_297_; lean_object* v_tail_298_; lean_object* v___x_299_; lean_object* v___x_300_; 
v_head_297_ = lean_ctor_get(v_a_294_, 0);
lean_inc(v_head_297_);
v_tail_298_ = lean_ctor_get(v_a_294_, 1);
lean_inc(v_tail_298_);
lean_dec_ref_known(v_a_294_, 2);
lean_inc_ref(v_val_293_);
lean_inc_ref(v_d_292_);
v___x_299_ = lp_DbSchemaFormal_DbSchema_declAdd(v_d_292_, v_val_293_, v_head_297_);
v___x_300_ = l_List_foldl___at___00Array_appendList_spec__0___redArg(v_a_295_, v___x_299_);
v_a_294_ = v_tail_298_;
v_a_295_ = v___x_300_;
goto _start;
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal___private_Init_Data_List_Impl_0__List_flatMapTR_go___at___00DbSchema_planTable_spec__0(lean_object* v_d_302_, lean_object* v_val_303_, lean_object* v_a_304_, lean_object* v_a_305_){
_start:
{
if (lean_obj_tag(v_a_304_) == 0)
{
lean_object* v___x_306_; 
lean_dec_ref(v_val_303_);
v___x_306_ = lean_array_to_list(v_a_305_);
return v___x_306_;
}
else
{
lean_object* v_head_307_; lean_object* v_tail_308_; lean_object* v___x_309_; lean_object* v___x_310_; 
v_head_307_ = lean_ctor_get(v_a_304_, 0);
lean_inc(v_head_307_);
v_tail_308_ = lean_ctor_get(v_a_304_, 1);
lean_inc(v_tail_308_);
lean_dec_ref_known(v_a_304_, 2);
lean_inc_ref(v_val_303_);
v___x_309_ = lp_DbSchemaFormal_DbSchema_colDefaultDrop(v_d_302_, v_val_303_, v_head_307_);
v___x_310_ = l_List_foldl___at___00Array_appendList_spec__0___redArg(v_a_305_, v___x_309_);
v_a_304_ = v_tail_308_;
v_a_305_ = v___x_310_;
goto _start;
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal___private_Init_Data_List_Impl_0__List_flatMapTR_go___at___00DbSchema_planTable_spec__0___boxed(lean_object* v_d_312_, lean_object* v_val_313_, lean_object* v_a_314_, lean_object* v_a_315_){
_start:
{
lean_object* v_res_316_; 
v_res_316_ = lp_DbSchemaFormal___private_Init_Data_List_Impl_0__List_flatMapTR_go___at___00DbSchema_planTable_spec__0(v_d_312_, v_val_313_, v_a_314_, v_a_315_);
lean_dec_ref(v_d_312_);
return v_res_316_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal___private_Init_Data_List_Impl_0__List_flatMapTR_go___at___00DbSchema_planTable_spec__1(lean_object* v_d_317_, lean_object* v_val_318_, lean_object* v_a_319_, lean_object* v_a_320_){
_start:
{
if (lean_obj_tag(v_a_319_) == 0)
{
lean_object* v___x_321_; 
lean_dec_ref(v_val_318_);
lean_dec_ref(v_d_317_);
v___x_321_ = lean_array_to_list(v_a_320_);
return v___x_321_;
}
else
{
lean_object* v_head_322_; lean_object* v_tail_323_; lean_object* v___x_324_; lean_object* v___x_325_; 
v_head_322_ = lean_ctor_get(v_a_319_, 0);
lean_inc(v_head_322_);
v_tail_323_ = lean_ctor_get(v_a_319_, 1);
lean_inc(v_tail_323_);
lean_dec_ref_known(v_a_319_, 2);
lean_inc_ref(v_val_318_);
lean_inc_ref(v_d_317_);
v___x_324_ = lp_DbSchemaFormal_DbSchema_retiredAdd(v_d_317_, v_val_318_, v_head_322_);
v___x_325_ = l_List_foldl___at___00Array_appendList_spec__0___redArg(v_a_320_, v___x_324_);
v_a_319_ = v_tail_323_;
v_a_320_ = v___x_325_;
goto _start;
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal___private_Init_Data_List_Impl_0__List_flatMapTR_go___at___00DbSchema_planTable_spec__3(lean_object* v_d_327_, lean_object* v_val_328_, lean_object* v_a_329_, lean_object* v_a_330_){
_start:
{
if (lean_obj_tag(v_a_329_) == 0)
{
lean_object* v___x_331_; 
lean_dec_ref(v_val_328_);
lean_dec_ref(v_d_327_);
v___x_331_ = lean_array_to_list(v_a_330_);
return v___x_331_;
}
else
{
lean_object* v_head_332_; lean_object* v_tail_333_; lean_object* v___x_334_; lean_object* v___x_335_; 
v_head_332_ = lean_ctor_get(v_a_329_, 0);
lean_inc(v_head_332_);
v_tail_333_ = lean_ctor_get(v_a_329_, 1);
lean_inc(v_tail_333_);
lean_dec_ref_known(v_a_329_, 2);
lean_inc_ref(v_val_328_);
lean_inc_ref(v_d_327_);
v___x_334_ = lp_DbSchemaFormal_DbSchema_declBackfill(v_d_327_, v_val_328_, v_head_332_);
v___x_335_ = l_List_foldl___at___00Array_appendList_spec__0___redArg(v_a_330_, v___x_334_);
v_a_329_ = v_tail_333_;
v_a_330_ = v___x_335_;
goto _start;
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_planTable(lean_object* v_N_339_, lean_object* v_d_340_, lean_object* v_db_341_){
_start:
{
lean_object* v_tables_342_; lean_object* v___x_344_; uint8_t v_isShared_345_; uint8_t v_isSharedCheck_379_; 
v_tables_342_ = lean_ctor_get(v_db_341_, 0);
v_isSharedCheck_379_ = !lean_is_exclusive(v_db_341_);
if (v_isSharedCheck_379_ == 0)
{
lean_object* v_unused_380_; 
v_unused_380_ = lean_ctor_get(v_db_341_, 1);
lean_dec(v_unused_380_);
v___x_344_ = v_db_341_;
v_isShared_345_ = v_isSharedCheck_379_;
goto v_resetjp_343_;
}
else
{
lean_inc(v_tables_342_);
lean_dec(v_db_341_);
v___x_344_ = lean_box(0);
v_isShared_345_ = v_isSharedCheck_379_;
goto v_resetjp_343_;
}
v_resetjp_343_:
{
lean_object* v_name_346_; lean_object* v_uniques_347_; lean_object* v___x_348_; 
v_name_346_ = lean_ctor_get(v_d_340_, 0);
v_uniques_347_ = lean_ctor_get(v_d_340_, 3);
lean_inc(v_name_346_);
v___x_348_ = lean_apply_1(v_tables_342_, v_name_346_);
if (lean_obj_tag(v___x_348_) == 0)
{
lean_object* v___x_349_; lean_object* v___x_350_; lean_object* v___x_351_; lean_object* v___x_353_; 
lean_inc(v_uniques_347_);
lean_inc(v_name_346_);
v___x_349_ = lp_DbSchemaFormal_DbSchema_createCols(v_d_340_, v_N_339_);
v___x_350_ = lean_alloc_ctor(0, 3, 0);
lean_ctor_set(v___x_350_, 0, v_name_346_);
lean_ctor_set(v___x_350_, 1, v___x_349_);
lean_ctor_set(v___x_350_, 2, v_uniques_347_);
v___x_351_ = lean_box(0);
if (v_isShared_345_ == 0)
{
lean_ctor_set_tag(v___x_344_, 1);
lean_ctor_set(v___x_344_, 1, v___x_351_);
lean_ctor_set(v___x_344_, 0, v___x_350_);
v___x_353_ = v___x_344_;
goto v_reusejp_352_;
}
else
{
lean_object* v_reuseFailAlloc_355_; 
v_reuseFailAlloc_355_ = lean_alloc_ctor(1, 2, 0);
lean_ctor_set(v_reuseFailAlloc_355_, 0, v___x_350_);
lean_ctor_set(v_reuseFailAlloc_355_, 1, v___x_351_);
v___x_353_ = v_reuseFailAlloc_355_;
goto v_reusejp_352_;
}
v_reusejp_352_:
{
lean_object* v___x_354_; 
v___x_354_ = lean_alloc_ctor(1, 1, 0);
lean_ctor_set(v___x_354_, 0, v___x_353_);
return v___x_354_;
}
}
else
{
lean_object* v_val_356_; uint8_t v___x_357_; 
lean_del_object(v___x_344_);
v_val_356_ = lean_ctor_get(v___x_348_, 0);
lean_inc(v_val_356_);
lean_dec_ref_known(v___x_348_, 1);
v___x_357_ = lp_DbSchemaFormal_DbSchema_uniqueDrift(v_d_340_, v_val_356_);
if (v___x_357_ == 0)
{
lean_object* v___x_358_; lean_object* v___x_359_; lean_object* v___x_360_; 
v___x_358_ = l_List_range(v_N_339_);
lean_inc(v_val_356_);
lean_inc_ref(v_d_340_);
v___x_359_ = lean_alloc_closure((void*)(lp_DbSchemaFormal_DbSchema_colRepair), 3, 2);
lean_closure_set(v___x_359_, 0, v_d_340_);
lean_closure_set(v___x_359_, 1, v_val_356_);
lean_inc(v___x_358_);
v___x_360_ = lp_DbSchemaFormal_DbSchema_collect___redArg(v___x_358_, v___x_359_);
if (lean_obj_tag(v___x_360_) == 0)
{
lean_dec(v___x_358_);
lean_dec(v_val_356_);
lean_dec_ref(v_d_340_);
return v___x_360_;
}
else
{
lean_object* v_val_361_; lean_object* v___x_363_; uint8_t v_isShared_364_; uint8_t v_isSharedCheck_377_; 
v_val_361_ = lean_ctor_get(v___x_360_, 0);
v_isSharedCheck_377_ = !lean_is_exclusive(v___x_360_);
if (v_isSharedCheck_377_ == 0)
{
v___x_363_ = v___x_360_;
v_isShared_364_ = v_isSharedCheck_377_;
goto v_resetjp_362_;
}
else
{
lean_inc(v_val_361_);
lean_dec(v___x_360_);
v___x_363_ = lean_box(0);
v_isShared_364_ = v_isSharedCheck_377_;
goto v_resetjp_362_;
}
v_resetjp_362_:
{
lean_object* v___x_365_; lean_object* v___x_366_; lean_object* v___x_367_; lean_object* v___x_368_; lean_object* v___x_369_; lean_object* v___x_370_; lean_object* v___x_371_; lean_object* v___x_372_; lean_object* v___x_373_; lean_object* v___x_375_; 
v___x_365_ = ((lean_object*)(lp_DbSchemaFormal_DbSchema_planTable___closed__0));
lean_inc_n(v___x_358_, 3);
lean_inc_n(v_val_356_, 3);
v___x_366_ = lp_DbSchemaFormal___private_Init_Data_List_Impl_0__List_flatMapTR_go___at___00DbSchema_planTable_spec__0(v_d_340_, v_val_356_, v___x_358_, v___x_365_);
v___x_367_ = l_List_appendTR___redArg(v_val_361_, v___x_366_);
lean_inc_ref_n(v_d_340_, 2);
v___x_368_ = lp_DbSchemaFormal___private_Init_Data_List_Impl_0__List_flatMapTR_go___at___00DbSchema_planTable_spec__1(v_d_340_, v_val_356_, v___x_358_, v___x_365_);
v___x_369_ = l_List_appendTR___redArg(v___x_367_, v___x_368_);
v___x_370_ = lp_DbSchemaFormal___private_Init_Data_List_Impl_0__List_flatMapTR_go___at___00DbSchema_planTable_spec__2(v_d_340_, v_val_356_, v___x_358_, v___x_365_);
v___x_371_ = l_List_appendTR___redArg(v___x_369_, v___x_370_);
v___x_372_ = lp_DbSchemaFormal___private_Init_Data_List_Impl_0__List_flatMapTR_go___at___00DbSchema_planTable_spec__3(v_d_340_, v_val_356_, v___x_358_, v___x_365_);
v___x_373_ = l_List_appendTR___redArg(v___x_371_, v___x_372_);
if (v_isShared_364_ == 0)
{
lean_ctor_set(v___x_363_, 0, v___x_373_);
v___x_375_ = v___x_363_;
goto v_reusejp_374_;
}
else
{
lean_object* v_reuseFailAlloc_376_; 
v_reuseFailAlloc_376_ = lean_alloc_ctor(1, 1, 0);
lean_ctor_set(v_reuseFailAlloc_376_, 0, v___x_373_);
v___x_375_ = v_reuseFailAlloc_376_;
goto v_reusejp_374_;
}
v_reusejp_374_:
{
return v___x_375_;
}
}
}
}
else
{
lean_object* v___x_378_; 
lean_dec(v_val_356_);
lean_dec_ref(v_d_340_);
lean_dec(v_N_339_);
v___x_378_ = lean_box(0);
return v___x_378_;
}
}
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_planTables___lam__0(lean_object* v_N_381_, lean_object* v_db_382_, lean_object* v_x_383_){
_start:
{
lean_object* v___x_384_; 
v___x_384_ = lp_DbSchemaFormal_DbSchema_planTable(v_N_381_, v_x_383_, v_db_382_);
return v___x_384_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_planTables(lean_object* v_N_385_, lean_object* v_decl_386_, lean_object* v_db_387_){
_start:
{
lean_object* v___f_388_; lean_object* v___x_389_; 
v___f_388_ = lean_alloc_closure((void*)(lp_DbSchemaFormal_DbSchema_planTables___lam__0), 3, 2);
lean_closure_set(v___f_388_, 0, v_N_385_);
lean_closure_set(v___f_388_, 1, v_db_387_);
v___x_389_ = lp_DbSchemaFormal_DbSchema_collect___redArg(v_decl_386_, v___f_388_);
return v___x_389_;
}
}
LEAN_EXPORT uint8_t lp_DbSchemaFormal_List_any___at___00DbSchema_indexPresent_spec__0(lean_object* v_t_390_, lean_object* v_cols_391_, lean_object* v_x_392_){
_start:
{
if (lean_obj_tag(v_x_392_) == 0)
{
uint8_t v___x_393_; 
v___x_393_ = 0;
return v___x_393_;
}
else
{
lean_object* v_head_394_; lean_object* v_tail_395_; lean_object* v_table_396_; lean_object* v_cols_397_; uint8_t v_valid_398_; uint8_t v___x_399_; 
v_head_394_ = lean_ctor_get(v_x_392_, 0);
v_tail_395_ = lean_ctor_get(v_x_392_, 1);
v_table_396_ = lean_ctor_get(v_head_394_, 0);
v_cols_397_ = lean_ctor_get(v_head_394_, 1);
v_valid_398_ = lean_ctor_get_uint8(v_head_394_, sizeof(void*)*2);
v___x_399_ = lean_nat_dec_eq(v_table_396_, v_t_390_);
if (v___x_399_ == 0)
{
v_x_392_ = v_tail_395_;
goto _start;
}
else
{
uint8_t v___x_401_; 
v___x_401_ = lp_DbSchemaFormal_List_beq___at___00DbSchema_step_spec__2(v_cols_397_, v_cols_391_);
if (v___x_401_ == 0)
{
v_x_392_ = v_tail_395_;
goto _start;
}
else
{
if (v_valid_398_ == 0)
{
v_x_392_ = v_tail_395_;
goto _start;
}
else
{
return v_valid_398_;
}
}
}
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_any___at___00DbSchema_indexPresent_spec__0___boxed(lean_object* v_t_404_, lean_object* v_cols_405_, lean_object* v_x_406_){
_start:
{
uint8_t v_res_407_; lean_object* v_r_408_; 
v_res_407_ = lp_DbSchemaFormal_List_any___at___00DbSchema_indexPresent_spec__0(v_t_404_, v_cols_405_, v_x_406_);
lean_dec(v_x_406_);
lean_dec(v_cols_405_);
lean_dec(v_t_404_);
v_r_408_ = lean_box(v_res_407_);
return v_r_408_;
}
}
LEAN_EXPORT uint8_t lp_DbSchemaFormal_DbSchema_indexPresent(lean_object* v_db_409_, lean_object* v_t_410_, lean_object* v_cols_411_){
_start:
{
lean_object* v_indexes_412_; uint8_t v___x_413_; 
v_indexes_412_ = lean_ctor_get(v_db_409_, 1);
v___x_413_ = lp_DbSchemaFormal_List_any___at___00DbSchema_indexPresent_spec__0(v_t_410_, v_cols_411_, v_indexes_412_);
return v___x_413_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_indexPresent___boxed(lean_object* v_db_414_, lean_object* v_t_415_, lean_object* v_cols_416_){
_start:
{
uint8_t v_res_417_; lean_object* v_r_418_; 
v_res_417_ = lp_DbSchemaFormal_DbSchema_indexPresent(v_db_414_, v_t_415_, v_cols_416_);
lean_dec(v_cols_416_);
lean_dec(v_t_415_);
lean_dec_ref(v_db_414_);
v_r_418_ = lean_box(v_res_417_);
return v_r_418_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_filterMapTR_go___at___00DbSchema_planIndexes_spec__1(lean_object* v_d_419_, lean_object* v_db_420_, lean_object* v_a_421_, lean_object* v_a_422_){
_start:
{
if (lean_obj_tag(v_a_421_) == 0)
{
lean_object* v___x_423_; 
v___x_423_ = lean_array_to_list(v_a_422_);
return v___x_423_;
}
else
{
lean_object* v_head_424_; lean_object* v_tail_425_; lean_object* v___x_427_; uint8_t v_isShared_428_; uint8_t v_isSharedCheck_437_; 
v_head_424_ = lean_ctor_get(v_a_421_, 0);
v_tail_425_ = lean_ctor_get(v_a_421_, 1);
v_isSharedCheck_437_ = !lean_is_exclusive(v_a_421_);
if (v_isSharedCheck_437_ == 0)
{
v___x_427_ = v_a_421_;
v_isShared_428_ = v_isSharedCheck_437_;
goto v_resetjp_426_;
}
else
{
lean_inc(v_tail_425_);
lean_inc(v_head_424_);
lean_dec(v_a_421_);
v___x_427_ = lean_box(0);
v_isShared_428_ = v_isSharedCheck_437_;
goto v_resetjp_426_;
}
v_resetjp_426_:
{
lean_object* v_name_429_; uint8_t v___x_430_; 
v_name_429_ = lean_ctor_get(v_d_419_, 0);
v___x_430_ = lp_DbSchemaFormal_DbSchema_indexPresent(v_db_420_, v_name_429_, v_head_424_);
if (v___x_430_ == 0)
{
lean_object* v___x_432_; 
lean_inc(v_name_429_);
if (v_isShared_428_ == 0)
{
lean_ctor_set_tag(v___x_427_, 3);
lean_ctor_set(v___x_427_, 1, v_head_424_);
lean_ctor_set(v___x_427_, 0, v_name_429_);
v___x_432_ = v___x_427_;
goto v_reusejp_431_;
}
else
{
lean_object* v_reuseFailAlloc_435_; 
v_reuseFailAlloc_435_ = lean_alloc_ctor(3, 2, 0);
lean_ctor_set(v_reuseFailAlloc_435_, 0, v_name_429_);
lean_ctor_set(v_reuseFailAlloc_435_, 1, v_head_424_);
v___x_432_ = v_reuseFailAlloc_435_;
goto v_reusejp_431_;
}
v_reusejp_431_:
{
lean_object* v___x_433_; 
v___x_433_ = lean_array_push(v_a_422_, v___x_432_);
v_a_421_ = v_tail_425_;
v_a_422_ = v___x_433_;
goto _start;
}
}
else
{
lean_del_object(v___x_427_);
lean_dec(v_head_424_);
v_a_421_ = v_tail_425_;
goto _start;
}
}
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_filterMapTR_go___at___00DbSchema_planIndexes_spec__1___boxed(lean_object* v_d_438_, lean_object* v_db_439_, lean_object* v_a_440_, lean_object* v_a_441_){
_start:
{
lean_object* v_res_442_; 
v_res_442_ = lp_DbSchemaFormal_List_filterMapTR_go___at___00DbSchema_planIndexes_spec__1(v_d_438_, v_db_439_, v_a_440_, v_a_441_);
lean_dec_ref(v_db_439_);
lean_dec_ref(v_d_438_);
return v_res_442_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal___private_Init_Data_List_Impl_0__List_flatMapTR_go___at___00DbSchema_planIndexes_spec__4(lean_object* v_db_443_, lean_object* v_a_444_, lean_object* v_a_445_){
_start:
{
if (lean_obj_tag(v_a_444_) == 0)
{
lean_object* v___x_446_; 
v___x_446_ = lean_array_to_list(v_a_445_);
return v___x_446_;
}
else
{
lean_object* v_head_447_; lean_object* v_tail_448_; lean_object* v_indexes_449_; lean_object* v___x_450_; lean_object* v___x_451_; lean_object* v___x_452_; 
v_head_447_ = lean_ctor_get(v_a_444_, 0);
lean_inc(v_head_447_);
v_tail_448_ = lean_ctor_get(v_a_444_, 1);
lean_inc(v_tail_448_);
lean_dec_ref_known(v_a_444_, 2);
v_indexes_449_ = lean_ctor_get(v_head_447_, 4);
lean_inc(v_indexes_449_);
v___x_450_ = ((lean_object*)(lp_DbSchemaFormal_DbSchema_planTable___closed__0));
v___x_451_ = lp_DbSchemaFormal_List_filterMapTR_go___at___00DbSchema_planIndexes_spec__1(v_head_447_, v_db_443_, v_indexes_449_, v___x_450_);
lean_dec(v_head_447_);
v___x_452_ = l_List_foldl___at___00Array_appendList_spec__0___redArg(v_a_445_, v___x_451_);
v_a_444_ = v_tail_448_;
v_a_445_ = v___x_452_;
goto _start;
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal___private_Init_Data_List_Impl_0__List_flatMapTR_go___at___00DbSchema_planIndexes_spec__4___boxed(lean_object* v_db_454_, lean_object* v_a_455_, lean_object* v_a_456_){
_start:
{
lean_object* v_res_457_; 
v_res_457_ = lp_DbSchemaFormal___private_Init_Data_List_Impl_0__List_flatMapTR_go___at___00DbSchema_planIndexes_spec__4(v_db_454_, v_a_455_, v_a_456_);
lean_dec_ref(v_db_454_);
return v_res_457_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_mapTR_loop___at___00DbSchema_planIndexes_spec__3(lean_object* v_a_458_, lean_object* v_a_459_){
_start:
{
if (lean_obj_tag(v_a_458_) == 0)
{
lean_object* v___x_460_; 
v___x_460_ = l_List_reverse___redArg(v_a_459_);
return v___x_460_;
}
else
{
lean_object* v_head_461_; lean_object* v_tail_462_; lean_object* v___x_464_; uint8_t v_isShared_465_; uint8_t v_isSharedCheck_473_; 
v_head_461_ = lean_ctor_get(v_a_458_, 0);
v_tail_462_ = lean_ctor_get(v_a_458_, 1);
v_isSharedCheck_473_ = !lean_is_exclusive(v_a_458_);
if (v_isSharedCheck_473_ == 0)
{
v___x_464_ = v_a_458_;
v_isShared_465_ = v_isSharedCheck_473_;
goto v_resetjp_463_;
}
else
{
lean_inc(v_tail_462_);
lean_inc(v_head_461_);
lean_dec(v_a_458_);
v___x_464_ = lean_box(0);
v_isShared_465_ = v_isSharedCheck_473_;
goto v_resetjp_463_;
}
v_resetjp_463_:
{
lean_object* v_table_466_; lean_object* v_cols_467_; lean_object* v___x_468_; lean_object* v___x_470_; 
v_table_466_ = lean_ctor_get(v_head_461_, 0);
lean_inc(v_table_466_);
v_cols_467_ = lean_ctor_get(v_head_461_, 1);
lean_inc(v_cols_467_);
lean_dec(v_head_461_);
v___x_468_ = lean_alloc_ctor(4, 2, 0);
lean_ctor_set(v___x_468_, 0, v_table_466_);
lean_ctor_set(v___x_468_, 1, v_cols_467_);
if (v_isShared_465_ == 0)
{
lean_ctor_set(v___x_464_, 1, v_a_459_);
lean_ctor_set(v___x_464_, 0, v___x_468_);
v___x_470_ = v___x_464_;
goto v_reusejp_469_;
}
else
{
lean_object* v_reuseFailAlloc_472_; 
v_reuseFailAlloc_472_ = lean_alloc_ctor(1, 2, 0);
lean_ctor_set(v_reuseFailAlloc_472_, 0, v___x_468_);
lean_ctor_set(v_reuseFailAlloc_472_, 1, v_a_459_);
v___x_470_ = v_reuseFailAlloc_472_;
goto v_reusejp_469_;
}
v_reusejp_469_:
{
v_a_458_ = v_tail_462_;
v_a_459_ = v___x_470_;
goto _start;
}
}
}
}
}
LEAN_EXPORT uint8_t lp_DbSchemaFormal_List_any___at___00DbSchema_planIndexes_spec__0(lean_object* v_ix_474_, lean_object* v_x_475_){
_start:
{
if (lean_obj_tag(v_x_475_) == 0)
{
uint8_t v___x_476_; 
v___x_476_ = 0;
return v___x_476_;
}
else
{
lean_object* v_head_477_; lean_object* v_tail_478_; lean_object* v_name_479_; lean_object* v_table_480_; uint8_t v___x_481_; 
v_head_477_ = lean_ctor_get(v_x_475_, 0);
v_tail_478_ = lean_ctor_get(v_x_475_, 1);
v_name_479_ = lean_ctor_get(v_head_477_, 0);
v_table_480_ = lean_ctor_get(v_ix_474_, 0);
v___x_481_ = lean_nat_dec_eq(v_name_479_, v_table_480_);
if (v___x_481_ == 0)
{
v_x_475_ = v_tail_478_;
goto _start;
}
else
{
return v___x_481_;
}
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_any___at___00DbSchema_planIndexes_spec__0___boxed(lean_object* v_ix_483_, lean_object* v_x_484_){
_start:
{
uint8_t v_res_485_; lean_object* v_r_486_; 
v_res_485_ = lp_DbSchemaFormal_List_any___at___00DbSchema_planIndexes_spec__0(v_ix_483_, v_x_484_);
lean_dec(v_x_484_);
lean_dec_ref(v_ix_483_);
v_r_486_ = lean_box(v_res_485_);
return v_r_486_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_filterTR_loop___at___00DbSchema_planIndexes_spec__2(lean_object* v_decl_487_, lean_object* v_a_488_, lean_object* v_a_489_){
_start:
{
if (lean_obj_tag(v_a_488_) == 0)
{
lean_object* v___x_490_; 
v___x_490_ = l_List_reverse___redArg(v_a_489_);
return v___x_490_;
}
else
{
lean_object* v_head_491_; uint8_t v_valid_492_; 
v_head_491_ = lean_ctor_get(v_a_488_, 0);
v_valid_492_ = lean_ctor_get_uint8(v_head_491_, sizeof(void*)*2);
if (v_valid_492_ == 0)
{
lean_object* v_tail_493_; lean_object* v___x_495_; uint8_t v_isShared_496_; uint8_t v_isSharedCheck_503_; 
lean_inc(v_head_491_);
v_tail_493_ = lean_ctor_get(v_a_488_, 1);
v_isSharedCheck_503_ = !lean_is_exclusive(v_a_488_);
if (v_isSharedCheck_503_ == 0)
{
lean_object* v_unused_504_; 
v_unused_504_ = lean_ctor_get(v_a_488_, 0);
lean_dec(v_unused_504_);
v___x_495_ = v_a_488_;
v_isShared_496_ = v_isSharedCheck_503_;
goto v_resetjp_494_;
}
else
{
lean_inc(v_tail_493_);
lean_dec(v_a_488_);
v___x_495_ = lean_box(0);
v_isShared_496_ = v_isSharedCheck_503_;
goto v_resetjp_494_;
}
v_resetjp_494_:
{
uint8_t v___x_497_; 
v___x_497_ = lp_DbSchemaFormal_List_any___at___00DbSchema_planIndexes_spec__0(v_head_491_, v_decl_487_);
if (v___x_497_ == 0)
{
lean_del_object(v___x_495_);
lean_dec(v_head_491_);
v_a_488_ = v_tail_493_;
goto _start;
}
else
{
lean_object* v___x_500_; 
if (v_isShared_496_ == 0)
{
lean_ctor_set(v___x_495_, 1, v_a_489_);
v___x_500_ = v___x_495_;
goto v_reusejp_499_;
}
else
{
lean_object* v_reuseFailAlloc_502_; 
v_reuseFailAlloc_502_ = lean_alloc_ctor(1, 2, 0);
lean_ctor_set(v_reuseFailAlloc_502_, 0, v_head_491_);
lean_ctor_set(v_reuseFailAlloc_502_, 1, v_a_489_);
v___x_500_ = v_reuseFailAlloc_502_;
goto v_reusejp_499_;
}
v_reusejp_499_:
{
v_a_488_ = v_tail_493_;
v_a_489_ = v___x_500_;
goto _start;
}
}
}
}
else
{
lean_object* v_tail_505_; 
v_tail_505_ = lean_ctor_get(v_a_488_, 1);
lean_inc(v_tail_505_);
lean_dec_ref_known(v_a_488_, 2);
v_a_488_ = v_tail_505_;
goto _start;
}
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_filterTR_loop___at___00DbSchema_planIndexes_spec__2___boxed(lean_object* v_decl_507_, lean_object* v_a_508_, lean_object* v_a_509_){
_start:
{
lean_object* v_res_510_; 
v_res_510_ = lp_DbSchemaFormal_List_filterTR_loop___at___00DbSchema_planIndexes_spec__2(v_decl_507_, v_a_508_, v_a_509_);
lean_dec(v_decl_507_);
return v_res_510_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_planIndexes(lean_object* v_decl_511_, lean_object* v_db_512_){
_start:
{
lean_object* v_indexes_513_; lean_object* v___x_514_; lean_object* v___x_515_; lean_object* v___x_516_; lean_object* v___x_517_; lean_object* v___x_518_; lean_object* v___x_519_; 
v_indexes_513_ = lean_ctor_get(v_db_512_, 1);
v___x_514_ = lean_box(0);
lean_inc(v_indexes_513_);
v___x_515_ = lp_DbSchemaFormal_List_filterTR_loop___at___00DbSchema_planIndexes_spec__2(v_decl_511_, v_indexes_513_, v___x_514_);
v___x_516_ = lp_DbSchemaFormal_List_mapTR_loop___at___00DbSchema_planIndexes_spec__3(v___x_515_, v___x_514_);
v___x_517_ = ((lean_object*)(lp_DbSchemaFormal_DbSchema_planTable___closed__0));
v___x_518_ = lp_DbSchemaFormal___private_Init_Data_List_Impl_0__List_flatMapTR_go___at___00DbSchema_planIndexes_spec__4(v_db_512_, v_decl_511_, v___x_517_);
lean_dec_ref(v_db_512_);
v___x_519_ = l_List_appendTR___redArg(v___x_516_, v___x_518_);
return v___x_519_;
}
}
LEAN_EXPORT uint8_t lp_DbSchemaFormal_List_any___at___00DbSchema_planIndexOnly_spec__0(lean_object* v_db_520_, lean_object* v_x_521_){
_start:
{
if (lean_obj_tag(v_x_521_) == 0)
{
uint8_t v___x_522_; 
lean_dec_ref(v_db_520_);
v___x_522_ = 0;
return v___x_522_;
}
else
{
lean_object* v_head_523_; lean_object* v_tail_524_; lean_object* v_tables_525_; lean_object* v_name_526_; lean_object* v___x_527_; 
v_head_523_ = lean_ctor_get(v_x_521_, 0);
lean_inc(v_head_523_);
v_tail_524_ = lean_ctor_get(v_x_521_, 1);
lean_inc(v_tail_524_);
lean_dec_ref_known(v_x_521_, 2);
v_tables_525_ = lean_ctor_get(v_db_520_, 0);
v_name_526_ = lean_ctor_get(v_head_523_, 0);
lean_inc(v_name_526_);
lean_dec(v_head_523_);
lean_inc_ref(v_tables_525_);
v___x_527_ = lean_apply_1(v_tables_525_, v_name_526_);
if (lean_obj_tag(v___x_527_) == 0)
{
uint8_t v___x_528_; 
lean_dec(v_tail_524_);
lean_dec_ref(v_db_520_);
v___x_528_ = 1;
return v___x_528_;
}
else
{
lean_dec_ref_known(v___x_527_, 1);
v_x_521_ = v_tail_524_;
goto _start;
}
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_List_any___at___00DbSchema_planIndexOnly_spec__0___boxed(lean_object* v_db_530_, lean_object* v_x_531_){
_start:
{
uint8_t v_res_532_; lean_object* v_r_533_; 
v_res_532_ = lp_DbSchemaFormal_List_any___at___00DbSchema_planIndexOnly_spec__0(v_db_530_, v_x_531_);
v_r_533_ = lean_box(v_res_532_);
return v_r_533_;
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_planIndexOnly(lean_object* v_decl_534_, lean_object* v_db_535_){
_start:
{
uint8_t v___x_536_; 
lean_inc(v_decl_534_);
lean_inc_ref(v_db_535_);
v___x_536_ = lp_DbSchemaFormal_List_any___at___00DbSchema_planIndexOnly_spec__0(v_db_535_, v_decl_534_);
if (v___x_536_ == 0)
{
lean_object* v___x_537_; lean_object* v___x_538_; 
v___x_537_ = lp_DbSchemaFormal_DbSchema_planIndexes(v_decl_534_, v_db_535_);
v___x_538_ = lean_alloc_ctor(1, 1, 0);
lean_ctor_set(v___x_538_, 0, v___x_537_);
return v___x_538_;
}
else
{
lean_object* v___x_539_; 
lean_dec_ref(v_db_535_);
lean_dec(v_decl_534_);
v___x_539_ = lean_box(0);
return v___x_539_;
}
}
}
LEAN_EXPORT lean_object* lp_DbSchemaFormal_DbSchema_planAll(lean_object* v_N_540_, lean_object* v_decl_541_, lean_object* v_db_542_){
_start:
{
lean_object* v___x_543_; 
lean_inc_ref(v_db_542_);
lean_inc(v_decl_541_);
v___x_543_ = lp_DbSchemaFormal_DbSchema_planTables(v_N_540_, v_decl_541_, v_db_542_);
if (lean_obj_tag(v___x_543_) == 0)
{
lean_dec_ref(v_db_542_);
lean_dec(v_decl_541_);
return v___x_543_;
}
else
{
lean_object* v_val_544_; lean_object* v___x_546_; uint8_t v_isShared_547_; uint8_t v_isSharedCheck_553_; 
v_val_544_ = lean_ctor_get(v___x_543_, 0);
v_isSharedCheck_553_ = !lean_is_exclusive(v___x_543_);
if (v_isSharedCheck_553_ == 0)
{
v___x_546_ = v___x_543_;
v_isShared_547_ = v_isSharedCheck_553_;
goto v_resetjp_545_;
}
else
{
lean_inc(v_val_544_);
lean_dec(v___x_543_);
v___x_546_ = lean_box(0);
v_isShared_547_ = v_isSharedCheck_553_;
goto v_resetjp_545_;
}
v_resetjp_545_:
{
lean_object* v___x_548_; lean_object* v___x_549_; lean_object* v___x_551_; 
v___x_548_ = lp_DbSchemaFormal_DbSchema_planIndexes(v_decl_541_, v_db_542_);
v___x_549_ = l_List_appendTR___redArg(v_val_544_, v___x_548_);
if (v_isShared_547_ == 0)
{
lean_ctor_set(v___x_546_, 0, v___x_549_);
v___x_551_ = v___x_546_;
goto v_reusejp_550_;
}
else
{
lean_object* v_reuseFailAlloc_552_; 
v_reuseFailAlloc_552_ = lean_alloc_ctor(1, 1, 0);
lean_ctor_set(v_reuseFailAlloc_552_, 0, v___x_549_);
v___x_551_ = v_reuseFailAlloc_552_;
goto v_reusejp_550_;
}
v_reusejp_550_:
{
return v___x_551_;
}
}
}
}
}
lean_object* initialize_Init(uint8_t builtin);
lean_object* initialize_Init(uint8_t builtin);
lean_object* initialize_DbSchemaFormal_DbSchema_Contract(uint8_t builtin);
void lean_initialize_runtime_module();
static bool _G_initialized = false;
LEAN_EXPORT lean_object* initialize_DbSchemaFormal_DbSchema_Plan(uint8_t builtin) {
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
res = initialize_DbSchemaFormal_DbSchema_Contract(builtin);
if (lean_io_result_is_error(res)) return res;
lean_dec_ref(res);
return lean_io_result_mk_ok(lean_box(0));
}
#ifdef __cplusplus
}
#endif
