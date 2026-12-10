// Draw expanding rings where raindrops hit a wet surface.

float rainHash(vec2 cell) {
  vec3 p = fract(cell.xyx * vec3(.1031, .11369, .13787));
  p += dot(p, p.yzx + 19.19);
  return fract((p.x + p.y) * p.z);
}

vec3 rainRippleLayer(vec2 point, float footprint, float time, float rain) {
  float detail = 1. - smoothstep(.085, .24, footprint);
  if (detail <= 0.) return vec3(0.);

  vec2 cell = floor(point);
  float clock = time * mix(.86, 1.83, rainHash(cell - 4.)) + rainHash(cell + 7.);
  float age = fract(clock);
  vec2 impact = cell + floor(clock) * vec2(13.7, 3.1);
  float density =
      smoothstep(.95 - .77 * rain, 1.04 - .77 * rain, rainHash(impact - 16.));
  vec2 center = .5 + .35 * (vec2(rainHash(impact), rainHash(impact + 39.)) - .5);
  vec2 radial = fract(point) - center;
  float distanceToDrop = length(radial);
  float front = distanceToDrop - age * mix(.13, .29, rainHash(impact + 5.));
  float blur = clamp(.62 * footprint, .009, .056);
  float crest = 1. - smoothstep(.005, .019 + blur, abs(front));
  float trough = 1. - smoothstep(.005, .019 + blur, abs(front + .036));
  float envelope = smoothstep(.025, .17, age) * (1. - smoothstep(.46, .96, age));
  float wave = (crest - .52 * trough) * envelope * density * detail * sqrt(rain);
  return vec3(radial / max(distanceToDrop, .01) * wave, wave);
}

vec3 rainRipples(vec2 point, float footprint, float time, float rain) {
  const mat2 turn = mat2(.62, .78, -.78, .62);
  vec3 broad = rainRippleLayer(point, footprint, time, rain);
  vec3 fine = rainRippleLayer(turn * point * 1.58 + vec2(13.7, 27.1), footprint * 1.58,
                              time, rain);
  return broad + .63 * vec3(fine.xy * turn, fine.z);
}
