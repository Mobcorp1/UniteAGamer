# Unite A Gamer website operations

PASS 6 replaces the earlier website publication and dependency instructions. The website shares Hosting with the ARC Flutter client. Use the public overlay in `scripts/publish_website_pass4.py`. It now includes the PASS 6 sections. A full Hosting upload from this checkout could remove the Flutter client.

## Build and validation

Edit `functions/uag_catalogue.json`, then run `python scripts/build_portfolio.py`. The generated public catalogue must contain only material cleared for the public. Its project IDs and interest codes are also consent keys. Keep those keys stable. Use new keys for a change of purpose. Avoid adding internal comments, contact lists, unpublished work or unlicensed artwork to the source catalogue.

Run `scripts/Check-UAGRelease.ps1` from a PowerShell terminal with Node 22, Python and Git on PATH. The isolated runtime pins a compatible database dependency. The shared app runtime is independent.

Run the following additional checks from a private output directory, using absolute paths to the test files if necessary. Browser tests write screenshots into the working directory. Install Playwright, its three browser engines, @axe-core/playwright, firebase 11 and @firebase/rules-unit-testing 4 in a separate test directory and set NODE_PATH to its node_modules.

- Run the beta browser test from the repository root. The showcase and portfolio browser scripts support a local run and a live read-only run with the argument `live`.
- Run the beta rules and participation emulator scripts sequentially against the local demo-uag-beta emulator after installing the isolated runtime. Use UAG_BETA_RULES_FILE to select the reviewed rules snapshot. Both tests use synthetic data. No review material or payment integration is needed.
- Review the private preview with `node scripts/uag_private_desk.cjs --preview`. The preview lists counts only.
- Run `python scripts/publish_website_pass4.py --gcloud` for a plan. Match the changed paths and live version against the expected source. The command with `--release-from` and `--approve-digest` publishes only that plan. It preserves the live app and rewrites and adds the participation security and catalogue caching headers. Verify the public routes, API, full manifest and the preserved app after release. For rollback, use the previous Hosting version only after checking for intervening releases.

The two website Functions share the existing registration codebase. Their isolated package contains the two canonical exports from functions/index.js and only uag_beta_registration.js, uag_participation.js, uag_catalogue.json and the deployment/website-beta package files. The workflow documents the staging steps. Never include unrelated secrets. The older five-file publisher is for historical beta releases only.

## Private administration

Launch `scripts/Start-UAGBetaAdmin.ps1` from a private PowerShell terminal. The first button runs the project console in that terminal. The remaining buttons keep the beta preview, Play exports and beta campaign controls. The project console uses the current gcloud account by default. Use --adc for an authorised ADC identity. No public administration listener is started.

The owner check uses the existing project IAM policy administration permission. Owners can select a narrower workspace. For an already authorised internal operator, a separate time-limited grant in uag_website_operators can restrict the console to reviews, partnerships or outreach. Its document key is the hash of the authenticated account identifier, with role and until (epoch milliseconds). The console cannot grant IAM access. Google Cloud permissions remain a separate boundary. Never give reviewers or commercial partners database credentials. No delegated accounts are provisioned by the release.

- Use list or export with a collection and a search term, for example an interest code, project, application status or commission state. Keep reports in the operator’s private profile. Never commit or share raw exports. Use the dedicated beta exports for Google Play.
- The people collection records each verified project and permission separately. Education enquiries include the chosen role. Use history to check withdrawals. Match application keys to the appropriate contact through authorised operations only. Never add new interests on behalf of existing subscribers.
- Use status to approve, decline or suspend an application. Use round to import an explicitly cleared PDF or UTF-8 text copy up to 24 MiB with a closing date. Replacing a round closes the previous revision. Use assign to grant a specific approved applicant access. A new revision needs its own assignment. Reviewers sign in with the Manage preferences link. They receive no public document URL. Downloads already saved cannot be recalled. Close a round or revoke an assignment to stop future access. Inspect private feedback by assignment key and mark reviewed, revision-requested or resolved. Critical feedback is welcome and has no bearing on separately agreed compensation.
- Use message for a preview filtered by an exact permission key. Only an explicit send instruction and a locally available Resend secret enable delivery. Recipients are rechecked at delivery and campaign IDs guard against duplicate sends. Review unresolved reservations manually after a provider timeout. Keep advertising and commission programmes off until separately approved. No live payment adapter is supplied. The commission engine requires approved terms and integration, verified events, currency, basis points and fraud clearance. Export the commission records filtered by paid or reversed to reconcile payments. An approval alone never creates earnings.

## Safeguarding and rights

All new participation is for adults. Family involvement is parent-controlled. Do not collect pupil lists or create contact channels between adults and children. Restrict uploaded copies to cleared material and review retention needs regularly. Prior to any school pilot, assess the actual processing with the school, complete applicable safeguarding and data protection reviews, and agree responsibilities. No accreditation or endorsement is claimed.

Use separate marketing permissions, keep an audit trail, honour withdrawals and label paid links clearly before enabling any promotion. Check copyright and trade mark permission for every commercial design, including club marks. Keep draft covers and manuscript interiors out of Hosting. These controls support a compliance review and do not constitute legal clearance.
