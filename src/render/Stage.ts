import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { SSAOPass } from 'three/examples/jsm/postprocessing/SSAOPass.js';
import {
  bannerTexture,
  dustSpriteTexture,
  earthTextureSet,
  fabricTextureSet,
  makeCanvasTexture,
  metalTextureSet,
  neonTextureSet,
  skyGradientTexture,
  stoneTextureSet,
  woodTextureSet,
} from './textures';

export interface StageQuality {
  mobile: boolean;
  high: boolean;
  pixelRatio: number;
  shadowMapSize: number;
  bloom: boolean;
  ssao: boolean;
  smaa: boolean;
}

function detectMobile(): boolean {
  return (
    (typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)) ||
    (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(pointer: coarse)').matches)
  );
}

export function detectQuality(): StageQuality {
  const mobile = detectMobile();
  const high = !mobile;
  return {
    mobile,
    high,
    pixelRatio: mobile ? 1 : Math.min(window.devicePixelRatio || 1, 2),
    shadowMapSize: mobile ? 1024 : 2048,
    bloom: true,
    ssao: high,
    smaa: high,
  };
}

export class Stage {
  readonly quality: StageQuality;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(45, 1, 0.1, 200);
  readonly renderer: THREE.WebGLRenderer;
  readonly composer: EffectComposer | null;
  readonly clock = new THREE.Clock();

  // Işıklar
  readonly sun: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
  readonly lanternA: THREE.PointLight;
  readonly lanternB: THREE.PointLight;
  readonly flashLight: THREE.PointLight;

  // Yansıma çevresi
  private envTexture: THREE.Texture;

  // Shake
  private shakeAmount = 0;
  private shakeTime = 0;
  private baseCamPos = new THREE.Vector3(0, 3.6, 14.5);
  private camTargetX = 0;
  private camTargetY = 3.6;
  private camTargetZ = 14.5;
  private camLookX = 0;
  private currentLookX = 0;

  // Arka plan
  private skyMesh!: THREE.Mesh;
  private sunMesh!: THREE.Mesh;
  private mountains: THREE.Mesh[] = [];
  private crowd!: THREE.InstancedMesh;
  private bannerL!: THREE.Mesh;
  private bannerR!: THREE.Mesh;
  private crowdPhase = 0;

  // Platform ve sahne detayları
  private platform!: THREE.Mesh;
  private edgeNeon!: THREE.Mesh;

  // InstancedMesh'ler
  private grass!: THREE.InstancedMesh;
  private rocks!: THREE.InstancedMesh;
  private chainLinks!: THREE.InstancedMesh;
  private battlements!: THREE.InstancedMesh;

  // Toz parçacıkları
  private dustPool: { mesh: THREE.Sprite; life: number; vx: number; vy: number; vz: number; scale: number }[] = [];
  private dustTexture: THREE.Texture;

  // Raycast destekli tıklama yok (HTML)

  constructor(canvas: HTMLCanvasElement, quality: StageQuality = detectQuality()) {
    this.quality = quality;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false });
    this.renderer.setPixelRatio(quality.pixelRatio);
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    // Çevre (PMREM + RoomEnvironment)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();
    this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTexture;
    this.scene.environmentIntensity = 0.55;

    // Fog
    this.scene.fog = new THREE.FogExp2(0x9fb8d8, 0.02);
    this.scene.background = skyGradientTexture();

    // Kamera
    this.camera.position.copy(this.baseCamPos);
    this.camera.lookAt(0, 1.5, 0);

    // Işıklar
    this.sun = new THREE.DirectionalLight(0xffe7c2, 2.4);
    this.sun.position.set(-9, 17, 8);
    this.sun.target.position.set(0, 0, 0);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(quality.shadowMapSize, quality.shadowMapSize);
    this.sun.shadow.camera.left = -16;
    this.sun.shadow.camera.right = 16;
    this.sun.shadow.camera.top = 12;
    this.sun.shadow.camera.bottom = -9;
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 48;
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun, this.sun.target);

    this.hemi = new THREE.HemisphereLight(0xbfd8ff, 0x4a3b2f, 0.65);
    this.scene.add(this.hemi);

    this.lanternA = new THREE.PointLight(0xffb45e, 28, 11, 2);
    this.lanternA.position.set(5.6, 1.9, -1.6);
    this.lanternA.castShadow = false;
    this.scene.add(this.lanternA);

    this.lanternB = new THREE.PointLight(0xffb45e, 28, 11, 2);
    this.lanternB.position.set(-5.6, 1.9, -1.6);
    this.scene.add(this.lanternB);

    this.flashLight = new THREE.PointLight(0xffffff, 0, 6, 2);
    this.scene.add(this.flashLight);

    // Sahne oluşturma
    this.buildSky();
    this.buildMountains();
    this.buildTowerAndBridge();
    this.buildPlatform();
    this.buildArenaDetails();
    this.buildGrassAndRocks();

    this.dustTexture = dustSpriteTexture();
    this.buildDustPool();

    // Post-processing
    if (quality.mobile) {
      this.composer = null;
    } else {
      const composer = new EffectComposer(this.renderer);
      composer.addPass(new RenderPass(this.scene, this.camera));
      if (quality.ssao) {
        const ssao = new SSAOPass(this.scene, this.camera, window.innerWidth, window.innerHeight);
        ssao.kernelRadius = 0.6;
        ssao.minDistance = 0.003;
        ssao.maxDistance = 0.08;
        (ssao as any).output = (SSAOPass as any).OUTPUT.Default;
        composer.addPass(ssao);
      }
      const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.35, 0.3, 0.85);
      composer.addPass(bloom);
      composer.addPass(new OutputPass());
      if (quality.smaa) {
        const smaa = new SMAAPass(window.innerWidth, window.innerHeight);
        composer.addPass(smaa);
      }
      this.composer = composer;
    }

    window.addEventListener('resize', this.onResize);
  }

  // ---------- Sahne parçaları ----------

  private buildSky(): void {
    // Gökyüzü zaten scene.background (gradyan) — güneş diski ekle
    const sunGeo = new THREE.PlaneGeometry(6, 6);
    const sunMat = new THREE.MeshBasicMaterial({
      map: makeCanvasTexture((ctx, w, h) => {
        const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
        g.addColorStop(0, 'rgba(255,240,190,1)');
        g.addColorStop(0.25, 'rgba(255,200,120,0.7)');
        g.addColorStop(0.6, 'rgba(255,170,90,0.2)');
        g.addColorStop(1, 'rgba(255,170,90,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }, 128, 128, false),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    this.sunMesh = new THREE.Mesh(sunGeo, sunMat);
    this.sunMesh.position.set(-14, 11, -52);
    this.sunMesh.renderOrder = -1;
    this.scene.add(this.sunMesh);
  }

  private buildMountains(): void {
    const makeRidge = (color: number, z: number, height: number, width: number, peaks: number, seed: number) => {
      const segments = 120;
      const positions: number[] = [];
      const indices: number[] = [];
      for (let i = 0; i <= segments; i++) {
        const t = i / segments;
        const x = (t - 0.5) * width;
        // fbm benzeri ridge
        let h = 0;
        let a = 1;
        let f = 1;
        for (let o = 0; o < 4; o++) {
          h += a * (Math.sin(x * 0.07 * f + seed + o) * 0.5 + Math.sin(x * 0.13 * f + seed * 2 + o * 1.7) * 0.3);
          a *= 0.5;
          f *= 2.1;
        }
        const y = -16 + height * (0.5 + h * 0.5);
        positions.push(x, y, z);
        positions.push(x, -22, z);
      }
      for (let i = 0; i < segments; i++) {
        const a = i * 2;
        const b = i * 2 + 1;
        const c = i * 2 + 2;
        const d = i * 2 + 3;
        indices.push(a, b, c, b, d, c);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      const mat = new THREE.MeshStandardMaterial({
        color,
        roughness: 0.95,
        metalness: 0,
        flatShading: false,
        fog: true,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = false;
      mesh.castShadow = false;
      this.mountains.push(mesh);
      this.scene.add(mesh);
    };
    makeRidge(0x5b7cff, -52, 16, 140, 6, 1.1);
    makeRidge(0x3b5bdb, -40, 13, 120, 7, 2.3);
    makeRidge(0x2f3f8a, -28, 11, 110, 8, 3.7);
  }

  private buildTowerAndBridge(): void {
    const stone = stoneTextureSet();
    const wood = woodTextureSet();
    const metal = metalTextureSet();
    const fabric = fabricTextureSet();

    // Taş kule
    const towerGeo = new THREE.CylinderGeometry(2.0, 2.6, 22, 14);
    const towerMat = new THREE.MeshStandardMaterial({
      map: stone.map,
      normalMap: stone.normalMap,
      roughnessMap: stone.roughnessMap,
      roughness: 0.85,
      metalness: 0,
    });
    towerMat.map!.repeat.set(2, 4);
    towerMat.normalMap!.repeat.set(2, 4);
    towerMat.roughnessMap!.repeat.set(2, 4);
    const tower = new THREE.Mesh(towerGeo, towerMat);
    tower.position.set(11.5, 2, -9);
    tower.castShadow = false;
    tower.receiveShadow = true;
    this.scene.add(tower);

    // Kule çatısı (koni)
    const roofGeo = new THREE.ConeGeometry(2.6, 4.5, 14);
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x3b3f5c, roughness: 0.7, metalness: 0.1 });
    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.position.set(11.5, 15.3, -9);
    this.scene.add(roof);

    // Battlements (instanced)
    const battGeo = new THREE.BoxGeometry(0.5, 0.9, 0.5);
    const battMat = new THREE.MeshStandardMaterial({
      map: stone.map,
      normalMap: stone.normalMap,
      roughnessMap: stone.roughnessMap,
      roughness: 0.85,
    });
    const battCount = 14;
    this.battlements = new THREE.InstancedMesh(battGeo, battMat, battCount);
    const dummy1 = new THREE.Object3D();
    for (let i = 0; i < battCount; i++) {
      const ang = (i / battCount) * Math.PI * 2;
      dummy1.position.set(11.5 + Math.cos(ang) * 2.15, 13.3, -9 + Math.sin(ang) * 2.15);
      dummy1.rotation.y = -ang;
      dummy1.updateMatrix();
      this.battlements.setMatrixAt(i, dummy1.matrix);
    }
    this.battlements.instanceMatrix.needsUpdate = true;
    this.scene.add(this.battlements);

    // Pencereler (emissive slit)
    for (let i = 0; i < 3; i++) {
      const wg = new THREE.PlaneGeometry(0.35, 1.1);
      const wm = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.9, toneMapped: false });
      const wmesh = new THREE.Mesh(wg, wm);
      const ang = (i / 3) * Math.PI * 2 + 0.4;
      wmesh.position.set(11.5 + Math.cos(ang) * 1.95, 6 + i * 2.5, -9 + Math.sin(ang) * 1.95);
      wmesh.lookAt(11.5, 6 + i * 2.5, -9);
      wmesh.rotateY(Math.PI);
      this.scene.add(wmesh);
    }

    // Ahşap köprü / iskele
    const bridgeMat = new THREE.MeshStandardMaterial({
      map: wood.map,
      normalMap: wood.normalMap,
      roughnessMap: wood.roughnessMap,
      roughness: 0.75,
    });
    wood.map.repeat.set(3, 1);
    wood.normalMap.repeat.set(3, 1);
    wood.roughnessMap.repeat.set(3, 1);
    const bridgeGeo = new THREE.BoxGeometry(26, 0.22, 1.6);
    const bridge = new THREE.Mesh(bridgeGeo, bridgeMat);
    bridge.position.set(0, 3.0, -9);
    bridge.receiveShadow = true;
    bridge.castShadow = false;
    this.scene.add(bridge);

    // Köprü korkuluk direkleri + zincirler
    const postGeo = new THREE.CylinderGeometry(0.07, 0.09, 1.1, 8);
    const postMat = new THREE.MeshStandardMaterial({ color: 0x5a4a3a, roughness: 0.7, map: wood.map });
    const linkGeo = new THREE.TorusGeometry(0.05, 0.016, 8, 12);
    const linkMat = new THREE.MeshStandardMaterial({ color: 0x7a7a7a, metalness: 0.8, roughness: 0.3, map: metal.map });
    const chainGroup = new THREE.Group();
    const posts: THREE.Vector3[] = [];
    for (let i = -12; i <= 12; i += 2.2) {
      const p = new THREE.Mesh(postGeo, postMat);
      p.position.set(i, 3.55, -9);
      this.scene.add(p);
      posts.push(new THREE.Vector3(i, 3.5, -9));
    }
    // zincir halkaları: her köprü parçası için katenar yay
    const linkCount = 180;
    this.chainLinks = new THREE.InstancedMesh(linkGeo, linkMat, linkCount);
    const dummy2 = new THREE.Object3D();
    let li = 0;
    for (let i = 0; i < posts.length - 1 && li < linkCount; i++) {
      const a = posts[i];
      const b = posts[i + 1];
      const steps = 8;
      for (let s = 0; s < steps && li < linkCount; s++) {
        const t = s / steps;
        const x = a.x + (b.x - a.x) * t;
        const y = 3.5 - Math.sin(t * Math.PI) * 0.08;
        const z = -9;
        dummy2.position.set(x, y, z);
        dummy2.rotation.set(Math.PI / 2, 0, 0);
        dummy2.updateMatrix();
        this.chainLinks.setMatrixAt(li++, dummy2.matrix);
      }
    }
    this.chainLinks.instanceMatrix.needsUpdate = true;
    this.scene.add(this.chainLinks);

    // Sancaklar (kumaş, dalgalanır)
    const bannerMat1 = new THREE.MeshStandardMaterial({
      map: bannerTexture('#1e3a8a', '#fbbf24'),
      side: THREE.DoubleSide,
      roughness: 0.85,
      metalness: 0,
    });
    const bannerMat2 = new THREE.MeshStandardMaterial({
      map: bannerTexture('#7f1d1d', '#f43f5e'),
      side: THREE.DoubleSide,
      roughness: 0.85,
      metalness: 0,
    });
    const bannerGeo = new THREE.PlaneGeometry(1.1, 2.2, 8, 12);
    this.bannerL = new THREE.Mesh(bannerGeo, bannerMat1);
    this.bannerL.position.set(-6.5, 2.0, -8.6);
    this.scene.add(this.bannerL);
    this.bannerR = new THREE.Mesh(bannerGeo, bannerMat2);
    this.bannerR.position.set(6.5, 2.0, -8.6);
    this.scene.add(this.bannerR);

    // Asma fenerler (cam + point light)
    const lanternFrameGeo = new THREE.CylinderGeometry(0.12, 0.16, 0.32, 8);
    const lanternGlassGeo = new THREE.SphereGeometry(0.16, 12, 10);
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x3a2a1a, roughness: 0.6, metalness: 0.4 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xffe6b0,
      transparent: true,
      opacity: 0.35,
      roughness: 0.05,
      metalness: 0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      emissive: 0xffb45e,
      emissiveIntensity: 1.6,
    });
    for (const x of [-4.0, 4.0]) {
      const frame = new THREE.Mesh(lanternFrameGeo, frameMat);
      frame.position.set(x, 2.35, -9);
      this.scene.add(frame);
      const glass = new THREE.Mesh(lanternGlassGeo, glassMat);
      glass.position.set(x, 2.18, -9);
      this.scene.add(glass);
    }

    // İzleyici silüetleri (instanced) köprü üzerinde
    const specGeo = new THREE.CapsuleGeometry(0.16, 0.7, 4, 8);
    const specMat = new THREE.MeshStandardMaterial({ color: 0x1a1f3a, roughness: 0.8, metalness: 0.1 });
    const specCount = 22;
    this.crowd = new THREE.InstancedMesh(specGeo, specMat, specCount);
    const d = new THREE.Object3D();
    for (let i = 0; i < specCount; i++) {
      const x = -12 + (i / (specCount - 1)) * 24;
      d.position.set(x, 3.6, -9 + (i % 2 === 0 ? 0.4 : -0.4));
      d.scale.set(1, 0.9 + Math.random() * 0.25, 1);
      d.updateMatrix();
      this.crowd.setMatrixAt(i, d.matrix);
    }
    this.crowd.instanceMatrix.needsUpdate = true;
    this.scene.add(this.crowd);
  }

  private buildPlatform(): void {
    const wood = woodTextureSet();
    const metal = metalTextureSet();
    const earth = earthTextureSet();

    // Ana platform (ahşap)
    const platGeo = new THREE.BoxGeometry(12.6, 0.55, 4.4);
    const platMat = new THREE.MeshStandardMaterial({
      map: wood.map,
      normalMap: wood.normalMap,
      roughnessMap: wood.roughnessMap,
      roughness: 0.7,
      metalness: 0,
    });
    wood.map.repeat.set(2, 1);
    wood.normalMap.repeat.set(2, 1);
    wood.roughnessMap.repeat.set(2, 1);
    this.platform = new THREE.Mesh(platGeo, platMat);
    this.platform.position.set(0, -0.275, 0);
    this.platform.receiveShadow = true;
    this.platform.castShadow = false;
    this.scene.add(this.platform);

    // Metal kenar bandı
    const edgeGeo = new THREE.BoxGeometry(12.7, 0.12, 0.16);
    const edgeMat = new THREE.MeshStandardMaterial({
      map: metal.map,
      normalMap: metal.normalMap,
      roughnessMap: metal.roughnessMap,
      roughness: 0.25,
      metalness: 0.9,
    });
    const edgeFront = new THREE.Mesh(edgeGeo, edgeMat);
    edgeFront.position.set(0, -0.02, 2.22);
    this.scene.add(edgeFront);
    const edgeBack = new THREE.Mesh(edgeGeo, edgeMat);
    edgeBack.position.set(0, -0.02, -2.22);
    this.scene.add(edgeBack);

    // Neon kenar çizgisi (emissive, bloom)
    const neonMat = new THREE.MeshStandardMaterial({
      map: neonTextureSet().map,
      emissive: 0x22d3ee,
      emissiveIntensity: 2.6,
      roughness: 0.2,
      metalness: 0,
      toneMapped: false,
    });
    const neonGeo = new THREE.BoxGeometry(12.4, 0.05, 0.05);
    this.edgeNeon = new THREE.Mesh(neonGeo, neonMat);
    this.edgeNeon.position.set(0, -0.16, 2.26);
    this.scene.add(this.edgeNeon);

    // Alt destek kirişleri (instanced)
    const beamGeo = new THREE.BoxGeometry(0.25, 0.32, 4.6);
    const beamMat = new THREE.MeshStandardMaterial({ color: 0x4a3a2a, roughness: 0.75, map: wood.map });
    const beamCount = 7;
    const beams = new THREE.InstancedMesh(beamGeo, beamMat, beamCount);
    const d = new THREE.Object3D();
    for (let i = 0; i < beamCount; i++) {
      const x = -5.5 + (i / (beamCount - 1)) * 11;
      d.position.set(x, -0.72, 0);
      d.updateMatrix();
      beams.setMatrixAt(i, d.matrix);
    }
    beams.instanceMatrix.needsUpdate = true;
    this.scene.add(beams);

    // Köşe direkleri
    const postGeo = new THREE.CylinderGeometry(0.18, 0.22, 2.4, 8);
    const postMat = new THREE.MeshStandardMaterial({ color: 0x5a4a3a, roughness: 0.7, map: wood.map });
    for (const x of [-5.6, 5.6]) {
      for (const z of [-1.7, 1.7]) {
        const p = new THREE.Mesh(postGeo, postMat);
        p.position.set(x, -1.5, z);
        p.castShadow = true;
        this.scene.add(p);
      }
    }

    // Alt kaya/toprak kütlesi (earth)
    const cliffGeo = new THREE.CylinderGeometry(6.8, 2.6, 14, 7);
    const cliffMat = new THREE.MeshStandardMaterial({
      map: earth.map,
      normalMap: earth.normalMap,
      roughnessMap: earth.roughnessMap,
      roughness: 0.95,
      metalness: 0,
    });
    earth.map.repeat.set(1.2, 1.2);
    earth.normalMap.repeat.set(1.2, 1.2);
    earth.roughnessMap.repeat.set(1.2, 1.2);
    const cliff = new THREE.Mesh(cliffGeo, cliffMat);
    cliff.position.set(0, -8, 0);
    cliff.receiveShadow = true;
    this.scene.add(cliff);
  }

  private buildArenaDetails(): void {
    // zincirler platform kenarlarından aşağı sarkar
    const chainGeo = new THREE.TorusGeometry(0.06, 0.02, 8, 12);
    const chainMat = new THREE.MeshStandardMaterial({ color: 0x7a7a7a, metalness: 0.85, roughness: 0.25 });
    const chainCount = 24;
    this.chainLinks = new THREE.InstancedMesh(chainGeo, chainMat, chainCount);
    const d = new THREE.Object3D();
    let ci = 0;
    for (const x of [-5.6, 5.6]) {
      for (let i = 0; i < 6; i++) {
        if (ci >= chainCount) break;
        d.position.set(x, -0.6 - i * 0.55, -1.7 + (i % 2) * 3.4);
        d.rotation.set(Math.PI / 2, 0, 0);
        d.updateMatrix();
        this.chainLinks.setMatrixAt(ci++, d.matrix);
      }
    }
    this.chainLinks.instanceMatrix.needsUpdate = true;
    this.scene.add(this.chainLinks);
  }

  private buildGrassAndRocks(): void {
    const earth = earthTextureSet();
    // çim tutamları (instanced)
    const grassGeo = new THREE.ConeGeometry(0.06, 0.32, 5);
    const grassMat = new THREE.MeshStandardMaterial({ color: 0x4ade80, roughness: 0.9, map: earth.map });
    const grassCount = 120;
    this.grass = new THREE.InstancedMesh(grassGeo, grassMat, grassCount);
    const d = new THREE.Object3D();
    let gi = 0;
    for (let i = 0; i < grassCount; i++) {
      const x = (Math.random() * 2 - 1) * 5.6;
      const z = -1.9 + Math.random() * 0.6;
      // platform üst yüzeyinden biraz arkaya
      d.position.set(x, 0, z);
      d.rotation.y = Math.random() * Math.PI * 2;
      d.scale.set(0.8 + Math.random() * 0.6, 0.7 + Math.random() * 0.8, 0.8 + Math.random() * 0.6);
      d.updateMatrix();
      this.grass.setMatrixAt(gi++, d.matrix);
    }
    this.grass.instanceMatrix.needsUpdate = true;
    this.scene.add(this.grass);

    // kayalar (instanced)
    const rockGeo = new THREE.DodecahedronGeometry(0.22, 0);
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.9, map: earth.map });
    const rockCount = 36;
    this.rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
    let ri = 0;
    const rd = new THREE.Object3D();
    for (let i = 0; i < rockCount; i++) {
      const x = (Math.random() * 2 - 1) * 5.9;
      const z = -1.5 + Math.random() * 3.0;
      rd.position.set(x, -0.12, z);
      rd.rotation.set(Math.random(), Math.random(), Math.random());
      const s = 0.6 + Math.random() * 0.9;
      rd.scale.set(s, s * 0.7, s);
      rd.updateMatrix();
      this.rocks.setMatrixAt(ri++, rd.matrix);
    }
    this.rocks.instanceMatrix.needsUpdate = true;
    this.scene.add(this.rocks);
  }

  private buildDustPool(): void {
    const mat = new THREE.SpriteMaterial({
      map: this.dustTexture,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      opacity: 0.85,
    });
    for (let i = 0; i < 48; i++) {
      const s = new THREE.Sprite(mat.clone());
      s.visible = false;
      s.scale.set(0.1, 0.1, 0.1);
      this.scene.add(s);
      this.dustPool.push({ mesh: s, life: 0, vx: 0, vy: 0, vz: 0, scale: 0.5 });
    }
  }

  // ---------- Public API ----------

  spawnDust(x: number, y: number, z: number, count = 8, color = 0xd6c9a8): void {
    let spawned = 0;
    for (const p of this.dustPool) {
      if (p.life > 0) continue;
      if (spawned >= count) break;
      p.life = 0.5 + Math.random() * 0.4;
      p.mesh.visible = true;
      p.mesh.position.set(x + (Math.random() - 0.5) * 0.6, y + 0.1, z + (Math.random() - 0.5) * 0.6);
      const sp = 1.2 + Math.random() * 1.8;
      const ang = Math.random() * Math.PI * 2;
      p.vx = Math.cos(ang) * sp;
      p.vy = 1.5 + Math.random() * 2.2;
      p.vz = Math.sin(ang) * sp * 0.4;
      p.scale = 0.4 + Math.random() * 0.5;
      (p.mesh.material as THREE.SpriteMaterial).color.setHex(color);
      spawned++;
    }
  }

  spawnLightning(x: number, y: number, z: number, color = 0xffffff): void {
    // Yıldırım benzeri parlak patlama: bir kaç ince kutu + point light flash
    const geo = new THREE.OctahedronGeometry(0.6, 0);
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.scale.set(0.6, 1.6, 0.6);
    this.scene.add(mesh);
    const start = performance.now();
    const animate = () => {
      const t = (performance.now() - start) / 1000;
      if (t > 0.18) {
        this.scene.remove(mesh);
        geo.dispose();
        mat.dispose();
        return;
      }
      const s = 0.6 + t * 14;
      mesh.scale.set(s * 0.6, s * 1.6, s * 0.6);
      mesh.rotation.y = t * 24;
      mat.opacity = 1 - t / 0.18;
      requestAnimationFrame(animate);
    };
    requestAnimationFrame(animate);

    // Ek: 4 ince şimşek çizgisi
    for (let i = 0; i < 4; i++) {
      const lgeo = new THREE.BoxGeometry(0.04, 1.4, 0.04);
      const lmat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 1,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const lm = new THREE.Mesh(lgeo, lmat);
      lm.position.set(x, y, z);
      const ang = (i / 4) * Math.PI * 2 + Math.random() * 0.6;
      lm.rotation.z = ang;
      lm.rotation.x = (Math.random() - 0.5) * 1.2;
      this.scene.add(lm);
      const s0 = performance.now();
      const anim2 = () => {
        const t = (performance.now() - s0) / 1000;
        if (t > 0.16) {
          this.scene.remove(lm);
          lgeo.dispose();
          lmat.dispose();
          return;
        }
        lm.scale.set(1, 1 + t * 6, 1);
        lmat.opacity = 1 - t / 0.16;
        requestAnimationFrame(anim2);
      };
      requestAnimationFrame(anim2);
    }

    // Point light flash
    this.flashLight.position.set(x, y, z);
    this.flashLight.color.setHex(color);
    this.flashLight.intensity = 40;
    const fl = this.flashLight;
    const fade = () => {
      fl.intensity *= 0.82;
      if (fl.intensity > 0.5) requestAnimationFrame(fade);
      else fl.intensity = 0;
    };
    requestAnimationFrame(fade);
  }

  triggerShake(amountPx: number): void {
    // 4 px ekran → dünya birimi yaklaşık
    this.shakeAmount = Math.max(this.shakeAmount, amountPx * 0.012);
    this.shakeTime = 0.18;
  }

  setCameraFollow(targetX: number, targetY: number, distance: number = 2): void {
    this.camTargetX = THREE.MathUtils.clamp(targetX, -4, 4);
    this.camTargetY = 3.6 + THREE.MathUtils.clamp((targetY - 1.0) * 0.15, -0.5, 0.6);
    const tan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5));
    const desiredZ = (Math.max(1.5, distance) * 0.5 + 2.0) / Math.max(0.01, tan);
    this.camTargetZ = THREE.MathUtils.clamp(desiredZ, 9, 26);
    this.camLookX = THREE.MathUtils.clamp(targetX, -4, 4);
  }

  update(dt: number, time: number): void {
    // Kamera yumuşatma
    this.baseCamPos.x = THREE.MathUtils.lerp(this.baseCamPos.x, this.camTargetX, 1 - Math.exp(-4 * dt));
    this.baseCamPos.y = THREE.MathUtils.lerp(this.baseCamPos.y, this.camTargetY, 1 - Math.exp(-4 * dt));
    this.baseCamPos.z = THREE.MathUtils.lerp(this.baseCamPos.z, this.camTargetZ, 1 - Math.exp(-4 * dt));
    this.currentLookX = THREE.MathUtils.lerp(this.currentLookX, this.camLookX, 1 - Math.exp(-4 * dt));

    // Shake (ayrı değişkenler, yumuşatılmış temel konumu bozmadan)
    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeTime > 0) {
      this.shakeTime -= dt;
      const amp = this.shakeAmount * (this.shakeTime / 0.18);
      shakeX = (Math.random() - 0.5) * amp;
      shakeY = (Math.random() - 0.5) * amp;
      if (this.shakeTime <= 0) this.shakeAmount = 0;
    }

    this.camera.position.set(this.baseCamPos.x + shakeX, this.baseCamPos.y + shakeY, this.baseCamPos.z);
    this.camera.lookAt(this.currentLookX, 1.5, 0);

    // Sancak dalgalanması
    const sway = (mesh: THREE.Mesh, phase: number) => {
      const geo = mesh.geometry as THREE.PlaneGeometry;
      const pos = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const w = (y + 1.1) / 2.2;
        pos.setZ(i, Math.sin(time * 2.2 + x * 3 + phase + y * 2) * 0.12 * w);
      }
      pos.needsUpdate = true;
      geo.computeVertexNormals();
    };
    sway(this.bannerL, 0);
    sway(this.bannerR, 1.7);

    // Kalabalık hafif bob
    this.crowdPhase += dt;
    const dummy3 = new THREE.Object3D();
    for (let i = 0; i < this.crowd.count; i++) {
      this.crowd.getMatrixAt(i, dummy3.matrix);
      dummy3.matrix.decompose(dummy3.position, dummy3.quaternion, dummy3.scale);
      dummy3.position.y = 3.6 + Math.sin(this.crowdPhase * 1.6 + i * 0.7) * 0.06;
      dummy3.updateMatrix();
      this.crowd.setMatrixAt(i, dummy3.matrix);
    }
    this.crowd.instanceMatrix.needsUpdate = true;

    // Güneş diski hafif pulse
    this.sunMesh.scale.setScalar(1 + Math.sin(time * 0.7) * 0.03);

    // Toz parçacıkları
    for (const p of this.dustPool) {
      if (p.life <= 0) {
        p.mesh.visible = false;
        continue;
      }
      p.life -= dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.vy -= 6 * dt;
      const s = p.scale * (0.6 + p.life * 0.9);
      p.mesh.scale.set(s, s, s);
      (p.mesh.material as THREE.SpriteMaterial).opacity = Math.max(0, p.life * 1.4);
      if (p.life <= 0) p.mesh.visible = false;
    }

    // Render
    if (this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  onResize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.renderer.setPixelRatio(this.quality.pixelRatio);
    if (this.composer) {
      this.composer.setSize(w, h);
    }
  };

  dispose(): void {
    window.removeEventListener('resize', this.onResize);
    this.renderer.dispose();
    this.envTexture.dispose();
    if (this.composer) this.composer.dispose();
  }
}
