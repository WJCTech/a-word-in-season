/* A Word in Season: the offline helper.

   It sits beside index.html on the web host and keeps one saved copy of the page on each device that has
   opened the link, so the app opens with no connection, and still opens if the host is ever gone.

   - The saved copy is shown at once. When there is a connection, the page on the host is looked at behind it,
     and if it has changed, the new one is saved and is there the next time the app is opened.
   - A page that did not arrive whole is never saved over a good one.
   - Everything else, such as the app's own check for new shelves, goes to the network untouched.
   - It has no part to play when the app is opened as a plain file; the app does not call on it then. */
"use strict";
var KEPT = "a-word-in-season-page";
var HOME = self.registration.scope;
var NAMES = ["", "index.html", "a-word-in-season.html"].map(function (n) { return HOME + n; });

function whole(text) {
  return text.indexOf("<title>A Word in Season</title>") > 0 && /<\/html>\s*$/.test(text);
}
function mark(r) { return r.headers.get("etag") || r.headers.get("last-modified") || ""; }

/* Fetches the page and saves it if it is new and whole. */
function refresh(old) {
  var tag = old && old.headers.get("etag"), ask = { cache: "no-store", credentials: "omit" };
  if (tag) ask.headers = { "If-None-Match": tag }; /* the host then answers "not changed" without sending the page again */
  return fetch(HOME, ask).then(function (r) {
    if (r.status === 304) return;
    if (!r.ok || r.redirected) throw new Error("not the page");
    if (old && mark(old) && mark(old) === mark(r)) { if (r.body) r.body.cancel(); return; }
    return r.clone().text().then(function (text) {
      if (!whole(text)) throw new Error("not the whole page");
      return caches.open(KEPT).then(function (c) { return c.put(HOME, r); });
    });
  });
}

self.addEventListener("install", function (e) {
  e.waitUntil(refresh(null).then(function () { return self.skipWaiting(); }));
});

self.addEventListener("fetch", function (e) {
  var url = e.request.url.split(/[?#]/)[0];
  if (e.request.method !== "GET" || e.request.mode !== "navigate" || NAMES.indexOf(url) < 0) return;
  var saved = caches.open(KEPT).then(function (c) { return c.match(HOME); });
  e.respondWith(saved.then(function (r) { return r || fetch(e.request); }));
  e.waitUntil(saved.then(function (r) { return refresh(r); }).catch(function () {}));
});
