import * as THREE from 'three';
import { metalTextureSet, woodTextureSet } from './textures';
import type { ItemDrop } from '../game/world';

export class WeaponDropView {
  readonly group = new THREE.Group();
  private crate: THREE.Mesh;
  private item: THREE.Group;
  private swordItem: THREE.Group;
  private hammerItem: THREE.Group;
  private shadow: THREE.Mesh;
  private time = 0;

  constructor() {
    const wood = woodTextureSet();
    const metal = metalTextureSet();

    const crateGeo = new THREE.BoxGeometry(0.7, 0.7, 0.7);
    const crateMat = new THREE.MeshStandardMaterial({
      map: wood.map,
      normalMap: wood.normalMap,
      roughnessMap: wood.roughnessMap,
      roughness: 0.7,
    });
    this.crate = new THREE.Mesh(crateGeo, crateMat);
    this.crate.castShadow = true;
    this.group.add(this.crate);

    // metal corner bands
    const bandGeo = new THREE.BoxGeometry(0.74, 0.06, 0.74);
    const bandMat = new THREE.MeshStandardMaterial({ color: 0x7a7a7a, metalness: 0.8, roughness: 0.3, map: metal.map });
    for (const y of [-0.32, 0.32]) {
      const b = new THREE.Mesh(bandGeo, bandMat);
      b.position.y = y;
      this.crate.add(b);
    }

    // item group
    this.item = new THREE.Group();
    this.group.add(this.item);

    this.swordItem = this.buildSword(metal);
    this.hammerItem = this.buildHammer(metal);
    this.item.add(this.swordItem, this.hammerItem);
    this.swordItem.visible = false;
    this.hammerItem.visible = false;

    // shadow
    const shGeo = new THREE.CircleGeometry(0.5, 16);
    const shMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false });
    this.shadow = new THREE.Mesh(shGeo, shMat);
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.02;
    this.group.add(this.shadow);
  }

  private buildSword(metal: any): THREE.Group {
    const g = new THREE.Group();
    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 1.0, 0.025),
      new THREE.MeshStandardMaterial({ map: metal.map, color: 0xcfd6e6, metalness: 0.95, roughness: 0.18, emissive: 0x22d3ee, emissiveIntensity: 0.12 }),
    );
    blade.position.y = 0.5;
    g.add(blade);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.04, 0.06), new THREE.MeshStandardMaterial({ color: 0x8a6a2a, metalness: 0.7, roughness: 0.4 }));
    guard.position.y = 0.0;
    g.add(guard);
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.24, 8), new THREE.MeshStandardMaterial({ color: 0x3a2a1a, roughness: 0.7 }));
    grip.position.y = -0.14;
    g.add(grip);
    g.rotation.z = -Math.PI / 4;
    return g;
  }

  private buildHammer(metal: any): THREE.Group {
    const g = new THREE.Group();
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.9, 8), new THREE.MeshStandardMaterial({ color: 0x5a3a1a, roughness: 0.7 }));
    handle.position.y = -0.1;
    g.add(handle);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.22, 0.18), new THREE.MeshStandardMaterial({ map: metal.map, color: 0x9aa0a8, metalness: 0.92, roughness: 0.22 }));
    head.position.y = 0.38;
    g.add(head);
    g.rotation.z = -Math.PI / 3;
    return g;
  }

  update(drop: ItemDrop | null, dt: number, time: number): void {
    this.time = time;
    if (!drop) {
      this.group.visible = false;
      return;
    }
    this.group.visible = true;
    if (drop.state === 'crate') {
      this.crate.visible = true;
      this.item.visible = false;
      this.crate.position.set(drop.x, drop.y + 0.35, 0);
      this.crate.rotation.y = time * 2.4;
      this.crate.rotation.x = Math.sin(time * 3) * 0.15;
      this.shadow.position.x = drop.x;
      this.shadow.position.z = 0;
      this.shadow.scale.setScalar(1 - Math.min(1, drop.y / 9) * 0.6);
      (this.shadow.material as THREE.MeshBasicMaterial).opacity = 0.35 - Math.min(0.25, drop.y / 9 * 0.25);
    } else {
      this.crate.visible = false;
      this.item.visible = true;
      this.item.position.set(drop.x, 0.55 + Math.sin(time * 3) * 0.12, 0);
      this.item.rotation.y = time * 1.6;
      this.swordItem.visible = drop.type === 'sword';
      this.hammerItem.visible = drop.type === 'hammer';
      this.shadow.position.x = drop.x;
      this.shadow.scale.setScalar(1);
      (this.shadow.material as THREE.MeshBasicMaterial).opacity = 0.35;
    }
  }

  dispose(): void {}
}
