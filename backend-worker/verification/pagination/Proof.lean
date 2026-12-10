prelude
import Init.ByCases
import Init.Data.Int.Order
import Init.RCases
import Expected
import Anneal.MirWp.Execution

namespace Proof

open Trusted.MirAst Trusted.MirSemantics Anneal.MirWp

private theorem i64Valid (bits : BitVec 128) (h : truncateBits .i64 bits = bits) :
    checkVal (.scalar (Spec.i64Scalar bits)) (.int .i64 true) = true :=
  checkVal_int_iff.mpr ⟨bits, rfl, h⟩

set_option linter.unusedSimpArgs false in
set_option maxHeartbeats 500000 in
private theorem executesClamp (bits : BitVec 128) (h : truncateBits .i64 bits = bits) :
    Executes Captured.body_0 (mkState 0 0 (initLocalsLoop Captured.body_0
      [.scalar (Spec.i64Scalar bits)] 0 Captured.body_0.locals))
      (.scalar (if decodeScalar (Spec.i64Scalar bits) < 1
        then Spec.i64Scalar (BitVec.ofNat 128 1) else Spec.i64Scalar bits)) := by
  have checkValue := i64Valid bits h
  have checkOne := i64Valid (BitVec.ofNat 128 1) (by rfl)
  have sameType : MirTy.beq (.int .i64 true) (.int .i64 true) = true := rfl
  have checkBool (b : Bool) : checkVal (.bool b) .bool = true := rfl
  have literalOne : evalConstLit (.int .i64 true) (.scalar (BitVec.ofNat 128 1)) =
      .ok (.scalar (Spec.i64Scalar (BitVec.ofNat 128 1))) := rfl
  have less : evalBinOp .lt (.scalar (Spec.i64Scalar bits))
      (.scalar (Spec.i64Scalar (BitVec.ofNat 128 1))) =
      .ok (.bool (decide (decodeScalar (Spec.i64Scalar bits) < 1))) := rfl
  let value := Val.scalar (Spec.i64Scalar bits)
  let one := Val.scalar (Spec.i64Scalar (BitVec.ofNat 128 1))
  let empty := LocalSlot.immediate none
  let unused := LocalSlot.dead
  let live (v : Val) := LocalSlot.immediate (some v)
  -- MIR locals are the return slot, input, comparison result, and scratch copy.
  let state (block stmt : Nat) (ret test scratch : LocalSlot) :=
    mkState block stmt [ret, live value, test, scratch]
  change Executes Captured.body_0 (state 0 0 empty unused unused) _
  by_cases low : decodeScalar (Spec.i64Scalar bits) < 1
  · simp only [low, ite_true]
    refine
      .next (next := state 0 1 empty empty unused) rfl (
      .next (next := state 0 2 empty empty empty) rfl (
      .next (next := state 0 3 empty empty (live value)) ?_ (
      .next (next := state 0 4 empty (live (.bool true)) empty) ?_ (
      .next (next := state 1 0 empty empty empty) rfl (
      .next (next := state 1 1 empty empty unused) rfl (
      .next (next := state 1 2 (live one) empty unused) rfl (
      .next (next := state 3 0 (live one) empty unused) rfl (
      .next (next := state 3 1 (live one) unused unused) rfl (
      .ret rfl)))))))))
    all_goals
      simp only [state, live, empty, unused, value, evalStep, evalStatement, activeFrameBody,
        attachCallers, bodyProg, mkState, Captured.body_0, Trusted.MirSemantics.getElem?, setElem?,
        liveUninitSlot, evalRvalue, evalPrimitiveOperand, evalOperandToSlot, writePlace, less,
        sameType, checkBool, checkValue, checkOne, low, literalOne, isPrimitiveReadableTy,
        Nat.reduceAdd, decide_true, List.isEmpty, Bool.not, Bool.false_eq_true, ite_true, ite_false]
  · simp only [low, ite_false]
    refine
      .next (next := state 0 1 empty empty unused) rfl (
      .next (next := state 0 2 empty empty empty) rfl (
      .next (next := state 0 3 empty empty (live value)) ?_ (
      .next (next := state 0 4 empty (live (.bool false)) empty) ?_ (
      .next (next := state 2 0 empty empty empty) rfl (
      .next (next := state 2 1 empty empty unused) rfl (
      .next (next := state 2 2 (live value) empty unused) ?_ (
      .next (next := state 3 0 (live value) empty unused) rfl (
      .next (next := state 3 1 (live value) unused unused) rfl (
      .ret rfl)))))))))
    all_goals
      simp only [state, live, empty, unused, value, evalStep, evalStatement, activeFrameBody,
        attachCallers, bodyProg, mkState, Captured.body_0, Trusted.MirSemantics.getElem?, setElem?,
        liveUninitSlot, evalRvalue, evalPrimitiveOperand, evalOperandToSlot, writePlace, less,
        sameType, checkBool, checkValue, checkOne, low, literalOne, isPrimitiveReadableTy,
        Nat.reduceAdd, decide_false, List.isEmpty, Bool.not, Bool.false_eq_true, ite_true, ite_false]

theorem verify : Expected.claim := by
  refine ⟨rfl, rfl, rfl, rfl, rfl, rfl, ?_, ?_⟩
  · intro id body found
    cases id with
    | zero =>
      injection found with eq
      subst eq
      refine bodyVerified_of_safe rfl rfl (fun args valid _ => ?_)
      change checkArgsMatch args [.int .i64 true] = true at valid
      rw [checkArgsMatch_cons_iff] at valid
      obtain ⟨value, rest, rfl, hv, ht⟩ := valid
      rw [checkArgsMatch_nil_iff] at ht
      subst rest
      rw [checkVal_int_iff] at hv
      obtain ⟨bits, rfl, h⟩ := hv
      exact executes_safe (executesClamp bits h)
    | succ id => cases found
  · intro bits h
    refine ⟨_, behavior_of_returns rfl rfl ?_ (executes_returns (executesClamp bits h)), ?_⟩
    · change checkArgsMatch [.scalar (Spec.i64Scalar bits)] [.int .i64 true] = true
      rw [checkArgsMatch_cons_iff]
      exact ⟨_, _, rfl, i64Valid bits h, rfl⟩
    · by_cases low : decodeScalar (Spec.i64Scalar bits) < 1
      · have decodeOne : decodeScalar (Spec.i64Scalar (BitVec.ofNat 128 1)) = 1 := rfl
        simpa [low, Int.max_eq_right (Int.le_of_lt low)] using decodeOne
      · simp [low, Int.max_eq_left (Int.le_of_not_gt low)]

end Proof
