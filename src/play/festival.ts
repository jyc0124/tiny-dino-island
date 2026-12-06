import * as THREE from 'three/webgpu';
import type { Dino } from '../dinos/dino';
import type { SkyEnvironment } from '../render/sky';
import { Fireworks } from './fireworks';

interface Deps {
  scene: THREE.Scene;
  renderer: THREE.WebGPURenderer;
  sky: SkyEnvironment;
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  fog: THREE.Fog;
  dinos: Dino[];
  /** 모닥불(광장 가운데) 월드 위치 */
  fire: THREE.Vector3;
}

const DAY = { elevation: 38, sun: 4.5, sunColor: new THREE.Color('#ffeacc'), hemi: 0.35, env: 0.5, exposure: 0.6, fog: new THREE.Color('#c4d8e6') };
const NIGHT = { elevation: -4, sun: 0.35, sunColor: new THREE.Color('#9fb6ff'), hemi: 0.1, env: 0.12, exposure: 0.85, fog: new THREE.Color('#1a2340') };

/**
 * 섬 축제: 해가 지고(하늘·빛·안개를 밤으로) 모닥불이 환해지고, 불꽃이 터지고, 공룡들이 모닥불 둘레에 모여 콩콩 뛴다.
 * 끝내면 다시 아침으로 돌아온다.
 */
export class Festival {
  private d: Deps;
  readonly fireworks: Fireworks;
  private fireLight: THREE.PointLight;
  /** 0 = 낮, 1 = 밤 */
  private night = 0;
  private goal = 0;
  private skyTimer = 0;
  running = false;
  /** 이번 접속에서 이미 열었는가 */
  done = false;

  constructor(deps: Deps) {
    this.d = deps;
    this.fireworks = new Fireworks(deps.scene, deps.fire);
    this.fireLight = new THREE.PointLight('#ff9a4a', 0, 16, 1.6);
    this.fireLight.position.copy(deps.fire).add(new THREE.Vector3(0, 1, 0));
    deps.scene.add(this.fireLight);
  }

  start() {
    this.running = true;
    this.done = true;
    this.goal = 1;
    this.fireworks.active = true;
    // 공룡들은 모닥불 둘레 원 위 자리로
    const n = this.d.dinos.length;
    this.d.dinos.forEach((dino, i) => {
      dino.following = false;
      const a = (i / n) * Math.PI * 2 + 0.4, r = 3.2 + dino.species.radius;
      dino.party({ x: this.d.fire.x + Math.cos(a) * r, z: this.d.fire.z + Math.sin(a) * r }, { x: this.d.fire.x, z: this.d.fire.z });
    });
  }

  end() {
    this.running = false;
    this.goal = 0;
    this.fireworks.active = false;
    for (const dino of this.d.dinos) dino.party(null);
  }

  update(dt: number) {
    this.fireworks.update(dt);
    if (this.night === this.goal) return;
    // 해가 지는 데 6초, 뜨는 데 4초
    const step = dt / (this.goal ? 6 : 4);
    this.night = this.goal ? Math.min(1, this.night + step) : Math.max(0, this.night - step);
    const t = THREE.MathUtils.smoothstep(this.night, 0, 1);
    const { sun, hemi, fog, renderer, scene, sky } = this.d;
    sun.intensity = THREE.MathUtils.lerp(DAY.sun, NIGHT.sun, t);
    sun.color.copy(DAY.sunColor).lerp(NIGHT.sunColor, t);
    hemi.intensity = THREE.MathUtils.lerp(DAY.hemi, NIGHT.hemi, t);
    scene.environmentIntensity = THREE.MathUtils.lerp(DAY.env, NIGHT.env, t);
    renderer.toneMappingExposure = THREE.MathUtils.lerp(DAY.exposure, NIGHT.exposure, t);
    fog.color.copy(DAY.fog).lerp(NIGHT.fog, t);
    this.fireLight.intensity = t * 22;
    // 하늘(환경광 큐브맵 다시 찍기)은 비싸서 0.15초마다
    this.skyTimer -= dt;
    if (this.skyTimer <= 0 || this.night === this.goal) {
      this.skyTimer = 0.15;
      sky.setSun({ elevation: THREE.MathUtils.lerp(DAY.elevation, NIGHT.elevation, t), azimuth: 225 + t * 40 });
    }
  }
}
