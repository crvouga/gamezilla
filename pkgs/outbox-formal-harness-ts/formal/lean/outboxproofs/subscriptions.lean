namespace outboxproofs

abbrev Table := List (Nat × Nat)

def lookup (l : Table) (k : Nat) : Option Nat := (l.find? (·.1 = k)).map Prod.snd

def keys (l : Table) : List Nat := l.map Prod.fst

def retired (wanted current : Table) : List Nat :=
  (keys current).filter fun k => (lookup wanted k).isNone

def changed (wanted current : Table) : Table :=
  wanted.filter fun p => decide (lookup current p.1 ≠ some p.2)

def applied (wanted current : Table) (k : Nat) : Option Nat :=
  match lookup (changed wanted current) k with
  | some t => some t
  | none => if k ∈ retired wanted current then none else lookup current k

theorem lookup_none_iff {l : Table} {k : Nat} : lookup l k = none ↔ ∀ t, (k, t) ∉ l := by
  unfold lookup
  rw [Option.map_eq_none_iff, List.find?_eq_none]
  constructor
  · intro h t ht
    exact h _ ht (by simp)
  · intro h x hx hk
    simp only [decide_eq_true_eq] at hk
    exact h x.2 (by rw [← hk]; exact hx)

theorem mem_of_lookup {l : Table} {k t : Nat} (h : lookup l k = some t) : (k, t) ∈ l := by
  unfold lookup at h
  rw [Option.map_eq_some_iff] at h
  obtain ⟨x, hx, rfl⟩ := h
  have hk : x.1 = k := by simpa using List.find?_some hx
  rw [← hk]
  exact List.mem_of_find?_eq_some hx

theorem key_unique {l : Table} (hnd : (keys l).Nodup) {x y : Nat × Nat}
    (hx : x ∈ l) (hy : y ∈ l) (hk : x.1 = y.1) : x = y := by
  induction l with
  | nil => simp at hx
  | cons h tl ih =>
    simp only [keys, List.map_cons, List.nodup_cons, List.mem_map] at hnd
    obtain ⟨hhead, htail⟩ := hnd
    rcases List.mem_cons.mp hx with rfl | hx' <;> rcases List.mem_cons.mp hy with rfl | hy'
    · rfl
    · exact absurd ⟨y, hy', hk.symm⟩ hhead
    · exact absurd ⟨x, hx', hk⟩ hhead
    · exact ih htail hx' hy'

theorem lookup_of_mem {l : Table} (hnd : (keys l).Nodup) {k t : Nat} (h : (k, t) ∈ l) :
    lookup l k = some t := by
  cases hl : lookup l k with
  | none => exact absurd h (lookup_none_iff.mp hl t)
  | some u =>
    have hu := mem_of_lookup hl
    have := key_unique hnd hu h rfl
    simp only [Prod.mk.injEq] at this
    rw [this.2]

theorem keys_changed_nodup (wanted current : Table) (hnd : (keys wanted).Nodup) :
    (keys (changed wanted current)).Nodup :=
  List.Nodup.sublist (List.Sublist.map _ List.filter_sublist) hnd

theorem sync_applies_wanted (wanted current : Table) (hnd : (keys wanted).Nodup) (k : Nat) :
    applied wanted current k = lookup wanted k := by
  unfold applied
  cases hw : lookup wanted k with
  | some t =>
    have hmem := mem_of_lookup hw
    by_cases hc : lookup current k = some t
    · have hnone : lookup (changed wanted current) k = none := by
        rw [lookup_none_iff]
        intro u hu
        simp only [changed, List.mem_filter, decide_eq_true_eq] at hu
        have := key_unique hnd hu.1 hmem rfl
        simp only [Prod.mk.injEq] at this
        rw [this.2] at hu
        exact hu.2 hc
      rw [hnone]
      have hnr : k ∉ retired wanted current := by
        simp [retired, hw]
      simp [hnr, hc]
    · have hin : (k, t) ∈ changed wanted current := by
        simp only [changed, List.mem_filter, decide_eq_true_eq]
        exact ⟨hmem, hc⟩
      rw [lookup_of_mem (keys_changed_nodup wanted current hnd) hin]
  | none =>
    have hnone : lookup (changed wanted current) k = none := by
      rw [lookup_none_iff]
      intro u hu
      simp only [changed, List.mem_filter] at hu
      exact lookup_none_iff.mp hw u hu.1
    rw [hnone]
    by_cases hk : k ∈ keys current
    · have : k ∈ retired wanted current := by simp [retired, hw, hk]
      simp [this]
    · have hcur : lookup current k = none := by
        rw [lookup_none_iff]
        intro u hu
        exact hk (List.mem_map.mpr ⟨(k, u), hu, rfl⟩)
      simp [hcur]

theorem sync_never_retires_wanted (wanted current : Table) (k : Nat)
    (h : k ∈ retired wanted current) : lookup wanted k = none := by
  simp only [retired, List.mem_filter, Option.isNone_iff_eq_none] at h
  exact h.2

theorem sync_skip_sound (wanted current : Table) (hnd : (keys wanted).Nodup)
    (hr : retired wanted current = []) (hc : changed wanted current = []) (k : Nat) :
    lookup current k = lookup wanted k := by
  rw [← sync_applies_wanted wanted current hnd k]
  unfold applied
  rw [hc]
  simp [lookup, hr]

end outboxproofs
