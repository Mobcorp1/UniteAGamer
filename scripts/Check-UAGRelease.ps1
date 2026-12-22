param()
$ErrorActionPreference='Stop'
$root=Split-Path $PSScriptRoot -Parent
Push-Location $root
try {
 python scripts/build_portfolio.py
 if ($LASTEXITCODE -ne 0) { throw 'Catalogue build failed' }
 python scripts/check_website_release.py
 if ($LASTEXITCODE -ne 0) { throw 'Website preflight failed' }
 node --test functions/tests/uag_beta_registration_test.js functions/tests/uag_beta_export_test.js
 if ($LASTEXITCODE -ne 0) { throw 'Beta regression tests failed' }
 npm ci --prefix deployment/website-beta --ignore-scripts --engine-strict
 if ($LASTEXITCODE -ne 0) { throw 'Dependency compatibility gate failed; do not release backend changes' }
 npm audit --prefix deployment/website-beta --omit=dev --audit-level=moderate
 if ($LASTEXITCODE -ne 0) { throw 'Dependency audit failed' }
 python scripts/test_publish_beta_website.py
 if ($LASTEXITCODE -ne 0) { throw 'Publisher regression failed' }
 node scripts/test_gta_session_planner.cjs
 if ($LASTEXITCODE -ne 0) { throw 'GTA planner regression failed' }
 node scripts/test_research_material_calculator.js
 if ($LASTEXITCODE -ne 0) { throw 'Calculator regression failed' }
 node --check scripts/uag_private_desk.cjs
 if ($LASTEXITCODE -ne 0) { throw 'Private dashboard syntax failed' }
 Write-Host 'Automated gates passed. Browser and dashboard acceptance still required.'
} finally { Pop-Location }
