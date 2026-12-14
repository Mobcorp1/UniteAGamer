import unittest

from publish_beta_website import config_with_beta, bundle, FILES

class OverlayTests(unittest.TestCase):
    def test_preserves_every_existing_setting_and_route(self):
        original = {"rewrites":[{"glob":"**","path":"/app.html"}],
                    "headers":[{"glob":"/","headers":{"Cache-Control":"no-cache"}}],
                    "cleanUrls":True}
        result = config_with_beta(original,"uagbetaregistration")
        self.assertEqual(result["rewrites"][1:],original["rewrites"])
        self.assertEqual(result["headers"][:-1],original["headers"])
        self.assertEqual(result["cleanUrls"],True)
        self.assertEqual(len(original["rewrites"]),1)
        self.assertEqual(config_with_beta(result,"uagbetaregistration"),result)

    def test_rejects_conflicting_beta_route_or_header(self):
        for config in [{"rewrites":[{"glob":"/api/beta/**","path":"/something-else"}]},
                       {"headers":[{"glob":"/beta-preferences.html","headers":{"Cache-Control":"public"}}]}]:
            with self.assertRaises(RuntimeError):
                config_with_beta(config,"uagbetaregistration")

    def test_bundles_only_five_approved_public_files(self):
        manifest,blobs=bundle()
        self.assertEqual(set(manifest),{"/"+name for name in FILES})
        self.assertEqual(set(manifest.values()),set(blobs))
        self.assertEqual(len(manifest),5)

if __name__=="__main__":
    unittest.main()
