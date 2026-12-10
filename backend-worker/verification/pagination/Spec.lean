prelude
import Trusted.MirSemantics

namespace Spec

open Trusted.MirAst Trusted.MirSemantics

def i64Scalar (bits : BitVec 128) : ScalarVal := ⟨.i64, true, bits⟩

def specs : Specs :=
  { safety := fun _ _ => True
    property := fun program =>
      ∀ valueBits : BitVec 128,
        truncateBits .i64 valueBits = valueBits →
        ∃ result : ScalarVal,
          Behavior (entryProgForBody program 0)
            { args := [.scalar (i64Scalar valueBits)] }
            (.returned ⟨.scalar result, ⟨[]⟩⟩) ∧
          decodeScalar result = max (decodeScalar (i64Scalar valueBits)) 1 }

end Spec
