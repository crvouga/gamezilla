import indexproofs.greedy
import indexproofs.prune
import indexproofs.candidates

namespace indexproofs

def Reorders (f : List Shape → List Shape) : Prop := ∀ l, (f l).Perm l

theorem fresh_mem {paths : List Path} {declared : List Index} {c : Shape}
    (h : c ∈ fresh paths declared) :
    (∃ p ∈ paths, candidate p = some c) ∧ ∀ d ∈ declared, serves d c = false := by
  simp only [fresh, List.mem_filter, List.mem_filterMap, Bool.not_eq_true',
    List.any_eq_false, Bool.not_eq_true] at h
  exact ⟨h.1, fun d hd => h.2 d hd⟩

theorem fresh_wf (paths : List Path) (declared : List Index) :
    WellFormed (fresh paths declared) := by
  intro c hc
  obtain ⟨⟨p, _, hp⟩, _⟩ := fresh_mem hc
  exact candidate_key_ne_nil hp

theorem greedy_order_wf {order : List Shape → List Shape} (hord : Reorders order)
    (paths : List Path) (declared : List Index) :
    WellFormed (order (fresh paths declared)) :=
  fun c hc => fresh_wf paths declared c ((hord _).mem_iff.mp hc)

theorem plan_mem {order visit : List Shape → List Shape} (hord : Reorders order)
    {paths : List Path} {declared : List Index} {k : Shape}
    (hk : k ∈ plan order visit paths declared) : k ∈ fresh paths declared := by
  simp only [plan] at hk
  have hg := (prune_sublist _ _ _).subset hk
  rcases greedy_sub hg with h | h
  · simp at h
  · exact (hord _).mem_iff.mp h

theorem plan_nodup {order visit : List Shape → List Shape} (hord : Reorders order)
    (paths : List Path) (declared : List Index) :
    (plan order visit paths declared).Nodup := by
  simp only [plan]
  exact (greedy_nodup (greedy_order_wf hord paths declared) List.nodup_nil).sublist
    (prune_sublist _ _ _)

theorem plan_sound {order visit : List Shape → List Shape} (hord : Reorders order)
    (paths : List Path) (declared : List Index) :
    ∀ p ∈ paths, ∀ s, candidate p = some s →
      (∃ d ∈ declared, serves d s = true) ∨
      ∃ k ∈ plan order visit paths declared, serves k.index s = true := by
  intro p hp s hs
  by_cases hd : ∃ d ∈ declared, serves d s = true
  · exact Or.inl hd
  · right
    have hfresh : s ∈ fresh paths declared := by
      simp only [fresh, List.mem_filter, List.mem_filterMap, Bool.not_eq_true',
        List.any_eq_false, Bool.not_eq_true]
      refine ⟨⟨p, hp, hs⟩, fun d hdm => ?_⟩
      cases h : serves d s
      · rfl
      · exact absurd ⟨d, hdm, h⟩ hd
    have hcov : Covers (fresh paths declared) (greedy [] (order (fresh paths declared))) :=
      fun c hc => greedy_covers (greedy_order_wf hord paths declared) c
        ((hord _).mem_iff.mpr hc)
    exact prune_covers _ _ _ hcov s hfresh

theorem plan_necessary {order visit : List Shape → List Shape} (hord : Reorders order)
    (hvisit : Reorders visit) (paths : List Path) (declared : List Index) :
    ∀ k ∈ plan order visit paths declared, ∃ p ∈ paths, ∃ s, candidate p = some s ∧
      (∀ d ∈ declared, serves d s = false) ∧ serves k.index s = true ∧
      ∀ o ∈ (plan order visit paths declared).erase k, serves o.index s = false := by
  intro k hk
  have hnec := prune_necessary (fresh paths declared)
    (visit (greedy [] (order (fresh paths declared))))
    (greedy [] (order (fresh paths declared)))
    (greedy_nodup (greedy_order_wf hord paths declared) List.nodup_nil)
    (fun x hx => (hvisit _).mem_iff.mpr hx) k hk
  obtain ⟨s, hs, hks, honly⟩ := hnec
  obtain ⟨⟨p, hp, hps⟩, hdecl⟩ := fresh_mem hs
  exact ⟨p, hp, s, hps, hdecl, hks, honly⟩

theorem plan_not_pk_led {order visit : List Shape → List Shape} (hord : Reorders order)
    (paths : List Path) (declared : List Index) :
    ∀ k ∈ plan order visit paths declared, k.index.cols.head? ≠ some pk := by
  intro k hk
  obtain ⟨⟨p, _, hp⟩, _⟩ := fresh_mem (plan_mem hord hk)
  exact candidate_not_pk_led hp

theorem necessary_no_prefix {srcs r : List Shape} {k : Shape} (hnec : Necessary srcs r k) :
    ∀ o ∈ r.erase k, ¬ PrefixCovers o.index k.index := by
  intro o ho hcov
  obtain ⟨s, _, hks, honly⟩ := hnec
  have := serves_of_prefix hcov hks
  rw [honly o ho] at this
  exact Bool.false_ne_true this

theorem plan_no_prefix_redundancy {order visit : List Shape → List Shape}
    (hord : Reorders order) (hvisit : Reorders visit) (paths : List Path)
    (declared : List Index) :
    ∀ k ∈ plan order visit paths declared,
      ∀ o ∈ (plan order visit paths declared).erase k, ¬ PrefixCovers o.index k.index := by
  intro k hk
  obtain ⟨_, _, s, _, _, hks, honly⟩ := plan_necessary hord hvisit paths declared k hk
  exact necessary_no_prefix (srcs := [s]) ⟨s, List.mem_singleton_self s, hks, honly⟩

theorem prefixCovers_self (ix : Index) : PrefixCovers ix ix :=
  ⟨rfl, predServes_self ix.pred, List.prefix_refl ix.cols⟩

theorem plan_indexes_distinct {order visit : List Shape → List Shape}
    (hord : Reorders order) (hvisit : Reorders visit) (paths : List Path)
    (declared : List Index) :
    ∀ k ∈ plan order visit paths declared,
      ∀ o ∈ (plan order visit paths declared).erase k, o.index ≠ k.index := by
  intro k hk o ho heq
  exact plan_no_prefix_redundancy hord hvisit paths declared k hk o ho
    (heq ▸ prefixCovers_self o.index)

theorem plan_not_redundant_with_declared {order visit : List Shape → List Shape}
    (hord : Reorders order) (paths : List Path) (declared : List Index) :
    ∀ k ∈ plan order visit paths declared, ∀ d ∈ declared, ¬ PrefixCovers d k.index := by
  intro k hk d hd hcov
  have hfresh := plan_mem hord hk
  obtain ⟨_, hdecl⟩ := fresh_mem hfresh
  have hself := serves_self k (fresh_wf paths declared k hfresh)
  have := serves_of_prefix hcov hself
  rw [hdecl d hd] at this
  exact Bool.false_ne_true this

theorem trimmed_necessary {order visit : List Shape → List Shape} (hord : Reorders order)
    (hvisit : Reorders visit) (paths : List Path) (declared : List Index) (r : List Shape)
    (hnd : r.Nodup) (hsub : ∀ k ∈ r, k ∈ plan order visit paths declared) :
    ∀ k ∈ r, ∃ p ∈ paths, ∃ s, candidate p = some s ∧
      (∀ d ∈ declared, serves d s = false) ∧ serves k.index s = true ∧
      ∀ o ∈ r.erase k, serves o.index s = false := by
  intro k hk
  obtain ⟨p, hp, s, hps, hdecl, hks, honly⟩ :=
    plan_necessary hord hvisit paths declared k (hsub k hk)
  refine ⟨p, hp, s, hps, hdecl, hks, fun o ho => honly o ?_⟩
  have hne : o ≠ k := fun h => hnd.not_mem_erase (h ▸ ho)
  exact (List.mem_erase_of_ne hne).mpr (hsub o (List.erase_subset ho))

theorem trimmed_no_prefix_redundancy {order visit : List Shape → List Shape}
    (hord : Reorders order) (hvisit : Reorders visit) (paths : List Path)
    (declared : List Index) (r : List Shape) (hnd : r.Nodup)
    (hsub : ∀ k ∈ r, k ∈ plan order visit paths declared) :
    ∀ k ∈ r, ∀ o ∈ r.erase k, ¬ PrefixCovers o.index k.index := by
  intro k hk
  obtain ⟨_, _, s, _, _, hks, honly⟩ :=
    trimmed_necessary hord hvisit paths declared r hnd hsub k hk
  exact necessary_no_prefix (srcs := [s]) ⟨s, List.mem_singleton_self s, hks, honly⟩

end indexproofs
