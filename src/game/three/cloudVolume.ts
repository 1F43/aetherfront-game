// Cloud density along a view ray through the sky dome.

export const cloudVolume = `
  uniform sampler2D field;
  uniform highp sampler3D billows;
  uniform vec2 wind, domeCenter;
  uniform float scale, stretch, travel, cover, radius;
  const float base = 19., thickness = 14.;

  vec2 alongWind(vec2 p) {
    return vec2(dot(p, wind), dot(p, vec2(-wind.y, wind.x)));
  }

  vec3 domePosition(vec3 world) {
    return vec3((world.x - domeCenter.x) * .60, radius + world.y * .60,
                (world.z - domeCenter.y) * .60);
  }

  vec2 sphereHits(vec3 origin, vec3 dir, float altitude) {
    float b = dot(origin, dir);
    float disc = b * b + (radius + altitude) * (radius + altitude) - dot(origin, origin);
    if (disc < 0.) return vec2(-1.);
    float reach = sqrt(disc);
    return vec2(-b - reach, -b + reach);
  }

  vec2 cloudInterval(vec3 origin, vec3 dir) {
    vec2 outer = sphereHits(origin, dir, base + thickness),
         inner = sphereHits(origin, dir, base);
    float start = max(0., outer.x), end = outer.y;
    if (inner.x > start)
      end = min(end, inner.x);
    else
      start = max(start, inner.y);
    return vec2(start, end);
  }

  vec2 domeUV(vec3 point, float distanceFromCenter) {
    return alongWind(point.xz) * (2. * radius / (distanceFromCenter + point.y));
  }

  float cloudDensity(vec3 point) {
    float r = length(point);
    float height = (r - radius - base) / thickness;
    if (height <= 0. || height >= 1.) return 0.;
    vec2 xz = domeUV(point, r) / vec2(stretch, 1.) - vec2(travel * 51. / scale, 0.);
    float bank = textureLod(field, xz * scale / 51., 0.).r;
    float edge = .63 - .32 * cover;
    float mass = smoothstep(edge - .10, edge + .16, bank);
    if (mass < .05) return 0.;
    vec3 cell = vec3(xz.x, r - radius, xz.y) * .017 * scale / .22;
    float lobes = texture(billows, cell).r;
    float detail = texture(billows, cell * 2.83 + .31).r;
    float shape = mass * .82 + .48 * lobes + .19 * detail - .50 - .60 * height;
    shape -= .75 * pow(1. - height, 8.) + .34 * smoothstep(.78, 1., height);
    return smoothstep(.01, .48, shape);
  }
`;
