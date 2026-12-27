# Stickman Düello

Supreme Duelist Stickman tarzında, yandan görünüşlü, PBR dokulu 3D stickman düellosu. Tek platform, düşen kaybeder; 4 tuşla oynanır.

**Canlı oyun:** https://shadowchess44.github.io/stickman-duello/

## Özellikler

- Yandan görünüş, tek platform, düşen kaybeder.
- 4 tuş: sol, sağ, zıpla, vur.
- 3 temiz vuruşta raunt, 3 rauntta maç.
- Raunt süresi 60 sn, beraberlikten sonra 20 sn altın raunt (ilk temiz vuruş kazanır).
- Bot: Kolay / Normal / Zor.
- PC'de aynı klavyede 1v1 (sol: A/D, W zıpla, F vur; sağ: oklar, Enter vur).
- Telefonda sadece bot modu, ekran altında 4 büyük buton, yatay zorunlu.
- Silahlar: yumruk, havadan düşen balyoz, kılıç.
- Hit stop, ekran sarsıntısı, şimşek, toz, Web Audio sentez sesler.
- Procedural PBR dokular (canvas, dış dosya yok): tahta, taş, metal, kumaş, toprak/çimen, neon.
- ACES Filmic tone mapping, PMREM + RoomEnvironment, EffectComposer + bloom + SMAA, SSAO (masaüstü), FogExp2, 3 katmanlı arka plan.

## Teknoloji

- Vite + TypeScript
- Three.js (WebGL, MeshStandard/MeshPhysical, PMREM, RoomEnvironment)
- Vitest (oyun mantığı testleri)

## Çalıştırma

```bash
npm install
npm run dev
```

Tarayıcıda `http://localhost:3000/stickman-duello/` adresini açın.

## Test ve build

```bash
npm test          # 65 birim test
npm run typecheck # TypeScript kontrolü
npm run build     # temiz üretim build'i (dist/)
```

## Kontroller

**PC (bot modu):** A/D veya oklar: yürü · W/Boşluk: zıpla · F/Enter: vur · Esc: duraklat

**1v1 (aynı klavye):** Sol oyuncu A D W F · Sağ oyuncu oklar + Enter

**Telefon:** Yatay çevirin, ekran altındaki 4 büyük butonu kullanın (sadece bot modu).

## Proje yapısı

```
src/
  game/        # Render'dan bağımsız oyun mantığı (saf TS)
  render/      # Three.js sahne, kamera, ışıklar, dokular, modeller, efektler
  main.ts      # Giriş
tests/         # Vitest birim testleri
```

## Lisans

MIT
