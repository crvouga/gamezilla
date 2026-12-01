import roomproofs.recovery

namespace roomproofs

variable {S C E : Type}

structure GameSafe (g : Game S C E) (P : S → Prop) : Prop where
  init : P g.initial
  handle : ∀ s c a evs, P s → g.handle s c a = some evs → P (evs.foldl g.reduce s)
  availability : ∀ s v n evs, P s → g.availability s v n = some evs →
    P (evs.foldl g.reduce s)

theorem decideFresh_game_safe (g : Game S C E) (P : S → Prop) (hg : GameSafe g P)
    (s : Server S E) (now cid actor : Nat) (fc : Bool) (payload : C) (hp : P s.state) :
    P (decideFresh g s now cid actor fc payload).1.state := by
  unfold decideFresh
  by_cases ha : g.authorized actor payload = false
  · simp only [ha, ↓reduceIte]; exact hp
  · simp only [ha, Bool.false_eq_true, ↓reduceIte]
    cases hh : g.handle s.state payload actor with
    | none => exact hp
    | some evs =>
      cases evs with
      | nil => exact hp
      | cons e es => exact hg.handle _ _ _ _ hp hh

theorem apply_game_safe (g : Game S C E) (P : S → Prop) (hg : GameSafe g P)
    (s : Server S E) (a : Action C) (hi : Inv g s) (hp : P s.state) :
    P (apply g s a).state := by
  cases a with
  | client now conn claimed cid ts payload =>
    show P (clientCommand g s now conn claimed cid ts payload).1.state
    rcases cc_cases g s now conn claimed cid ts payload with
      h0 | h0 | ⟨o, h0⟩ | ⟨c, _, _, _, _, h0⟩
    · rw [h0]; exact hp
    · rw [h0]; exact hp
    · rw [h0]; exact hp
    · rw [h0]; exact decideFresh_game_safe g P hg s now cid c.actor true payload hp
  | inject now identity cid payload =>
    show P (injectCommand g s now identity cid payload).1.state
    unfold injectCommand
    by_cases ht : isTrustedId cid = false
    · simp only [ht, ↓reduceIte]; exact hp
    · simp only [ht, Bool.false_eq_true, ↓reduceIte]
      obtain ⟨d, hd⟩ : ∃ d, s.store.dedup cid = d := ⟨_, rfl⟩
      cases d with
      | some o' => simp only [hd]; exact hp
      | none => simp only [hd]; exact decideFresh_game_safe g P hg s now cid identity false payload hp
  | mint now available =>
    show P (mintCommand g s now available).state
    unfold mintCommand mintCommandG
    cases hh : g.availability s.state available now with
    | none => exact hp
    | some evs =>
      cases evs with
      | nil => exact hp
      | cons e es =>
        by_cases hc : (s.store.dedup (mintId s.store.log.length)).isSome = true
        · simp only [hc, true_and, ↓reduceIte]; exact hp
        · simp only [hc, and_false, Bool.false_eq_true, ↓reduceIte]
          exact hg.availability _ _ _ _ hp hh
  | register c =>
    show P (register s c).state
    unfold register
    by_cases hr : registerGate s c = true
    · simp only [hr, ↓reduceIte]; exact hp
    · simp only [hr, Bool.false_eq_true, ↓reduceIte]; exact hp
  | unregister id => exact hp
  | restart => show P (restart g s).state; rw [restart_state_unchanged g s hi]; exact hp

theorem run_game_safe (g : Game S C E) (P : S → Prop) (hg : GameSafe g P) :
    ∀ (acts : List (Action C)) (s : Server S E), Inv g s → P s.state → P (run g s acts).state
  | [], _, _, hp => hp
  | a :: as, s, hi, hp =>
    run_game_safe g P hg as (apply g s a) (apply_inv g s a hi) (apply_game_safe g P hg s a hi hp)

theorem reachable_game_safe (g : Game S C E) (P : S → Prop) (hg : GameSafe g P)
    (acts : List (Action C)) : P (run g (Server.init g) acts).state :=
  run_game_safe g P hg acts _ (inv_init g) hg.init

end roomproofs
