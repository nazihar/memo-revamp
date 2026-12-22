# Phase 5 walk: board governance

This walk covers board books, voting, signatures, the live meeting, director mode, review rooms and one full board cycle. You do it alone on the dev site, **https://dev.memo-revamp.naziharitsolution.com**. It takes about 60 minutes, plus 5 minutes to get ready:

| Part | What | Minutes |
|---|---|---|
| Get ready | Windows, sign-ins, two PDFs | 5 |
| 1 | The board book | 9 |
| 2 | Voting and approvals | 6 |
| 3 | Signatures | 4 |
| 4 | The live meeting, then director mode | 11 |
| 5 | Review rooms | 8 |
| 6 | Close-out: a full board cycle and the signed PDF | 20 |

Button and menu names are written in **bold**, exactly as memo shows them. Lines starting with **Check:** are the places where something can go wrong. If what you see is different, write down the part and step number and what you saw, then carry on. Dev has been used for testing, so numbers and dates may differ from this script. That is fine.

---

## Get ready (5 minutes)

**What you need**
- **The demo password and the demo authenticator key.** Every demo account uses the same password and the same authenticator key. You used them in earlier walks. If you no longer have them, ask the team; they are kept on the dev server, not in the code.
- **An authenticator app on your phone** (Microsoft Authenticator or Google Authenticator) with the demo key added once, for example as "memo demo". That one entry gives the 6-digit code for every demo account.
- **Two short PDFs with some text in them**, for example any web page printed to PDF. Call them "Liquidity plan" and "Room paper". Anything under 50 MB is fine.
- **Adobe Acrobat Reader** (free) and **Microsoft Edge**, for part 6.

**Four windows, four people.** All private windows of one browser share one sign-in, so one browser can hold only two people: its normal window and its private window. Use two browsers:

| Window | Browser | Who |
|---|---|---|
| A | Edge, normal window | Demo Company Secretary, the whole walk |
| B | Edge, InPrivate window | Demo Director, the whole walk |
| C | Chrome, normal window | Demo Board Member (part 4), then Demo Head of Finance (part 6) |
| D | Chrome, Incognito window | Demo Head of Credit (parts 4 and 5) |

If you have only Edge, add a second Edge profile (the profile picture at the top, then add a profile). Each profile has its own normal and InPrivate window.

**The demo people**

| Name | Sign-in email | Their part in this walk |
|---|---|---|
| Demo Company Secretary | secretary@demo.example | Secretary of every committee. Runs the books, meetings, votes, minutes and rooms |
| Demo Director | director@demo.example | Chair of the Management Credit Committee, with a test signing certificate. Member of the Board and the Board Risk Committee |
| Demo Board Member | board.member@demo.example | Chair of the Board Risk Committee. Sits only on committees, so memo shows them director mode |
| Demo Head of Credit | head.credit@demo.example | Follows the live meeting; the person invited to the review room |
| Demo Head of Finance | head.finance@demo.example | Member of the Management Credit Committee; votes and answers on the minutes in part 6 |

**How to sign in**
1. Open the dev site. On **Sign in**, type the **Email** and the **Password**, then press **Sign in**.
2. On **Enter your code**, type the 6-digit code from your authenticator app in **Code** and press **Continue**.
3. To change person in a window, open the account menu (your name, top right) and choose **Sign out**. In director mode, **Sign out** is always on screen.

**About "Confirm it is you".** Votes, sign-offs, approvals and signatures ask for a fresh code when that person last typed one more than 30 minutes ago. A box called **Confirm it is you** opens. Type the code in **Code** and press **Confirm**. If it does not ask, the last code is still fresh; that is correct. A code works once per person: if memo says "That did not match", wait for the next code in the app (up to 30 seconds) and type that one.

**Now:** sign in window A as Demo Company Secretary and window B as Demo Director.

**Check:** in window A, go to **Committees**, then **Management Credit Committee**. There should be a **Review rooms** tab. If there is not, review rooms are not on dev yet: skip part 5 and tell the team.

---

## Part 1. The board book (9 minutes)

Each meeting's papers are compiled into one board book. Every reader gets their own copy with their name on every page. The meeting used here is the Board Risk Committee's **Quarterly risk review**. It already has a late change and some of Demo Director's notes.

**Window A, Demo Company Secretary**
1. Go to **Committees**, then **Board Risk Committee**, then the **Meetings** tab. Open **Quarterly risk review**. If it is not under **Upcoming**, look under **Past**.
2. Above the agenda is the **Board book** panel. You should see the revision and page count, a line such as "3 versions for 15 people", and "n copies made, each marked with its reader's name".
   **Check:** if the panel says the book is still being made, wait a minute. If it still is, note it.
3. Press **Open the book**. This is her own copy. At the top of every page is her name, the committee, the revision, the date and a copy code, and her name runs across the page in light grey. Use the bookmarks on the side to jump to a paper. Close it with **Back to the meeting**.
4. Press **See someone's book**. In **Person**, choose **Demo Director**, then press **Open their book**. The title says "Copy for Demo Director". Find "Term loan, Delta Textiles": he declared an interest in it, so his copy has a page saying "The papers of this item are not in your book." Every reader who may not see an item gets the same words, whatever the reason. Opening someone's copy is recorded. Close it.
5. Open **What changed in revision n** on the panel. You should see a line like "Item n · Risk appetite statement 2027: paper replaced". A change is named only in the books of people who can see that item.

**Window B, Demo Director**
6. Go to **Meetings** and open **Quarterly risk review**. If it is not listed, use **Show earlier meetings**, or go through **Committees**, **Board Risk Committee**, **Meetings**, **Past**.
7. The **Your board book** card shows the revision, the pages, the date it was issued, and "Changed since your previous version: item n." with **See what changed**, **Open the book**, "Your name is on every page. Printing is recorded." and **Earlier versions**.
   **Check:** if the card does not say "Changed since your previous version", note it.
8. Press **See what changed**. The book opens at the changed paper, and its first page says "Changed in this version".
9. Press **F** (or **Search**). In **Search this book**, type "climate" and press Enter. You see the number of results, each with its page and the words around it. Choose one: the book moves there and marks the words.
10. Press **Print**, choose **This item**, then press **Print**. The print is recorded first, then the pages are prepared with his name on each, and your browser's print box opens. Cancel it there: nothing needs to print. Then press Ctrl+P on the keyboard. The browser prints only one sentence: "To print from your book, use Print in the book viewer. Each print is recorded."
11. Press **Notes**. The panel says "Only you see your notes unless you share one." **Mine** lists his highlights and notes by page. **Earlier** has a highlight he made on the paper that was replaced. Marks on papers that did not change moved to the new copy by themselves; a mark never moves onto a new version of a paper.
12. Under **Mine**, choose his highlight on "Liquidity and funding update". On its card, press **Share**. Tick **Demo Board Member**, then press **Share**. You should see "Note shared with Demo Board Member. They have been told."

**Window A, Demo Company Secretary**
13. On the meeting, press **Open the book**, then **Notes**, then **Shared with me**. Demo Director's note on "Business continuity test results" is there, read only: "Shared with you. Only Demo Director can change it." Administrators never see anyone's notes.

Point to remember: nothing can stop a screenshot or a photo. The name on every page and the record of every opening and print are the controls.

---

## Part 2. Voting and approvals (6 minutes)

**Window A, Demo Company Secretary: results of a held meeting**
1. Go to **Committees**, **Board Risk Committee**, **Meetings**, **Past**, and open **Special meeting, limits and remuneration**. Open the **Decisions** tab.
2. Choose "Single-borrower limit, Jamuna Cement". You should see "Carried: 2 for, 1 against, 0 abstained." and "Against: Demo Director". An open ballot names who voted against, and that goes into the minutes.
3. Choose "Chief Risk Officer's remuneration". You should see "Secret ballot: counts only. Nobody is named." Nobody, not the secretary, an administrator or the auditor, can see who voted which way.
4. Choose "Liquidity contingency funding plan". Carried 2 to 0. Demo Director declared an interest, and the chair let him stay for the discussion but not vote.

**Window B, Demo Director: a vote between meetings**
5. Go to **Home**. Under **Votes waiting for you** are the Board's three circulations, each with its deadline.
   **Check:** if the list is empty, note it and go on to step 9. You still see a vote cast in part 6.
6. On "Written consent: statutory auditors", press **Vote**. The page asks "Do you consent?" and says "Your vote is final once given. Vote on each item."
7. Press **I consent**. A box titled "You are voting I consent" says "You cannot change your vote." Press **I consent** in the box.
8. If **Confirm it is you** opens, type the code and press **Confirm**. This is the step-up confirmation. You should see "Your vote on item 1 is recorded." and "You have voted on every item you may vote on." The vote buttons are gone: **a ballot is final once cast**. Go back to **Home**: the written consent is no longer listed.
   If the box did not open, his last code was under 30 minutes old. You will see it in part 6.

**Window A, Demo Company Secretary: the secretary's view**
9. Go to **Committees**, **Board of Directors**, **Meetings**, and open **Written consent: statutory auditors**. It is "Out for votes", with its closing date and a line such as "2 of 3 have voted". A circulation closes by itself when the last person votes, or at the deadline, and then gets its resolution number.

---

## Part 3. Signatures (4 minutes)

Minutes and resolution extracts are signed digitally, the kind of signature Adobe Acrobat can check. **For now memo signs with a test certificate; the certificate authority and the timestamp service come later, together.**

**Window B, Demo Director**
1. Go to **Committees**, **Management Credit Committee**, **Meetings**, **Past**, and open **Monthly credit review**. If you do not see it, press **Show earlier meetings**. Press **Open the minutes**.
2. Find the **Signatures** card. The secretary has signed already. Chair should say "Waiting". The card also says "Signed with test certificates. Not valid outside this demo."
   **Check:** if Chair already says "Signed", the chair signed it during testing. Skip to step 5.
3. Press **Sign the minutes**. The box "Sign the minutes record" says exactly what he signs: the version, the number of pages and a fingerprint. Under **Your signing certificate** is a **Test certificate** badge.
4. Press **Sign**. If **Confirm it is you** opens, type the code and press **Confirm**. The row shows "Signing…", then "Signed" with the time. The card says "The minutes are fully signed."
5. Press **Details**. Under **Signature details**, Chair and Secretary each say "Valid, test certificate", with the time, the certificate and its issuer, "PAdES B-B (no timestamp)", and "Not checked: no certificate authority is connected". Press **Check signatures**: "Checked just now."

---

## Part 4. The live meeting, then director mode (11 minutes)

### The live meeting (6 minutes)
Everyone's page follows the meeting as it moves, within about a second. The meeting is the Board Risk Committee's **Quarterly risk review** again. You use three windows side by side: A (secretary), C (the chair) and D (a member).

**Window C, sign in as Demo Board Member**
1. memo opens straight in **director mode**: larger text and buttons, five places, with **Sign out** and **Use the full app** always on screen. A welcome card shows once; press **Got it**.
2. To chair the meeting, press **Use the full app**. You come back to director mode later in this part.

**Window A, Demo Company Secretary**
3. Open **Quarterly risk review** again (**Committees**, **Board Risk Committee**, **Meetings**). Press **Start the meeting** at the top. If you do not see it, it is under the **⋯** button next to the other buttons. Press **Start the meeting** in the box.
4. On the **Attendance** tab, press **Mark everyone who said yes as present**, then confirm in the box. If Demo Board Member or Demo Head of Credit is not shown as present, press **In person** on their row. **Where the meeting stands** should say the meeting is quorate.

**Window D, sign in as Demo Head of Credit**
5. Open the same meeting (**Meetings**, or **Committees**, **Board Risk Committee**, **Meetings**). He stands in for Demo Director, who sent apologies. The header says **Live**, and **Follow the meeting** is on.

**The chair moves the meeting**
6. Window C: open the meeting. Above the agenda is **The item in progress**: "No item is in progress yet.", with **Previous item** and **Next item**. Press **Next item**. The strip says "Now: item 1 — …" and "Moved by you".
7. Within about a second, window D marks that item **Now** and scrolls to it, and window A says "Moved by the chair".
   **Check:** if window D does not move within a few seconds, note it.
8. Window D: scroll away with the mouse wheel. Window C: press **Next item** again. Window D stays where it is, and a small bar at the bottom says "Now: item 2 · **Go to it**". Press **Go to it**: the page jumps there and follows again.
9. Window C: on "Term loan, Delta Textiles", press **Make this the current item**. Window D's card for it says "You will be asked to leave the room for this item. Its papers are not shown to you." He stands in for Demo Director, who declared an interest, so he cannot see it either.

Leave the meeting in progress. Do not mark it as held.

### Director mode (5 minutes)
Director mode is the same app at a larger size for people who only sit on committees. It is never a different set of permissions.

**Window C, Demo Board Member**
10. Open the account menu and choose **Use director mode**. It switches without reloading the page.
11. **Home**: **Waiting for you** lists the most pressing things first: votes, signatures, invitations, minutes, then one line for actions. Each row has one button. **Your next meetings** shows each meeting with its book. The meeting you just started shows "In progress now".
12. Go to **Board books**. Open the book of the Board Risk Committee meeting (if it is not listed, press **Show earlier meetings**). Now, in window A, the secretary presses **Next item** on the meeting. Window C's book follows: "The meeting now" shows the new item.
13. Go to **My actions**. The Board Audit Committee's action "Agree with the external auditor the points of this year's management letter" is there with its due date, or how many days it is overdue. **Open** shows it.
    **Check:** if the list is empty, note it.
14. Go to **My account**. Under **How memo looks for you** are **Let memo choose**, **Director mode** and **The full app**. Choose **Let memo choose** and press **Save my choice**. This puts the account back as it was. The choice is kept on the server, so it follows the person to another device.
15. **Two decisions for you.** Make the window narrow, about the width of a phone, or open the site on your phone.
    - **Column width.** On a laptop, director mode's text column is about 855 pixels wide; the design said at most 720. Do you want it narrower?
    - **Phone labels.** On a phone, the labels under the five places are small (12 px). Are they readable enough?
    Write down your answer to each.

---

## Part 5. Review rooms (8 minutes)

A review room lets invited people read papers in the secure viewer and sign off on each matter by a deadline. A sign-off is advice to the committee, not a vote. Use windows A (secretary) and D (Demo Head of Credit).

**Window A, Demo Company Secretary: set up the room**
1. Go to **Committees**, **Management Credit Committee**, and the **Review rooms** tab. You see **Open**, **Drafts** and **Closed**.
2. Press **New review room**. **Title**: "Working capital renewal, Padma Textiles". **Closes on**: tomorrow. **At**: 17:00. Leave **Classification** as it is. Press **Create the draft**. You should see "Draft created. Add its matters and invitees, then open it." **Before it opens** lists what is missing.
3. Press **Add a matter**. **Title**: "Working capital renewal". Press **Add the matter**.
4. Press **Upload a paper**, then **Choose a file**, and pick your "Room paper" PDF. Wait for "Paper added.", then close the panel.
5. Open the **Invitees** tab, press **Invite people**, tick **Demo Head of Credit**, and press **Invite**. You should see "Invited." Anyone cleared for the room can be invited; the committee's members are offered first.
6. Press **Open the room**. The box says "Revision 1 of the matter and its papers is published and numbered." and that the invitee gets their own watermarked copy. Press **Open the room**. You should see "MCC R1/2026 is open. The invitee was told." (the number may differ).
7. A reminder: press **Remind those pending**. The box names Demo Head of Credit. Press **Remind them**. You should see "1 person was reminded." Reminders by hand work at most once an hour; one more goes by itself before the room closes.

**Window D, Demo Head of Credit: read and sign off**
8. Open the bell (**Notifications**). You see that the room was opened, and "Reminder: you have a matter to sign off on in MCC R1/2026, which closes …".
   **Check:** if the reminder is not there after a minute, note it.
9. Go to **Home**. Under **To review**, press **Review** on the room. The page says "Read each matter and sign off: Approve, Comment or Decline. A sign-off is advice to the committee, not a vote. You can change it until the room closes."
   If memo first asks about interests, say you have none to declare.
10. Press **Read** on the paper. It opens his own copy with his name on every page; he can highlight and add notes as in part 1. Go back to the room.
11. Press **Sign off**. Nothing is chosen for him. Choose **Comment** and type "Ask for the latest stock report." Press **Continue** (or **Sign off**). If **Confirm it is you** opens, type the code and press **Confirm**. You should see "Your sign-off on matter 1 is recorded." and "You commented on revision 1, …" with **Change**. Unlike a vote, a sign-off can be changed until the room closes.

**Window A, Demo Company Secretary: track and close**
12. Open the **Sign-offs** tab. The comment is already there, and the count reads "1 commented, 0 pending". Only the committee's secretaries and chair see other people's sign-offs; each invitee sees only their own.
13. Press the **⋯** button at the end of the room's buttons, then **Close now**. The box is "Close the room now?". Press **Close the room**. You should see "… is closed. Sign-offs are final." and "Final: the room has closed."

**Window D, Demo Head of Credit**
14. Without reloading, his page changes within about a minute: "This room closed on …. Its documents are no longer available to you." The room's title and the **Read** button are gone. **Your sign-offs** still shows "Commented on revision 1".
    **Check:** if the page does not change within two minutes, reload once and note it.

---

## Part 6. Close-out: a full board cycle and the signed PDF (20 minutes)

One Management Credit Committee meeting, from the agenda to signed minutes. Its chair, Demo Director, has a test certificate, and this committee approves its minutes by circulation, so the whole cycle fits in one sitting.

**Window C:** sign out Demo Board Member and sign in as **Demo Head of Finance**.

### The meeting, the book and the vote (about 9 minutes)
**Window A, Demo Company Secretary**
1. Go to **Committees**, **Management Credit Committee**, **Meetings**, then **Schedule a meeting**. **Title**: "Liquidity plan review". **Date**: today. **From**: a few minutes ago. **To**: two hours later. Choose **In person** and fill in **Where**. Press **Schedule**. You should see "Meeting scheduled. The members can see it now."
2. Press **Agenda builder**. Choose the committee's standard agenda and press **Start**.
3. Under **For decision**, press **Add item**. **Title on the agenda**: "Liquidity plan". **Purpose**: **For decision**. Press **Add**.
4. On the new item, open its **⋯** menu and choose **Papers**. Under **Upload a paper**, press **Choose a file** and pick your "Liquidity plan" PDF. Wait for "Paper added." The paper deadline has passed, so it is marked as a late paper that needs the chair's agreement. Close the panel.

**Window B, Demo Director (the chair)**
5. Go to **Meetings** and open **Liquidity plan review**, then **Agenda builder**. Under **Late papers: your agreement is needed**, press **Agree to include it**. If **Agree the agenda** is shown, press it and confirm with **Agree the agenda**: "You agreed the agenda."

**Window A, Demo Company Secretary**
6. In the builder, press **Publish revision 1**, then **Publish**. You should see "Revision 1 of the agenda is published." Go back to the meeting. Without a reload, the **Board book** panel shows the book compiling, then "Revision 1 · n pages" and "n copies made, each marked with its reader's name".
   **Check:** if the copies are not made within about two minutes, note it.
7. Press **Start the meeting**, then **Start the meeting** in the box. On **Attendance**, press **In person** for Demo Director, Demo Head of Credit and Demo Head of Finance. Each shows "… is present in person." The meeting is quorate.

**Window B, Demo Director**
8. Open the meeting. On "Liquidity plan", press **Make this the current item**. The header says **Live**.

**Window A, Demo Company Secretary**
9. Open the **Decisions** tab and choose "Liquidity plan". Press **Prepare a vote**. In **The motion (as it will be minuted)**, type "That the committee approves the liquidity plan for 2027." In **If carried**, choose **Approved**. Press **Prepare the vote**, then **Open the vote**. You should see "The vote is open. Members can vote now." and "0 of n have voted".

**Window B, Demo Director**
10. The vote card appears on his page by itself. He is presenting, so it suggests voting from his own device; press **Vote here**. Press **For**. The box "You are voting For" says "You cannot change your vote." Press **Vote For**. If **Confirm it is you** opens, type the code and press **Confirm**. You should see "Your vote is recorded: For."

**Window C, Demo Head of Finance**
11. Open the meeting and vote **For** the same way. On the secretary's page the count goes up by itself.

**Window A, Demo Company Secretary**
12. Press **Close the vote**, then **Close the vote** in the box. You should see "The vote is closed. The result is recorded." and "Carried: 2 for, 0 against, 0 abstained." The decision says "Decided by electronic vote (open ballot)". The secretary did not type the counts.
13. Press **Mark as held**, then **Mark as held** in the box. Within a minute the decision gets its resolution number, such as MCC/2026/014.

### The minutes (about 5 minutes)
14. Window A: press **Open the minutes**, then **Make the draft**. When the draft shows, press **Send to the chair**, then **Send**. The minutes say "With Demo Director for review".
15. Window B: open the meeting, then **Open the minutes**. Press **Ready to circulate**, then **Ready to circulate** in the box: "You agreed the draft. It is now circulated for comments."
16. Window C: open the minutes. Press **No comments**, then **No comments** in the box: "You told the secretary you have no comments."
17. Window A: press **More actions for the minutes**, choose **End the comment period now**, type a reason such as "The chair asked to approve today", and press **End the comment period**. The minutes say "Waiting for Demo Director to approve".
18. Window B: press **Approve the minutes**, then **Approve the minutes** in the box. This time **Confirm it is you** will very likely open: type the code and press **Confirm**. You should see "Approved on …".

### Signing (about 3 minutes)
19. Wait a minute or two while memo makes the locked PDF record of the minutes. Then, in window B, reload the minutes. Under **Signatures**, press **Sign the minutes**, then **Sign**, and confirm the code if asked. The row shows "Signing…", then "Signed".
    **Check:** if no **Signatures** card appears after three minutes, the document server may be down. Note it, and do steps 21 to 26 with the Monthly credit review minutes from part 3 instead.
20. Window A: on the same minutes, press **Sign the minutes**, then **Sign**, and confirm the code. You should see "The minutes are fully signed." Press **Details**: Chair and Secretary each say "Valid, test certificate".

If you have time (2 minutes): open **Decisions** in the menu, find the "Liquidity plan" resolution, press **Issue a certified extract**, then **Confirm with your authenticator**, and type the code. Under **Certified extracts**, press **Sign**, then **Sign**. It shows "Signed by Demo Company Secretary", and its **Details** say "Valid, test certificate".

### The signed PDF in Acrobat and Edge (about 6 minutes)
Do this on your own computer.

21. Window A, on the signed minutes: press **Details**, then **Download the signed PDF**. Under **How to check in Adobe Acrobat**, also press **Download the test root**. This saves a small certificate file. You need it only for step 24.
22. **Acrobat Reader.** Open the PDF. Open the signature panel; the blue bar at the top has a link to it. Expect:
    - a bar saying "At least one signature has problems" or that the signature validity is unknown;
    - two signatures, Chair and Secretary, each "Signature validity is UNKNOWN";
    - in each signature's details, "Document has not been modified since this signature was applied", and that the signer's identity is unknown because the certificate is not in your list of trusted certificates.

    **This is what we expect with a test certificate.** The signatures are real, and Acrobat confirms that nobody has changed the document since it was signed. What Acrobat cannot confirm is *who* signed, because the test certificate does not come from an authority Acrobat trusts. Once your organisation's own certificate authority is connected, the same signatures show as valid with no extra steps.
    **Check:** if Acrobat says the document was modified, or that a signature is invalid, note it. That would be a real problem.
23. **Edge.** Open the same PDF in Edge (right-click the file, **Open with**, **Microsoft Edge**). Edge should show that the document is signed and that it cannot confirm the signer. The exact words were not seen before this walk. Write down what Edge says.
24. *Optional (3 minutes): see it turn valid in Acrobat.* In Acrobat, open **Menu** (or **Edit**), **Preferences**, **Signatures**. Next to **Identities & Trusted Certificates**, press **More**. Choose **Trusted Certificates**, then **Import**, then **Browse**, pick the downloaded certificate file, and press **Import**. Select "memo Test Root CA — NOT FOR PRODUCTION", press **Edit Trust**, tick **Use this certificate as a trusted root**, and press **OK**. Reopen the PDF. Expect "Signed and all signatures are valid." The signing time shown is the time memo recorded, not a timestamp; a timestamp comes with the timestamp service later.
25. *If you did step 24, remove the certificate now.* In the same **Trusted Certificates** list, select "memo Test Root CA — NOT FOR PRODUCTION" and press **Remove**. A trusted test certificate would make any test signature look valid on your computer.
26. memo's own check stays the main one: the **Details** box in memo ("Valid, test certificate", and **Check signatures**).

### Your verdict
- Does this cycle (agenda, book, live meeting, vote, minutes, signatures) cover a full board cycle as you need it? Yes or no, and why.
- Your answers to the two director-mode questions (column width, phone labels).
- Anything you noted at a **Check:** line.

---

## What is not in this phase
- **A screen-reader check by a person** (NVDA or VoiceOver) over the book viewer, notes, voting, signing, the live meeting and director mode. You chose to carry it to a later phase. Keyboard checks and automatic accessibility checks ran on every screen.
- **No certificate authority and no timestamp service yet.** Signing uses a test certificate, so readers such as Acrobat show the signer as not trusted. Both come later, together, connected to your organisation's own certificate authority.
- **Phase 1b is now Phase 7.** Company sign-in (SSO), passkeys, staff sync from HR, key management, emergency access and offboarding are built with Phase 7.
