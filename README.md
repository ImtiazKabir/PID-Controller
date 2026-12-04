# PID Playground

An interactive, classroom-friendly PID controller simulator. Light theme with large type, made for a projector in a bright room. Plain HTML, CSS and JavaScript: no build step, no dependencies, works offline.

## How students use it

1. **Target function r(t).** Choose `dt` and the duration `T`, then:
   - pick a preset (step, square wave, sine, city traffic, …), or
   - click or drag on the graph paper. Each click sets the value of one `dt` frame. Shift-drag or right-drag erases a frame, which then holds the previous value. Or
   - switch to **Table of values** and type `y0, y1, y2, …` (stored at `t = 0, dt, 2dt, …`), or paste a list.
2. **Controller & plant.** Set Kp, Ki and Kd, and choose what is being controlled: car speed, water tank, mass on a spring, or a slow heater. Advanced options: start value, output limits, anti-windup, derivative on measurement.
3. **Simulate.**
   - **Run instantly** draws everything at once.
   - **Animate the plots** reveals one `dt` frame at a time.

   A calculation card shows `e`, `P`, `I`, `D` and `u` with the real numbers for the selected frame. Click any plot to inspect a frame. Keyboard: `←`/`→` step, `Space` play/pause.
   r and u are held constant inside each `dt` frame (zero-order hold). The plant is integrated continuously (RK4, 20 sub-steps per frame).

   **🎓 Step-by-step lesson (by hand)** opens a full-screen lesson that breaks every `dt` frame into the 9 calculations a student does on paper. The steps are: read r and y → e → P → ∫e → I → de/dt → D → u → next y.
   - Each step shows the formula, the numbers plugged in, and the result.
   - Each step also says where the value is **on the graph** (the red gap, the green area under the error bars, the purple slope, the blue Δy arrow) and how to get it **by hand** from the worksheet table. The cells used are outlined in blue and the new cell is yellow.
   - **👀 Show me** reveals each step. **✍️ I'll calculate** asks students to type each value, checks it, and offers a hint (the substituted numbers) or the answer.
   - The plant uses one simple update per `dt` (Euler), for example `y_new = y + dt × (u − b·y) ÷ m`, so the numbers can be reproduced on paper. An advanced option lets section 3 use the same rule.
   - Keys: `→`/`PageDown` next, `←`/`PageUp` back, `Space` auto-advance, `Esc` close. These work with presentation clickers.
4. **Interpret it.** The two curves, smoothly interpolated with a monotone cubic so no fake overshoot appears, are played back as a story:
   - 🏎️ **Ghost car race:** r is the ghost car's speed and y is your car's speed.
   - 🚁 **Drone hover:** r is the target altitude.
   - 🚿 **Shower thermostat:** r is the temperature you want.
   - 🐈 **Cat & laser pointer:** r is the laser dot's position and y is the cat's.

After the first run, every change (gains, plant, target) re-runs the simulation live.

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
