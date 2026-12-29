# Resale SKU tracker

Tracks stock, listings, orders and expenses for items sold on Vinted, eBay, Mercari, Depop and Facebook Marketplace. Every item gets its own SKU, such as `JKT-0014`. It's assigned automatically, or you can type your own and change it later.

## Put it online with GitHub Pages

1. Add all of these files to the top level of the repository.
2. Go to **Settings > Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, then your main branch and the **/ (root)** folder. Save.
4. After a few minutes, the app's address appears at the top of that page.

On a free GitHub plan the repository must be public for this to work.

## Put it on a phone

Do this **before** adding any items. On iPhone, the home screen app keeps its own storage, so items added in Safari don't carry over.

- **iPhone:** open the address in Safari, tap Share, then **Add to Home Screen**.
- **Android:** open the address in Chrome, open the menu, then **Add to Home screen** or **Install app**.

Then always open it from the icon.

## Where the data lives

Items, orders, expenses and photos are saved only on the device, in that browser. Nothing is sent to GitHub, and nobody who opens the address can see them.

That also means a lost phone or cleared browser data loses everything that isn't backed up. Use **Numbers > Save full backup** regularly and keep the file somewhere other than the phone. **Restore a backup** loads it on any device.

Don't add backup files to this repository. They contain buyer names and sales.

## Files

| File | What it does |
|---|---|
| `index.html` | The app: screens, styles and logic |
| `store.js` | Saves data on the device, and makes and restores backups |
| `sw.js` | Lets the app open offline |
| `manifest.webmanifest`, `*.png` | Home screen name and icon |
| `.gitignore` | Keeps backups and exports out of the repository |

To move to an online database later, replace `store.js` with one that offers the same functions.
