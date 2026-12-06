## What is a finding?
A blocking finding should be graded by its impact on the owner, state and data.
Any inconsistent or unrecoverable state is a BLOCKER that requires fixing now.
A standards violation is a smell like any other and should not follow a textbook fix, it is traced and designed to determine the scope of the change to fix.

## The standards that neither linting or tests can cover
1. Discriminating Unions: Use state machines over isolated booleans, make invalid states illegal by design. Use ReturnType pattern for known business failures
2. Boundary Narrowing: Typescript is only strong when the data is literal in code. Use TS backed parser like Zod over inline validation at the system boundaries.
3. Deep Modules: Respect module boundaries and separation of concerns by design.
4. Side-effect isolation: Default to pure functions, inject configuration to reduce complexity
5. Cohesion and Coupling: Things that change together, live together. Sequencing will be structurally enforced.
6. Idempotency: State mutations should be idempotent for the same input
7. Deterministic queries: sort, order and limit should be reliable
8. Explicit State Ownership: The thing that owns the state controls how it is accessed and the interface is both designed and named around that control.
9. Ubiquitous language: Keep GLOSSARY up-to-date and accurate.
10. Tight external coupling: No I/O inside database transactions.
