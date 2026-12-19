import type { LoadedModularStyle, ModularModuleName } from './modularKitLibrary';

export const facadeSlots = (length: number) => Math.max(1, Math.round(length / 3.65));

// Position + normal expand to six JS numbers per vertex before conversion
// to GPU buffers. Reserve whole buildings so the fallback never has holes.
export function facadeCost(
  style: LoadedModularStyle,
  ring: readonly { x: number; z: number }[],
  stories: number,
): number {
  const count = (name: ModularModuleName) =>
    style.modules[name]?.reduce((sum, part) => sum + part.geometry.attributes.position.count, 0) ?? 0;
  const ground = Math.max(
    count('ground_shop_4m') + count('ground_arcade_4m'),
    count('ground_window_4m'),
    count('ground_entrance_4m'),
    count('filler_ground_2m'),
  );
  const upper = Math.max(
    count('upper_window_4m'),
    count('upper_balcony_4m'),
    count('upper_bay_4m'),
    count('upper_hall_4m'),
    count('filler_upper_2m'),
  );
  const slot = ground + (stories - 1) * upper + Math.max(count('eave_2m'), count('eave_4m'));
  const corner = count('corner_ground') + (stories - 1) * count('corner_upper');
  let cost = count('chimney') + count('roof_cupola') + 2 * count('dormer');
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i],
      b = ring[(i + 1) % ring.length];
    cost += corner + slot * facadeSlots(Math.hypot(a.x - b.x, a.z - b.z));
  }
  return cost;
}
