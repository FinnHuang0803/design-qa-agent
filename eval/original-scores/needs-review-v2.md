# needs_review, v2

Issues the scorer could not match to exactly one test-set item by element + measured value + section. Finn decides: a real problem not in the test set, a wrong report, or a match.

| Run | Element | Section | Theme | Measured | Expected | Description | Why review | Guard | Finn's verdict |
|---|---|---|---|---|---|---|---|---|---|
| v2-run2 | `section.container.about-section:nth-of-type(5) > ul.entries > li.entry > div.entry__main > p.entry__sub:nth-of-type(2)` | 7.4 | light | color: #A3A3A3; contrast ratio: 2.28:1 | Pass WCAG AA 4.5:1 (tertiary text colour #696969) | Education university name text colour uses #A3A3A3 which fails WCAG AA contrast (2.28:1) against the light background #F5F3EF. | element and value of P1, but section "7.4" is not 2 | supported | wrong_section (P1): not counted as found, by rule (2026-12-08) |
| v2-run2 | `section.container.about-section:nth-of-type(4) > ul.entries > li.entry > div.entry__main > p.entry__sub:nth-of-type(2)` | 7.3 | light | color: #E14D0A; contrast ratio: 3.6:1 | Pass WCAG AA 4.5:1 (accent-text #CB3D00 or tertiary #696969) | Recognition item subtitle uses #E14D0A which fails WCAG AA contrast (3.6:1) against the light background #F5F3EF. | element and value of P2, but section "7.3" is not 2 | supported | wrong_section (P2): not counted as found, by rule (2026-12-08) |
