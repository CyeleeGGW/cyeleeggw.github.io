# Cyelee & GGW SHOT Show Map

A free, installable, offline map of **SHOT Show 2027** (Venetian Expo and Caesars Forum, Las Vegas, January 19–22, 2027), brought to you by **Cyelee Optics × Gulf Group Weapons**.

**Hosting:** The live address is shown under **Environments → github-pages** in this repository, or in **Settings → Pages**.

- Search more than 2,700 exhibitors and booths.
- Set where you are standing by searching, tapping the map, or choosing "I'm here".
- Get step-by-step walking directions, including routes between floors and between the Venetian Expo and Caesars Forum.
- Find entrances, halls, food, restrooms, events and partner deals.
- **Works offline** after the first visit: floor plans, exhibitor data, logos, fonts, deals and photos are saved on your phone.

## Install on your phone

Open the hosted map once while you have a connection, and wait for the map to load. Then:

**iPhone / iPad (Safari)**
1. Tap the **Share** button (the square with an arrow).
2. Tap **Add to Home Screen**, then **Add**.
3. Open **SHOT Map** from your home screen. It opens full screen, like an app.

**Android (Chrome)**
1. Tap **Install** in the "Install this map" banner, or open the ⋮ menu and tap **Install app** / **Add to Home screen**.
2. Open **SHOT Map** from your home screen or app list.

**Desktop (Chrome / Edge)**
Click the install icon in the address bar, or use the "Install this map" banner.

After installing, open it once more while online so everything is saved. After that it works with no signal on the show floor.

## Hosting (GitHub Pages)

This is a static site with relative asset paths, which can be served at the root of a domain or under any subpath on GitHub Pages. The map, sharing links, and calendar links use the address where the app is currently hosted, so moving it to another repository or domain does not require code changes.

- No custom domain is configured; do not add a CNAME file.
- .nojekyll tells GitHub Pages to serve the files as they are.
- In the repository: **Settings → Pages → Build and deployment**: Source "Deploy from a branch", Branch main, folder / (root). Keep **Enforce HTTPS** enabled.

### Updating the map data

Edit the files in `data/` (and `feed/`), then bump `CACHE_VERSION` in `sw.js`, and set the same version in `version.json` and the `app-version` meta tag in `index.html`, so returning visitors get the new files. If you add or remove files, update the `PRECACHE` list in `sw.js` too (it must list every file in the site).

## Files

| Path | Purpose |
| --- | --- |
| `index.html` | The map app |
| `manifest.webmanifest` | Web app manifest (install name, icons, standalone display) |
| `sw.js` | Service worker that precaches the whole site for offline use |
| `js/`, `css/` | App code and styles, plus the install prompt (`js/pwa.js`) |
| `data/` | Exhibitor, floor plan, partner deals and photo feed snapshots (December 30, 2026) |
| `brand/`, `icons/`, `fonts/`, `feed/` | Logos, app icons, bundled fonts, floor photo |

## Credits

Brought to you by **Cyelee Optics** (https://www.cyeleeoptics.com, Instagram [@cyeleeopticsofficial](https://www.instagram.com/cyeleeopticsofficial/)) and **Gulf Group Weapons** (https://gulfgroupweapons.com, Instagram [@gulfgroupweapons](https://www.instagram.com/gulfgroupweapons/)).

Visit Cyelee Optics at **Booth 41935**.

Floor plan data comes from the SHOT Show exhibitor floor plan. Routes and times are estimates; follow venue signs and staff directions.

## License

Code is released under the [MIT License](LICENSE). The Cyelee Optics and Gulf Group Weapons names, logos and brand artwork are **not** covered by the MIT License; see the note in `LICENSE`.

## Floor photos

Floor photos are temporarily hidden. To restore them, set the flag to true in js/features.js and bump CACHE_VERSION in sw.js. This restores the photo button and caches the photos again. Rebuild and publish the Shopify map bundle to restore them there as well.

## Live Updates

Add entries to the updates array in data/updates.json. Each entry can contain title, date, text, and photoUrl. When the array is empty, the Live Updates tab shows the coming-soon message. Bump CACHE_VERSION in sw.js after editing, add any new local images to PRECACHE, and update the Shopify copy of the data file.
