// Draw plates of cooled rock floating over the lava.

uniform sampler2D plateMap, foldMap;

vec2 crustSeed(vec2 cell) {
  vec3 q = fract(cell.xyx * vec3(.1031, .1030, .0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}

vec4 moltenSurface(vec2 p, float seconds, float margin, vec3 deep, vec3 hot,
                   vec3 seamTint) {
  float bank = clamp(margin, 0., 1.);
  vec2 drift = vec2(p.x, p.y - seconds * .19);
  vec2 shear =
      vec2(sin(drift.y * .91 + drift.x * .72), sin(drift.x * 1.26 - drift.y * .32));
  vec2 stone = drift * vec2(1.02, .78) + .22 * shear;
  stone += .085 * vec2(sin(stone.y * 3.9 + stone.x), cos(stone.x * 3.1 - stone.y));

  vec2 grid = floor(stone), within = fract(stone);
  vec2 nearest = vec2(0.), neighbor = vec2(0.), seed = vec2(0.);
  float first = 20., second = 20.;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 offset = vec2(float(x), float(y));
      vec2 id = crustSeed(grid + offset);
      vec2 wobble = sin(seconds * .27 + id.yx * 6.283);
      vec2 toCenter = offset + .17 + id * .66 + .10 * wobble - within;
      float d = dot(toCenter, toCenter);
      if (d < first) {
        second = first;
        neighbor = nearest;
        first = d;
        nearest = toCenter;
        seed = id;
      } else if (d < second) {
        second = d;
        neighbor = toCenter;
      }
    }
  }

  // Shared edges keep the two sides of a widening tear fitted to each other.
  float edge = (second - first) / max(.001, 2. * length(neighbor - nearest));
  float surge = .5 + .5 * sin(p.y * .96 - seconds * .57 + sin(p.x * 1.64 + p.y * .38));
  float strain = smoothstep(.18, .88, surge) * (1. - .77 * bank);
  float broadHeat = texture2D(plateMap, drift * .049 + shear * .021).a;
  float tongue =
      smoothstep(.30, .79, .46 * broadHeat + .54 * surge + .20 * (1. - bank));
  float width = mix(.018, .20, strain) + tongue * tongue * .22 * (1. - bank);
  float angle = seed.x * 5.9;
  vec2 splitAxis = vec2(cos(angle), sin(angle));
  float splitAcross = dot(nearest, splitAxis) + .09 * abs(dot(nearest, splitAxis.yx));
  float splitAlong = dot(nearest, vec2(-splitAxis.y, splitAxis.x));
  float advance = smoothstep(.12, .87, surge + .17 * seed.x - .26 * bank);
  float splitWidth =
      (.016 + .055 * strain) * smoothstep(-.10, .12, .80 * advance - .26 - splitAlong);
  float split = abs(splitAcross + .11 * seed.y) - splitWidth;
  vec2 foldUV = drift * vec2(.30, .22) + .046 * shear;
  vec2 folds = texture2D(foldMap, foldUV).rg * 2. - 1.;
  vec4 grain = texture2D(plateMap, foldUV * 1.8 + folds * .034);
  float tear = min(edge - width, mix(1., split, step(.44, seed.y) * advance)) +
               .035 * folds.x + .028 * (grain.a - .5);
  float aa = clamp(fwidth(tear) * .62, .004, .045);
  float opening = 1. - smoothstep(-aa, aa, tear);

  float heatTravel =
      .5 + .5 * sin(p.y * 2.4 - seconds * 1.52 + sin(p.x * 2.1 + p.y * .49));
  float core = smoothstep(-.012, .125, -tear) * (.57 + .43 * heatTravel);
  vec3 liquid = mix(hot, seamTint, smoothstep(.04, .71, core));
  liquid = mix(liquid, vec3(2.25, 1.56, .69), smoothstep(.61, .95, core));
  float face = dot(nearest, vec2(-.37, .68));
  vec3 basalt =
      mix(vec3(.010, .016, .034), vec3(.063, .082, .139),
          clamp(.23 + .46 * seed.x + .30 * smoothstep(-.06, .05, face), 0., 1.));
  float rind = 1. - smoothstep(.012, .098, max(0., tear));
  float relief = dot(folds, vec2(-.53, .71)) + .44 * (grain.g - grain.b);
  basalt *= clamp(.75 + .37 * grain.a + .84 * relief, .32, 1.65);
  float embers =
      (1. - smoothstep(.035, .17, grain.r)) * smoothstep(.06, .63, relief) * strain;
  basalt += vec3(.28, .034, .005) * embers;
  liquid *= .85 + .19 * heatTravel + .13 * folds.y;
  basalt = mix(basalt, deep, rind * (.46 + .39 * strain));
  return vec4(mix(basalt, liquid, opening), opening);
}

vec4 moltenPool(vec2 p, float seconds, float margin, vec3 deep, vec3 hot,
                vec3 seamTint) {
  vec2 pool = p * vec2(.83, .70);
  pool += .31 * vec2(sin(pool.y * .83), cos(pool.x * .78 - pool.y * .24));
  return moltenSurface(pool, seconds * .68, margin, deep, hot, seamTint);
}
