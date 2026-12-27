import * as THREE from 'three';
import { fabricTextureSet, metalTextureSet } from './textures';
import type { Fighter } from '../game/fighter';
import { HEAD, TORSO, ARM_L, ARM_R, LEG_L, LEG_R, FOOT_L, FOOT_R, PART_COUNT } from '../game/ragdoll';
import { WEAPONS } from '../game/weapons';

export interface StickmanOptions {
  color: number; // accent (cyan/red)
  side: 'left' | 'right';
}

const BODY_COLOR = 0x2a2e33;
const BANDAGE = 0xd6c9a8;
const EYE = 0xffffff;

export class StickmanView {
  readonly group = new THREE.Group();
  readonly fighterIndex: 0 | 1;
  private accent: number;

  // Parçalar
  private head: THREE.Mesh;
  private torso: THREE.Mesh;
  private armL: THREE.Mesh;
  private armR: THREE.Mesh;
  private legL: THREE.Mesh;
  private legR: THREE.Mesh;
  private handL: THREE.Mesh;
  private handR: THREE.Mesh;
  private footL: THREE.Mesh;
  private footR: THREE.Mesh;
  private eyeL: THREE.Mesh;
  private eyeR: THREE.Mesh;
  private headband: THREE.Mesh;
  private shoulderPadL: THREE.Mesh;
  private shoulderPadR: THREE.Mesh;
  private kneeL: THREE.Mesh;
  private kneeR: THREE.Mesh;

  // Silah
  private weaponGroup = new THREE.Group();
  private swordMesh: THREE.Mesh | null = null;
  private hammerMesh: THREE.Mesh | null = null;

  // Materyaller
  private bodyMat: THREE.MeshStandardMaterial;
  private bandageMat: THREE.MeshStandardMaterial;
  private accentMat: THREE.MeshStandardMaterial;
  private eyeMat: THREE.MeshStandardMaterial;

  private time = 0;

  constructor(index: 0 | 1, opts: StickmanOptions) {
    this.fighterIndex = index;
    this.accent = opts.color;

    const fabric = fabricTextureSet();
    const metal = metalTextureSet();

    this.bodyMat = new THREE.MeshStandardMaterial({
      color: BODY_COLOR,
      roughness: 0.78,
      metalness: 0.05,
      map: fabric.map,
      normalMap: fabric.normalMap,
      roughnessMap: fabric.roughnessMap,
    });
    fabric.map.repeat.set(4, 4);
    fabric.normalMap.repeat.set(4, 4);
    fabric.roughnessMap.repeat.set(4, 4);

    this.bandageMat = new THREE.MeshStandardMaterial({
      color: BANDAGE,
      roughness: 0.85,
      metalness: 0,
      map: fabric.map,
      normalMap: fabric.normalMap,
      roughnessMap: fabric.roughnessMap,
    });

    this.accentMat = new THREE.MeshStandardMaterial({
      color: this.accent,
      roughness: 0.4,
      metalness: 0.15,
      emissive: this.accent,
      emissiveIntensity: 0.12,
    });

    this.eyeMat = new THREE.MeshStandardMaterial({
      color: EYE,
      emissive: EYE,
      emissiveIntensity: 1.4,
      roughness: 0.2,
      metalness: 0,
      toneMapped: false,
    });

    const capGeo = (r: number, len: number) => new THREE.CapsuleGeometry(r, len, 4, 8);
    const sphGeo = (r: number) => new THREE.SphereGeometry(r, 12, 10);

    this.head = new THREE.Mesh(sphGeo(0.18), this.bodyMat);
    this.torso = new THREE.Mesh(capGeo(0.13, 0.55), this.bodyMat);
    this.armL = new THREE.Mesh(capGeo(0.07, 0.32), this.bodyMat);
    this.armR = new THREE.Mesh(capGeo(0.07, 0.32), this.bodyMat);
    this.legL = new THREE.Mesh(capGeo(0.085, 0.34), this.bodyMat);
    this.legR = new THREE.Mesh(capGeo(0.085, 0.34), this.bodyMat);
    this.handL = new THREE.Mesh(sphGeo(0.075), this.bodyMat);
    this.handR = new THREE.Mesh(sphGeo(0.075), this.bodyMat);
    this.footL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.07, 0.22), this.bodyMat);
    this.footR = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.07, 0.22), this.bodyMat);

    this.eyeL = new THREE.Mesh(sphGeo(0.035), this.eyeMat);
    this.eyeR = new THREE.Mesh(sphGeo(0.035), this.eyeMat);
    this.headband = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.022, 8, 16), this.accentMat);
    this.shoulderPadL = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), this.accentMat);
    this.shoulderPadR = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), this.accentMat);
    this.kneeL = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), this.accentMat);
    this.kneeR = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), this.accentMat);

    // bandaj sarımı (torso üzerine ince torus)
    const bandageWrap = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.018, 6, 16), this.bandageMat);
    bandageWrap.rotation.x = Math.PI / 2;
    bandageWrap.position.y = 0.1;
    this.torso.add(bandageWrap);
    const bandageWrap2 = bandageWrap.clone();
    bandageWrap2.position.y = -0.12;
    this.torso.add(bandageWrap2);

    // headband
    this.headband.rotation.x = Math.PI / 2;
    this.headband.position.y = 0.06;

    for (const m of [
      this.head, this.torso, this.armL, this.armR, this.legL, this.legR,
      this.handL, this.handR, this.footL, this.footR, this.eyeL, this.eyeR,
      this.headband, this.shoulderPadL, this.shoulderPadR, this.kneeL, this.kneeR,
    ]) {
      m.castShadow = true;
      m.receiveShadow = true;
      this.group.add(m);
    }

    // Silahlar
    this.buildSword(metal);
    this.buildHammer(metal);
    this.group.add(this.weaponGroup);
    this.weaponGroup.visible = false;

    // initial scale for facing
    this.group.scale.set(1, 1, 1);
  }

  private buildSword(metal: any): void {
    const geo = new THREE.Group();
    const bladeGeo = new THREE.BoxGeometry(0.05, 0.95, 0.025);
    const bladeMat = new THREE.MeshStandardMaterial({
      map: metal.map,
      normalMap: metal.normalMap,
      roughnessMap: metal.roughnessMap,
      color: 0xcfd6e6,
      metalness: 0.95,
      roughness: 0.18,
      emissive: 0x22d3ee,
      emissiveIntensity: 0.12,
    });
    const blade = new THREE.Mesh(bladeGeo, bladeMat);
    blade.position.y = 0.5;
    geo.add(blade);
    const guardGeo = new THREE.BoxGeometry(0.22, 0.04, 0.06);
    const guardMat = new THREE.MeshStandardMaterial({ color: 0x8a6a2a, metalness: 0.7, roughness: 0.4, map: metal.map });
    const guard = new THREE.Mesh(guardGeo, guardMat);
    guard.position.y = 0.02;
    geo.add(guard);
    const gripGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.22, 8);
    const gripMat = new THREE.MeshStandardMaterial({ color: 0x3a2a1a, roughness: 0.7, map: fabricTextureSet().map });
    const grip = new THREE.Mesh(gripGeo, gripMat);
    grip.position.y = -0.12;
    geo.add(grip);
    const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), guardMat);
    pommel.position.y = -0.25;
    geo.add(pommel);
    this.swordMesh = new THREE.Mesh(); // placeholder container
    // Store as group-like via userData
    this.swordMesh.userData.container = geo;
    this.weaponGroup.add(geo);
    geo.visible = false;
    geo.name = 'sword';
  }

  private buildHammer(metal: any): void {
    const geo = new THREE.Group();
    const handleGeo = new THREE.CylinderGeometry(0.03, 0.035, 0.95, 8);
    const handleMat = new THREE.MeshStandardMaterial({ color: 0x5a3a1a, roughness: 0.7, map: (fabricTextureSet()).map });
    const handle = new THREE.Mesh(handleGeo, handleMat);
    handle.position.y = -0.1;
    geo.add(handle);
    const headGeo = new THREE.BoxGeometry(0.26, 0.22, 0.18);
    const headMat = new THREE.MeshStandardMaterial({
      map: metal.map,
      normalMap: metal.normalMap,
      roughnessMap: metal.roughnessMap,
      color: 0x9aa0a8,
      metalness: 0.92,
      roughness: 0.22,
    });
    const head = new THREE.Mesh(headGeo, headMat);
    head.position.y = 0.42;
    geo.add(head);
    // spikes
    for (let i = 0; i < 4; i++) {
      const sp = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.1, 6), headMat);
      sp.position.set((i % 2 === 0 ? -0.14 : 0.14), 0.42, (i < 2 ? -0.1 : 0.1));
      sp.rotation.x = Math.PI / 2;
      geo.add(sp);
    }
    this.weaponGroup.add(geo);
    geo.visible = false;
    geo.name = 'hammer';
  }

  /** Ragdoll parçalarına göre pozisyonları sync et. */
  private syncRagdoll(ragdoll: any, fighter: Fighter): void {
    const pts = ragdoll.pts;
    // helper: pozisyonu world space'e çevir (fighter.x/y zaten torso'dan)
    const setMeshBetween = (mesh: THREE.Mesh, a: number, b: number, radius: number) => {
      const pa = pts[a];
      const pb = pts[b];
      const mx = (pa.x + pb.x) / 2;
      const my = (pa.y + pb.y) / 2;
      mesh.position.set(mx, my, 0);
      const dx = pb.x - pa.x;
      const dy = pb.y - pa.y;
      mesh.rotation.z = Math.atan2(dx, dy) - Math.PI / 2; // capsule y ekseni boyunca
      // capsule geometry is along Y by default; rotation around Z to align
    };
    // head
    this.head.position.set(pts[HEAD].x, pts[HEAD].y, 0);
    // torso: head-torso ortası
    setMeshBetween(this.torso, HEAD, TORSO, 0.13);
    // arms: torso -> armL (el)
    setMeshBetween(this.armL, TORSO, ARM_L, 0.07);
    setMeshBetween(this.armR, TORSO, ARM_R, 0.07);
    // legs
    setMeshBetween(this.legL, TORSO, LEG_L, 0.085);
    setMeshBetween(this.legR, TORSO, LEG_R, 0.085);
    // hands
    this.handL.position.set(pts[ARM_L].x, pts[ARM_L].y, 0);
    this.handR.position.set(pts[ARM_R].x, pts[ARM_R].y, 0);
    // feet
    this.footL.position.set(pts[FOOT_L].x, pts[FOOT_L].y, 0);
    this.footR.position.set(pts[FOOT_R].x, pts[FOOT_R].y, 0);
    this.footL.rotation.z = 0;
    this.footR.rotation.z = 0;
    // eyes follow head
    const headFwd = fighter.facing;
    this.eyeL.position.set(pts[HEAD].x - 0.06 * headFwd, pts[HEAD].y + 0.04, 0.13);
    this.eyeR.position.set(pts[HEAD].x + 0.06 * headFwd, pts[HEAD].y + 0.04, 0.13);
    this.headband.position.set(pts[HEAD].x, pts[HEAD].y + 0.06, 0);
    this.shoulderPadL.position.set(pts[TORSO].x - 0.14 * headFwd, pts[TORSO].y + 0.18, 0);
    this.shoulderPadR.position.set(pts[TORSO].x + 0.14 * headFwd, pts[TORSO].y + 0.18, 0);
    this.kneeL.position.set(pts[LEG_L].x, pts[LEG_L].y, 0);
    this.kneeR.position.set(pts[LEG_R].x, pts[LEG_R].y, 0);

    // silah ragdoll'da gizli
    this.weaponGroup.visible = false;
  }

  update(fighter: Fighter, dt: number, time: number): void {
    this.time = time;
    const f = fighter;
    const facing = f.facing;

    if (f.ragdoll) {
      this.group.position.set(0, 0, 0);
      this.group.scale.x = 1;
      this.syncRagdoll(f.ragdoll, f);
      return;
    }

    // Hız çizgisi: gövdeyi döndür (facing). Konumlar karaktere göreli,
    // grup konumu dünya konumuna ayarlanır; böylece aynalama mutlak
    // koordinatları bozmaz.
    this.group.position.set(f.x, 0, 0);
    this.group.scale.x = facing;

    // Taban pozisyon (karaktere göreli; dünya konumu group.position'da)
    const baseX = 0;
    const baseY = f.y; // ayak tabanı (platform top = 0)
    const bob = f.moving ? Math.sin(f.walkTime * 8) * 0.04 : Math.sin(time * 2 + this.fighterIndex) * 0.015;
    const torsoY = baseY + 1.05 + bob;
    const headY = baseY + 1.62 + bob;

    this.torso.position.set(baseX, torsoY, 0);
    this.head.position.set(baseX, headY, 0);
    this.headband.position.set(baseX, headY + 0.06, 0);

    // Eyes
    this.eyeL.position.set(baseX - 0.06, headY + 0.04, 0.15);
    this.eyeR.position.set(baseX + 0.06, headY + 0.04, 0.15);

    // Arms
    let armAngleL = 0.15;
    let armAngleR = -0.15;
    let legAngleL = 0;
    let legAngleR = 0;

    if (f.moving) {
      const swing = Math.sin(f.walkTime * 8) * 0.55;
      armAngleL = swing * 0.7 + 0.1;
      armAngleR = -swing * 0.7 - 0.1;
      legAngleL = -swing * 0.6;
      legAngleR = swing * 0.6;
    }

    if (f.phase === 'windup') {
      const t = 1 - f.windup / f.windupTotal;
      // hazırlık: kol geri, sonra ileri
      const wind = Math.sin(t * Math.PI) * 1.1;
      if (f.facing > 0) {
        armAngleR = -1.3 + wind * 0.6;
      } else {
        armAngleL = 1.3 - wind * 0.6;
      }
    } else if (f.swingAnim > 0) {
      const t = f.swingAnim / 0.28;
      const swing = (1 - t) * 1.6;
      if (f.facing > 0) armAngleR = -0.3 - swing;
      else armAngleL = 0.3 + swing;
    }

    if (!f.onGround) {
      // havada: kollar ve bacaklar toplu
      armAngleL = -0.6;
      armAngleR = 0.6;
      legAngleL = 0.4;
      legAngleR = -0.4;
    }

    // Hurt flash tint
    const flash = f.hurtFlash > 0 ? 0.6 : 0;
    this.bodyMat.emissive.setRGB(flash, flash * 0.3, flash * 0.3);
    this.bodyMat.emissiveIntensity = flash;

    // Apply arm positions
    const shoulderY = torsoY + 0.22;
    const shoulderX = 0.13;
    this.armL.position.set(baseX - shoulderX, shoulderY, 0);
    this.armR.position.set(baseX + shoulderX, shoulderY, 0);
    this.armL.rotation.z = armAngleL;
    this.armR.rotation.z = armAngleR;
    this.handL.position.set(
      baseX - shoulderX + Math.sin(armAngleL) * 0.42,
      shoulderY + Math.cos(armAngleL) * 0.42 * (f.facing > 0 ? 1 : -1) * 0 + (Math.cos(armAngleL) * 0.42),
      0,
    );
    // simpler hand placement along arm direction
    this.handL.position.set(
      baseX - shoulderX + Math.sin(armAngleL) * 0.4,
      shoulderY + Math.cos(armAngleL) * 0.4,
      0,
    );
    this.handR.position.set(
      baseX + shoulderX + Math.sin(armAngleR) * 0.4,
      shoulderY + Math.cos(armAngleR) * 0.4,
      0,
    );

    // Legs
    const hipY = baseY + 0.62;
    const hipX = 0.1;
    this.legL.position.set(baseX - hipX, hipY, 0);
    this.legR.position.set(baseX + hipX, hipY, 0);
    this.legL.rotation.z = legAngleL;
    this.legR.rotation.z = legAngleR;
    this.footL.position.set(
      baseX - hipX + Math.sin(legAngleL) * 0.42,
      baseY + 0.035,
      0,
    );
    this.footR.position.set(
      baseX + hipX + Math.sin(legAngleR) * 0.42,
      baseY + 0.035,
      0,
    );

    // shoulders/knees
    this.shoulderPadL.position.set(baseX - shoulderX, shoulderY, 0);
    this.shoulderPadR.position.set(baseX + shoulderX, shoulderY, 0);
    this.kneeL.position.set(this.legL.position.x + Math.sin(legAngleL) * 0.22, hipY + Math.cos(legAngleL) * 0.22, 0);
    this.kneeR.position.set(this.legR.position.x + Math.sin(legAngleR) * 0.22, hipY + Math.cos(legAngleR) * 0.22, 0);

    // Weapon visibility
    const weapon = f.weapon;
    const sword = this.weaponGroup.children.find((c) => c.name === 'sword') as THREE.Group | undefined;
    const hammer = this.weaponGroup.children.find((c) => c.name === 'hammer') as THREE.Group | undefined;
    if (sword) sword.visible = weapon === 'sword';
    if (hammer) hammer.visible = weapon === 'hammer';
    this.weaponGroup.visible = weapon !== 'punch';

    // Attach weapon to right hand
    if (weapon !== 'punch') {
      const wmesh = weapon === 'sword' ? sword : hammer;
      if (wmesh) {
        // position relative to handR
        wmesh.position.set(this.handR.position.x, this.handR.position.y, 0);
        wmesh.rotation.z = facing > 0 ? -1.3 : 1.3;
        if (weapon === 'sword') wmesh.rotation.z += (f.phase === 'windup' ? -0.4 : 0);
      }
    }

    // invuln blink
    this.group.visible = !(f.invuln > 0 && Math.floor(time * 12) % 2 === 0 && f.ragdoll === null && (f.out || f.ko));
  }

  dispose(): void {
    // noop (geometries shared-ish)
  }
}
