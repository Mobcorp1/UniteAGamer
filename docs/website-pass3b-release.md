# PASS 3B release preparation

Publisher: ca-pub-2994575443987525. Existing ads.txt retained. No advertising requests are introduced. Configure and publish Google Privacy & messaging European regulations consent message in AdSense, verify withdrawal and rejection behaviour, and review the actual integration before enabling advertising. Site approval is external.

Node compatibility: the isolated deployment lockfile contains dependencies requiring Node >=24.12.0 while the Firebase function runtime is Node 22. Do not change the shared trading/Stripe runtime or ignore engine warnings. Resolve and regenerate the isolated lockfile using a supported dependency combination, then run npm ci and audit on Node 22 before deploying.

Production: existing publish_beta_website.py is restricted to the old five-file overlay and approved baselines. Do not use it to publish this expanded site or run a full Flutter Hosting deployment from this worktree. A reviewed expanded overlay and live manifest comparison are required. Preserve beta API routing, preference headers, Flutter assets and unrelated configuration.

Final acceptance: verify all public routes, mobile layouts, local tool persistence and exports, beta cumulative preferences and unsubscribe, admin dashboard read-only preview and authorised email delivery. Do not send campaigns during installation.
