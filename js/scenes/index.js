// Visual interpretations. To add one, create a file exporting
// { id, name, icon, blurb, legend: { r, y, u }, draw(ctx, W, H, st, pb) }
// and list it here. `st` = { t, r, y, e, u, posR, posY, vY } at the current time,
// `pb` = playback table with ranges { lo, hi, uAbs, maxV, maxGap, T }.
import car from './car.js';
import drone from './drone.js';
import shower from './shower.js';
import cat from './cat.js';

export const SCENES = [car, drone, shower, cat];
