# needs_review, v1

Issues the scorer could not match to exactly one test-set item with the right rule section. Finn decides: real problem not in the test set, wrong report, or a match.

| Run | Selector | Theme | Rule | Problem | Evidence | Why review | Guard | Finn's verdict |
|---|---|---|---|---|---|---|---|---|
| v1-run1 | `p.about-closing__line` | light | 7.10 | The analytics note ("This site uses Google Analytics to count visits. No personal details are collected.") is missing from the bottom of the page. | actual: missing from about-test.html; expected: Analytics note (§7.10) under the closing buttons | matches no test-set item | supported | |
| v1-run3 | `p.site-footer__credit` | light | 7.10 | The About page footer/closing is missing the required analytics note (§7.10). | selector: p.site-footer__credit; text: Finn Huang - Built with Claude Code; expected spec: Section 7.10 requires the analytics note: 'This site uses Google Analytics to count visits. No personal details are collected.' styled like the project disclaimer (Inter 13, tertiary, centred, 48px below the buttons). | element of P8, but rule_section "7.10" is not 3 | supported | |
