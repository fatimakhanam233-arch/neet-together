NEET TOGETHER ♡ — PWA FILES

This pack adds the PWA manifest, Android app icons, a service worker, and install-button support.
It does NOT replace index.html, app.js, styles.css, or config.js.

UPLOAD THESE 5 FILES TO THE ROOT OF YOUR EXISTING GitHub repository:
- manifest.json
- sw.js
- pwa.js
- icon-192.png
- icon-512.png

Then edit the EXISTING index.html:

1. In the <head>, make sure these lines exist (add them if missing):
<link rel="manifest" href="./manifest.json">
<meta name="theme-color" content="#17121D">
<link rel="icon" href="./icon-192.png" type="image/png">
<link rel="apple-touch-icon" href="./icon-192.png">

If there are old icon.svg lines, replace those two icon lines with the PNG lines above.

2. Just BEFORE </body>, add:
<script src="./pwa.js"></script>

Do not remove or replace your existing config.js or app.js script tags.
Do not replace the whole index.html.

3. Commit the changes to the main branch and wait for GitHub Pages to publish.

4. On Android Chrome, open:
https://fatimakhanam233-arch.github.io/neet-together/

Refresh the page. Then Chrome menu (⋮) > Install app.
If the old "Create shortcut" option was used, remove that old shortcut first.

IMPORTANT:
- This service worker provides a basic cached app shell. Supabase login/data still needs an internet connection.
- Background Salah push notifications are a separate next step. A PWA/service worker alone does not schedule prayer alerts; a push service/server is needed.
