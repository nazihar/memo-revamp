# E04 notifications and removal, server side: what was built (2026-12-30)

## Built
- **Server (T1 to T4):** `PUT` and `DELETE /api/v1/app/device/push`, `pushAvailable`, the channel `PUSH` in the preferences, the setting `security.app.push`, the clients for Apple and Google, the job `push-send`, and CHECK for every way a device ends. Migration `notification/V5`.
- **Web (T5):** a Phone column in Notification settings, shown only while the person has a phone that gets notifications; "Phones show a notification when something is new" in the security settings.

## Different from the plan
- Every notice is a job of its own, and the job decides whether another has spoken for it. One job per phone and moment would have been simpler, but two changes at once would collide on the scheduler's key, and in PostgreSQL that aborts the change (an approval, for example).
- A category that is off "In memo" is off on the phone too: the phone counts the items in memo.

## Tests
- `PushClientsTest`: requests, tokens and answers against a local server. `PushIT`: who is told, how often, retries, removal, other organisations.
- Not tested yet: a real message through Apple or Google. That needs the owner's Firebase project and, for iPhones, the paid Apple account.

## Security review
Against `threat-model.md`. Found and fixed: the address of a removed phone stayed when the installation's key was taken away before the message went. Accepted: S3, and the count itself.

## For the next task
- **Before the first real message:** the key files and `MEMO_PUSH_*` in `deploy/compose/onprem`, the Helm chart and `deploy/ansible/site.yml` (value and name), and a runbook. The Ansible change needs a run from the Mac.
- A suspended organisation's phones are told when it is active again: jobs of a suspended tenant wait.

## Found by CI on the way
- `LegacyFormatsIT` failed once in 256 runs on any branch: the encrypted sample's random salt sometimes makes a sheet read as a macro sheet, which clamd reports first. The sample now avoids that byte (0 of 10,096 samples wrong, 44 of 11,227 before). A real encrypted workbook can meet the same: it is refused either way, but the message then says malware instead of password-protected.
