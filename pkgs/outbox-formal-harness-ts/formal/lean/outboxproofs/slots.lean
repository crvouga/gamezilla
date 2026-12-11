namespace outboxproofs

def slotOf (now every : Nat) : Nat := now / every * every

theorem slot_le (now every : Nat) : slotOf now every ≤ now := Nat.div_mul_le_self now every

theorem slot_window (now every : Nat) (h : 0 < every) : now < slotOf now every + every := by
  unfold slotOf
  have hm := Nat.mod_lt now h
  have hd := Nat.div_add_mod now every
  rw [Nat.mul_comm] at hd
  omega

theorem slot_dvd (now every : Nat) : every ∣ slotOf now every := Nat.dvd_mul_left every (now / every)

theorem slot_unique (now every s : Nat) (hd : every ∣ s) (hle : s ≤ now)
    (hlt : now < s + every) : slotOf now every = s := by
  obtain ⟨k, rfl⟩ := hd
  unfold slotOf
  have hq : now / every = k := by
    apply Nat.div_eq_of_lt_le
    · rw [Nat.mul_comm]; exact hle
    · rw [Nat.add_mul, Nat.one_mul, Nat.mul_comm]; exact hlt
  rw [hq, Nat.mul_comm]

theorem slot_mono (a b every : Nat) (h : a ≤ b) : slotOf a every ≤ slotOf b every :=
  Nat.mul_le_mul_right every (Nat.div_le_div_right h)

theorem slot_idem (now every : Nat) (h : 0 < every) :
    slotOf (slotOf now every) every = slotOf now every :=
  slot_unique _ every _ (slot_dvd now every) (Nat.le_refl _) (Nat.lt_add_of_pos_right h)

end outboxproofs
