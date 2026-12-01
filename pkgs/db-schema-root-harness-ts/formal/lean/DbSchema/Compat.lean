import DbSchema.Model

namespace DbSchema

def RowLE (r r' : Row) : Prop := ∀ n v, r n = some v → r' n = some v

def RowsLE : List Row → List Row → Prop
  | [], [] => True
  | r :: rs, r' :: rs' => RowLE r r' ∧ RowsLE rs rs'
  | _, _ => False

theorem RowLE.refl (r : Row) : RowLE r r := fun _ _ h => h

theorem RowLE.trans {a b c : Row} (h1 : RowLE a b) (h2 : RowLE b c) : RowLE a c :=
  fun n v h => h2 n v (h1 n v h)

theorem RowsLE.refl : ∀ rs : List Row, RowsLE rs rs
  | [] => trivial
  | r :: rs => ⟨RowLE.refl r, RowsLE.refl rs⟩

theorem RowsLE.trans : ∀ {a b c : List Row}, RowsLE a b → RowsLE b c → RowsLE a c
  | [], [], [], _, _ => trivial
  | _ :: _, _ :: _, _ :: _, ⟨h1, h2⟩, ⟨h3, h4⟩ =>
      ⟨RowLE.trans h1 h3, RowsLE.trans h2 h4⟩
  | [], [], _ :: _, _, h => False.elim h
  | [], _ :: _, _, h, _ => False.elim h
  | _ :: _, [], _, h, _ => False.elim h
  | _ :: _, _ :: _, [], _, h => False.elim h

theorem RowsLE.length_eq : ∀ {a b : List Row}, RowsLE a b → a.length = b.length
  | [], [], _ => rfl
  | _ :: as, _ :: bs, ⟨_, h⟩ => by simp [RowsLE.length_eq h]
  | [], _ :: _, h => False.elim h
  | _ :: _, [], h => False.elim h

def TableRefines (tb tb' : Table) : Prop :=
  (∀ n col, tb.cols n = some col →
      ∃ col', tb'.cols n = some col' ∧ col'.ty = col.ty
        ∧ (col.nullable = true → col'.nullable = true))
  ∧ (∀ n col', tb'.cols n = some col' → tb.cols n = none → col'.nullable = true)
  ∧ RowsLE tb.rows tb'.rows
  ∧ tb.uniques = tb'.uniques

theorem TableRefines.refl (tb : Table) : TableRefines tb tb :=
  ⟨fun _ col h => ⟨col, h, rfl, id⟩, fun _ col' h0 h1 => by simp [h0] at h1, RowsLE.refl _, rfl⟩

theorem TableRefines.trans {a b c : Table} (h1 : TableRefines a b) (h2 : TableRefines b c) :
    TableRefines a c := by
  obtain ⟨r1, w1, d1, u1⟩ := h1
  obtain ⟨r2, w2, d2, u2⟩ := h2
  refine ⟨?_, ?_, RowsLE.trans d1 d2, u1.trans u2⟩
  · intro n col h
    obtain ⟨col', hc', ty', nl'⟩ := r1 n col h
    obtain ⟨col'', hc'', ty'', nl''⟩ := r2 n col' hc'
    exact ⟨col'', hc'', ty''.trans ty', fun hn => nl'' (nl' hn)⟩
  · intro n col'' hc'' hnone
    cases hb : b.cols n with
    | none => exact w2 n col'' hc'' hb
    | some colb =>
        obtain ⟨colc, hcc, _, nl⟩ := r2 n colb hb
        have : colc = col'' := by
          rw [hc''] at hcc
          exact (Option.some.inj hcc).symm
        subst this
        exact nl (w1 n colb hb hnone)

def Refines (db db' : Db) : Prop :=
  ∀ t tb, db.tables t = some tb → ∃ tb', db'.tables t = some tb' ∧ TableRefines tb tb'

theorem Refines.refl (db : Db) : Refines db db :=
  fun _ tb h => ⟨tb, h, TableRefines.refl tb⟩

theorem Refines.trans {a b c : Db} (h1 : Refines a b) (h2 : Refines b c) : Refines a c := by
  intro t tb h
  obtain ⟨tb', hb, r1⟩ := h1 t tb h
  obtain ⟨tb'', hc, r2⟩ := h2 t tb' hb
  exact ⟨tb'', hc, TableRefines.trans r1 r2⟩

end DbSchema
