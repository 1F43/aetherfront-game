// Estimate the direction and strength of edges for the pencil shading pass.

varying vec2 at;
uniform sampler2D frame;
uniform vec2 displayPixel;
uniform float mipBias;

float toneAt(vec2 uv, float lod) {
  vec3 color = textureLod(frame, uv, max(0., lod + mipBias)).rgb;
  return dot(color, vec3(.23, .64, .13));
}

void main() {
  vec2 x = vec2(1.6 * displayPixel.x, 0.);
  vec2 y = vec2(0., 1.6 * displayPixel.y);
  vec2 gradient = vec2(toneAt(at + x, .85) - toneAt(at - x, .85),
                       toneAt(at + y, .85) - toneAt(at - y, .85));
  float contrast = length(gradient);
  vec2 normal = gradient / max(contrast, .001);
  vec2 across = normal * displayPixel;

  // Coherent Line Drawing (Kang et al.): measure the DoG across the edge,
  // then integrate the response along its tangent in the composite pass.
  float center = toneAt(at, .22);
  float narrow = center * .421;
  float wide = center * .201;
  const vec3 narrowWeights = vec3(.239, .047, .0035);
  const vec3 wideWeights = vec3(.170, .136, .0935);
  for (int i = 0; i < 3; ++i) {
    vec2 offset = across * (.87 * (float(i) + 1.));
    float pair = toneAt(at + offset, .22) + toneAt(at - offset, .22);
    narrow += pair * narrowWeights[i];
    wide += pair * wideWeights[i];
  }
  float darkRidge = max(0., wide - narrow);
  vec2 tangent = vec2(-normal.y, normal.x);
  gl_FragColor = vec4(tangent * .5 + .5, min(1., darkRidge * 5.), contrast);
}
