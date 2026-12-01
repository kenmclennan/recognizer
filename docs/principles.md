# Principles

Hexagonal, clean and onion architecture are each one arrangement of the same few principles, drawn from Martin, Fowler, Evans, Parnas and Jackson. Recognizer works from the principles, never from a named architecture: a structural warning is a principle violation, reported as a candidate with its evidence attached, never as a verdict. The scan supplies the facts; the policy declares the intent the facts cannot carry.

A structural finding meets four rules:

- It rests on a principle published in the software engineering literature or by a widely respected authority, names that principle and applies it as published. A principle is never invented, renamed or adjusted, for example by adding a threshold its author does not state.
- It is decided from facts in the scan or from intent the policy declares, never from intent inferred from the shape of the import graph.
- It belongs to a file: the file whose code causes it, with the import or declaration where one is known. A folder or a component declares nothing, so a problem seen in a grouping is raised on the files whose imports make it, or not at all.
- It detects the problem and shows its evidence. Proposing the change that solves it is left to another tool.

| Reported as | Principle | Citation | Evidence | Needs from the policy |
| --- | --- | --- | --- | --- |
| `cycle` | Levelization: no cyclic physical dependencies between files; Martin's Acyclic Dependencies Principle is the component form | John Lakos, Large-Scale C++ Software Design, 1996 | the files and edges of the cycle | nothing |
| rule violation from a legacy `level` rule | Dependency Inversion Principle | Robert C. Martin, "The Dependency Inversion Principle", C++ Report, 1996 | the edge, its lines and the level rule it breaks | the level order of a retired policy, read from a findings file written before the migration |
| rule violation from `forbid` | Repository policy: the repository's own rule, named as such (declared intent, not a principle Recognizer asserts) | none | the edge, its lines and the rule it breaks | the `forbid` rule |
| `unused_exports` | Information hiding | David Parnas, "On the Criteria To Be Used in Decomposing Systems into Modules", 1972 | the exported members no other file imports | nothing |
| `orphan` | Dead code | Robert C. Martin, Clean Code, 2008, heuristic G9 | the file nothing imports | nothing |
| `private_imports` | Information hiding, with PEP 8's definition of private (a leading underscore) | David Parnas, "On the Criteria To Be Used in Decomposing Systems into Modules", 1972 | the private names a Python file imports from other files | nothing |
| `long_function` | Functions should be small | Robert C. Martin, Clean Code, 2008, chapter 3 | the function and its length | nothing |
| `duplication` | Don't Repeat Yourself | Andrew Hunt and David Thomas, The Pragmatic Programmer, 1999 | the functions that share one structure and their similarity; its similarity and size settings are tool settings, because it looks for consolidation opportunities | nothing |
| `crap` | C.R.A.P. (Change Risk Anti-Patterns), at its published threshold of 30 | Alberto Savoia and Bob Evans, "This code is CRAP", Google Testing Blog, 2011, CRAP1(m) > 30 | the function, its complexity and its coverage | nothing |
| `mutation` | Mutation testing: a surviving mutant is a gap in the tests; no figure | Richard A. DeMillo, Richard J. Lipton and Frederick G. Sayward, "Hints on Test Data Selection: Help for the Practicing Programmer", Computer, 1978 | the function and its surviving mutations | nothing |
| `complexity` | Cyclomatic complexity limit, at a line of 10; Watson and McCabe's NIST SP 500-235 (1996, section 2.5) states the same limit | Thomas J. McCabe, "A Complexity Measure", IEEE Transactions on Software Engineering, 1976, page 314, upper bound of 10 | the file or member, its value and the line | nothing |
| `coverage` | Code coverage guidelines, at a line of 0.6: 60% is a guideline ("acceptable") its authors say each team may set for itself | Carlos Arguelles, Marko Ivanković and Adam Bender, "Code Coverage Best Practices", Google Testing Blog, 2020, 60% acceptable | the file or member, its value and the line | nothing |

A finding's `principle` is the stable id of its row's principle and the finding carries the citation; `repository-policy` carries none. A shipped sensor cites its source only at the line its source states; a user's own line, or a metric with no published principle, is reported under the metric's name and carries no citation. The principles and citations live in one registry in the library, and the CLI prints a principle by its name.

Not detectable from scan facts, so not reported:

- **Law of Demeter** and **Interface Segregation** need type resolution, which a scan does not carry.
- **Common Closure** is a component-level principle, and change coupling has no published threshold; it may return as a plain git metric.
- **Single Responsibility**, **Liskov Substitution**, **Open/Closed** and **Tell, Don't Ask** need the code's purpose, which is a model review or the onboarding agent (REC-520).
- **Stable Dependencies** and **Acyclic Dependencies** at component level need components in Martin's sense, and a repository has none.

Metrics derived from the scan graph alone (fan-in, fan-out, cycles, instability, abstractness, distance from the main sequence, and the same per folder as folder metrics) are structural facts and are computed by structural analysis. Duplication is derived from source text by structural analysis's duplication check, which needs no run. Anything measured by running something (tests, mutation, git history) is measured by a sensor, which writes it as an overlay, and a sensor that judges it reads the overlay.
