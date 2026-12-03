import roomproofs.model
import roomproofs.invariants

namespace roomproofs

variable {S C E : Type}

def readable (g : Game S C E) (e : E) (v : Nat) : Bool :=
  match g.audience e with
  | none => true
  | some l => l.contains v

def projectEntry (g : Game S C E) (w : E) (v : Nat) (en : Entry E) : Entry E :=
  if readable g en.event v = true then en else { en with event := w }

def project (g : Game S C E) (w : E) (v : Nat) (es : List (Entry E)) : List (Entry E) :=
  es.map (projectEntry g w v)

theorem project_length (g : Game S C E) (w : E) (v : Nat) (es : List (Entry E)) :
    (project g w v es).length = es.length := by
  simp [project]

theorem projectEntry_metadata (g : Game S C E) (w : E) (v : Nat) (en : Entry E) :
    (projectEntry g w v en).seq = en.seq ∧ (projectEntry g w v en).actor = en.actor ∧
      (projectEntry g w v en).ts = en.ts ∧ (projectEntry g w v en).fromConn = en.fromConn := by
  unfold projectEntry
  split <;> simp

theorem project_preserves_seqs (g : Game S C E) (w : E) (v : Nat) (es : List (Entry E)) :
    (project g w v es).map (·.seq) = es.map (·.seq) := by
  induction es with
  | nil => rfl
  | cons e rest ih =>
    simp only [project, List.map_cons] at ih ⊢
    rw [ih, (projectEntry_metadata g w v e).1]

theorem project_contig (g : Game S C E) (w : E) (v : Nat) :
    ∀ (es : List (Entry E)) (a : Nat), contigB a (project g w v es) = contigB a es
  | [], _ => rfl
  | e :: rest, a => by
    simp only [project, List.map_cons, contigB] at *
    rw [(projectEntry_metadata g w v e).1]
    have := project_contig g w v rest (a + 1)
    simp only [project] at this
    rw [this]

theorem unreadable_projects_to_withheld (g : Game S C E) (w : E) (v : Nat) (en : Entry E)
    (h : readable g en.event v = false) :
    projectEntry g w v en = { en with event := w } := by
  simp [projectEntry, h]

theorem readable_unchanged (g : Game S C E) (w : E) (v : Nat) (en : Entry E)
    (h : readable g en.event v = true) : projectEntry g w v en = en := by
  simp [projectEntry, h]

theorem project_no_private (g : Game S C E) (w : E) (v : Nat) :
    ∀ es : List (Entry E), (∀ en ∈ es, readable g en.event v = true) →
      project g w v es = es
  | [], _ => rfl
  | e :: rest, h => by
    simp only [project, List.map_cons]
    rw [readable_unchanged g w v e (h e (by simp))]
    have := project_no_private g w v rest (fun en hen => h en (by simp [hen]))
    simp only [project] at this
    rw [this]

def Agree (g : Game S C E) (v : Nat) (a b : Entry E) : Prop :=
  a.seq = b.seq ∧ a.actor = b.actor ∧ a.ts = b.ts ∧ a.fromConn = b.fromConn ∧
    (a.event = b.event ∨ (readable g a.event v = false ∧ readable g b.event v = false))

theorem projectEntry_noninterference (g : Game S C E) (w : E) (v : Nat) (a b : Entry E)
    (h : Agree g v a b) : projectEntry g w v a = projectEntry g w v b := by
  obtain ⟨hs, ha, ht, hf, he⟩ := h
  rcases he with he | ⟨ra, rb⟩
  · cases a; cases b
    simp only at hs ha ht hf he
    subst hs ha ht hf he
    rfl
  · rw [unreadable_projects_to_withheld g w v a ra, unreadable_projects_to_withheld g w v b rb]
    cases a; cases b
    simp only at hs ha ht hf
    subst hs ha ht hf
    rfl

inductive AgreeList (g : Game S C E) (v : Nat) : List (Entry E) → List (Entry E) → Prop where
  | nil : AgreeList g v [] []
  | cons {a b : Entry E} {as bs : List (Entry E)} :
      Agree g v a b → AgreeList g v as bs → AgreeList g v (a :: as) (b :: bs)

theorem project_noninterference (g : Game S C E) (w : E) (v : Nat) :
    ∀ (l1 l2 : List (Entry E)), AgreeList g v l1 l2 →
      project g w v l1 = project g w v l2
  | _, _, .nil => rfl
  | _, _, .cons hab hrest => by
    simp only [project, List.map_cons]
    rw [projectEntry_noninterference g w v _ _ hab]
    have := project_noninterference g w v _ _ hrest
    simp only [project] at this
    rw [this]

theorem project_append (g : Game S C E) (w : E) (v : Nat) (a b : List (Entry E)) :
    project g w v (a ++ b) = project g w v a ++ project g w v b := by
  simp [project]

theorem project_prefix (g : Game S C E) (w : E) (v : Nat) (a b : List (Entry E))
    (h : a <+: b) : project g w v a <+: project g w v b := by
  obtain ⟨t, ht⟩ := h
  exact ⟨project g w v t, by rw [← project_append, ht]⟩

end roomproofs
