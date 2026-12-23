<div align="center">

# MAISON ÉLÉAN

*Beyond the scent*

**[Visit the live site](https://ziyadell.github.io/maison-elean/)**

<a href="https://ziyadell.github.io/maison-elean/"><img src="docs/preview.gif" width="860" alt="The site in motion: gold sparks draw a poppy, the poppy opens into the perfume bottle, the bottle turns, and a gold thread runs through silk to the cap" /></a>

</div>

An interactive 3D campaign for ÉLÉAN Eau de Parfum, by a fictional French perfume house. One golden thread leads the whole way: it draws a poppy out of the dark, runs through the flower, becomes stitching in silk, and comes to rest as the ring on the cap of the bottle.

Everything in the GIF is drawn live in the browser. There is no video on the site.

| | |
|---|---|
| ![A gold and red poppy beside the words It was an art of discovery](docs/opening.jpg) | ![The heart of the poppy up close](docs/nature.jpg) |
| ![The black cap with its gold ring and letter É](docs/cap.jpg) | ![The bottle above the name MAISON ÉLÉAN](docs/signature.jpg) |

## What you can do

- Scroll through six chapters: The flacon, The object, Nature, Silk and gold, The invisible, The signature
- Drag the bottle to turn it, then look closely at the cap or inside the glass
- Move the pointer and the golden thread keeps your gesture
- Save a portrait of your own version at the end
- Turn on the sound, which is off until you ask for it
- Jump between chapters from the menu, or watch the opening again

## How it is made

- **React, TypeScript and Vite** for the page
- **Three.js with custom shaders** for the bottle, liquid, silk, flower and gold thread
- **GSAP and Lenis** for timing and smooth scrolling
- The picture is drawn at a lower resolution and rebuilt sharp over several frames, so it also runs on built-in laptop graphics
- Resolution adjusts itself to the speed of the device
- The opening starts while the bottle is still being prepared behind it, and phones download a smaller first set of files
- Visitors who prefer reduced motion get a calmer version, and devices without WebGL get still images of every chapter

## Run it on your computer

You need [Node.js](https://nodejs.org) 22.12 or newer.

```
npm install
npm run dev
```

Then open http://localhost:4330

`npm run build` writes the finished site to `dist/`. It is static, starts at `index.html`, and works on any web host and in any folder. Add `?still` to the address to see the version without 3D, or `?skip` to go past the opening.

## Where things are

| Folder | What it holds |
|---|---|
| `src/ui` | The page, the text and how it appears |
| `src/experience` | The 3D scenes, camera path and picture finishing |
| `src/experience/glsl` | The shaders |
| `public` | The 3D model, fonts, images and sound |
| `scripts` | The scripts that prepared the flower and the sound |

The `gh-pages` branch holds the built site that visitors see.

## Credits

- Poppy photograph by Publicdomainmoon, [Papaver rhoeas](https://commons.wikimedia.org/wiki/File:Papaver_rhoeas_--_poppy.jpg), CC0
- Instrument recordings from [VS Chamber Orchestra Community Edition](https://github.com/sgossner/VSCO-2-CE) by Versilian Studios, CC0
- Bodoni Moda, Newsreader and Instrument Sans under the SIL Open Font License, with the notices in `public/licenses`

MAISON ÉLÉAN is a fictional brand made for this project. The perfume is not for sale.
