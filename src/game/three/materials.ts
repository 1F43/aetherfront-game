// Shared model materials and their textures live for one battle.

import * as THREE from 'three';
import { Biome, Team } from '../types';
import { teamInk, type TeamColors } from '../teamColors';
import { paintMaterial } from './paintedMaterial';
import { architecturePaint, type ArchitecturePaint } from './architecturePaint';
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js';

export interface MaterialBank {
  limestone: THREE.MeshStandardMaterial;
  slate: THREE.MeshStandardMaterial;
  clay: THREE.MeshStandardMaterial;
  arcade: THREE.MeshStandardMaterial;
  architecture: ArchitecturePaint;
  teamBody: Record<Team, THREE.MeshStandardMaterial>;
  teamAccent: Record<Team, THREE.MeshStandardMaterial>;
  teamRoof: Record<Team, THREE.MeshStandardMaterial>;
  teamGlow: Record<Team, THREE.MeshStandardMaterial>;
  gold: THREE.MeshStandardMaterial;
  rubber: THREE.MeshStandardMaterial;
  steelDark: THREE.MeshStandardMaterial;
  steelLight: THREE.MeshStandardMaterial;
  stone: THREE.MeshStandardMaterial;
  stoneDark: THREE.MeshStandardMaterial;
  timber: THREE.MeshStandardMaterial;
  oak: THREE.MeshStandardMaterial;
  linen: THREE.MeshStandardMaterial;
  leather: THREE.MeshStandardMaterial;
  skin: THREE.MeshStandardMaterial;
  copper: THREE.MeshStandardMaterial;
  lavaGlow: THREE.MeshStandardMaterial;
  barrelRed: THREE.MeshStandardMaterial;
  textures: THREE.Texture[];
  dispose: () => void;
}

export function applyTeamColors(mats: MaterialBank, colors: TeamColors) {
  for (const team of ['blue', 'red'] as const) {
    mats.teamBody[team].color.set(colors[team]);
    mats.teamAccent[team].color.copy(mats.teamBody[team].color).multiplyScalar(0.56);
    mats.teamRoof[team].color.copy(mats.teamBody[team].color).multiplyScalar(0.67);
    mats.teamGlow[team].color.set(teamInk(colors[team]));
    mats.teamGlow[team].emissive.copy(mats.teamBody[team].color);
  }
}

function oakGrain() {
  const size = 128;
  const pixels = new Uint8Array(size * size * 4);
  const noise = new ImprovedNoise();

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size,
        v = y / size;
      const bend = noise.noise(u * 4, v * 2, 1.5);
      const rings = Math.sin((u * 18 + bend * 0.7) * Math.PI * 2);
      const fibre = noise.noise(u * 53 + bend, v * 4, 0.25);
      const shade = Math.round(243 + 6 * fibre - 23 * Math.max(0, rings) ** 4);
      const i = (y * size + x) * 4;
      pixels[i] = shade + 5;
      pixels[i + 1] = shade;
      pixels[i + 2] = shade - 14;
      pixels[i + 3] = 255;
    }
  }

  const grain = new THREE.DataTexture(pixels, size, size);
  grain.generateMipmaps = true;
  grain.minFilter = THREE.LinearMipmapLinearFilter;
  grain.magFilter = THREE.LinearFilter;
  grain.needsUpdate = true;

  return grain;
}

export function createMaterialBank(
  biome: Biome,
  anisotropy: number,
  textured = true,
  manager?: THREE.LoadingManager,
): MaterialBank {
  const textures: THREE.Texture[] = [];
  const architecture = architecturePaint(manager, anisotropy);
  const limestone = architecture.apply(
    new THREE.MeshStandardMaterial({ color: '#b4ae9f' }),
    'stone',
  );
  const slate = architecture.apply(new THREE.MeshStandardMaterial({ color: '#697986' }), 'slate');
  const clay = architecture.apply(new THREE.MeshStandardMaterial({ color: '#ad765a' }), 'slate');
  const arcade = architecture.apply(
    new THREE.MeshStandardMaterial({ vertexColors: true }),
    'village',
  );
  const grain = textured ? oakGrain() : null;

  if (grain) {
    grain.colorSpace = THREE.SRGBColorSpace;
    grain.anisotropy = anisotropy;
    textures.push(grain);
  }

  const teamBody: Record<Team, THREE.MeshStandardMaterial> = {
    blue: new THREE.MeshStandardMaterial({
      color: 0x416eac,
      roughness: 0.86,
    }),
    red: new THREE.MeshStandardMaterial({
      color: 0xab373b,
      roughness: 0.86,
    }),
    neutral: new THREE.MeshStandardMaterial({
      color: 0x827866,
      roughness: 0.86,
    }),
  };

  const teamAccent: Record<Team, THREE.MeshStandardMaterial> = {
    blue: new THREE.MeshStandardMaterial({
      color: 0x293d61,
      roughness: 0.82,
    }),
    red: new THREE.MeshStandardMaterial({
      color: 0x632732,
      roughness: 0.82,
    }),
    neutral: new THREE.MeshStandardMaterial({
      color: 0x514b3e,
      roughness: 0.82,
    }),
  };

  const teamGlow: Record<Team, THREE.MeshStandardMaterial> = {
    blue: new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.6,
      roughness: 0.15,
      metalness: 0.1,
    }),
    red: new THREE.MeshStandardMaterial({
      color: 0xfb7185,
      emissive: 0xf43f5e,
      emissiveIntensity: 1.6,
      roughness: 0.15,
      metalness: 0.1,
    }),
    neutral: new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.3,
      roughness: 0.2,
      metalness: 0.2,
    }),
  };

  const teamRoof: Record<Team, THREE.MeshStandardMaterial> = {
    blue: new THREE.MeshStandardMaterial({ color: 0x365587, roughness: 0.79 }),
    red: new THREE.MeshStandardMaterial({ color: 0x723a3b, roughness: 0.79 }),
    neutral: new THREE.MeshStandardMaterial({ color: 0x685c4b, roughness: 0.82 }),
  };
  for (const material of [...Object.values(teamBody), ...Object.values(teamAccent)])
    paintMaterial(material, 'cloth');
  for (const material of Object.values(teamRoof)) paintMaterial(material, 'roof');

  const gold = new THREE.MeshStandardMaterial({
    color: 0xc9a771,
    roughness: 0.54,
    metalness: 0.47,
  });

  const rubber = new THREE.MeshStandardMaterial({ color: 0x242525, roughness: 0.98 });
  const steelDark = new THREE.MeshStandardMaterial({
    color: 0x495459,
    roughness: 0.64,
    metalness: 0.43,
  });

  const steelLight = new THREE.MeshStandardMaterial({
    color: 0xb9c8c9,
    roughness: 0.48,
    metalness: 0.53,
  });

  const stone = new THREE.MeshStandardMaterial({
    color: biome === 'arctic' ? 0xb9c6c9 : biome === 'volcanic' ? 0xa09592 : 0xa9a89a,
    roughness: 0.88,
    metalness: 0.08,
  });

  const stoneDark = new THREE.MeshStandardMaterial({
    color: biome === 'volcanic' ? 0x625351 : 0x6f7772,
    roughness: 0.9,
    metalness: 0.08,
  });

  const timber = new THREE.MeshStandardMaterial({ color: 0x79604b, map: grain, roughness: 0.92 });
  const oak = new THREE.MeshStandardMaterial({ color: 0xb99a71, map: grain, roughness: 0.89 });
  const linen = new THREE.MeshStandardMaterial({ color: 0xe6d7b0, roughness: 0.95 });
  const leather = new THREE.MeshStandardMaterial({ color: 0x392822, roughness: 0.94 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xb98564, roughness: 0.8 });

  const copper = new THREE.MeshStandardMaterial({
    color: 0xc26d38,
    roughness: 0.34,
    metalness: 0.78,
  });

  const lavaGlow = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0xea580c,
    emissiveIntensity: 1.4,
    roughness: 0.3,
    metalness: 0.1,
  });

  const barrelRed = new THREE.MeshStandardMaterial({
    color: 0x923c30,
    roughness: 0.8,
  });
  for (const material of [gold, steelDark, steelLight, copper]) paintMaterial(material, 'steel');
  for (const material of [stone, stoneDark]) paintMaterial(material, 'stone');
  for (const material of [timber, oak, barrelRed]) paintMaterial(material, 'wood');
  for (const material of [linen, leather]) paintMaterial(material, 'cloth');
  paintMaterial(skin, 'plaster');
  paintMaterial(rubber, 'steel');

  return {
    architecture,
    limestone,
    slate,
    clay,
    arcade,
    teamBody,
    teamAccent,
    teamRoof,
    teamGlow,
    gold,
    rubber,
    steelDark,
    steelLight,
    stone,
    stoneDark,
    timber,
    oak,
    linen,
    leather,
    skin,
    copper,
    lavaGlow,
    barrelRed,
    textures,
    dispose: () => {
      architecture.dispose();
      limestone.dispose();
      slate.dispose();
      clay.dispose();
      arcade.dispose();
      Object.values(teamBody).forEach((m) => m.dispose());
      Object.values(teamAccent).forEach((m) => m.dispose());
      Object.values(teamRoof).forEach((m) => m.dispose());
      Object.values(teamGlow).forEach((m) => m.dispose());

      [
        gold,
        rubber,
        steelDark,
        steelLight,
        stone,
        stoneDark,
        timber,
        oak,
        linen,
        leather,
        skin,
        copper,
        lavaGlow,
        barrelRed,
      ].forEach((m) => m.dispose());

      textures.forEach((t) => t.dispose());
    },
  };
}
