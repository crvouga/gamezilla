import roomproofs.projection
import roomproofs.recovery

namespace roomproofs

variable {S C E : Type}

def applyFrame (cl : List (Entry E)) : List (Entry E) → List (Entry E)
  | [] => cl
  | e :: es => if e.seq = cl.length + 1 then cl ++ (e :: es) else cl

def segment (L : List (Entry E)) (k m : Nat) : List (Entry E) := (L.drop k).take m

def syncStep (cap : Nat) (L cl : List (Entry E)) : List (Entry E) :=
  applyFrame cl (segment L cl.length cap)

def syncIter (cap : Nat) (L : List (Entry E)) : Nat → List (Entry E) → List (Entry E)
  | 0, cl => cl
  | k + 1, cl => syncIter cap L k (syncStep cap L cl)

theorem contigB_drop :
    ∀ (L : List (Entry E)) (a k : Nat), contigB a L = true → contigB (a + k) (L.drop k) = true
  | [], _, k, _ => by simp [contigB]
  | e :: rest, a, 0, h => by simpa using h
  | e :: rest, a, k + 1, h => by
    simp only [contigB, Bool.and_eq_true, decide_eq_true_eq] at h
    have := contigB_drop rest (a + 1) k h.2
    have shift : a + (k + 1) = a + 1 + k := by omega
    simpa [List.drop_succ_cons, shift] using this

theorem head_of_drop_seq (L : List (Entry E)) (k : Nat) (e : Entry E) (rest : List (Entry E))
    (hc : Contig 0 L) (hd : L.drop k = e :: rest) : e.seq = k + 1 := by
  have := contigB_drop L 0 k hc
  rw [hd] at this
  simp only [contigB, Bool.and_eq_true, decide_eq_true_eq] at this
  omega

theorem frame_preserves_prefix (L cl : List (Entry E)) (hc : Contig 0 L) (hp : cl <+: L)
    (k m : Nat) : applyFrame cl (segment L k m) <+: L := by
  cases hs : segment L k m with
  | nil => simpa [applyFrame] using hp
  | cons e es =>
    unfold applyFrame
    by_cases hseq : e.seq = cl.length + 1
    · simp only [hseq, ↓reduceIte]
      obtain ⟨t, ht⟩ := hp
      have hk : k = cl.length := by
        have he : e.seq = k + 1 := by
          cases hh : L.drop k with
          | nil => simp [segment, hh] at hs
          | cons a b =>
            cases m with
            | zero => simp [segment, hh] at hs
            | succ m' =>
              simp only [segment, hh, List.take_succ_cons, List.cons.injEq] at hs
              have := head_of_drop_seq L k a b hc hh
              rw [← hs.1]; exact this
        omega
      subst hk
      have hdrop : L.drop cl.length = t := by
        rw [← ht]; exact List.drop_left
      refine ⟨t.drop m, ?_⟩
      have hseg : segment L cl.length m = t.take m := by simp [segment, hdrop]
      rw [hseg] at hs
      rw [← hs]
      rw [List.append_assoc, List.take_append_drop, ht]
    · simp only [hseq, Bool.false_eq_true, ↓reduceIte]; exact hp

theorem lossy_frames_never_corrupt_client_log (L cl : List (Entry E)) (hc : Contig 0 L)
    (hp : cl <+: L) (frames : List (Nat × Nat)) :
    (frames.foldl (fun c km => applyFrame c (segment L km.1 km.2)) cl) <+: L := by
  induction frames generalizing cl with
  | nil => exact hp
  | cons km rest ih => exact ih _ (frame_preserves_prefix L cl hc hp km.1 km.2)

theorem syncStep_prefix (cap : Nat) (L cl : List (Entry E)) (hc : Contig 0 L) (hp : cl <+: L) :
    syncStep cap L cl <+: L :=
  frame_preserves_prefix L cl hc hp cl.length cap

theorem syncStep_progress (cap : Nat) (L cl : List (Entry E)) (hc : Contig 0 L) (hp : cl <+: L)
    (hcap : 0 < cap) :
    cl.length ≤ (syncStep cap L cl).length ∧
      (cl.length < L.length → cl.length < (syncStep cap L cl).length) := by
  obtain ⟨t, ht⟩ := hp
  have hdrop : L.drop cl.length = t := by rw [← ht]; exact List.drop_left
  have hlen : L.length = cl.length + t.length := by rw [← ht]; simp
  unfold syncStep segment
  rw [hdrop]
  cases t with
  | nil =>
    simp only [List.length_nil, Nat.add_zero] at hlen
    simp only [List.take_nil, applyFrame]
    omega
  | cons e es =>
    have hseq : e.seq = cl.length + 1 := head_of_drop_seq L cl.length e es hc hdrop
    obtain ⟨m, hm⟩ : ∃ m, cap = m + 1 := ⟨cap - 1, by omega⟩
    subst hm
    simp only [List.take_succ_cons, applyFrame, hseq, ↓reduceIte, List.length_append,
      List.length_cons]
    omega

theorem sync_converges (cap : Nat) (L : List (Entry E)) (hc : Contig 0 L) (hcap : 0 < cap) :
    ∀ (k : Nat) (cl : List (Entry E)), cl <+: L → L.length ≤ cl.length + k →
      syncIter cap L k cl = L
  | 0, cl, hp, hl => by
    simp only [syncIter]
    exact List.IsPrefix.eq_of_length hp (by
      have := hp.length_le
      omega)
  | k + 1, cl, hp, hl => by
    simp only [syncIter]
    have hp' := syncStep_prefix cap L cl hc hp
    obtain ⟨hge, hlt⟩ := syncStep_progress cap L cl hc hp hcap
    apply sync_converges cap L hc hcap k _ hp'
    by_cases hb : cl.length < L.length
    · have := hlt hb
      omega
    · omega

theorem client_prefix_survives_server_steps (g : Game S C E) (s : Server S E)
    (cl : List (Entry E)) (acts : List (Action C)) (h : cl <+: s.store.log) :
    cl <+: (run g s acts).store.log :=
  List.IsPrefix.trans h (run_log_prefix g acts s)

theorem projected_client_converges (g : Game S C E) (w : E) (v cap : Nat) (s : Server S E)
    (hi : Inv g s) (hcap : 0 < cap) (cl : List (Entry E))
    (hp : cl <+: project g w v s.store.log) (k : Nat)
    (hk : (project g w v s.store.log).length ≤ cl.length + k) :
    syncIter cap (project g w v s.store.log) k cl = project g w v s.store.log := by
  have hc : Contig 0 (project g w v s.store.log) := by
    unfold Contig
    rw [project_contig]
    exact hi.contig
  exact sync_converges cap _ hc hcap k cl hp hk

end roomproofs
