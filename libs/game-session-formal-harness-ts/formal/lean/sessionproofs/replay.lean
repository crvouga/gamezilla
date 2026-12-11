import sessionproofs.compaction

namespace sessionproofs

theorem replay_matches_server (s : Sessions) (ns : List Sessions) (h : Run s ns) :
    (compactRun s ns).foldl apply s = lastOr s ns := by
  induction h with
  | nil s => rfl
  | cons s n ns hstep _ ih =>
    simp only [compactRun, List.foldl_cons, lastOr]
    rw [compact_preserves_fold s n hstep]
    exact ih

theorem replay_prefix_matches_server (s : Sessions) (ns : List Sessions) (h : Run s ns) (k : Nat) :
    ((compactRun s ns).take k).foldl apply s = lastOr s (ns.take k) := by
  induction h generalizing k with
  | nil s => simp [compactRun, lastOr]
  | cons s n ns hstep _ ih =>
    cases k with
    | zero => simp [lastOr]
    | succ k =>
      simp only [compactRun, List.take_succ_cons, List.foldl_cons, lastOr]
      rw [compact_preserves_fold s n hstep]
      exact ih k

end sessionproofs
