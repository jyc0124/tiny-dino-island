import RAPIER from '@dimforge/rapier3d-compat';
import type { Terrain } from './terrain';
import { ZONES, type ZoneId } from './zones';

/** 지역마다 원기둥 센서. 주인공이 들어가면 그 지역을 알려 준다 (막지 않음) */
export class ZoneSensors {
  private sensors: { id: ZoneId; collider: RAPIER.Collider }[] = [];
  current: ZoneId | null = null;
  private world: RAPIER.World;

  constructor(world: RAPIER.World, terrain: Terrain) {
    this.world = world;
    for (const z of Object.values(ZONES)) {
      const y = terrain.heightAt(z.x, z.z);
      const collider = world.createCollider(
        RAPIER.ColliderDesc.cylinder(6, z.radius * 0.8).setTranslation(z.x, y, z.z).setSensor(true)
          .setActiveCollisionTypes(RAPIER.ActiveCollisionTypes.DEFAULT | RAPIER.ActiveCollisionTypes.KINEMATIC_FIXED),
      );
      this.sensors.push({ id: z.id, collider });
    }
  }

  /** 새 지역에 들어갔으면 그 지역 id, 아니면 null */
  update(player: RAPIER.Collider): ZoneId | null {
    const inside = this.sensors.find((s) => this.world.intersectionPair(s.collider, player))?.id ?? null;
    if (inside === this.current) return null;
    this.current = inside;
    return inside;
  }
}
