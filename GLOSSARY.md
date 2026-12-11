# Right-Size

An awareness website that shows the carbon footprint of a web page and advises
non-experts which reviewed fixes to apply, following EFWA's Measure, Act, Inspire.

## Measuring

**Page view**:
One load of one web page by one visitor.
_Avoid_: hit, visit

**Data transfer**:
The bytes sent to the browser to display a page.
_Avoid_: page size, bandwidth

**Page-view emissions**:
Estimated grams of CO2e caused by one page view, across data centre, network and device.
_Avoid_: carbon score, page carbon

**Audit**:
A deterministic measurement of one page that produces its page facts and issues.
_Avoid_: scan, test, check

**Page facts**:
The measured numbers of an audit: data transfer by resource type, requests, page-view emissions, rating and green hosting.

**Issue**:
A named problem an audit found on the page, such as unoptimised images or missing text compression.
_Avoid_: warning, error

**Rating**:
The digital carbon grade (A+ to F) of a page's page-view emissions.
_Avoid_: score, grade

**EFWA limit**:
The page-view emissions a page must stay under for accreditation: 0.35 g per page, 1 g for a home page.

## Advising

**Fix**:
One reviewed measure from the fix library that reduces data transfer or idle energy.
_Avoid_: recommendation, tip, suggestion

**Fix library**:
The reviewed set of fixes; every advice the site gives is drawn from it.

**Adviser session**:
One visitor's walk through the question tree, ending in a fix plan.
_Avoid_: chat, conversation

**Question node**:
One step of the tree: a plain-language question with a fixed set of described options.

**Option**:
One described answer of a question node, to which the visitor's free-text answer is matched.

**Clarifying question**:
What the adviser asks instead of choosing when the decision model's confidence is too low.

**Fix plan**:
The ranked list of applicable fixes, with who should do each and its estimated saving.
_Avoid_: report, results

**Decision**:
A decision model's answer to one typed question (choice, yes/no, or score) with its probabilities; never generated text.
_Avoid_: completion, response

## Disclosure

**Meter**:
The always-visible display of the current visit's data transfer, its emissions and the adviser's tokens.
