# Warden: purpose and intent

North star: why Warden exists, what it believes and what it must never become. Only the owner changes it. Every plan, review finding and fix is judged by whether it moves Warden toward it. How Warden is built lives in `docs/architecture/`.

## Purpose

A media server owner runs several services: a film manager, a series manager, a media server, a watch-history tracker and a request manager. Each knows and does things the others can't.

The owner wants to act in one service on what others know:

> Delete films added from a list, unwatched for 90 days, and on no user's wishlist.

The film manager knows "added from a list", the tracker or media server knows "unwatched", the request manager knows "wishlist", and the film manager deletes. No single service can do it alone.

Warden lets the owner state a condition over what any of their services know, and act in any service on the titles that meet it. It never decides what the owner should do; it makes their decisions possible, safe and repeatable.

## Beliefs

1. **The owner composes; Warden does not predict.** Warden offers building blocks: facts about titles, conditions that combine freely, and actions services can perform. A capability built for one scenario, instead of as a block every scenario can use, moves away from this.

2. **Any fact can drive any action.** A fact from any service can select titles for an action in any other, limited only by whether both can address the same title, never by which services they are.

3. **Knowing that items in different services are one title is Warden's core value.** Everything that asks "is this the same title" gets the same answer. A title is every edition of it everywhere: it meets a condition when any copy does (different conditions may be met by different copies), an action acts on every copy the acting service holds, and an exclusion protects all of it. This simple rule is chosen on purpose; treating editions separately, so an automation can act on one edition's state, is a later requirement. Each fact has one value per title: when services disagree, a fixed precedence of kinds of service decides, and between two of one kind the owner's choice wins, or the first connected until they choose.

4. **The services own the truth; Warden holds one copy for speed.** The copy lives in Warden's database, is kept up to date on the owner's schedule, and can be rebuilt from the services at any time without losing anything the owner made. Every part of Warden answers from it. A cache serves it from memory, so reads and scheduled mass writes need no complex indexing, and is never a second source of answers.

5. **Warden owns only what the owner makes in it:** connections, conditions, automations and the history of what Warden did. It must never lose these.

6. **Warden's knowledge is stale by design, and says so.** What Warden knows is as of its last refresh. Refreshing is scheduled work on the same automation mechanism, so the owner can see and set how fresh Warden is. Everything Warden shows or uses says how current it is. Matches show what the copy holds now, not a promise of what a later run will act on. Warden never holds back actions, adds manual steps or demands fresh data to work around staleness. A successful answer from a service is its truth, even when empty; only an error or no answer is a failure, and then Warden keeps what it last had.

7. **Destructive actions are the owner's choice, and accountable.** The owner can schedule any action and accepts that it acts on the copy as it stands when the run happens. Warden never decides whether an action may run because of how much it would affect. It makes clear when an action is destructive, and warns well before the schedule reaches it when one would affect a large share of the library. What an automation would act on now is always one step away; reviewing it is never required. When Warden doesn't know enough to do what the owner meant, it leaves things as they are, because what it leaves can be done later and what it destroys can't be undone. Warden does not run a destructive action when a service it depends on failed to answer, or has never been read, because that is more likely a fault than intent. A fact another service still supplies does not depend on the one that failed; a fact about one service's copy depends only on that service. Afterwards, Warden can always say what it did, in which service, to which titles and when, even after the titles, the automation or the service are gone.

8. **One meaning per idea.** Each idea has one name and one way of working, in what the owner sees, how services are reached and how Warden is built. Two ways of answering one question is a defect, however well each works.

9. **Adding a service adds facts and actions, and changes nothing else.** It needs no new kinds of condition or automation and no special cases. Each content type is managed by one kind of service; a second kind is a later requirement.

## Constraints

- Self-hosted for one owner, who claims Warden on first sign-in.
- Warden reads freely but changes a service only through an action the owner set up.
- Warden coordinates services; it never replaces their own jobs of finding, downloading, playing or requesting.
- Warden stays fast and light at any library size. Libraries run to thousands of titles, each with artwork, and Warden runs in a small container beside the owner's other services, so neither the owner's browser nor the server carries more work or memory than what the owner is looking at needs. The owner always sees what is still on its way.

## Using this document

1. Ask which belief a finding, plan or fix serves or breaks, and choose the shape that keeps them all.
2. Reject a fix that removes a symptom but breaks a belief.
3. When a belief reads two ways or says nothing about a decision, ask the owner and sharpen this document before building.
