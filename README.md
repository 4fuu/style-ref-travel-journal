# Travel Photo Journal · 行旅手帐

[![License: MITNC-1.0](https://img.shields.io/badge/License-MITNC--1.0-red.svg)](LICENSE)

A Three.js travel journal inspired by the interactive photography portfolio by 尼尔.S. Each trip has its own acrylic binder. Release the elastic, swing the cover to the left, and browse photos on a strip of 35 mm film.

**[Open Travel Photo Journal](https://4fuu.github.io/style-ref-travel-journal/)**

![An open Kyoto journal with the film pulled across its sleeve](examples/media/journal.jpg)

## Run locally

Use Node.js 22.12 or later and a browser with WebGL 2. Open the local URL printed by Vite.

```sh
npm ci
npm run dev
```

The shelf opens with three sample journals. Click one, then pull the red cord or click the cover. Drag the cover left or tap it to reveal the photos. Drag `PULL` to preview the first six photos, or select a card to browse its roll. Drag the film or use the arrow keys, press Enter to enlarge a photo, and press Escape to go back. The scene follows the system’s reduced-motion preference.

## Add a trip

Choose **设置** (Settings) on the shelf to edit an existing journal or select **新建收藏夹** (New collection). Enter a title, select **添加照片** (Add photos), then choose **保存** (Save). Each new roll holds four photos. Select a thumbnail to change its title, caption, location or date. The first photo of the first roll appears on the cover.

**Keep your originals.** The editor stores JPEG copies up to 1,400 pixels on the long edge and metadata in IndexedDB for the current browser and site. Clearing site data removes your edits. There is no upload service or cross-device sync. To change the examples distributed with the app, edit [the sample collections](src/data.js).

Run `npm run build` to generate `dist/` and `npm run preview` to inspect it. Serve the build at the site root over HTTPS or localhost.

## Assets

The sample images are resized copies from Wikimedia Commons. [Photo credits](public/photos/credits.json) list each creator, source and license. The bundled fonts include a web subset of LXGW WenKai; see the [font licenses](public/fonts/licenses).

## License

The original code and documentation use the [MIT + NO CLAUDE License (MITNC-1.0)](LICENSE), `LicenseRef-MITNC-1.0`. Section 2 excludes Anthropic and the other parties defined there, subject to the independent-user provision in Section 2(c). Third-party photos, fonts and dependencies retain their own licenses.
