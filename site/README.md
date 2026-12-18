# Warqly landing page

Static page, no build step, no JavaScript, no web fonts, no trackers.

- Arabic: `public/index.html` (the default)
- English: `public/en/index.html`
- Styles and images: `public/assets/`

Live at https://warqly.web.app (Firebase Hosting, project `docedit-web`, free plan).
The old project address `docedit-web.web.app` is a Firebase *default site*, which cannot be
deleted, so it now answers with a 301 redirect to https://warqly.web.app on every path.

## Files

```
firebase.json              site id, cache headers, cleanUrls
public/index.html          Arabic page
public/en/index.html       English page
public/assets/site.css     the only stylesheet, shared by both pages
public/assets/mark.svg     the paper-sheet logo mark
public/assets/ar-report-4.webp   hero screenshot, Arabic report
public/assets/en-plan-3.webp     English screenshot, study plan
```

Screenshot files carry a numeric suffix because replacing an image under the same name is cached
for a week by the CDN. Rename rather than overwrite when retaking one.

## Updating

Every string is inline in its page. The version number appears in the hero badge, the hero
button, the features intro, the download heading, the download list, the download button and
the footer of each page; the file hash appears once, in the download list, in monospace, with
a one-line note on how to check it with `Get-FileHash` in PowerShell.

When a release lands, update: every version string, the release tag in both download links,
and the sha256 line. Check the release notes before touching any claim on the page.

## Deploying

```
firebase deploy --only hosting --project docedit-web
```

Needs an authenticated `firebase` CLI on the account that owns the project.

## Screenshots

Both images are captures of the editor running, taken at 1800x1200. To retake: build `web/`
from the app repo, serve `web/dist`, put a `.docx` beside `index.html`, open
`/?open=<file>.docx`, screenshot the page, convert to WebP at quality 86, and save under a new
file name.
