uniform vec4 rainBand;

float rainCoverage(vec2 point) {
  return 1. - smoothstep(rainBand.z, rainBand.w, length(point - rainBand.xy));
}
