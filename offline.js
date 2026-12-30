/* A Word in Season: the offline helper.

   It sits beside index.html on the web host and keeps one saved copy of the page on each device that has
   opened the link, so the app opens with no connection, and still opens if the host is ever gone.

   - The saved copy is shown at once. When there is a connection, the host is asked whether the page has
     changed; if it has, the new one is saved, and the open app is told so that it can offer to reload.
   - The app can also ask it to look ("Check now" in Settings).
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
function saved() { return caches.open(KEPT).then(function (c) { return c.match(HOME); }); }

/* Asks the host for the page and saves it if it is new and whole. Gives true if a newer one was saved. */
var busy = null;
function refresh() {
  if (busy) return busy;
  busy = saved().then(function (old) {
    var tag = old && old.headers.get("etag"), ask = { cache: "no-store", credentials: "omit" };
    if (tag) ask.headers = { "If-None-Match": tag }; /* the host then answers "not changed" without sending the page again */
    return fetch(HOME, ask).then(function (r) {
      if (r.status === 304) return false;
      if (!r.ok || r.redirected) throw new Error("not the page");
      if (old && mark(old) && mark(old) === mark(r)) { if (r.body) r.body.cancel(); return false; }
      return r.clone().text().then(function (text) {
        if (!whole(text)) throw new Error("not the whole page");
        var build = (/<meta name="build" content="([^"]*)">/.exec(text) || ["", ""])[1];
        /* The page's build mark is kept beside it, so that an open app can see at a glance which page is saved. */
        return caches.open(KEPT).then(function (c) { return c.put(HOME, r).then(function () { return c.put(HOME + "saved-build", new Response(build)); }); }).then(function () {
          if (!old) return false;
          return self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (l) {
            l.forEach(function (w) { w.postMessage("a new page is saved"); });
            return true;
          });
        });
      });
    });
  });
  function done() { busy = null; }
  busy.then(done, done);
  return busy;
}

self.addEventListener("install", function (e) {
  e.waitUntil(refresh().then(function () { return self.skipWaiting(); }));
});

self.addEventListener("fetch", function (e) {
  var url = e.request.url.split(/[?#]/)[0];
  if (e.request.method !== "GET" || e.request.mode !== "navigate" || NAMES.indexOf(url) < 0) return;
  var copy = saved();
  e.respondWith(copy.then(function (r) { return r || fetch(e.request); }));
  e.waitUntil(copy.then(refresh).catch(function () {}));
});

self.addEventListener("message", function (e) {
  if (e.data !== "look" || !e.ports[0]) return;
  e.waitUntil(refresh().then(function () { e.ports[0].postMessage("looked"); }, function () { e.ports[0].postMessage("not reached"); }));
});
