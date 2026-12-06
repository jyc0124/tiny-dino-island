import * as THREE from 'three/webgpu';
import { pass, mrt, normalView, screenUV, builtinAOContext, vibrance, renderOutput, vec4, float } from 'three/tsl';
import { ao } from 'three/examples/jsm/tsl/display/GTAONode.js';
import { bloom } from 'three/examples/jsm/tsl/display/BloomNode.js';

export type PostLevel = 'off' | 'medium' | 'high';

/**
 * 후처리 (TSL, WebGPU·WebGL2 공통)
 * - GTAO: 물체가 맞닿은 곳·나무 밑에 간접광 그늘 (직사광은 그대로 두고 환경광만 가림)
 * - Bloom: 모닥불·하늘처럼 아주 밝은 곳만 은은하게 번짐
 * - 색보정: 채도 낮은 색만 살짝 살림(vibrance)
 * 'off' 면 후처리 없이 바로 그린다(낮음 품질·저사양).
 * AO 사전 패스는 풀(레이어 1)을 빼고 그린다: 풀잎 수만 개를 두 번 그리는 비용이 가장 컸다.
 */
export class PostFX {
  private pipeline: THREE.RenderPipeline | null = null;
  level: PostLevel = 'off';
  private renderer: THREE.WebGPURenderer;
  private scene: THREE.Scene;
  private camera: THREE.Camera;
  /** AO 사전 패스용 카메라: 주 카메라를 매 프레임 복사하되 레이어 0(풀 제외)만 본다 */
  private aoCamera = new THREE.PerspectiveCamera();

  constructor(renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.Camera) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
  }

  setLevel(level: PostLevel) {
    if (level === this.level) return;
    this.pipeline?.dispose();
    this.pipeline = null;
    this.level = level;
    if (level === 'off') return;
    const high = level === 'high';

    // 1) 법선·깊이만 그리는 사전 패스 → AO 계산
    const prePass = pass(this.scene, this.aoCamera);
    prePass.setMRT(mrt({ output: normalView }));
    const aoPass = ao(prePass.getTextureNode('depth'), prePass.getTextureNode(), this.camera);
    aoPass.resolutionScale = high ? 1 : 0.5;
    aoPass.samples.value = high ? 16 : 8;
    aoPass.radius.value = 0.5;
    aoPass.distanceExponent.value = 1.2;

    // 2) 본 패스: AO 를 간접광(환경광)에만 적용
    const scenePass = pass(this.scene, this.camera);
    scenePass.contextNode = builtinAOContext(aoPass.getTextureNode().sample(screenUV).r);
    const color = scenePass.getTextureNode('output');

    // 3) 빛 번짐: HDR 값이 아주 큰 곳(모닥불·태양)만. 하늘(1~3)은 걸리지 않게 기준 3.5
    const glow = bloom(color, high ? 0.35 : 0.25, 0.4, 3.5);
    // 4) 톤매핑·색 공간 변환을 먼저 하고, 화면 색에서 색보정
    const display = renderOutput(color.add(glow));
    const graded = vibrance(display, float(0.12));

    this.pipeline = new THREE.RenderPipeline(this.renderer);
    this.pipeline.outputColorTransform = false; // renderOutput 으로 직접 했으므로
    this.pipeline.outputNode = vec4(graded.rgb, float(1));
  }

  render() {
    if (this.pipeline) {
      this.aoCamera.copy(this.camera as THREE.PerspectiveCamera);
      this.aoCamera.layers.set(0);
      this.pipeline.render();
    }
    else this.renderer.render(this.scene, this.camera);
  }
}
