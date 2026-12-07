# Providers bring their own rules

**Status:** INTENT (future state, not built). This records the owner's direction (2026-12-06) for
where the rules a filter can use come from. It describes the direction and what it leaves open. It is
not a design.

## Where rules stand

Every rule is declared once on the server, in one list (`MEDIA_RULES` in
`server/modules/media/ruleRegistry.ts`). A rule says what it reads (the catalog or one reported fact);
which providers supply it follows from the connections' declarations, and the fact precedence picks
one value per title. The rules procedure serves every offered rule whatever is connected, each naming
the content types an active provider supplies it for, so the Media page never knows which services
exist.

## The direction

A provider brings its own rules, and the choices they offer, when it is enabled: adding a service
adds its facts and the rules over them without an edit to a central list (north-star belief 9).

## Open

- **Precedence.** When two providers bring a rule over the same fact, which value wins under this
  model is undecided. North-star belief 3 governs until the owner changes it: a fixed precedence of
  kinds of service, and between two of one kind the owner's choice.
- **Precedence configuration** by the owner is later work.
