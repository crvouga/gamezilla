namespace outboxproofs

structure Row where
  event : Nat
  type : Nat
  existing : Option Nat
  deriving DecidableEq, Repr

def firstOcc : List Nat → List Nat
  | [] => []
  | x :: xs => x :: (firstOcc xs).filter (· ≠ x)

def typeOf (rows : List Row) (e : Nat) : Option Nat :=
  (rows.find? (·.event = e)).map Row.type

def existingOf (rows : List Row) (e : Nat) : List Nat :=
  rows.filterMap fun r => if r.event = e then r.existing else none

def owedFor (rows : List Row) (reg : Nat → List Nat) (e : Nat) : List (Nat × Nat) :=
  match typeOf rows e with
  | none => []
  | some t => ((reg t).filter fun c => decide (c ∉ existingOf rows e)).map fun c => (e, c)

def candidates (rows : List Row) (reg : Nat → List Nat) : List (Nat × Nat) :=
  (firstOcc (rows.map Row.event)).flatMap (owedFor rows reg)

def missing (rows : List Row) (reg : Nat → List Nat) (limit : Nat) : List (Nat × Nat) :=
  (candidates rows reg).take limit

theorem mem_firstOcc {l : List Nat} {x : Nat} : x ∈ firstOcc l ↔ x ∈ l := by
  induction l with
  | nil => simp [firstOcc]
  | cons y ys ih =>
    simp only [firstOcc, List.mem_cons, List.mem_filter, ih]
    by_cases h : x = y <;> simp [h]

theorem firstOcc_nodup (l : List Nat) : (firstOcc l).Nodup := by
  induction l with
  | nil => simp [firstOcc]
  | cons y ys ih =>
    simp only [firstOcc, List.nodup_cons, List.mem_filter]
    exact ⟨by simp, ih.filter _⟩

theorem mem_owedFor {rows : List Row} {reg : Nat → List Nat} {e : Nat} {p : Nat × Nat} :
    p ∈ owedFor rows reg e ↔
      p.1 = e ∧ ∃ t, typeOf rows e = some t ∧ p.2 ∈ reg t ∧ p.2 ∉ existingOf rows e := by
  unfold owedFor
  split
  · rename_i h; simp [h]
  · rename_i t h
    obtain ⟨a, b⟩ := p
    simp only [List.mem_map, List.mem_filter, decide_eq_true_eq]
    constructor
    · rintro ⟨c, ⟨hc, hx⟩, hp⟩
      cases hp
      exact ⟨rfl, t, h, hc, hx⟩
    · rintro ⟨rfl, t', ht, hc, hx⟩
      rw [h] at ht
      cases ht
      exact ⟨b, ⟨hc, hx⟩, rfl⟩

theorem mem_candidates {rows : List Row} {reg : Nat → List Nat} {p : Nat × Nat} :
    p ∈ candidates rows reg ↔
      p.1 ∈ rows.map Row.event ∧ ∃ t, typeOf rows p.1 = some t ∧ p.2 ∈ reg t ∧
        p.2 ∉ existingOf rows p.1 := by
  unfold candidates
  rw [List.mem_flatMap]
  constructor
  · rintro ⟨e, he, hp⟩
    obtain ⟨rfl, rest⟩ := mem_owedFor.mp hp
    exact ⟨mem_firstOcc.mp he, rest⟩
  · rintro ⟨he, rest⟩
    exact ⟨p.1, mem_firstOcc.mpr he, mem_owedFor.mpr ⟨rfl, rest⟩⟩

theorem missing_only_subscribed (rows : List Row) (reg : Nat → List Nat) (limit : Nat)
    (p : Nat × Nat) (hp : p ∈ missing rows reg limit) :
    ∃ t, typeOf rows p.1 = some t ∧ p.2 ∈ reg t := by
  obtain ⟨_, t, ht, hc, _⟩ := mem_candidates.mp (List.mem_of_mem_take hp)
  exact ⟨t, ht, hc⟩

theorem missing_never_existing (rows : List Row) (reg : Nat → List Nat) (limit : Nat)
    (p : Nat × Nat) (hp : p ∈ missing rows reg limit) : p.2 ∉ existingOf rows p.1 := by
  obtain ⟨_, _, _, _, hx⟩ := mem_candidates.mp (List.mem_of_mem_take hp)
  exact hx

theorem missing_only_seen_events (rows : List Row) (reg : Nat → List Nat) (limit : Nat)
    (p : Nat × Nat) (hp : p ∈ missing rows reg limit) : p.1 ∈ rows.map Row.event :=
  (mem_candidates.mp (List.mem_of_mem_take hp)).1

theorem missing_within_limit (rows : List Row) (reg : Nat → List Nat) (limit : Nat) :
    (missing rows reg limit).length ≤ limit := List.length_take_le _ _

theorem owedFor_nodup (rows : List Row) (reg : Nat → List Nat) (e : Nat)
    (hreg : ∀ t, (reg t).Nodup) : (owedFor rows reg e).Nodup := by
  unfold owedFor
  split
  · exact List.nodup_nil
  · rename_i t _
    exact List.Pairwise.map _ (fun a b hab heq => hab (congrArg Prod.snd heq)) ((hreg t).filter _)

theorem candidates_nodup (rows : List Row) (reg : Nat → List Nat)
    (hreg : ∀ t, (reg t).Nodup) : (candidates rows reg).Nodup := by
  unfold candidates
  refine List.pairwise_flatMap.mpr ⟨fun e _ => owedFor_nodup rows reg e hreg, ?_⟩
  refine (firstOcc_nodup _).imp ?_
  intro a b hab p hpa q hpb hpq
  rw [mem_owedFor] at hpa hpb
  exact hab (hpa.1.symm.trans ((congrArg Prod.fst hpq).trans hpb.1))

theorem missing_nodup (rows : List Row) (reg : Nat → List Nat) (limit : Nat)
    (hreg : ∀ t, (reg t).Nodup) : (missing rows reg limit).Nodup :=
  List.Nodup.sublist (List.take_sublist _ _) (candidates_nodup rows reg hreg)

theorem missing_complete (rows : List Row) (reg : Nat → List Nat) (limit : Nat)
    (hlimit : (candidates rows reg).length ≤ limit) (e c t : Nat)
    (he : e ∈ rows.map Row.event) (ht : typeOf rows e = some t) (hc : c ∈ reg t)
    (hx : c ∉ existingOf rows e) : (e, c) ∈ missing rows reg limit := by
  unfold missing
  rw [List.take_of_length_le hlimit]
  exact mem_candidates.mpr ⟨he, t, ht, hc, hx⟩

end outboxproofs
