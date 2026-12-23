/* Public site only: unfinished application routes must not launch the Flutter client. */
(function () {
  'use strict';
  // Legacy app links and installed PWAs must stay on the public site.
  // Preserve Firebase Messaging; remove only the old Flutter app-cache worker.
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.getRegistrations().then(function (registrations) {
      registrations.forEach(function (registration) {
        var worker = registration.active || registration.waiting || registration.installing;
        if (worker && /\/flutter_service_worker\.js(?:\?|$)/i.test(worker.scriptURL)) registration.unregister();
      });
    }).catch(function () { /* Content remains usable without worker cleanup. */ });
  }
}());
