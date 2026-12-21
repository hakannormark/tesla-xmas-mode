![Christmas Elonverse](public/og-preview.jpg)

# Christmas Elonverse

Explore a Christmas version of the streets around you. The **cinematic winter world** is the default experience. Three.js renders OpenStreetMap roads and buildings in the Tesla browser, on a phone or on a desktop. You can also try a route from Ludvika, Sweden, without a GPS fix.

**[Start live GPS](https://christmas-elonverse.pages.dev/?gps=1) · [Try the Ludvika demo](https://christmas-elonverse.pages.dev/?demo=1) · [Svensk guide och teknisk dokumentation](CINEMATIC-WINTER.md)**

## Choose a world

| Open | What to expect |
| --- | --- |
| [Christmas Elonverse](https://christmas-elonverse.pages.dev/) | Tesla opens the driving view directly. On other devices the start screen offers GPS and demo options. |
| [Original world](https://christmas-elonverse.pages.dev/original.html) | The earlier GPS world, built from [7ec9a95](https://github.com/hakannormark/tesla-xmas-mode/commit/7ec9a95eb59e45cbadfe68cd03f731ebdc80d7a0). |
| [Classic modes](https://christmas-elonverse.pages.dev/klassisk.html) | Five standalone experiences, including Coca-Cola Winter Express, Electric Caravan and Elon Holiday Timeline. |
| [GitHub Pages mirror](https://hakannormark.github.io/tesla-xmas-mode/) | Static build. Use Cloudflare Pages for live aircraft reports, likes and analytics. |

Switch between the winter and original worlds on the start screen or in Settings. Switching from Settings reloads the page in GPS mode or restarts the default demo. Custom routes and your place along them do not carry over. The old `/dev/` link redirects to the main site.

## Getting started

- **GPS.** Allow location access in the browser. The app uses browser geolocation for movement. In the winter world a dash means speed is unknown. The trip counter pauses during signal loss. If prompted, use the GPS retry button.
- **Demo.** Adjust speed or open the route picker. Ludvika uses bundled map and route data. The nine other presets, including Westminster, and custom routes require network access. If routing fails, the current drive stays active. Retry or select Ludvika.
- **Vehicles and cameras.** Choose the sleigh, Tesla Semi, Cybertruck, Cybercab or Starman Roadster. Switch between FSD View, Map View and Cinematic. The camera can orbit the sleigh while parked. Turn on the FSD Holiday Path to highlight the road ahead.
- **Christmas magic.** Tap Starlink, stars, elves and reindeer, drop gifts and spend points in the Magic menu. Look for the holiday convoy, snowplow, light waves, northern lights, Mars and the ISS.
- **Winter scenery.** Choose All New, Mixed or Classic buildings. Explore snowy tire tracks, glowing shop windows and streetlights that brighten as the sleigh passes. Weather, the holiday calendar and the SpaceX countdown add seasonal details.
- **Display and sound.** Tesla and mobile profiles start in Eco unless a saved choice overrides it. Other devices with enough memory default to Ultra. Rendering quality adapts to load. Choose Classic, Nordic or Cyber 2099, set the sky mood and switch between effects only, full music and mute. The interface supports Swedish and English and automatic or manual units.

Road markings, terrain, traffic and building styles are visual interpretations. A Giga Texas facade can represent a large local building. Use the experience for entertainment while parked or as a passenger.

### Sky Cinema and Giga Cinema

[Preview a clip in the sky](https://christmas-elonverse.pages.dev/?demo=1&cinema=1&cinemaSurface=sky) or press **V**. The [clip library](public/elonverse/manifest.json) contains 280 entries. The default surface is **Both**. Giga mode uses suitable visible facades and falls back to the sky when none is available.

Choose manual playback or a 2, 5 or 10 minute interval. The default is 5 minutes. The first automatic showing can start earlier, depending on movement, stops and events. Its title and projection wait for a usable video frame. If the browser blocks playback with sound, automatic playback retries muted.

| URL option | Values |
| --- | --- |
| `?gps=1` or `?demo=1` | Skip the start screen and use GPS or the default demo |
| `cinema=1` | Request the first clip on page load |
| `cinemaSurface` | `sky`, `giga`, `both` |
| `cinemaMode` | `skyvault`, `aurora`, `oblique`, `classic` |

### Flying Roadsters

Nearby aircraft appear as Roadsters. Tap one for its callsign, reported altitude and available route details. The bearing follows the report and the height on screen is stylized. Up to ten aircraft appear at once, with priority for those in view. Labels follow the model and hide when the vehicle's center leaves the screen or is blocked by a mapped building. Regional fallback flights carry a **Demo** label. A successful empty feed leaves the sky clear of aircraft.

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| `Space` | Trigger a festive interaction |
| `C` | Cycle cameras |
| `V` | Toggle Sky Cinema |
| `H` | Sound the horn or salute the convoy |
| `T` | Toggle the Boring Company tunnel |
| `E` | Trigger the next holiday event |
| `Esc` | Close Magic, close Settings or stop the movie, in that order |

## Development

Use Node.js 22 as in CI, npm and Git. Install Google Chrome for browser tests. The development server runs the winter world. The production build adds the original world and the switch between them.

```sh
npm ci
npm run dev -- --port 5183
```

Open [the local demo](http://127.0.0.1:5183/?demo=1). Vite does not run the [Cloudflare API functions](functions/api/). Live GPS requires location permission and a secure browser context such as localhost or HTTPS.

For a shallow checkout, fetch the pinned original before building.

```sh
git fetch --depth=1 origin 7ec9a95eb59e45cbadfe68cd03f731ebdc80d7a0
```

```sh
npm run verify
npm run preview -- --port 4173
```

Open [the production preview](http://127.0.0.1:4173/). To build without running tests, use `npm run build`. The [Swedish technical guide](CINEMATIC-WINTER.md) covers the separate `build:comparison` layout, rendering techniques and performance measurements.

### Tests

`npm run verify` runs the 11 logic tests in `npm test`, builds both worlds and runs `npm run test:browser` in Chrome. The browser test simulates GPS loss, permission denial, recovery and failed route requests. The following additional checks run separately from CI.

| Server | Command | Coverage |
| --- | --- | --- |
| Development on 5183 | `node test-auto-cinema.mjs` | Two automatic showings with delayed video and blocked sound |
| Development on 5183 | `node test-auto-cinema.mjs http://127.0.0.1:5183/ --black-canvas` | Direct video texture fallback |
| Development on 5183 | `node test-flight-orbit.mjs` and `node test-sky-layers.mjs` | Aircraft labels, sky depth and cinema modes |
| Preview on 4173 | `node test-world-switch.mjs http://127.0.0.1:4173/ --tesla` | Switch worlds in demo and GPS modes |
| Preview on 4173 | `node test-westminster.mjs http://127.0.0.1:4173/ --repeat` | Repeated route changes using live map services |
| Preview on 4173 | `node test-endurance.mjs http://127.0.0.1:4173/ 30` | 30 minutes of vehicle, camera, speed and event changes |

These tests run on a computer. Browser profiles approximate screen size and browser behavior. They do not measure the vehicle's GPU or total memory use.

## Publishing

- **GitHub Pages** runs [the deployment workflow](.github/workflows/deploy.yml) on pushes to `main` or a manual dispatch. The workflow runs `npm run verify` before publishing the static mirror. [Check workflow status](https://github.com/hakannormark/tesla-xmas-mode/actions/workflows/deploy.yml).
- **Cloudflare Pages** hosts the primary site. From an authenticated checkout of the intended release on `main`, run `npm run deploy:cf`. This verifies the build again and publishes `dist/` and Pages Functions to the production project configured in [wrangler.toml](wrangler.toml). The KV binding supports counters and analytics. A GitHub push alone does not run this command.

## Assets and related projects

- The app ships with [vehicles](public/models/vehicles/), [holiday buildings](public/models/houses/) and [winter scenery](public/models/vinterkit/). The [model manifest](public/models/manifest.json) supports optional overrides through the [GLB loader](src/three/glbModelLoader.ts).
- The [Vinterdepån model library](https://github.com/hakannormark/tesla-xmas-mode/blob/resources/julmodeller/resources/julmodeller/vinterdepa/README.md) lives on `resources/julmodeller`. A normal build uses the assets in `main`.
- [Julgatan](julgatan/README.md) is a standalone fictional street scene with its own build command.
- [Feature ideas and roadmap](https://github.com/hakannormark/tesla-xmas-mode/issues/1)

Created by [@hakannormark](https://x.com/hakannormark). Unofficial fan project with no affiliation to Tesla, Inc. or SpaceX. Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).
