# Christmas vocabulary matching game

A static, 16:9 Caga Tió matching game for a Genially iframe. Reload the game to start a fresh shuffle.

## Local preview

From this project directory, run:

```sh
python3 -m http.server 8765 --bind 127.0.0.1
```

Open [the local production preview](http://127.0.0.1:8765/docs/). To test in an iframe locally, serve an HTML page from the same server and use an iframe with `src="/docs/"`, `title="Christmas vocabulary matching game"`, and `style="width:100%;aspect-ratio:16/9;border:0;display:block"`.

## Project structure

```
.github/workflows/
  pages.yml          Deploys the generated docs/ directory on pushes to main
images/              Supplied PNG originals
src/
  index.html         Game markup
  game.css           Stage, dialogs, and feedback
  game.js            Matching, audio, celebration, and phrase validation
scripts/
  build.mjs          Lossless image splitting and production build
docs/
  .nojekyll
  index.html         GitHub Pages entry point
  assets/            Content-hashed images, CSS, and JavaScript
```

## Rebuild after changes

1. Edit `src/` or update the supplied files in `images/`. If the numbered artwork changes dimensions or the blanket edge moves, review the cut coordinates in `scripts/build.mjs` before building.
2. With Node.js 20 or later, FFmpeg, and `cwebp` installed locally, run `node scripts/build.mjs`. The script verifies the eight cuts against the originals and checks every WebP conversion for a lossless RGBA round trip. The build keeps embedded ICC colour profiles and uses the smaller verified format for each unsplit image.
3. Preview `/docs/` and check matching, feedback, and the phrase stage. Keep the generated `docs/` files together when committing an update.

The entry URL stays stable. Each build embeds content-hashed asset URLs and removes superseded generated files. The host, browser, or Genially may still cache the entry HTML briefly. Reload the presentation after the new deployment completes to pick up the latest entry page.

## Publish when ready

1. In your intended repository, open **Settings → Pages → Build and deployment** and select **GitHub Actions** as the source. If the repository needs its first push to expose the setting, select it after that push and rerun the Pages workflow from the **Actions** tab. [GitHub Pages workflow instructions](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)
2. Manually commit the project, including `docs/` and `.github/workflows/pages.yml`, and push to `main`. The workflow deploys the checked-in `docs/` directory on every push to `main`.
3. After the workflow succeeds, copy the HTTPS URL shown in Pages into the Genially iframe. The expected project URL is `https://english-with-svetlana.github.io/christmas-logs-game/`. Set the embed to 16:9 and place your Genially instruction button in the clear upper-left corner.
4. For later releases, rebuild and include `docs/` in the changes you push to `main`. Continue using the same iframe URL.
