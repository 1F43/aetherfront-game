// Composite the rendered scene with depth shading and optional pencil strokes.

import * as THREE from 'three';
import pencilFragment from './coloredPencil.glsl?raw';
import pencilFlowFragment from './pencilFlow.glsl?raw';

export class BorderFade {
  private target = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    depthBuffer: true,
  });
  private size = new THREE.Vector2();
  private renderScale = 1;
  private sampleTime = 0;
  private sampleFrames = 0;
  private stableTime = 0;
  private closeView = false;
  private readonly closeSamples: number;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private borderMaterial: THREE.ShaderMaterial;
  private upscaleMaterial: THREE.ShaderMaterial;
  private upscaleSource = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  private pencilMaterial: THREE.ShaderMaterial;
  private pencilFlowMaterial: THREE.ShaderMaterial;
  private pencilFlow = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  private pencilSource = new THREE.WebGLRenderTarget(1, 1, {
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
  });

  constructor(renderer: THREE.WebGLRenderer) {
    const floatColor = renderer.extensions.has('EXT_color_buffer_float');
    if (!floatColor) this.target.texture.type = THREE.UnsignedByteType;
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const colorSamples = new Set<number>(
      gl.getInternalformatParameter(
        gl.RENDERBUFFER,
        floatColor ? gl.RGBA16F : gl.RGBA8,
        gl.SAMPLES,
      ),
    );

    const depthSamples: Int32Array = gl.getInternalformatParameter(
      gl.RENDERBUFFER,
      gl.DEPTH_COMPONENT24,
      gl.SAMPLES,
    );
    this.closeSamples =
      depthSamples.find((samples) => samples >= 2 && samples <= 4 && colorSamples.has(samples)) ??
      0;
    this.target.depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);

    const material = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        frame: { value: this.target.texture },
        depthMap: { value: this.target.depthTexture },
        pixel: { value: new THREE.Vector2() },
        inverseProjection: { value: new THREE.Matrix4() },
        focusDistance: { value: 0 },
        zoomBlur: { value: 0 },
        toneMappingExposure: { value: renderer.toneMappingExposure },
      },
      vertexShader: 'varying vec2 at;void main(){at=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: `
        #include <tonemapping_pars_fragment>
        varying vec2 at;
        uniform sampler2D frame, depthMap;
        uniform vec2 pixel;
        uniform mat4 inverseProjection;
        uniform float focusDistance, zoomBlur;

        float edgeLuma(vec3 c) {
          return sqrt(max(dot(c, vec3(.2126, .7152, .0722)), 0.));
        }

        vec3 smoothEdge(vec2 uv) {
          vec3 center = texture2D(frame, uv).rgb;
          vec2 h = pixel * .65;
          float nw = edgeLuma(texture2D(frame, uv + vec2(-h.x, h.y)).rgb);
          float ne = edgeLuma(texture2D(frame, uv + h).rgb);
          float sw = edgeLuma(texture2D(frame, uv - h).rgb);
          float se = edgeLuma(texture2D(frame, uv + vec2(h.x, -h.y)).rgb);
          float lo = min(min(nw, ne), min(sw, se)), hi = max(max(nw, ne), max(sw, se));
          if (hi - lo < max(.024, .065 * hi)) return center;
          vec2 tangent = vec2(nw + ne - sw - se, nw + sw - ne - se);
          vec2 stepUV = .85 * pixel * tangent / (.035 + max(abs(tangent.x), abs(tangent.y)));
          return center * .22 +
                 .39 * (texture2D(frame, uv + stepUV).rgb + texture2D(frame, uv - stepUV).rgb);
        }

        vec3 viewPoint(vec2 uv, float depth) {
          vec4 eye = inverseProjection * vec4(uv * 2. - 1., depth * 2. - 1., 1.);
          return eye.xyz / eye.w;
        }

        vec3 blurTap(vec2 uv, float centerZ, vec3 center) {
          float depth = texture2D(depthMap, uv).r;
          if (depth >= .999999) return center;
          vec3 samplePoint = viewPoint(uv, depth);
          float sameDepth =
              1. - smoothstep(1., max(2., -.1 * centerZ), abs(samplePoint.z - centerZ));
          return mix(center, texture2D(frame, uv).rgb, sameDepth);
        }

        float contactShade(vec3 p, vec3 n) {
          const float reach = .85;
          vec2 stepUV =
              reach / (-2. * p.z * vec2(inverseProjection[0][0], inverseProjection[1][1]));
          float shade = 0.;
          vec2 dir = vec2(.94, .342);
          for (int i = 0; i < 8; i++) {
            vec2 uv = clamp(at + dir * stepUV * (i % 2 == 0 ? .44 : 1.), vec2(0.), vec2(1.));
            vec3 delta = viewPoint(uv, texture2D(depthMap, uv).r) - p;
            float range = length(delta);
            float above = dot(n, delta) - .025;
            shade +=
                clamp(above / max(range, .001), 0., 1.) * (1. - smoothstep(.22, 1.35, range));
            dir = mat2(.7071, .7071, -.7071, .7071) * dir;
          }
          return shade * .125;
        }

        void main() {
          float z = texture2D(depthMap, at).r;
          vec3 viewPosition = viewPoint(at, z);
          vec3 face = cross(dFdx(viewPosition), dFdy(viewPosition));
          vec3 normal = face * inversesqrt(max(dot(face, face), 1e-12));
          float distanceHaze = smoothstep(42., 105., -viewPosition.z);
          float distanceBlur =
              zoomBlur * smoothstep(5., 25., length(viewPosition) - focusDistance);
          float blurStrength = max(distanceHaze * .74, distanceBlur);
          vec3 c = z > .999999 ? texture2D(frame, at).rgb : smoothEdge(at);
          if (z < .999999 && -viewPosition.z < 68.) {
            float weight = 1. - smoothstep(48., 68., -viewPosition.z);
            c *= 1. - vec3(.86, .79, .70) * weight * contactShade(viewPosition, normal);
          }
          if (z <= .999999 && blurStrength > .001) {
            vec2 blur = pixel * blurStrength * 6.;
            vec3 soft = c * 2.;
            vec2 dir = vec2(.92, .392);
            for (int i = 0; i < 8; i++) {
              soft += blurTap(at + blur * dir * sqrt((float(i) + .5) / 8.), viewPosition.z, c);
              dir = mat2(-.7374, .6755, -.6755, -.7374) * dir;
            }
            c = mix(c, soft * .1, blurStrength);
          }
          gl_FragColor = sRGBTransferOETF(vec4(ACESFilmicToneMapping(c), 1.));
        }
      `,
    });

    this.borderMaterial = material;
    this.upscaleMaterial = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      vertexShader: material.vertexShader,
      uniforms: { frame: { value: this.upscaleSource.texture } },
      fragmentShader:
        'varying vec2 at; uniform sampler2D frame; void main(){gl_FragColor=texture2D(frame,at);}',
    });

    const frame = { value: this.pencilSource.texture };
    const displayPixel = { value: new THREE.Vector2() };
    this.pencilFlowMaterial = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      vertexShader: material.vertexShader,
      fragmentShader: pencilFlowFragment,
      uniforms: { frame, displayPixel, mipBias: { value: 0 } },
    });

    this.pencilMaterial = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      vertexShader: material.vertexShader,
      fragmentShader: pencilFragment,
      uniforms: {
        frame,
        displayPixel,
        pencilFlow: { value: this.pencilFlow.texture },
        sceneDepth: { value: this.target.depthTexture },
        fogDensity: { value: 0 },
        eyeFromClip: material.uniforms.inverseProjection,
      },
    });

    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
    this.scene.add(this.quad);
  }

  render(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    focusDistance: number,
    zoomBlur: number,
    dt: number,
    pencil: boolean,
  ) {
    this.closeView = focusDistance < (this.closeView ? 13 : 10);
    if (this.closeView) {
      this.sampleTime = this.sampleFrames = this.stableTime = 0;
    } else if (dt > 0 && dt <= 0.12) {
      this.sampleTime += dt;
      this.sampleFrames++;
      if (this.sampleTime >= 2) {
        const average = this.sampleTime / this.sampleFrames;
        this.stableTime = average < 0.0176 ? this.stableTime + this.sampleTime : 0;
        if (average > 0.0195)
          this.renderScale = Math.max(0.67, this.renderScale * Math.sqrt(0.0175 / average));

        if (this.stableTime >= 10) {
          this.renderScale = Math.min(1, this.renderScale + 0.055);
          this.stableTime = 0;
        }
        this.sampleTime = this.sampleFrames = 0;
      }
    }

    renderer.getDrawingBufferSize(this.size);
    const scale = this.closeView ? 1 : this.renderScale;
    const width = Math.max(1, Math.round(this.size.x * scale));
    const height = Math.max(1, Math.round(this.size.y * scale));
    const samples = this.closeView && width * height <= 2_400_000 ? this.closeSamples : 0;

    if (this.target.samples !== samples) {
      this.target.samples = samples;
      if (width === this.target.width && height === this.target.height) this.target.dispose();
    }
    this.target.setSize(width, height);
    const uniforms = this.borderMaterial.uniforms;
    uniforms.pixel.value.set(1 / this.target.width, 1 / this.target.height);
    uniforms.focusDistance.value = focusDistance;
    uniforms.zoomBlur.value = zoomBlur;
    uniforms.toneMappingExposure.value = renderer.toneMappingExposure;
    renderer.setRenderTarget(this.target);
    renderer.render(scene, camera);
    uniforms.inverseProjection.value.copy(camera.projectionMatrixInverse);

    // Contact shading needs one fragment per scene depth pixel before upscaling.
    const upscale = this.target.width !== this.size.x || this.target.height !== this.size.y;
    const output = pencil ? this.pencilSource : upscale ? this.upscaleSource : null;
    output?.setSize(this.target.width, this.target.height);
    this.quad.material = this.borderMaterial;
    renderer.setRenderTarget(output);
    renderer.render(this.scene, this.camera);

    if (pencil) {
      this.pencilMaterial.uniforms.fogDensity.value =
        scene.fog instanceof THREE.FogExp2 ? scene.fog.density : 0;
      renderer.getSize(this.size);
      this.pencilFlowMaterial.uniforms.displayPixel.value.set(1 / this.size.x, 1 / this.size.y);
      this.pencilFlowMaterial.uniforms.mipBias.value = Math.log2(
        this.pencilSource.width / this.size.x,
      );
      this.pencilFlow.setSize(this.target.width, this.target.height);
      this.quad.material = this.pencilFlowMaterial;
      renderer.setRenderTarget(this.pencilFlow);
      renderer.render(this.scene, this.camera);
      this.quad.material = this.pencilMaterial;
      renderer.setRenderTarget(null);
      renderer.render(this.scene, this.camera);
    } else if (upscale) {
      this.quad.material = this.upscaleMaterial;
      renderer.setRenderTarget(null);
      renderer.render(this.scene, this.camera);
    }
  }

  dispose() {
    this.target.dispose();
    this.pencilSource.dispose();
    this.pencilFlow.dispose();
    this.quad.geometry.dispose();
    this.upscaleSource.dispose();
    this.upscaleMaterial.dispose();
    this.borderMaterial.dispose();
    this.pencilFlowMaterial.dispose();
    this.pencilMaterial.dispose();
  }
}
