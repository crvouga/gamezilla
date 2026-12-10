import sessionproofs.model

namespace sessionproofs

def rewrittenBefore : Sessions := ⟨some ⟨1, [1, 2], 0⟩, []⟩
def rewrittenAfter : Sessions := ⟨some ⟨1, [3, 2, 4], 0⟩, []⟩

theorem last_move_check_needs_append_only :
    appended rewrittenBefore rewrittenAfter = some [4] ∧
    apply rewrittenBefore (compact rewrittenBefore rewrittenAfter) ≠ rewrittenAfter := by
  decide

def misalignedClient : Sessions := ⟨some ⟨1, [1], 0⟩, []⟩

theorem misaligned_delta_is_dropped :
    apply misalignedClient (.progressed ⟨⟨1, [], 5⟩, 2, [7]⟩) = misalignedClient := by
  decide

end sessionproofs
