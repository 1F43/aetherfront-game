// Wave and lava textures for the river and waterfall shaders.

import * as THREE from 'three';
import plateUrl from '../../assets/terrain/lava-surface.png';
import foldUrl from '../../assets/terrain/lava-folds.jpg';
import rippleUrl from '../../assets/terrain/river-waves.png';
import fineUrl from '../../assets/terrain/fine-ripples.png';

export function loadFlowTextures(lava: boolean, manager: THREE.LoadingManager, anisotropy: number) {
  const loader = new THREE.TextureLoader(manager);
  const loaded: THREE.Texture[] = [];

  const load = (url: string) => {
    const map = loader.load(url);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.anisotropy = anisotropy;
    loaded.push(map);

    return { value: map };
  };

  const uniforms: Record<string, THREE.IUniform<THREE.Texture>> = lava
    ? { plateMap: load(plateUrl), foldMap: load(foldUrl) }
    : { waveMap: load(rippleUrl), fineWaveMap: load(fineUrl) };
  return {
    uniforms,
    dispose() {
      loaded.forEach((map) => map.dispose());
    },
  };
}

export type FlowTextures = ReturnType<typeof loadFlowTextures>;
