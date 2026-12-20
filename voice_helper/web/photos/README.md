# Controller photos

Your own photos of each controller, shown as a spin on the Play, Controls and Combos pages.

- One folder per controller (for example `playstation/`), with the photos in order going round the
  controller, the first one facing the front. About 36 photos (one every 10°), 1200 px wide.
- `photos.json` lists them, by console id (`xbox`, `playstation`, `switch`, `switch2`):

```json
{
  "playstation": {
    "folder": "playstation",
    "frames": ["01.jpg", "02.jpg"],
    "hotspots": { "0": { "A": [0.62, 0.44, 0.03] } }
  }
}
```

`hotspots` says where each button sits on a photo, as fractions of the photo's width and height,
and its radius as a fraction of the width. Buttons are clickable and light up on the photos that
list them; when a button lights up elsewhere, the spin turns back to show it.
A console with no entry keeps its 3D model.
