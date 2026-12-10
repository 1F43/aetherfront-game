// Adjust the battlefield lights and shadows as daylight and weather change.

import * as THREE from 'three';

import { DAY_SECONDS } from '../constants';
import type { BattleWeather } from '../weather';

const START_HOUR = 6;

// Screen-pixel noise changes the PCF kernel on a stationary surface as the view pans.
THREE.ShaderChunk.shadowmap_pars_fragment = THREE.ShaderChunk.shadowmap_pars_fragment.replace(
  'float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;',
  'float phi = 0.37;',
);

export const NOON_SECONDS = ((12 - START_HOUR) * DAY_SECONDS) / 24;
export const SHADOW_ONLY_LAYER = 3;

function palette(
  sun: number,
  direct: number,
  sky: number,
  fill: number,
  ground: number,
  horizon: number,
  zenith: number,
  fogDensity: number,
) {
  return {
    sun: new THREE.Color(sun),
    direct,
    sky: new THREE.Color(sky),
    fill,
    ground: new THREE.Color(ground),
    horizon: new THREE.Color(horizon),
    zenith: new THREE.Color(zenith),
    fogDensity,
  };
}

const moonlight = palette(0x91bdff, 0.96, 0x778cdb, 0.7, 0x504969, 0x29385f, 0x0d1839, 0.014);
const firstLight = palette(0xeaa9c7, 0.65, 0x9c94dd, 0.78, 0x8b6783, 0xb893b3, 0x68749d, 0.016);
const sunrise = palette(0xffae69, 2.55, 0xc5b6d3, 1.05, 0xb77a6a, 0xeab5a2, 0x91a7cb, 0.012);
const daylight = palette(0xfff5df, 2.76, 0xc8e4ff, 1.08, 0xa69a7d, 0x95b9cb, 0x5d9ed8, 0.008);
const lateSun = palette(0xffc374, 2.65, 0xc1b8de, 0.93, 0xb18c71, 0xf6c295, 0x829bc2, 0.012);
const sunset = palette(0xff844d, 2.3, 0xb29cd9, 1.0, 0x96677a, 0xc18da2, 0x745b97, 0.013);
const blueHour = palette(0xb29ce3, 0.69, 0x727dcb, 0.74, 0x6d527e, 0x685d98, 0x343c71, 0.016);

const phases = [
  { hour: 0, light: moonlight },
  { hour: 3, light: moonlight },
  { hour: 5, light: firstLight },
  { hour: 6, light: sunrise },
  { hour: 10, light: daylight },
  { hour: 14, light: daylight },
  { hour: 16.5, light: lateSun },
  { hour: 18, light: sunset },
  { hour: 19.5, light: blueHour },
  { hour: 21.5, light: moonlight },
  { hour: 24, light: moonlight },
];

export class BattleLighting {
  readonly key = new THREE.DirectionalLight();
  readonly fill = new THREE.HemisphereLight();
  readonly fog = new THREE.FogExp2(0, 0.0105);
  readonly zenith = new THREE.Color();
  readonly direction = new THREE.Vector3();
  readonly sunDirection = new THREE.Vector3();
  readonly moonDirection = new THREE.Vector3();
  orbitAngle = 0;
  private readonly shadowCenter: THREE.Vector3;
  private readonly shadowSpan: number;
  private shadowSoftness = 0.12;
  private readonly regionalHaze: THREE.Color;
  private readonly regionalZenith: THREE.Color;
  private readonly cloudShade = new THREE.Color(0x758494);
  dayAmount = 1;
  elapsed = 0;

  constructor(
    private scene: THREE.Scene,
    private weather: BattleWeather,
    software: boolean,
    width: number,
    height: number,
  ) {
    this.regionalHaze = new THREE.Color(weather.climate.horizon);
    this.regionalZenith = new THREE.Color(weather.climate.zenith);
    this.scene.fog = this.fog;
    scene.add(this.key, this.key.target, this.fill);
    this.key.castShadow = true;
    const shadow = this.key.shadow;
    this.shadowCenter = new THREE.Vector3(width / 2, 0, height / 2);
    this.shadowSpan = Math.ceil(Math.hypot(width, height) / 16) * 8 + 20;

    const camera = shadow.camera;
    camera.layers.enable(SHADOW_ONLY_LAYER);
    camera.left = camera.bottom = -this.shadowSpan;
    camera.right = camera.top = this.shadowSpan;
    camera.near = 1;
    camera.far = this.shadowSpan * 2 + 80;
    camera.updateProjectionMatrix();
    shadow.mapSize.setScalar(software ? 1024 : 2048);
    shadow.bias = -0.00012;
    shadow.normalBias = 0.035;
  }

  update(seconds: number, applyWeather = true, flash = this.weather.flash) {
    this.elapsed = seconds;
    const hour = THREE.MathUtils.euclideanModulo(
      START_HOUR + (24 * (seconds % DAY_SECONDS)) / DAY_SECONDS,
      24,
    );
    const next = phases.findIndex((phase) => phase.hour > hour);
    const before = phases[next - 1],
      after = phases[next];
    const blend = THREE.MathUtils.smoothstep(hour, before.hour, after.hour);
    const a = before.light,
      b = after.light;
    const angle = ((hour - 6) * Math.PI) / 12;
    const height = Math.sin(angle);
    const daylight = THREE.MathUtils.smoothstep(height, -0.21, 0.14);
    const highSun = THREE.MathUtils.smoothstep(height, 0.04, 0.76);
    const directLight = THREE.MathUtils.smoothstep(Math.abs(height), 0.018, 0.2);
    this.dayAmount = daylight;
    this.key.shadow.intensity = directLight;
    this.orbitAngle = angle;

    const east = Math.cos(angle),
      north = Math.cos(0.66) * height;
    this.sunDirection
      .set(-0.88 * east + 0.475 * north, Math.sin(0.66) * height, -0.475 * east - 0.88 * north)
      .normalize();
    this.moonDirection.copy(this.sunDirection).negate();

    const bearing = height < 0 ? angle + Math.PI : angle;
    const e = Math.cos(bearing);
    const n = Math.cos(0.66) * Math.sin(bearing);
    this.direction
      .set(
        -0.88 * e + 0.475 * n,
        Math.max(0.2, Math.abs(this.sunDirection.y)),
        -0.475 * e - 0.88 * n,
      )
      .normalize();

    this.key.color.lerpColors(a.sun, b.sun, blend);
    this.key.intensity =
      THREE.MathUtils.lerp(a.direct, b.direct, blend) *
      (1 + daylight * (0.48 + 0.27 * (1 - highSun))) *
      directLight;
    this.shadowSoftness = 0.07 + (1 - highSun) * 0.06;
    this.fill.color.lerpColors(a.sky, b.sky, blend);
    this.fill.groundColor.lerpColors(a.ground, b.ground, blend);
    this.fill.intensity =
      THREE.MathUtils.lerp(a.fill, b.fill, blend) * (1 - 0.47 * daylight) +
      0.48 * (1 - directLight);
    this.scene.environmentIntensity = 0.04 + 0.035 * daylight + 0.09 * highSun;
    this.fog.color.lerpColors(a.horizon, b.horizon, blend);
    this.fog.density = THREE.MathUtils.lerp(a.fogDensity, b.fogDensity, blend);
    this.zenith.lerpColors(a.zenith, b.zenith, blend);

    if (applyWeather) {
      const { mist, overcast, snow } = this.weather.current;
      this.fog.color.lerp(this.regionalHaze, daylight * (0.23 + 0.33 * highSun + 0.27 * mist));
      this.zenith.lerp(this.regionalZenith, daylight * (0.27 + 0.34 * highSun));
      this.zenith
        .lerp(this.cloudShade, daylight * overcast * 0.73)
        .multiplyScalar(1 - 0.32 * overcast);
      this.fog.color.lerp(this.zenith, 0.16 + overcast * (0.53 - 0.3 * snow));
      this.fog.color.multiplyScalar(0.82 + 0.15 * snow);
      this.fog.density *= 0.67 + 1.12 * mist;
      this.key.intensity *= 1 - 0.65 * overcast;
      this.fill.intensity += 0.32 * overcast + 0.85 * flash;
      this.key.color.lerp(this.fill.color, overcast * 0.67);
      this.shadowSoftness += 0.16 * overcast;
      this.fog.color.addScalar(0.09 * flash);
    }
  }

  frameShadows() {
    const shadow = this.key.shadow;
    this.key.target.position.copy(this.shadowCenter);
    this.key.position.copy(this.shadowCenter).addScaledVector(this.direction, this.shadowSpan + 40);
    const texelSize = (2 * this.shadowSpan) / shadow.mapSize.x;
    shadow.radius = THREE.MathUtils.clamp(this.shadowSoftness / texelSize, 1.65, 3.5);
  }
}
