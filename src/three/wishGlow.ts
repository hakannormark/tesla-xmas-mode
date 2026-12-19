import * as T from 'three';

// One camera-facing, mipmapped star per collectible, including the halo.
// Its hit target and respawn logic stay in DriveFestivities.
export function wishGlow() {
  const tile = document.createElement('canvas');
  tile.width = tile.height = 192;
  const g = tile.getContext('2d')!;
  g.translate(96, 96);
  const haze = g.createRadialGradient(0, 0, 0, 0, 0, 96);
  haze.addColorStop(0, 'rgba(255,244,197,.88)');
  haze.addColorStop(0.21, 'rgba(255,192,87,.43)');
  haze.addColorStop(0.55, 'rgba(255,148,45,.12)');
  haze.addColorStop(1, 'rgba(255,146,49,0)');
  g.fillStyle = haze;
  g.fillRect(-96, -96, 192, 192);
  for (let i = 0; i < 4; i++) {
    g.rotate(Math.PI / 2);
    const ray = g.createLinearGradient(0, 0, 0, 88);
    ray.addColorStop(0, 'rgba(255,255,255,1)');
    ray.addColorStop(0.5, 'rgba(255,226,146,.49)');
    ray.addColorStop(1, 'rgba(255,196,86,0)');
    g.fillStyle = ray;
    g.beginPath();
    g.moveTo(-12, 0);
    g.quadraticCurveTo(-2, 16, 0, 88);
    g.quadraticCurveTo(2, 16, 12, 0);
    g.fill();
  }
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5 - Math.PI / 2,
      r = i % 2 ? 15 : 36;
    g.lineTo(r * Math.cos(a), r * Math.sin(a));
  }
  g.closePath();
  g.fillStyle = '#ffdf86';
  g.fill();
  g.strokeStyle = '#fff9dc';
  g.lineWidth = 2;
  g.stroke();
  g.beginPath();
  g.arc(0, 0, 9, 0, Math.PI * 2);
  g.fillStyle = '#ffffff';
  g.fill();
  const map = new T.CanvasTexture(tile);
  map.colorSpace = T.SRGBColorSpace;
  return new T.SpriteMaterial({
    map,
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
}
