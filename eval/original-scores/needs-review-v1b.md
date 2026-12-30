# needs_review, v1b

Issues the scorer could not match to exactly one test-set item by element + measured value + section. Finn decides: a real problem not in the test set, a wrong report, or a match.

| Run | Element | Section | Theme | Measured | Expected | Description | Why review | Guard | Finn's verdict |
|---|---|---|---|---|---|---|---|---|---|
| v1b-run1 | `#recognition` | 7.3 | light | font-weight: 700 | weight 400 (Cal Sans) | Recognition heading font weight is 700 instead of 400. | element and value of P6, but section "7.3" is not 2 | supported | wrong_section (P6): not counted as found, by rule (2026-12-08) |
