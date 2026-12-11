# PID Playground

An interactive, classroom-friendly PID controller simulator. Light theme with large type, made for a projector in a bright room. Plain HTML, CSS and JavaScript: no build step and no dependencies. Works offline; the math font falls back to a system serif.

## How students use it

The site is a four-step wizard. Each step fills the window, and **Next ▶** slides to the next one.

It opens on step 2, **Calculate**, with a ready-made example: r(t) = 100, y(0) = 60, Kp = 0.5, Ki = 0.1, Kd = 0.05 and dt = 1, T = 5 (five steps). Go back to step 1 to change the target.

1. **Target r(t).**
   - Left panel: set `dt`, the start value y(0) and the duration `T`, or pick a preset. y(0) is shown as a blue ring on the graph.
   - Middle: draw on the large graph paper. Each click sets the value of one `dt` step.
   - Right: a **t | r** table that stays in sync with the graph. Type in it, and hover a row to see that step on the graph.
2. **Calculate.** This is the main screen, a large table with the columns students use on paper: `t, r, y, e, P, ∫e, I, de/dt, D, u`.
   - Left panel: set Kp, Ki and Kd, and the **update rule** that turns u into the next y. The default rule is `y_next = y + u·dt`; with drag, mass on a spring and slow heater are the other choices.
   - Right panel: every rule, written out.
   - **Next cell ▶** fills one cell. Its rule is highlighted with the numbers plugged in, and the cells it uses are outlined in blue.
   - **Fill row**, **Fill all** and **Auto** fill cells faster.
   - **✍️ Let me type each value** has students type each cell. The app checks the answer and offers a hint or the answer.
   - Rows where nothing happens yet (r = y) are filled in from the start.
   - Numbers use only the decimals they need (1, 0.25, 96.4), up to three.
   - Keys: `→` or `PageDown` for the next cell, `←` or `PageUp` for the previous cell, `Space` for auto. These work with presentation clickers.
3. **Result.** The computed y is drawn over r, next to a **t | r | y** table. The graph and table are linked by hovering.
4. **Interpret it.** The two curves, smoothly interpolated, are played back as a story:
   - 🏎️ **Ghost car race:** r is the ghost car's speed and y is your car's speed.
   - 🚁 **Drone hover:** r is the target altitude.
   - 🚿 **Shower thermostat:** r is the temperature you want.
   - 🐈 **Cat & laser pointer:** r is the laser dot's position and y is the cat's.

`Ctrl+→` and `Ctrl+←` move between steps from anywhere. Math is set in a serif math font (STIX Two from Google Fonts, falling back to Cambria or Times when offline).

## Run locally

ES modules need a web server (opening `index.html` directly from disk will not work):

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Deploy to GitHub Pages

1. Create a GitHub repository and push this folder to the `main` branch.
2. On GitHub, open **Settings → Pages**. Under **Build and deployment**, choose **Deploy from a branch**, then select `main` and `/ (root)`.
3. After a minute, the site is live at `https://<user>.github.io/<repo>/`.

All paths are relative, and `.nojekyll` is included so the files are served as-is.

## Adding a new story

Create `js/scenes/myscene.js` exporting
`{ id, name, icon, blurb, legend: { r, y, u }, draw(ctx, W, H, st, pb) }`
and add it to `js/scenes/index.js`.

- `st` is the state at the current playback time: `t, r, y, e, u, posR, posY, vY`.
- `pb` holds the ranges: `lo, hi, uAbs, maxV, maxGap, T`.
