// Follow the direction of each contour to draw continuous pencil strokes.

varying vec2 at;
uniform sampler2D frame, pencilFlow, sceneDepth;
uniform vec2 displayPixel;
uniform float fogDensity;
uniform mat4 eyeFromClip;

vec2 tangentAt(vec4 flow) {
  return 2. * flow.xy - 1.;
}

float followContour(vec2 direction) {
  vec2 uv = at;
  float response = 0.;
  for (int i = 0; i < 3; ++i) {
    uv += direction * displayPixel * 1.25;
    vec4 flow = textureLod(pencilFlow, uv, 0.);
    vec2 tangent = tangentAt(flow);
    float alignment = dot(direction, tangent);
    response +=
        flow.b * smoothstep(.3, .85, abs(alignment)) * mix(.27, .09, float(i) * .5);
    direction = mix(direction, tangent * sign(alignment), .68);
  }
  return response;
}

void main() {
  vec3 base = texture2D(frame, at).rgb;
  float z = texture2D(sceneDepth, at).r;
  if (z >= .999999) {
    gl_FragColor = vec4(base, 1.);
    return;
  }
  float inverseDepth = eyeFromClip[2].w * (2. * z - 1.) + eyeFromClip[3].w;
  float fogDepth = fogDensity / inverseDepth;
  float visible = exp(-fogDepth * fogDepth);

  vec4 flow = texture2D(pencilFlow, at);
  vec2 tangent = tangentAt(flow);
  float local = flow.b;
  float connected = .48 * local + followContour(tangent) + followContour(-tangent);
  float contour = smoothstep(.029, .175, connected) * smoothstep(.020, .105, flow.a);
  float tone = dot(base, vec3(.23, .64, .13));
  float pressure = contour * mix(.49, .76, 1. - smoothstep(.28, .72, tone)) * visible;
  vec3 pencil = base * .43 + vec3(.026, .019, .013);
  gl_FragColor = vec4(mix(base, min(base, pencil), pressure), 1.);
}
