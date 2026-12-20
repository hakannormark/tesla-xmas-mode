import * as T from 'three';

// Only flight models use this light aerial haze. Keep the opaque depth
// buffer intact so stars cannot shine through the paint.
export function softenFlight(root: T.Object3D) {
  root.traverse((node) => {
    if (!(node instanceof T.Mesh)) return;
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    for (const mat of materials) {
      if (!(mat instanceof T.MeshStandardMaterial)) continue;
      mat.fog = false;
      mat.onBeforeCompile = shader => {
        shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
          float haze = .15 + .22 * smoothstep(105., 205., length(vViewPosition));
          outgoingLight = mix(outgoingLight, vec3(.085, .155, .26), haze);
          #include <opaque_fragment>
        `);
      };
    }
  });
}

// Lower the apparent altitude just enough to clear the HUD. Only adjust
// world Y so that heading, compass bearing and ground track stay intact.
export class FlightVisibility {
  private readonly clip = new T.Matrix4();
  private readonly point = new T.Vector4();
  private readonly panels = document.querySelectorAll('.street-board, .drive-actions, .demo-pill');
  private bounds: DOMRect[] = [];
  private refresh = true;
  private eyeY = 0;

  constructor() {
    const observer = new ResizeObserver(() => {
      this.refresh = true;
    });
    this.panels.forEach((panel) => observer.observe(panel));
    window.addEventListener('resize', () => {
      this.refresh = true;
    });
  }

  update(camera: T.Camera) {
    this.eyeY = camera.position.y;
    this.clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (this.refresh) {
      this.bounds = Array.from(this.panels, (panel) => panel.getBoundingClientRect()).filter(
        (rect) => rect.height && rect.top < innerHeight * 0.24,
      );
      this.refresh = false;
    }
  }

  place(model: T.Group, radius: number, strength: number) {
    const { x, y, z } = model.position;
    const p = this.point.set(x, y + 0.65 * model.scale.y, z, 1).applyMatrix4(this.clip);
    if (p.w <= 0 || Math.abs(p.x) > p.w * 1.25 || p.y < 0 || p.y > p.w * 1.5) return;
    const sx = (0.5 + (0.5 * p.x) / p.w) * innerWidth;
    const pixels = (0.5 * innerHeight * this.clip.elements[5] * model.scale.y) / p.w;
    const margin = 2.4 * pixels + 6;
    let top = innerHeight * 0.12;
    for (const rect of this.bounds) {
      const gap = Math.max(0, rect.left - sx, sx - rect.right);
      const blend = 1 - T.MathUtils.smoothstep(gap, margin, margin + 55);
      top = Math.max(top, (rect.bottom + Math.max(24, pixels * 1.35)) * blend);
    }
    const limit = 1 - 2 * Math.min(top / innerHeight, 0.34);
    const slope = this.clip.elements[5] - limit * this.clip.elements[7];
    if (p.y > limit * p.w && slope > 0.1) {
      // A downward-facing camera can have no sky in frame. Never drag
      // aircraft below the skyline to satisfy a screen-space HUD margin.
      const shift = (limit * p.w - p.y) / slope;
      const lowest = this.eyeY + radius * (innerWidth < innerHeight ? .105 : .15);
      model.position.y += Math.min(0, Math.max(lowest - y, shift)) * strength;
    }
  }
}
