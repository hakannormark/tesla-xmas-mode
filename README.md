![Christmas Elonverse](public/og-preview.jpg)

# Christmas Elonverse

A real-time **3D GPS Christmas driving world** built with Three.js WebGL for the Tesla in-car browser (and easy desktop or mobile preview). It blends live OpenStreetMap streets, a Tesla FSD-inspired holiday visualization, real-world sky traffic, Sky Cinema, and interactive Christmas magic.

- **Play Live (Cloudflare Pages):** **https://christmas-elonverse.pages.dev/**
- **Original world:** [Open the original](https://christmas-elonverse.pages.dev/original.html) or switch worlds from Settings. The switch reloads into GPS or the default demo.
- **Instant Demo Mode:** **https://christmas-elonverse.pages.dev/?demo=1**
- **GitHub Pages Mirror:** **https://hakannormark.github.io/tesla-xmas-mode/**
- **Classic 3D Modes:** **https://christmas-elonverse.pages.dev/klassisk.html**

Created by [@hakannormark](https://x.com/hakannormark) on X. *Unofficial fan project — not affiliated with Tesla, Inc. or SpaceX.*

---

## Key Features

- **Live OpenStreetMap 3D Winter World**: Streams real streets, junctions, speed limits, snow-covered forests, alpine silhouettes, **Tesla Gigafactories**, real elevation data, and sculpted 3D GLB holiday houses and landmarks (switchable between **All New**, **Mixed**, and **Classic** house modes).
- **Tesla FSD Holiday View & Vehicles**: Follows your GPS route (or a demo route) with an animated **FSD Holiday Path**, five selectable hero vehicles (**🎅 Sleigh** with reindeer & Rudolph, **🚛 Tesla Semi**, **📐 Cybertruck**, **🚖 Cybercab**, and **🚀 Starman Roadster**), and three camera modes (**FSD View**, **Map View**, **Cinematic**) with automatic 5-second re-centering.
- **Sky Cinema & Giga Cinema (`V`)**: Watch curated SpaceX, Tesla, and holiday clips projected onto the winter sky or onto passing Gigafactory walls, complete with a compact HUD control bar for switching clips, projection surfaces, display modes, and auto-play intervals.
- **Live Sky & Starman Flights**: Nearby real-world ADS-B aircraft appear overhead as **Starman in a cherry-red Tesla Roadster** with cold-gas thrusters (tap a flight for airline, route, and altitude in Christmas trees), alongside **ISS with a Santa hat**, Mars, live **SpaceX launch countdown**, aurora borealis, live weather, and holiday calendar progression (**1st–4th Advent**, **Lucia Dec 13**, **Christmas Eve Dec 24**).
- **Christmas Magic & Living Traffic**: Earn **Magic Points** (up to `4×` combo) by tapping stars, reindeer, elves, and dropping gifts to unlock and fire powers in the **✨ Magic** menu. Includes living holiday & Tesla ambient traffic (street Roadster, lightbar Tesla Semi, Cybertruck, Model X Service), a Coca-Cola/Tesla holiday convoy, Cybertruck snowplow, **Boring Company tunnel**, **Elon Timeline**, wipeable windshield frost, and quick dock actions (**🎁 Gift**, **❄ Snowball**, **🎺 Horn**, **🎅 Ho-Ho**, **✨ Lights**, **✨ Magic**).
- **Demo Routes & Seamless Tesla Browser UX**: Built-in **Default Demo** (a real-OSM route through Ludvika, Sweden) plus a route picker and speed slider for previewing anywhere without GPS. On desktop and mobile, a launch overlay lets you jump straight into the demo or GPS mode; in the Tesla Browser, it starts seamlessly without prompting.
- **Graphics, Audio & Localization**: **Pixar Ultra** (default, with automatic VRAM/GPU safeguards for Tesla Browser) and **Eco (MCU2)** quality presets; **Classic**, **Nordic**, and **Cyber 2099** color themes; **Auto / Midnight / Blue Hour / Daylight** sky moods; synthesized Web Audio (**SFX-only** by default, plus **Full** music and **Muted**), **Direct / Media Player** routing, cabin mic reactivity, **Swedish / English** UI, and automatic or manual **km/h · mph** and **°C · °F** units.

## Keyboard Shortcuts

| Key | Action |
| --- | --- |
| `Space` | Trigger festive screen interaction |
| `C` | Cycle camera (`FSD View` / `Map View` / `Cinematic`) |
| `V` | Toggle Sky Cinema |
| `H` | Horn / holiday convoy salute |
| `T` | Toggle Boring Company tunnel |
| `E` | Trigger next Elon/holiday event (`Starlink`, `Starship`, `Starman`, `Supercharger`, `Cybertruck Plow`) |
| `Esc` | Close open drawer/modal |

## Run Locally & Deploy

```bash
npm install
npm run dev
```

Build and preview both worlds locally. The original is compiled from commit `7ec9a95eb59e45cbadfe68cd03f731ebdc80d7a0`. In a shallow clone, fetch that commit with `git fetch --depth=1 origin 7ec9a95eb59e45cbadfe68cd03f731ebdc80d7a0` first.

```bash
npm run build
npm run preview
```

Deploy to Cloudflare Pages (builds `dist/` and deploys together with the Cloudflare Pages Functions in `functions/api/*` configured in [wrangler.toml](wrangler.toml), powering the live ❤️ like counter and lightweight privacy-friendly visit analytics in KV):

```bash
npm run deploy:cf
```

> Tip: Append `?demo=1` to any URL to launch the demo route immediately in a desktop or mobile browser.

## 3D Models & Classic Modes

- **Bundled GLB Models**: Vehicles ([public/models/vehicles/](public/models/vehicles/)) and holiday houses/landmarks ([public/models/houses/](public/models/houses/)) are bundled out of the box. You can also override models via [public/models/manifest.json](public/models/manifest.json) (`"semi"`, `"cybertruck"`, `"starship"`, `"roadster"`, `"optimus"`).
- **Classic 3D Modes ([klassisk.html](klassisk.html))**: The five original standalone modes (*Coca-Cola Winter Express*, *Electric Caravan*, *North Pole Flight Deck*, *The Enchanted Snowglobe*, and *Elon Holiday Timeline 2006–2026*) remain directly accessible at `/klassisk.html`.

## Future Ideas & Roadmap

Feature ideas and planned upgrades are tracked in [Issue #1 · Idélista: Framtida features](https://github.com/hakannormark/tesla-xmas-mode/issues/1).
