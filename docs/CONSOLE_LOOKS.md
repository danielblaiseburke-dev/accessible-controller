# Console looks

Each look copies how a console's interface *behaves* (layout, shapes, colours, motion). Every picture,
scene and icon is drawn for this app. No logos, wordmarks, console sounds or copied artwork.

| Look | What the real one does | What the app does |
|---|---|---|
| PlayStation 5 | Rows of icons over full-screen game art; the chosen icon grows with a turning light ring, moves take about 0.4 s [1][2][3]. Start-up: blue glow, dust gathers and bursts into gold sparks [4] | Menu along the top, art behind the page, growing tiles with a ring, drifting dust, gathering-dust scene |
| Xbox One | Flat tiles in a grid [5][6]. Start-up: green screen, a white sphere zooms out and turns into place, loading dots [7] | Square flat tiles, solid green panels, sliding panes, turning-sphere scene |
| Nintendo Switch | One row of big square tiles, round icons below, pulsing blue outline with a gap [8] | The same arrangement in light grey, two halves click together at start-up |
| Nintendo Switch 2 | Same layout with rounder shapes and a bottom icon row [9]; controllers click on at start-up [10] | Rounded tiles, blue and coral edges, magnetic click scene |
| Nintendo GameCube | The menu is a glassy floating cube whose sides are the pages [5]. Start-up: a cube rolls round leaving a trail and lands [11] | Indigo glass with a cube that turns on each page change, tumbling cube scene |
| Nintendo 64 | No system menu. Start-up shapes: a turning block in green, blue, red and yellow [12] | Charcoal moulded buttons in the four colours, blocks that join into one |
| Game Boy Advance | Letters fly in one by one in rainbow colours, then a sparkle [13] | Indigo shell round a bright pixel screen, flying letters |
| Game Boy Advance SP | Folding front-lit handheld (from the hardware, no source for the interface) | Cobalt shell, dark blue screen, a lid that opens |
| Game Boy Color | Letters appear one by one on white while colours run through them [14] | Teal shell, cream screen with hard pixel edges, colour-run letters |

## Rules in the code

- `voice_helper/web/skins.css` holds the looks (`<html data-skin="...">`, colours as variables),
  `voice_helper/web/skins.js` the start-up scenes, moving backgrounds and cartridge scenes.
- "All consoles" keeps the app's own look.
- Any word, key or click ends a scene at once, and game commands never wait for one.
- Backgrounds draw about 25 times a second and stop when the app isn't the window in front, when
  Console animations is off, or when Windows asks for less motion.
- The app checks that a game can open before its cartridge goes in (`game/launch` with `check`).

## Sources

1. https://www.tomsguide.com/news/ps5-ui-revealed-and-it-actually-looks-next-gen
2. https://habr.com/ru/post/547410
3. https://gamingbolt.com/the-highs-and-lows-of-playstation-console-uis-from-ps1-to-ps5
4. https://www.avid.wiki/PlayStation_5
5. https://vale.rocks/posts/game-console-interfaces
6. https://www.windowscentral.com/evolution-xbox-one-dashboard-ui
7. https://www.avid.wiki/Xbox_One
8. https://nerdy.dev/nintendo-switch-homescreen-css-recreation
9. https://www.nintendo.com/au/support/articles/nintendo-switch-2-home-menu-overview/
10. https://insider-gaming.com/nintendo-switch-2-start-up-screen-leaked/
11. https://www.avid.wiki/GameCube
12. https://www.avid.wiki/Nintendo_64
13. https://www.avid.wiki/Game_Boy_Advance
14. https://www.avid.wiki/Game_Boy_Color
