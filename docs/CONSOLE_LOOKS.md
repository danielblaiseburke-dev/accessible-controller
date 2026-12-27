# Console looks

Each look copies how a console's interface *behaves* (layout, shapes, colours, motion). Every picture,
scene and icon is drawn for this app. No logos, wordmarks, console sounds or copied artwork.

| Look | What the real one does | What the app does |
|---|---|---|
| PlayStation 5 | Words top left, settings, profile and clock top right [15]; small game icons near the top, the chosen one grows from 64 to 100 px with a turning light ring in about 0.4 s [2]; the game's picture fills the screen, "Play" bottom left, cards below it [16]; the control centre is a row of icons along the bottom [16]. Start-up: blue glow, dust gathers and bursts into gold sparks [4] | The same arrangement: words along the top, icon row, full-screen picture with Play, cards of new games, the consoles as the icon strip at the bottom. Two streams of dust meet and open onto the home screen |
| Xbox One | Quick icons along the top, a picture that changes with the highlighted game, recently played tiles low on the screen [17]; flat tiles in a grid [5][6]. Start-up: green screen, a white sphere zooms out and turns into place, loading dots [7] | Round icons on top, picture behind, square tiles with the chosen one larger in a white frame and its name on green, flat console tiles, turning-sphere scene |
| Nintendo Switch | One row of big square tiles, round icons below, pulsing blue outline with a gap [8] | The same arrangement in light grey, two halves click together at start-up |
| Nintendo Switch 2 | Same layout with rounder shapes and a bottom icon row [9]; controllers click on at start-up [10] | Rounded tiles, blue and coral edges, magnetic click scene |
| Nintendo GameCube | The menu is a glassy floating cube whose sides are the pages [5]. Start-up: on black, a cube rolls round leaving a trail of squares that turns solid, then a big cube lands in the middle [11] | Indigo glass with a cube that turns on each page change; a cube rolling edge over edge round a block (a closed ring, not the logo's G) |
| Nintendo 64 | No system menu. Start-up shapes: a turning block in green, blue, red and yellow [12] | Charcoal moulded buttons in the four colours, one open block with a colour per side (our own shape, not the N) |
| Game Boy Advance | Letters fly in one by one in rainbow colours, then a sparkle [13] | Indigo shell round a bright pixel screen, flying letters |
| Game Boy Advance SP | Folding lit handheld; starts with the same flying letters as the Game Boy Advance [13] | Cobalt shell, dark blue screen; the lid opens, its screen fills the view and the letters fly in |
| Game Boy Color | Letters appear one by one on white while colours run through them [14] | Teal shell, cream screen with hard pixel edges, colour-run letters |

## Rules in the code

- A console shows only its own games, by the game's platform and not its controller. The SP shares
  the Game Boy Advance's games. PC and other systems' games are under All consoles.
- Game tiles show the whole box art, so the game's logo is never cropped.
- Choosing a game never starts it: only **Play** sends the cartridge or disc in and opens it. In the
  PlayStation and Xbox looks a tile shows the game and Play sits beside its name; in the others each
  tile has its own Play button.
- Choosing a console filters My Games and Find a game. With nothing typed, Find a game offers that
  console's best-known games that aren't on this computer yet (`CONSOLE_PLATFORMS` in `games.py`).
- A game without box art gets a landscape drawn from its name (`landscape` in `skins.js`).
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
15. https://www.tomtie.com/tutorial/tv-plus/interface-elements/playstation-elements/home-screen-playstation-5/
16. https://gamingbolt.com/ps5-vs-ps4-ui-10-big-changes-you-need-to-know
17. https://news.xbox.com/en-us/2023/07/26/welcome-to-your-new-xbox-home/
