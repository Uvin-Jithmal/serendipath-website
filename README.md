# SerendiPath website

Static HTML/CSS/JS version of [serendipathtravel.com](https://serendipathtravel.com), replacing the WordPress site.
No build step, database or plugins: just upload the files.

## Folder structure

```
index.html            Home
destinations.html     Multi-day expeditions & day walks
experiences.html      Species highlights, trail highlights, travel with purpose
about.html            About us & founder
tour-reports.html     Reports from past tours
guest-stories.html    Guest story form
contact.html          Enquiry form (Plan your trek)
credits.html          Photo credits & licences
404.html              "Page not found" page
admin.html            Admin page for editing the website (css/admin.css, js/admin.js)
css/style.css         All styles (colours & fonts at the top)
js/main.js            Animations, menu, galleries, forms → WhatsApp / email
fonts/                Self-hosted Manrope & Manuale fonts (SIL Open Font License)
images/brand/         Logo, favicon icons, social share image
images/gallery/       SerendiPath's own photos
images/uploads/       Photos added from the admin page (files/ holds uploaded PDFs)
images/species/       Licensed featured-species photos (see credits.html)
images/destinations/  Licensed destination photos (see credits.html)
.htaccess             HTTPS, redirects from old WordPress links, caching
robots.txt, sitemap.xml
```

## How the forms work

There is no server-side email. When a visitor fills in the **Plan your trek** or **Guest story** form and presses:

- **Send via WhatsApp**: WhatsApp opens with the full message already typed, addressed to +94 71 665 2294.
- **Send via Email**: the visitor's email app opens with the message ready, addressed to info@serendipathtravel.com.

"Enquire about this journey" buttons on the Destinations page pre-select the journey in the form.

## Editing the website: `admin.html`

Open `admin.html` on the website and sign in with a GitHub access key (the sign-in page explains how to create one: a fine-grained personal access token for this repository only, with **Contents: Read and write**). Pick a page, edit texts, links and photos, add tour reports, naturalists or journeys, and press **Publish changes**.

- Email, phone, WhatsApp, address, Facebook, Instagram, menu names and logo are under **Contact details, menu & footer** and are changed on every page at once.
- Each publish is one commit on `main`, so older versions can always be found in the repository history.
- The admin page edits the HTML files directly. There is no server or database, and the key is never stored in this repository.
- Colours and fonts are in the `:root` block at the top of `css/style.css`.

## Deploying to Serverbyte (cPanel)

1. **Back up the WordPress site first** (cPanel → Backup, or download `public_html` and export the database).
2. In cPanel → File Manager, empty `public_html` (or move the WordPress files into a backup folder outside it).
3. Upload everything in this repository **except** the `.git` folder into `public_html`. Make sure the hidden `.htaccess` file is included (File Manager → Settings → "Show hidden files").
   - Alternatively, use cPanel → **Git™ Version Control** to clone this repo and deploy it to `public_html`.
4. Visit https://serendipathtravel.com. Old links like `/?page_id=93` now redirect to the new pages.
5. Once you're happy with the new site, you can delete the WordPress database in cPanel → MySQL Databases.

The admin page saves to this GitHub repository. Once the site is on Serverbyte, the hosting must also fetch the new version after each publish: use cPanel's **Git™ Version Control** (Pull or Deploy), or automate it.

To preview locally, open `index.html` in a browser, or run `python3 -m http.server` in this folder and visit http://localhost:8000.

## Photo licences

Featured species and destination photos come from Wikimedia Commons under CC BY / CC BY-SA / CC0 licences.
Attribution is shown on the site and in full on `credits.html`, so keep that page linked if you reuse them.
All other photos are © Serendipath.
