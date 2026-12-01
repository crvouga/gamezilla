---- MODULE mc ----
EXTENDS reconcile

CONSTANTS r1, r2, a, b, c, w1, w2

RecSet == {r1, r2}
VersionSet == {1, 2, 3}
ColSet == {a, b, c}
RowSet == {w1, w2}
DeclMap == [v \in VersionSet |-> IF v = 1 THEN {a} ELSE IF v = 2 THEN {a, b} ELSE {a, b, c}]
BuildMap == [r \in RecSet |-> IF r = r1 THEN 2 ELSE 3]
OlderBuildMap == [r \in RecSet |-> IF r = r1 THEN 1 ELSE 3]

====
