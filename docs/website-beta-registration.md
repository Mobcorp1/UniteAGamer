# UAG website beta registration — deployment and operations

## What this release changes

The homepage advertises three independent UAG offerings as **In Development**:
Unite A Gamer, UAG ARC Raiders Hub and UAG GTA 6 Hub. All have a beta-interest CTA.
The existing ARC web app link, guide directory, imagery and navigation remain
available. The new parent app is described as a gaming community concept, not a
promise of features already shipped. The form captures email, one or more apps,
optional test device(s), and affirmative consent for selected-app invitations,
testing news and launch emails. It captures consent version and timestamps
server-side. No account or name is required.

The same-origin Hosting rewrite forwards the three POST actions
`/api/beta/{signup,confirm,unsubscribe}` to a single new HTTP Function.
Confirmation is double opt-in: pending preferences cannot be used by the sender.
New preferences replace existing choices only after a fresh confirmation.
The user may unsubscribe without an app account and pending/unsubscribed content
cannot activate a mailing subscription. Expired pending registrations and
rate-limit records are removed by the scheduled cleanup.

## Required production configuration (before publishing the form)

- Firebase project **unite-a-gamer**. Do not deploy this release to the standalone
  GTA project.
- A Resend account with the sending domain **mobcorp.co.uk** verified and able to
  send from `contact@mobcorp.co.uk`. Existing contact details in the website are
  used; this does not imply the domain has already been verified with Resend.
- Create a restricted sending API key; store it as the Firebase Secret Manager
  secret named `UAG_BETA_RESEND_API_KEY`. Never commit the key or send it in chat.
  From an authenticated Firebase CLI in the UAG repository:
  `firebase functions:secrets:set UAG_BETA_RESEND_API_KEY --project unite-a-gamer`
- Confirm production billing/quotas, provider deliverability, sender domain and
  authorised operator credentials. The sender is configured to send only when
  explicitly requested by the operator.

## Release gates

1. Confirm the actual current UAG source and that the live rules prevent public
   access to the five `uag_website_beta_*` top-level collections. The supplied rules
   explicitly deny all client access; Admin SDK operations use authorised
   credentials. Do not replace newer shared rules with an older copy. Run the
   dedicated beta validation workflow (all Node tests, six responsive browser
   viewports and the Firestore emulator access checks).
2. Before website deployment, deploy **only** the two new functions to the shared
   Firebase project:
   `firebase deploy --only functions:trading:uagBetaRegistration,functions:trading:uagBetaRegistrationCleanup --project unite-a-gamer`
3. Deploy the reviewed Firestore rules only when they have been reconciled with
   live shared rules; the standard project workflow must not overwrite unrelated
   production rules. Do not change authentication, account, trading or billing data.
4. The dedicated **UAG website beta registration validation** workflow has a manual production mode on the main branch, guarded by `DEPLOY_UAG_BETA` and an owner-controlled smoke email. It checks the secret and live rules before deploying only the new functions/rules, sends one verification email, and publishes a Hosting overlay preserving the complete live Flutter build and all unrelated routes/configuration. It refuses if live homepage/privacy content or rules drift from the reviewed baseline. Do not publish public HTML as a replacement Flutter app.
5. With a real address controlled by the owner, submit one test registration, verify
   delivery, click the confirmation button, check the active registry, send an
   owner-controlled sample beta notification, unsubscribe and verify removal.
   Check the existing ARC app, guide pages and legal routes before promotion.

## Managing tests and sending beta notifications

The Firestore Console (authorised project operators only) contains the collections:

- `uag_website_beta_subscriptions`: verified, consenting testers; selected app IDs
  `uag`, `arc`, `gta`; optional platform IDs `android`, `ios`, `web`.
- `uag_website_beta_pending`: unverified addresses, not eligible for notifications.
- `uag_website_beta_rate_limits`: temporary pseudonymous request limits.
- `uag_website_beta_delivery_receipts` and `uag_website_beta_campaigns`: private
  campaign deduplication and send history with no raw email address.

The owner-only Node tool uses Application Default Credentials for the shared
Firebase project. It defaults to a dry-run count and never prints addresses.
From the repository root:

```powershell
# Count eligible verified ARC testers (all devices)
node functions/uag_beta_notify.js --app arc
# Count verified GTA testers who selected Android
node functions/uag_beta_notify.js --app gta --platform android
```

Use an appropriate provider secret in the process environment for actual sends.
The subject and plain-text message are supplied by the owner; use a unique
campaign ID and the `--send` switch. One campaign is for one app, so people who
only selected another app never receive it. A platform filter is optional and
only matches people who selected it. Each message is sent individually with the
person's own unsubscribe link. Campaign receipts prevent accidental duplicate
sends when the same campaign is retried. Failed/ambiguous reservations older than
23 hours require operator review rather than silently attempting a duplicate.
No customer addresses are included in console output.

Do not run a real notification campaign until a sample send has been verified.
The sender account is separate from the actual registration database and no
provider key is included in source.
