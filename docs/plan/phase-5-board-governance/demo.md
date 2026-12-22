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
1. Go to **Committees**, then **Board Risk Committee**, then the **Meetings** tab. Under **Upcoming**, open **BRC 1/2026**, "Quarterly risk review". Lists and the page's heading show the meeting's number; the title is under it. If it is not under **Upcoming**, look under **Past**.
2. Above the agenda is the **Board book** panel. You should see the revision and page count ("Revision 4 · 16 pages" on dev today), a line such as "4 versions for 7 people", and "n copies made, each marked with its reader's name".
   **Check:** if the panel says the book is still being made, wait a minute. If it still is, note it.
3. Press **Open the book**. This is her own copy. At the top of every page is her name, the committee, the revision, the date and a copy code, and her name runs across the page in light grey. Use the bookmarks on the side to jump to a paper. Close it with **Back to the meeting**.
4. Press **See someone's book**. In **Person**, choose **Demo Director**, then press **Open their book**. The title says "Copy for Demo Director". Find item 7, "Operational risk incidents, third quarter": he declared an interest in it and asked the chair to decide, so until the chair rules his copy has a page saying "The papers of this item are not in your book." Item 6, "Large exposures and concentration limits", has the same page: its papers go only to the chair. Every reader who may not see an item gets the same words, whatever the reason. Opening someone's copy is recorded. Close it.
5. Open **What changed in revision n** on the panel. You should see a line like "Item n · Risk appetite statement 2027: paper replaced". A change is named only in the books of people who can see that item.

**Window B, Demo Director**
6. Go to **Committees**, **Board Risk Committee**, **Meetings**, and open **BRC 1/2026** (Quarterly risk review) under **Upcoming**. His **Meetings** page lists it too, but among many meetings left by testing.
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
1. Go to **Committees**, **Board Risk Committee**, **Meetings**, **Past**, and open **BRC 18/2026**, "Special meeting, limits and remuneration". Open the **Decisions** tab.
2. Choose "Single-borrower limit, Jamuna Cement". You should see "Carried: 2 for, 1 against, 0 abstained." and "Against: Demo Director". An open ballot names who voted against, and that goes into the minutes.
3. Choose "Chief Risk Officer's remuneration". You should see "Secret ballot: counts only. Nobody is named." Nobody, not the secretary, an administrator or the auditor, can see who voted which way.
4. Choose "Liquidity contingency funding plan". Carried 2 to 0. Demo Director declared an interest, and the chair let him stay for the discussion but not vote.

**Window B, Demo Director: a vote between meetings**
5. Go to **Home**. Under **Votes waiting for you** are the Board's three circulations, **BOD C1/2026** to **C3/2026**, each with its deadline (29 December on dev). Testing may have left others there, such as an "E2E director cycle circular" of the Board Risk Committee; leave them.
   **Check:** if the list is empty, note it and go on to step 9. You still see a vote cast in part 6.
6. On "Written consent: statutory auditors", press **Vote**. The page asks "Do you consent?" and says "Your vote is final once given. Vote on each item."
7. Press **I consent**. A box titled "You are voting I consent" says "You cannot change your vote." Press **I consent** in the box.
8. If **Confirm it is you** opens, type the code and press **Confirm**. This is the step-up confirmation. You should see "Your vote on item 1 is recorded." and "You have voted on every item you may vote on." The vote buttons are gone: **a ballot is final once cast**. Go back to **Home**: the written consent is no longer listed.
   If the box did not open, his last code was under 30 minutes old. You will see it in part 6.

**Window A, Demo Company Secretary: the secretary's view**
9. Go to **Committees**, **Board of Directors**, **Meetings**, and under **Upcoming** open **BOD C2/2026**, "Written consent: statutory auditors". It is "Out for votes", with "Closes …" and a count of votes that went up by one when Demo Director voted (on dev today Demo Board Member has voted, so it reads "2 of 3 have voted" after his vote). A written consent is carried only when every eligible member votes For. A circulation closes by itself when the last person votes, or at the deadline, and then gets its resolution number.

---

## Part 3. Signatures (4 minutes)

Minutes and resolution extracts are signed digitally, the kind of signature Adobe Acrobat can check. **For now memo signs with a test certificate; the certificate authority and the timestamp service come later, together.**

**On dev there are no seeded minutes waiting for the chair's signature.** The Management Credit Committee's "Monthly credit review" was seeded on dev before signing existed: its minutes wait for approval at the next meeting, so they have no record to sign. You sign for yourself in part 6 (steps 19 and 20). Here you look at minutes the automatic test runs signed.

**Window B, Demo Director**
1. Go to **Committees**, **Management Credit Committee**, **Meetings**, **Past**. Open the top meeting called "E2E board cycle …" (a number such as MCC 64/2026). Press **Open the minutes**.
2. Find the **Signatures** card. It says "Each signature is added to the record as a new revision. The record's text never changes.", "Signed with test certificates. Not valid outside this demo." and "The minutes are fully signed.". Chair (Demo Director) and Secretary each say "Signed" with the time.
3. Press **Details**. Under **Signature details**, Chair and Secretary each say "Valid, test certificate", with the time, the certificate and who issued it, "PAdES B-B (no timestamp)", and "Not checked: no certificate authority is connected". Press **Check signatures**: "Checked just now." Close the box.

---

## Part 4. The live meeting, then director mode (11 minutes)

### The live meeting (6 minutes)
Everyone's page follows the meeting as it moves, within about a second. The meeting is the Board Risk Committee's **Quarterly risk review** (BRC 1/2026) again. You use three windows side by side: A (secretary), C (the chair) and D (a member).

**Window C, sign in as Demo Board Member**
1. memo opens straight in **director mode**: larger text and buttons, five places, with **Sign out** and **Use the full app** always on screen. A welcome card shows once; press **Got it**.
2. To chair the meeting, press **Use the full app**. You come back to director mode later in this part.

**Window A, Demo Company Secretary**
3. Open **BRC 1/2026** again (**Committees**, **Board Risk Committee**, **Meetings**, **Upcoming**). Press **Start the meeting** at the top, next to **Agenda builder**; the **⋯** button beside it holds the other actions. Press **Start the meeting** in the box.
4. On the **Attendance** tab, press **Mark everyone who said yes as present (n)**, then **Mark n people present** in the box. On dev, the people who said yes are Demo Head of Credit and Farhana Rahman. Demo Board Member has not replied, so press **In person** on his row. **Where the meeting stands** should say the meeting is quorate.

**Window D, sign in as Demo Head of Credit**
5. Open the same meeting. He is not a member of the Board Risk Committee, so it is not under **Committees**: go to **Meetings**, choose **Past 30 days**, and open **Board Risk Committee — BRC 1/2026**. The list keeps it only until 30 days after its date (23 November); after that, copy the meeting's address from window A into window D. He stands in for Demo Director, who sent apologies. The header says **Live**, and **Follow the meeting** is on.

**The chair moves the meeting**
6. Window C: open the meeting. Above the agenda is **The item in progress**: "No item is in progress yet.", with **Previous item** and **Next item**. Press **Next item**. The strip says "Now: item 1 — …" and "Moved by you".
7. Within about a second, window D marks that item **Now** and scrolls to it, and window A says "Moved by the chair".
   **Check:** if window D does not move within a few seconds, note it.
8. Window D: scroll away with the mouse wheel. Window C: press **Next item** again. Window D stays where it is, and a small bar at the bottom says "Now: item 2 · **Go to it**". Press **Go to it**: the page jumps there and follows again.
9. Window C: on item 7, "Operational risk incidents, third quarter", press **Make this the current item**. Window D's card for it says "This item is in progress now." and "You will be asked to leave the room for this item. Its papers are not shown to you." He stands in for Demo Director, who declared an interest in it, so he cannot see it either (his agenda already marks it "You declared an interest").

Leave the meeting in progress. Do not mark it as held.

### Director mode (5 minutes)
Director mode is the same app at a larger size for people who only sit on committees. It is never a different set of permissions.

**Window C, Demo Board Member**
10. Open the account menu and choose **Use director mode**. It switches without reloading the page.
11. **Home**: **Waiting for you** lists the most pressing things first: votes, signatures, invitations, minutes, then one line for actions. Each row has one button. **Your next meetings** shows each meeting with its book. The meeting you just started shows "In progress now".
12. Go to **Board books**. Open the book of **BRC 1/2026**, under **Past 30 days** (if it is not listed, press **Show earlier meetings** at the end). Now, in window A, the secretary presses **Next item** on the meeting. Window C's book follows: "The meeting now" shows the new item.
13. Go to **My actions**. Under **Open**, the Board Audit Committee's action **BAC A1/2026**, "Agree with the external auditor the points of this year's management letter" is there with its due date, or how many days it is overdue. **Open** shows it.
    **Check:** if the list is empty, note it.
14. Go to **My account**. Under **How memo looks for you** are **Director mode (larger, simpler)**, **The full app** and **Let memo choose (director mode, because you sit only on committees)**. Choose **Let memo choose** and press **Save my choice**. This puts the account back as it was. The choice is kept on the server, so it follows the person to another device.
15. **Two decisions for you.** Make the window narrow, about the width of a phone, or open the site on your phone.
    - **Column width.** On a laptop, director mode's text column is about 855 pixels wide; the design said at most 720. Do you want it narrower?
    - **Phone labels.** On a phone, the labels under the five places are small (12 px). Are they readable enough?
    Write down your answer to each.

---

## Part 5. Review rooms (8 minutes)

A review room lets invited people read papers in the secure viewer and sign off on each matter by a deadline. A sign-off is advice to the committee, not a vote. Use windows A (secretary) and D (Demo Head of Credit).

**Window A, Demo Company Secretary: set up the room**
1. Go to **Committees**, **Management Credit Committee**, and the **Review rooms** tab. You see **Open (n)**, **Drafts (n)** and **Closed (n)**; testing has left some closed rooms.
2. Press **New review room**. **Title**: "Working capital renewal, Padma Textiles". Leave **Classification**, **Closes on** and **At** as they are (the room closes three days after it opens, at 17:00 Dhaka time; you can change it when you open the room). Press **Create the draft**. You should see "Draft created. Add its matters and invitees, then open it." **Before it opens** lists what is missing.
3. Press **Add a matter**. **Title**: "Working capital renewal". Press **Add the matter**.
4. Press **Upload a paper** (under the matters). A panel "Item 1 · Working capital renewal" opens at its **Papers** tab. Under **Upload a paper**, click the area that says "Choose a file, or drop it on this area." and pick your "Room paper" PDF. Wait for "Paper added." and the paper's name in the list, then close the panel with its **✕** button (**Close**), or press Esc. **Before it opens** now says "1 matter, with its papers."
5. Open the **Invitees** tab, press **Invite people**, tick **Demo Head of Credit** (under "Committee members in office not yet invited"), and press **Invite**. You should see "Invited." Anyone cleared for the room can be invited; the committee's members are offered first.
6. Press **Open the room**. The box "Open the room?" shows **Closes on** and **At** again, says "Revision 1 of the matter and its papers is published and numbered." and "The invitee gets their own watermarked copy and is asked to declare any interest first." Press **Open the room**. You should see "MCC Rn/2026 is open. The invitee was told." The room's number is the next free one: testing has used R1 to R3, so expect R4 or higher.
7. A reminder: press **Remind those pending**. The box names Demo Head of Credit. Press **Remind them**. You should see "1 person was reminded." Reminders by hand work at most once an hour; one more goes by itself before the room closes.

**Window D, Demo Head of Credit: read and sign off**
8. Open the bell (**Notifications**). You see "Management Credit Committee opened review room MCC Rn/2026. It closes …", "Please declare any interests in the agenda for Management Credit Committee on …", and "Reminder: you have a matter to sign off on in MCC Rn/2026, which closes …".
   **Check:** if the reminder is not there after a minute, note it.
9. Go to **Home**. Under **To review**, press **Review** on the room. The page says "Read each matter and sign off: Approve, Comment or Decline. A sign-off is advice to the committee, not a vote. You can change it until the room closes." memo does not stop him to ask about interests before he reads: the request to declare is the separate notification in step 8, which he can leave for now.
10. Press **Read** on the paper. It opens his own copy with his name on every page; the first time, it may say "Your book is being prepared." for a few seconds. He can highlight and add notes as in part 1. Go back to the room with **Back to the meeting**.
11. Press **Sign off**. Nothing is chosen for him. Choose **Comment** and type "Ask for the latest stock report." in **Comment**. Press **Continue**. If **Confirm it is you** opens, type the code and press **Confirm**. You should see "Your sign-off on matter 1 is recorded." and "You commented on revision 1, …" with **Change**. Unlike a vote, a sign-off can be changed until the room closes.

**Window A, Demo Company Secretary: track and close**
12. Open the **Sign-offs** tab. The comment is already there, and the count reads "Matter 1: 0 approved, 1 commented, 0 declined, 0 pending." Only the committee's secretaries and chair see other people's sign-offs; each invitee sees only their own.
13. Press the **⋯** button after **Remind those pending** and **Extend**, then **Close now**. The box is "Close the room now?". Press **Close the room**. You should see "… is closed. Sign-offs are final." and "Final: the room has closed."

**Window D, Demo Head of Credit**
14. Without reloading, his page changes within about a minute: "This room closed on …. Its documents are no longer available to you." The room's title and the **Read** button are gone. **Your sign-offs** still shows "Commented on revision 1".
    **Check:** if the page does not change within two minutes, reload once and note it.

---

## Part 6. Close-out: a full board cycle and the signed PDF (20 minutes)

One Management Credit Committee meeting, from the agenda to signed minutes. Its chair, Demo Director, has a test certificate, and this committee approves its minutes by circulation, so the whole cycle fits in one sitting.

**Window C:** sign out Demo Board Member and sign in as **Demo Head of Finance**.

### The meeting, the book and the vote (about 9 minutes)
**Window A, Demo Company Secretary**
1. Go to **Committees**, **Management Credit Committee**, **Meetings**, then **Schedule a meeting**. A page "New meeting of Management Credit Committee" opens. **Title (optional)**: "Liquidity plan review". **Date**: today. **From**: a few minutes ago. **To**: two hours later. Leave **Time zone** empty: the organisation's is Dhaka. Under **How**, choose **In person** and fill in **Where**. Press **Schedule** (not **Save as draft**). You should see "Meeting scheduled. The members can see it now."
2. Press **Agenda builder**. Under "How would you like to start?", **The committee's standard agenda** is already chosen. Press **Start**.
3. Press **Add item**, below the agenda's last section. In the box, leave **What to add** on **An item**. **Title on the agenda**: "Liquidity plan". **Section** is already **For decision** (the section marked "New items land here") and **Purpose** **For decision**. Press **Add**.
4. On the new item, press its **⋯** button and choose **Papers**. A panel "Item 5 · Liquidity plan" opens at its **Papers** tab. Under **Upload a paper**, click the area that says "Choose a file, or drop it on this area." and pick your "Liquidity plan" PDF. Wait for "Paper added." The paper deadline has passed, so the paper says "A late paper is waiting for the chair". Close the panel with its **✕** button (**Close**), or press Esc.

**Window B, Demo Director (the chair)**
5. Go to **Meetings** and open **Liquidity plan review** (today, near the top of **Coming up**), then **Agenda builder**. Once the agenda is published, lists show the meeting by its number, "Management Credit Committee — MCC n/2026", instead of its title. Under **Late papers: your agreement is needed**, press **Agree to include it**. If **Agree the agenda** is shown, press it and confirm with **Agree the agenda**: "You agreed the agenda."

**Window A, Demo Company Secretary**
6. In the builder, press **Publish revision 1**, then **Publish**. You should see "Revision 1 of the agenda is published." Go back to the meeting. Without a reload, the **Board book** panel shows the book compiling, then "Revision 1 · n pages" and "n copies made, each marked with its reader's name".
   **Check:** if the copies are not made within about two minutes, note it.
7. Press **Start the meeting** (at the top, next to **Agenda builder**), then **Start the meeting** in the box. On **Attendance**, press **In person** for Demo Director, Demo Head of Credit and Demo Head of Finance. Each shows "… is present in person." The meeting is quorate.

**Window B, Demo Director**
8. Open the meeting. On "Liquidity plan", press **Make this the current item**. The header says **Live**.

**Window A, Demo Company Secretary**
9. Open the **Decisions** tab and choose "Liquidity plan". Press **Prepare a vote**. In **The motion (as it will be minuted)**, type "That the committee approves the liquidity plan for 2027." In **If carried**, choose **Approved**. Press **Prepare the vote**, then **Open the vote**. You should see "The vote is open. Members can vote now." and "0 of n have voted".

**Window B, Demo Director**
10. The vote card appears on his page by itself. He is presenting, so it suggests voting from his own device; press **Vote here**. Press **For**. The box "You are voting For" says "You cannot change your vote." Press **Vote For**. If **Confirm it is you** opens, type the code and press **Confirm**. You should see "Your vote is recorded: For."

**Window C, Demo Head of Finance**
11. Open the meeting and vote **For** the same way. On the secretary's page the count goes up by itself.

**Window A, Demo Company Secretary**
12. Press **Close the vote**, then **Close the vote** in the box. You should see "The vote is closed. The result is recorded." and "Carried: 2 for, 0 against, 0 abstained.": one for each For vote cast in steps 10 and 11 (Demo Head of Credit, present, did not vote). The decision says "Decided by electronic vote (open ballot)". The secretary did not type the counts.
13. Press **Mark as held** (at the top), then **Mark as held** in the box. Within a minute the decision gets its resolution number: "MCC/2026/" and the committee's next number, which testing has pushed well past the seeded ones.

### The minutes (about 5 minutes)
14. Window A: press **Open the minutes**, then **Make the draft**. When the draft shows, press **Send to the chair**, then **Send**. The minutes say "With Demo Director for review".
15. Window B: open the meeting, then **Open the minutes**. Press **Ready to circulate**, then **Ready to circulate** in the box: "You agreed the draft. It is now circulated for comments."
16. Window C: open the minutes. Press **No comments**, then **No comments** in the box: "You told the secretary you have no comments."
17. Window A: press **More actions for the minutes**, choose **End the comment period now**, type a reason such as "The chair asked to approve today", and press **End the comment period**. The minutes say "Waiting for Demo Director to approve".
18. Window B: press **Approve the minutes**, then **Approve the minutes** in the box. This time **Confirm it is you** will very likely open: type the code and press **Confirm**. You should see "Approved on …".

### Signing (about 3 minutes)
19. Wait a minute or two while memo makes the locked PDF record of the minutes. Then, in window B, reload the minutes. Under **Signatures**, press **Sign the minutes**. The box "Sign the minutes record" says exactly what he signs: the version, the number of pages and a fingerprint; under **Your signing certificate** is a **Test certificate** badge. Press **Sign**, and confirm the code if asked. The row shows "Signing…", then "Signed" with the time.
    **Check:** if no **Signatures** card appears after three minutes, the document server may be down. Note it, and do steps 21 to 26 with the "E2E board cycle" minutes from part 3 instead.
20. Window A: on the same minutes, press **Sign the minutes**, then **Sign**, and confirm the code. You should see "The minutes are fully signed." Press **Details**: Chair and Secretary each say "Valid, test certificate".

If you have time (2 minutes): open **Decisions** in the menu, find the "Liquidity plan" resolution, press **Issue a certified extract**, then **Confirm with your authenticator**, and type the code. Under **Certified extracts**, press **Sign**, then **Sign**. It shows "Signed by Demo Company Secretary", and its **Details** say "Valid, test certificate".

### The signed PDF in Acrobat and Edge (about 6 minutes)
Do this on your own computer.

21. Window A, on the signed minutes: press **Details**, then **Download the signed PDF**. Under **How to check in Adobe Acrobat**, also press **Download the test root**. This saves a small certificate file. You need it only for step 24.
22. **Acrobat Reader.** Open the PDF. Open the signature panel; the blue bar at the top has a link to it. Expect:
    - a bar saying "At least one signature has problems" or that the signature validity is unknown;
    - two signatures, by Demo Director (the chair) and Demo Company Secretary, each "Signature validity is UNKNOWN";
    - in the secretary's signature details, "Document has not been modified since this signature was applied", and that the signer's identity is unknown because the certificate is not in your list of trusted certificates;
    - in the chair's, the same about the signer, and that the version he signed has not been changed. The chair signed first: memo adds each signature as a new revision of the file, so the chair's signature covers the file as it was when he signed, and the secretary's signature was added after it. Acrobat may word this as changes made after the signature; that is expected.

    A check of the downloaded file on 2026-12-22 (with the open-source tool pdfsig) found both signatures intact: the chair's covers the file up to his signature, the secretary's the whole file, and neither signer's certificate is trusted.

    **This is what we expect with a test certificate.** The signatures are real, and Acrobat confirms that nobody has changed the document since it was signed. What Acrobat cannot confirm is *who* signed, because the test certificate does not come from an authority Acrobat trusts. Once your organisation's own certificate authority is connected, the same signatures show as valid with no extra steps.
    **Check:** if Acrobat says a signature is invalid, or that the document was changed in some way other than by the later signature, note it. That would be a real problem.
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
