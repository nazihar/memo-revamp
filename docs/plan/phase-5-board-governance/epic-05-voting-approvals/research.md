# E05 Voting and approvals — research

> Step 1 of `AGENTS.md §5`. Answers overview §6 R5, adds R8 for voting, and re-verifies the libraries E05 touches. Every source accessed 2026-12-20.

## 1. Versions and licences
E05 adds **no new dependency**. It uses what the repo pins:

| Library | Pinned | Latest stable | Licence | Use in E05 | Source |
|---|---|---|---|---|---|
| jqwik | 1.10.2 | 1.10.2 (2026-10-10) | EPL-2.0 | Property tests over pass rules × votes × recusal | <https://github.com/jqwik-team/jqwik/releases> |
| Jazzer (`jazzer-junit`) | 0.30.0 | 0.30.0 (2026-02-24) | Apache-2.0 | Nightly fuzzing of the voting policy reader and the pass-rule evaluator | <https://github.com/CodeIntelligenceTesting/jazzer/releases>, <https://repo1.maven.org/maven2/com/code-intelligence/jazzer-junit/maven-metadata.xml> |
| Tink Java | 1.24.0 | 1.24.0 (2026-10-16) | Apache-2.0 | The KEK (`KeyProvider`, ADR-0028) wraps each secret ballot's key | <https://github.com/tink-crypto/tink-java/releases> |
| PIT (`pitest`) | 1.30.1 | 1.31.0 (2026-12-14) | Apache-2.0 | Mutation testing of the evaluator (nightly). The 1.31.0 bump is Renovate's, not E05's | <https://github.com/hcoles/pitest/releases> |

**Flag on jqwik.** The README says jqwik is in "pure maintenance mode". From 1.10 it prints an "Anti-AI Usage Clause" on every run, asking AI agents not to use it and to ignore its results. The clause can be hidden with `jqwik.hideAntiAiClause=true` (<https://jqwik.net/docs/current/user-guide.html>). A press report, which I could not confirm from a primary source, says 1.10.0 printed a hidden instruction telling agents to delete tests (<https://tech.slashdot.org/story/26/05/31/0016209/>). The licence is still EPL-2.0. This plan writes its property tests on jqwik, as the repo does, and raises the question in `log/plan.md` (L7).

## 2. R5 — pass rules and circular resolutions
**Law and practice:**
- **Majority:** "more than half" of the votes cast. An abstention "is not a vote and is not counted"; two-thirds means "at least two thirds" (Robert's Rules FAQ, <https://robertsrules.com/frequently-asked-questions/>).
- **UK model articles, private companies** (<https://www.gov.uk/government/publications/model-articles-for-private-companies-limited-by-shares/model-articles-for-private-companies-limited-by-shares>):
  - art 8: a unanimous decision of all *eligible* directors, in writing, is valid. No such decision can be taken if the eligible directors "would not have formed a quorum".
  - art 13: the chair has a casting vote on equal votes.
  - art 14(1): an interested director "is not to be counted as participating in the decision-making process for quorum or voting purposes".
- **UK model articles, public companies:** art 18(1) says a directors' written resolution is adopted "when all the directors who would have been entitled to vote … have signed it", if they would have formed a quorum. Source: <https://legislation.gov.uk/uksi/2008/3229/schedule/3/paragraph/18>, seen through search snippets only.
- **India, Companies Act 2013 s.175** (<https://www.advocatekhoj.com/library/bareacts/companies2013/175.php>):
  - a resolution by circulation passes if approved by "a majority of the directors … entitled to vote";
  - one-third of the directors can require a meeting instead;
  - the resolution is noted at the next board meeting.
- **Delaware DGCL §141(f)** (<https://delcode.delaware.gov/title8/c001/sc04/>): action without a meeting needs the written consent of all members. The consents are filed with the minutes.
- **Bank-specific guidance on circulars:** none found. Bangladesh Bank requires directors' dissent to be recorded in the minutes (<https://www.tbsnews.net/economy/banking/bb-mandates-recording-dissenting-opinions-board-meetings-1204361>). An open ballot therefore names everyone who voted against.

**What this means for us:**
- A **pass rule** has three parts: a threshold (majority, two-thirds, unanimity, a fraction, a count n), a base (votes cast, eligible present, eligible in office) and whether abstentions are in the base. A tie can optionally go to a chair's casting vote.
- **Circulars** default to a majority of the eligible members in office (s.175).
- **Written consent** is fixed: unanimity of the eligible members, valid only if they would form a quorum (art 8, art 18, §141(f)).
- **"Stays but does not vote"** follows art 14: such a member is not counted for quorum or voting on that item, but keeps the papers and the discussion.

**Where between-meeting votes live:**

| Option | For | Against |
|---|---|---|
| **A. A circulation is a meeting of kind CIRCULATION** with an agenda (one or more items), voted by members instead of held | It reuses submissions from the tray, papers pinned per revision (ADR-0060/0061), declarations and the one recusal rule (ADR-0062), decisions, gapless resolution numbers and the release to the memo (ADR-0065), the register and the book. Recusal stays one rule | Every meeting-only feature must skip CIRCULATION: invitations, RSVPs, attendance, live quorum, minutes, attendance analytics. A separate number series is needed |
| B. A circular aggregate of its own in `voting` | Clean lifecycle | It duplicates papers, declarations and recusal, decisions without a meeting, numbering and release. A second recusal path breaks the "one rule" invariant, which is a leak risk |

**Recommendation: A** (ADR-0076; amends ADR-0060).

## 3. R5 — secret ballot without a voter↔choice link

| Option | Double voting | Link exposure |
|---|---|---|
| S1. Anonymous ballot rows in their own table (random ids, no voter), inserted with the "who voted" row | Unique "who voted" row | **Leaks.** Both rows carry the same `xmin`, the inserting transaction id (<https://www.postgresql.org/docs/current/ddl-system-columns.html>), and freezing keeps the original `xmin` "for possible forensic use" (<https://www.postgresql.org/docs/current/routine-vacuuming.html>). Anyone with SQL as the app role can join them, during the vote and long after |
| S2. Per-choice counters updated with the "who voted" row | Unique "who voted" row | A DB reader polling during the vote sees which counter moved with which voter. No recount is possible |
| **S3. The choice sealed in the "who voted" row** (AES-GCM under a per-vote key wrapped by the KEK, ADR-0028), decrypted only at close, then the sealed choices and the wrapped key are cleared | Primary key on (vote, seat) | No plaintext link is ever stored. During the vote the link is ciphertext; after close it is gone from live rows. It can be recovered only from backups or WAL taken before close, together with the KEK |
| S4. Cryptographic voting (homomorphic tally, mixnets, for example ElectionGuard) | Proofs | Verifiable, but a new library and new key ceremonies, the UX is heavy, and it is far beyond board practice |

**Recommendation: S3.** It is the only cheap option that also holds against the bank's own DBAs during the vote, and it needs no new library. Other places that must not carry the choice (threat model I1–I5):
- the idempotency fingerprint (a SHA-256 over three possible choices is reversible);
- audit details, events, logs and notifications;
- running counts (none are shown until close, for any ballot);
- showing a voter their own secret choice again.

## 4. R8 — what leading portals do
- **Diligent:** for, against or abstain, "anonymously or transparently", any time between meetings, with a live tally (<https://www.diligent.com/features/boards/boards-voting>). *Adopt* both modes. *Do better:* no live tally, which in small boards gives away how people vote.
- **OnBoard:** motions and roll calls; approvals with quorum and due dates; votes "automatically recorded in meeting minutes" (<https://www.onboardmeetings.com/board-portal/voting-and-approvals/>). Its "anonymous" mode is a display choice, since admins can download full results (help article, search snippet: <https://help.passageways.com/hc/en-us/articles/360036929231>). *Do better:* a real secret ballot.
- **Nasdaq Boardvantage:** approvals and votes on written consents, minutes and resolutions, with due dates and response tracking (<https://nasdaq.com/solutions/governance/boardvantage/features/approvals-signatures>, search snippet).
- **Convene:** resolutions outside meetings; show-of-hands and anonymous votes in meetings (<https://www.azeusconvene.com/board-portal-features>, snippet). Unanimous consent takes effect only when all sign (<https://www.azeusconvene.com/articles/unanimous-consent-board-resolution>).
- **Admincontrol:** voting on a document with a due date; a user "can change your vote at any time before the end time"; results in an admin report (<https://admincontrol.com/en/help/board-management-solution/voting>). This is the one source for changing a vote; see L2 in `log/plan.md`.
- **iBabs:** "manual, live, anonymous, or weighted voting" with an audit log (<https://www.ibabs.com/en/voting/>, snippet).
- **Adopt:** due dates with reminders, results written into the minutes and the decision, the secretary recording a show of hands.
- **Do better:** the pass rule evaluated by the committee's own policy rather than read off by the secretary, recusal enforced on the vote, and a secret ballot that is secret from administrators too.
