import * as THREE from 'three/webgpu';
import { SkyMesh } from 'three/examples/jsm/objects/SkyMesh.js';

export interface SunSetting {
  /** 태양 고도(도) */
  elevation: number;
  /** 태양 방위(도, 0=북 -z, 90=동 +x) */
  azimuth: number;
}

function configure(sky: SkyMesh) {
  sky.turbidity.value = 2.2;
  sky.rayleigh.value = 1.1;
  sky.mieCoefficient.value = 0.004;
  sky.mieDirectionalG.value = 0.82;
  sky.cloudCoverage.value = 0.35;
  sky.cloudDensity.value = 0.45;
}

/**
 * 물리 하늘(대기 산란) + 그 하늘로 만든 환경광.
 * 하늘을 큐브맵으로 한 번 찍어 scene.environment 에 넣으면, 모든 PBR 재질이 하늘빛을 받고 반사한다.
 */
export class SkyEnvironment {
  readonly sky = new SkyMesh();
  readonly sunDir = new THREE.Vector3();
  private envSky = new SkyMesh();
  private envScene = new THREE.Scene();
  private cubeRT = new THREE.CubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  private cubeCam = new THREE.CubeCamera(0.1, 1000, this.cubeRT);
  private renderer: THREE.WebGPURenderer;

  constructor(renderer: THREE.WebGPURenderer, scene: THREE.Scene, sun: SunSetting) {
    this.renderer = renderer;
    configure(this.sky);
    configure(this.envSky);
    this.envSky.scale.setScalar(500);
    this.envScene.add(this.envSky);
    scene.add(this.sky);
    scene.environment = this.cubeRT.texture;
    this.setSun(sun);
  }

  setSun({ elevation, azimuth }: SunSetting) {
    const phi = THREE.MathUtils.degToRad(90 - elevation);
    const theta = THREE.MathUtils.degToRad(azimuth);
    // 방위 0 = 북(-z), 90 = 동(+x)
    this.sunDir.set(Math.sin(phi) * Math.sin(theta), Math.cos(phi), -Math.sin(phi) * Math.cos(theta));
    this.sky.sunPosition.value.copy(this.sunDir);
    this.envSky.sunPosition.value.copy(this.sunDir);
    this.envSky.showSunDisc.value = 0; // 환경광에는 태양 원반을 빼서 반사가 번쩍이지 않게
    this.cubeCam.update(this.renderer, this.envScene);
  }

  /** 하늘 상자가 항상 카메라를 감싸고, 시야 거리(far) 안에 들어오게 */
  follow(camera: THREE.PerspectiveCamera) {
    this.sky.position.copy(camera.position);
    this.sky.scale.setScalar(camera.far * 1.05);
  }
}
