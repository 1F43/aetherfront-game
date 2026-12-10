// Snow material variants for buildings and bridge decks.

import * as THREE from 'three';

const structures = new WeakMap<THREE.Material, THREE.Material>();
const bridges = new WeakMap<THREE.Material, THREE.Material>();

export function snowMaterial(source: THREE.Material, deck = false) {
  if (!(source instanceof THREE.MeshStandardMaterial) || source.emissive.getHex() !== 0)
    return source;
  const cache = deck ? bridges : structures;
  const cached = cache.get(source);
  if (cached) return cached;
  const material = source.clone();
  material.color = source.color;
  material.customProgramCacheKey = () =>
    source.customProgramCacheKey() + (deck ? '/snow-deck' : '/snow');

  material.onBeforeCompile = (shader, renderer) => {
    source.onBeforeCompile(shader, renderer);
    if (deck) {
      shader.vertexShader =
        'attribute float deckSide; varying float snowSide;\n' +
        shader.vertexShader.replace(
          '#include <project_vertex>',
          '#include <project_vertex>\nsnowSide=deckSide;',
        );

      shader.fragmentShader = 'varying float snowSide;\n' + shader.fragmentShader;
    }

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `
          #include <common>

          float snowHash(vec2 p) {
            vec3 q = fract(p.xyx * vec3(.1031, .11369, .13787));
            q += dot(q, q.yzx + 19.19);
            return fract((q.x + q.y) * q.z);
          }

          float snowGrain(vec2 p) {
            vec2 cell = floor(p), f = fract(p);
            f = f * f * (3. - 2. * f);
            return mix(mix(snowHash(cell), snowHash(cell + vec2(1, 0)), f.x),
                       mix(snowHash(cell + vec2(0, 1)), snowHash(cell + 1.), f.x), f.y);
          }
        `,
      )
      .replace(
        '#include <lights_physical_fragment>',
        `
          vec3 snowNormal = transformNormalByInverseViewMatrix(nonPerturbedNormal, viewMatrix);
          vec2 snowAt = (cameraPosition - vViewPosition * mat3(viewMatrix)).xz;
          float powder = .74 * snowGrain(snowAt * 1.6) + .26 * snowGrain(snowAt * 7.8);
          float slope = snowNormal.y + .11 * snowNormal.x + .05 * snowNormal.z;
          float cover = smoothstep(.35, .67, slope + (powder - .5) * .75);
          cover *= .78 + .18 * powder;
          ${deck ? 'cover*=.23+.77*smoothstep(.24,.68,abs(snowSide)+(powder-.5)*.38);' : ''}
          diffuseColor.rgb =
              mix(diffuseColor.rgb, mix(vec3(.68, .77, .84), vec3(.92, .95, .97), powder), cover);
          roughnessFactor = mix(roughnessFactor, .94, cover);
          metalnessFactor *= 1. - cover;
          #include <lights_physical_fragment>
        `,
      );
  };

  cache.set(source, material);

  function dispose() {
    source.removeEventListener('dispose', dispose);
    cache.delete(source);
    material.dispose();
  }

  source.addEventListener('dispose', dispose);
  return material;
}

export function dustStructure(root: THREE.Object3D) {
  root.traverse((part) => {
    if (!(part instanceof THREE.Mesh) || part.userData.ownsMaterial) return;
    part.material = Array.isArray(part.material)
      ? part.material.map((m) => snowMaterial(m))
      : snowMaterial(part.material);
  });
}
