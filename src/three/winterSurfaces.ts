import { powderMap } from './powder';
import { truckShader, truckSpill } from './truckSpill';
import { snowField, snowLookup } from './snowLight';
import * as THREE from 'three';
import type { EnvironmentState, HolidayThemeId } from '../core/environment';
import type { LiveWorldState } from '../core/liveWorldData';
import { createMarsSurfaceTexture, createMoonSurfaceTexture } from './pixarMaterials';

import valleyUrl from '../../julgatan/textures/dal.webp';
import tracksUrl from '../../julgatan/textures/spar.webp';

const tracks = new THREE.TextureLoader().load(tracksUrl);
tracks.wrapS = tracks.wrapT = THREE.RepeatWrapping;
tracks.anisotropy = 4;

const snowNoise = /* glsl */`
float winterHash(vec2 p) {
  p = fract(p * vec2(127.31, 311.73));
  p += dot(p, p.yx + 19.17);
  return fract(p.x * p.y);
}
float winterNoise(vec2 p) {
  vec2 cell = floor(p);
  vec2 f = fract(p);
  f = f*f*(3.0-2.0*f);
  return mix(mix(winterHash(cell), winterHash(cell+vec2(1,0)),f.x),
             mix(winterHash(cell+vec2(0,1)), winterHash(cell+vec2(1,1)),f.x),f.y);
}
`;

export function createWinterGround(baseColor = '#a6bce0', roughness = 0.93, bank = false): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ color: baseColor, roughness });
  const uniforms = {
    uTime: { value: 0 },
    uDaylight: { value: 0 },
    uVehiclePos: { value: new THREE.Vector3() },
    uVehicleDir: { value: new THREE.Vector2(0, -1) },
    uHeadlight: { value: 1 },
    uGroundTint: { value: new THREE.Color('#ffffff') },
  };
  material.userData.winterUniforms = uniforms;
  material.customProgramCacheKey = () => bank ? 'winter-lit-bank' : 'winter-ground-fsd-v4';
  material.onBeforeCompile = shader => {
    shader.uniforms.snowField = snowField.atlas;
    shader.uniforms.snowShift = snowField.shift;
    shader.uniforms.powderMap = {value: powderMap};
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uDaylight = uniforms.uDaylight;
    shader.uniforms.uVehiclePos = uniforms.uVehiclePos;
    shader.uniforms.uVehicleDir = uniforms.uVehicleDir;
    shader.uniforms.uHeadlight = uniforms.uHeadlight;
    shader.uniforms.uGroundTint = uniforms.uGroundTint;
    shader.vertexShader =
      (bank ? 'attribute float lampLight; varying float vLampLight;' : '') +
      'varying vec3 vSnowWorldPos;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        /* glsl */`
        #include <begin_vertex>
        vec4 snowWsPos = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          snowWsPos = instanceMatrix * snowWsPos;
        #endif
        snowWsPos = modelMatrix * snowWsPos;
        vSnowWorldPos = snowWsPos.xyz;
        ${bank ? 'vLampLight = lampLight;' : ''}
        `,
      );
    shader.fragmentShader =
      (bank ? 'varying float vLampLight;' : '') +
      'uniform sampler2D powderMap; uniform float uTime;\nuniform float uDaylight;\nuniform vec3 uVehiclePos;\nuniform vec2 uVehicleDir;\nuniform float uHeadlight;\nuniform vec3 uGroundTint;\nvarying vec3 vSnowWorldPos;\n' +
      snowLookup + snowNoise +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          /* glsl */`
          #include <color_fragment>
          vec2 vSnowWorld = vSnowWorldPos.xz;
          float sweep = vSnowWorld.x * 0.36 + vSnowWorld.y * 0.22 +
            winterNoise(vSnowWorld * 0.065) * 3.0;
          float drifts = 0.5 + 0.5 * cos(sweep);
          float broad = winterNoise(vSnowWorld * 0.075);
          vec2 wind = mat2(.8,.6,-.6,.8) * vSnowWorld;
          vec4 ripple = texture2D(powderMap,wind*vec2(.13,.21)+vec2(broad,drifts)*.24);
          vec4 frost = texture2D(powderMap,wind.yx*.49);
          float powder = ripple.r;
          float fineGrain = frost.r*.68+.32*frost.a;
          vec3 cool = vec3(.56, .65, .81);
          vec3 warm = vec3(1.14, 1.10, 1.06);
          diffuseColor.rgb *= mix(cool, warm, broad * 0.68 + drifts * 0.27);
          diffuseColor.rgb *= (0.82 + 0.24 * smoothstep(0.15, 0.9, broad * 0.64 + drifts * 0.36))
            * (.69 + .45 * powder + .19 * fineGrain);
          diffuseColor.rgb *= mix(vec3(.80, .80, .89), vec3(1.06, 1.07, 1.08), uDaylight);
          diffuseColor.rgb *= uGroundTint;
          `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          /* glsl */`
          #include <roughnessmap_fragment>
          roughnessFactor = clamp(roughnessFactor - 0.14 * drifts + 0.06 * powder, 0.62, 0.98);
          `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          /* glsl */`
          #include <normal_fragment_maps>
          float driftSlope = sin(sweep) * 0.095 + sin(sweep * 2.6 + broad * 5.0) * 0.032 + (fineGrain - 0.5) * 0.055;
          vec3 windNormal = mat3(viewMatrix) * vec3(0.82, 0.0, 0.57);
          vec2 facets = mat2(.8,-.6,.6,.8)*((ripple.gb-.5)*.49+(frost.bg-.5)*.22);
          normal = normalize(normal + windNormal * driftSlope + mat3(viewMatrix)*vec3(facets.x,0.,facets.y));
          `,
        )
        .replace(
          '#include <dithering_fragment>',
          /* glsl */`
          ${bank ? 'gl_FragColor.rgb += vec3(.52,.30,.095) * vLampLight * (1. - uDaylight);' : ''}
          vec2 lighting=sampleSnow(vSnowWorldPos.xz);
          float warmth=lighting.r*(1.-.91*uDaylight);
          gl_FragColor.rgb *= 1.-lighting.g*vec3(.39,.34,.25);
          gl_FragColor.rgb += vec3(.67,.353,.108)*warmth*(.81+.22*powder);
          vec2 toSnow = vSnowWorldPos.xz - uVehiclePos.xz;
          float snowFwd = dot(toSnow, uVehicleDir);
          float snowLat = abs(toSnow.x * uVehicleDir.y - toSnow.y * uVehicleDir.x);
          float snowBeam = smoothstep(-0.5, 2.5, snowFwd) * (1.0 - smoothstep(12.0, 30.0, snowFwd))
            * exp(-pow(snowLat / max(1.8, 1.6 + snowFwd * 0.25), 2.0));
          gl_FragColor.rgb += vec3(0.95, 0.88, 0.72) * snowBeam * 0.22 * uHeadlight * (1.0 - uDaylight * 0.82);

          // Smooth cell-centered radial ice-crystal micro-sparkle aligned with view & light half-vector
          float distSq = dot(toSnow, toSnow);
          float sparkFade = (1.0 - smoothstep(260.0, 3400.0, distSq)) * smoothstep(1.5, 10.0, distSq);
          if (sparkFade > 0.01) {
            vec2 spUv = vSnowWorldPos.xz * 5.6;
            vec2 spCell = floor(spUv);
            vec2 spFrac = fract(spUv);
            float sRnd = winterHash(spCell);
            if (sRnd > 0.78) {
              vec2 jitter = vec2(winterHash(spCell + 1.37), winterHash(spCell + 7.91)) * 0.64 + 0.18;
              float radial = 1.0 - smoothstep(0.03, 0.24, length(spFrac - jitter));
              if (radial > 0.01) {
                vec3 facetN = normalize(vec3(
                  (winterHash(spCell + 3.13) - 0.5) * 0.92,
                  1.0,
                  (winterHash(spCell + 5.71) - 0.5) * 0.92
                ));
                vec3 viewDirW = normalize(cameraPosition - vSnowWorldPos);
                vec3 skyKeyW = normalize(vec3(-0.29, 0.55, -0.78));
                vec3 headDirW = normalize(vec3(-uVehicleDir.x, 0.24, -uVehicleDir.y));
                float specKey = pow(max(dot(facetN, normalize(viewDirW + skyKeyW)), 0.0), 26.0);
                float specHead = pow(max(dot(facetN, normalize(viewDirW + headDirW)), 0.0), 18.0)
                  * snowBeam * uHeadlight * (1.0 - uDaylight * 0.75);
                float shimmer = 0.62 + 0.38 * sin(uTime * 2.8 + sRnd * 53.0);
                float crystal = radial * (specKey * (0.55 + uDaylight * 0.45) + specHead * 1.45) * shimmer * sparkFade;
                vec3 crystalCol = sRnd > 0.93 ? vec3(1.12, 0.96, 0.72) : vec3(0.86, 0.96, 1.15);
                gl_FragColor.rgb += crystalCol * crystal * 0.95;
              }
            }
          }
          #include <dithering_fragment>
          `,
        );
  };
  return material;
}

export function updateWinterGround(
  material: THREE.MeshStandardMaterial,
  time: number,
  daylight: number,
  vehiclePos: THREE.Vector3,
  heading: number,
  headlight: number,
  theme: HolidayThemeId
): void {
  const u = material.userData.winterUniforms;
  if (!u) return;
  u.uTime.value = time;
  u.uDaylight.value = daylight;
  u.uVehiclePos.value.copy(vehiclePos);
  u.uVehicleDir.value.set(Math.sin(heading), -Math.cos(heading));
  u.uHeadlight.value = headlight;
  u.uGroundTint.value.set(
    theme === 'cyber2099' ? '#cbd0ff' : theme === 'nordic' ? '#eef7ff' : '#ffffff'
  );
}

export function createWinterRoad(lamps: THREE.Vector4[]): THREE.MeshPhysicalMaterial {
  const material = new THREE.MeshPhysicalMaterial({
    color: '#2c3a54',
    roughness: 0.84,
    metalness: 0.025,
    envMapIntensity: 0.17,
    clearcoat: 0.045,
    clearcoatRoughness: 0.42,
  });
  material.defines = { USE_UV: 1 };
  const uniforms = {
    uTime: { value: 0 },
    uDaylight: { value: 0 },
    uAuroraTint: { value: new THREE.Color('#3ce8b4') },
    uVehiclePos: { value: new THREE.Vector3() },
    uVehicleDir: { value: new THREE.Vector2(0, -1) },
    uBraking: { value: 0 },
    uHeadlight: { value: 1 },
    uBeat: { value: 0 },
  };
  material.userData.winterUniforms = uniforms;
  material.customProgramCacheKey = () => 'winter-road-wet-v5';
  material.onBeforeCompile = shader => {
    shader.uniforms.snowField = snowField.atlas;
    shader.uniforms.snowShift = snowField.shift;
    shader.uniforms.truckBeams = { value: truckSpill.beams };
    shader.uniforms.uLamps = { value: lamps };
    shader.uniforms.trackAtlas = { value: tracks };
    shader.uniforms.powderMap = { value: powderMap };
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uDaylight = uniforms.uDaylight;
    shader.uniforms.uAuroraTint = uniforms.uAuroraTint;
    shader.uniforms.uVehiclePos = uniforms.uVehiclePos;
    shader.uniforms.uVehicleDir = uniforms.uVehicleDir;
    shader.uniforms.uBraking = uniforms.uBraking;
    shader.uniforms.uHeadlight = uniforms.uHeadlight;
    shader.uniforms.uBeat = uniforms.uBeat;
    shader.vertexShader =
      'attribute float junctionBlend;\nattribute float laneCount;\nattribute float roadWidth;\nvarying float vJunction;\nvarying float vLanes;\nvarying float vRoadWidth;\nvarying vec2 vRoad;\nvarying vec2 vRoadWorld; varying float vRoadY;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvJunction = junctionBlend; vRoadWidth = roadWidth; vLanes = laneCount; vRoad = uv;\nvec3 roadPoint = (modelMatrix * vec4(transformed, 1.0)).xyz; vRoadWorld = roadPoint.xz; vRoadY = roadPoint.y;',
      );
    shader.fragmentShader =
      'uniform sampler2D powderMap; uniform sampler2D trackAtlas; uniform float uTime;\nuniform float uDaylight;\nuniform vec4 uLamps[4]; uniform vec3 uAuroraTint;\nuniform vec3 uVehiclePos;\nuniform vec2 uVehicleDir;\nuniform float uBraking;\nuniform float uHeadlight;\nuniform float uBeat;\nvarying float vJunction;\nvarying float vLanes;\nvarying float vRoadWidth;\nvarying vec2 vRoad;\nvarying vec2 vRoadWorld; varying float vRoadY;\n' +
      snowLookup + truckShader + snowNoise +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          /* glsl */`
          #include <color_fragment>
          float roadW = max(3.6, vRoadWidth);
          float across = abs(vRoad.x - 0.5);
          float slushMacro = winterNoise(vRoadWorld * 0.42);
          float speckles = winterNoise(vRoadWorld * 4.2);
          vec4 flakes = texture2D(powderMap, vRoadWorld * .42);
          float fineAgg = flakes.r;
          // Map one half of the two-lane texture per OSM lane, in metres along the road.
          vec2 trackUV = vec2(vRoad.x * vLanes * .5, vRoad.y * .1);
          trackUV.x += .009*sin(vRoad.y*.63)+.005*sin(vRoad.y*1.32);
          float compact = texture2D(trackAtlas, trackUV).r;
          float laneWidth = roadW / max(1.0, vLanes);
          float lateral = (fract(vRoad.x * vLanes) - 0.5) * laneWidth;
          float wander = winterNoise(vec2(vRoad.y * 0.09, floor(vRoad.x * vLanes))) - 0.5;
          float rutDist = abs(abs(lateral + wander * 0.26) - min(0.79, laneWidth * 0.31));
          float edge = rutDist + (speckles - 0.5) * .14 + (fineAgg-.5)*.21;
          float ruts = 1.0 - smoothstep(0.085, 0.235 + slushMacro * 0.17, edge);
          float ridge = exp(-abs(edge - 0.32) * 14.0);
          float shoulder = smoothstep(0.33, 0.50, across + 0.07 * (slushMacro - 0.5));
          float puddle = smoothstep(0.59, 0.88, slushMacro) * ruts;
          vec3 ice = vec3(0.068, 0.094, 0.14) * (0.78 + 0.44 * speckles);
          vec3 crust = mix(vec3(0.38, 0.47, 0.59), vec3(0.66, 0.78, 0.91), shoulder);
          crust *= .59 + .31 * slushMacro + .42 * fineAgg + .34 * ridge;
          diffuseColor.rgb = mix(crust, ice, ruts * (1.0 - 0.58 * shoulder));
          vec3 churned = mix(vec3(.048,.065,.097), vec3(.56,.65,.79), compact * compact);
          diffuseColor.rgb = mix(diffuseColor.rgb, churned, .58 * (1. - shoulder));
          vec3 packed = mix(vec3(0.085, 0.11, 0.15), vec3(0.16, 0.20, 0.27), winterNoise(vRoadWorld * 0.78));
          packed = mix(packed, vec3(0.46, 0.58, 0.72), shoulder * 0.52);
          diffuseColor.rgb = mix(diffuseColor.rgb, packed * (0.86 + 0.16 * speckles + 0.06 * fineAgg), vJunction);
          `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          /* glsl */`
          #include <roughnessmap_fragment>
          float rutSheen = mix(max(ruts, puddle * 0.65) * (1.0 - shoulder * 0.82), 0.38 + puddle * 0.35, vJunction);
          roughnessFactor = clamp(mix(roughnessFactor + 0.12 * shoulder, 0.44, rutSheen * 0.76) + (fineAgg - 0.5) * 0.08, 0.14, 0.92);
          `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          /* glsl */`
          #include <normal_fragment_maps>
          float grain = (fineAgg - 0.5) * (0.105 - 0.075 * rutSheen);
          vec3 roadPerturb = mat3(viewMatrix) * vec3(grain + (flakes.g-.5)*.21, 0.0, (flakes.b-.5)*.23);
          normal = normalize(normal + roadPerturb);
          `,
        )
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
           vec3 skySpec = reflectedLight.indirectSpecular;
           vec3 silver = vec3(.84,.93,1.) * dot(skySpec, vec3(.21,.72,.07));
           reflectedLight.indirectSpecular = mix(silver, skySpec, .15) * .34;
           reflectedLight.directSpecular *= .48;`,
        )
        .replace(
          '#include <dithering_fragment>',
          /* glsl */`
          float roadMask = mix(1.0 - smoothstep(0.38, 0.50, across), 1.0 - smoothstep(0.40, 0.50, across) * 0.45, vJunction);
          float rutMask = mix(max(ruts, puddle * 0.55), 0.42 + puddle * 0.32, vJunction);
          float nightWeight = 1.0 - clamp(uDaylight * 0.78, 0.0, 0.78);
          vec3 auroraRefl = uAuroraTint * (0.045 + rutMask * 0.11 + uBeat * 0.04) * (0.55 + 0.45 * sin((vRoadWorld.x + vRoadWorld.y) * 0.16 + uTime * 1.3));
          vec2 toRoad = vRoadWorld - uVehiclePos.xz;
          float roadFwd = dot(toRoad, uVehicleDir);
          float roadLat = abs(toRoad.x * uVehicleDir.y - toRoad.y * uVehicleDir.x);
          float headBeam = smoothstep(-0.5, 2.2, roadFwd) * (1.0 - smoothstep(14.0, 34.0, roadFwd))
            * exp(-pow(roadLat / max(1.5, 1.35 + roadFwd * 0.23), 2.0));
          vec3 headRefl = vec3(1.0, 0.94, 0.78) * headBeam * (0.11 + rutMask * 0.16) * uHeadlight;
          float rearDist = dot(toRoad, -uVehicleDir);
          float brakeBeam = smoothstep(-0.6, 1.2, rearDist) * (1.0 - smoothstep(3.5, 11.5, rearDist)) * exp(-roadLat * roadLat * 0.38);
          vec3 tailRefl = vec3(0.95, 0.14, 0.22) * brakeBeam * (0.20 + uBraking * 0.64) * (0.55 + 0.45 * rutMask);
          // Approximate a broken reflection on the wet crust. Stretch the
          // highlights towards the viewer using the local road tangent.
          vec3 roadPos = vec3(vRoadWorld.x, vRoadY, vRoadWorld.y);
          vec3 viewRay = normalize(cameraPosition - roadPos);
          vec3 mirrorRay = reflect(-viewRay, normalize(cross(dFdx(roadPos), dFdy(roadPos))));
          float spill = 0.;
          float glitter = 0.;
          for (int i = 0; i < 4; ++i) {
            vec3 delta = uLamps[i].xyz - roadPos;
            float d2 = max(dot(delta,delta), 1.);
            float falloff = uLamps[i].w * max(0., 1. - d2 / 240.) / (1. + d2 * .048);
            float focus = max(0., dot(mirrorRay, delta * inversesqrt(d2)));
            float lobe = focus*focus;
            lobe *= lobe;
            lobe *= lobe;
            lobe *= lobe;
            spill += falloff * falloff;
            glitter += falloff * lobe * (.34 + .66 * lobe * lobe);
          }
          float glints = (.2 + .8 * rutMask) * (.28 + .96 * speckles + .48 * fineAgg);
          vec3 amber = vec3(1.,.61,.29) * spill * 1.65 + vec3(1.,.76,.49) * glitter * glints * 1.75;
          // Suppress the turquoise cast of the environment probe on icy ruts.
          float cyan=max(0.,gl_FragColor.g-mix(gl_FragColor.r,gl_FragColor.b,.56));
          gl_FragColor.rgb+=vec3(.27,-.78,.09)*cyan;
          gl_FragColor.rgb+=passingTruck(vRoadWorld,rutMask,speckles)*nightWeight;
          vec2 streetLight=sampleSnow(vRoadWorld);
          gl_FragColor.rgb *= 1. - .22*streetLight.g;
          amber+=vec3(.41,.235,.087)*streetLight.r*(.67+.64*rutMask);
          gl_FragColor.rgb += amber * (1. - smoothstep(.3, 1., uDaylight));
          gl_FragColor.rgb += (0.10 * auroraRefl + headRefl + 0.46 * tailRefl) * roadMask * nightWeight;
          #include <dithering_fragment>
          `,
        );
  };
  return material;
}

export function updateWinterRoad(
  material: THREE.MeshPhysicalMaterial,
  time: number,
  daylight: number,
  vehiclePos: THREE.Vector3,
  heading: number,
  braking: number,
  headlight: number,
  theme: HolidayThemeId,
  beat: number
): void {
  const u = material.userData.winterUniforms;
  if (!u) return;
  u.uTime.value = time;
  u.uDaylight.value = daylight;
  u.uVehiclePos.value.copy(vehiclePos);
  u.uVehicleDir.value.set(Math.sin(heading), -Math.cos(heading));
  u.uBraking.value = braking;
  u.uHeadlight.value = headlight;
  u.uBeat.value = beat;
  u.uAuroraTint.value.set(
    theme === 'cyber2099' ? '#3eeeff' : theme === 'nordic' ? '#7fd6ff' : '#3ce8b4'
  );
}

export const moonDirection = new THREE.Vector3(-0.29,0.22,-0.93).normalize();
export const marsDirection = new THREE.Vector3(0.46, 0.215, 0.86).normalize(); // Ecliptic SE/SSE sky

export function shapeChristmasSky(material: THREE.ShaderMaterial): void {
  const valley = new THREE.TextureLoader().load(valleyUrl, () => {
    material.uniforms.uValleyReady.value = 1;
  });
  valley.wrapS = THREE.MirroredRepeatWrapping;
  // The sky dome writes display RGB directly. Keep the WebP in that same space.
  valley.colorSpace = THREE.NoColorSpace;
  material.uniforms.uValleyReady = { value: 0 };
  material.uniforms.uValley = { value: valley };
  material.uniforms.uSkyGrain = { value: powderMap };
  material.uniforms.uSkyFilm = { value: 0 };
  material.uniforms.uMoonDirection = { value: moonDirection };
  material.uniforms.uMoonMap = { value: createMoonSurfaceTexture() };
  material.uniforms.uMoonPhase = { value: 0.5 };
  material.uniforms.uMarsDirection = { value: marsDirection.clone() };
  material.uniforms.uMarsMap = { value: createMarsSurfaceTexture() };
  material.uniforms.uMarsVis = { value: 0.92 };
  material.uniforms.uTopColor.value.set('#10173c');
  material.uniforms.uMidColor.value.set('#234c7c');
  material.uniforms.uHorizonColor.value.set('#5c638d');
  material.fragmentShader = material.fragmentShader
    .replace('float band1 = exp(-pow((y - (0.31 + w1)) * 7.8, 2.0));',
      'float band1 = exp(-pow((y - (0.16 + w1 * 0.7)) * 10.0, 2.0));')
    .replace('float band2 = exp(-pow((y - (0.43 + w2)) * 9.0, 2.0));',
      'float band2 = exp(-pow((y - (0.32 + w2 * 0.64)) * 11.0, 2.0));')
    .replace('gl_FragColor = vec4(col, 1.0);', /* glsl */`
      // Preserve the full aurora for the interactive spectacle.
      float dusk = (1.0 - smoothstep(0.38, 0.95, uDaylight)) * (1.0 - uSuperAurora);
      vec3 duskSky = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.27, y));
      col = mix(col, duskSky * 0.79 + col * 0.11, dusk * 0.96);
      vec2 wisps = vec2(az*3.0 + uTime*0.014, y*19.0);
      float cloud = winterNoise(wisps) * 0.72 + winterNoise(wisps*2.8) * 0.28;
      float cloudLayer = smoothstep(0.57,0.79,cloud) * exp(-pow((y-0.075)*15.0,2.0));
      col = mix(col, mix(vec3(0.42,0.35,0.57), vec3(0.84,0.89,0.98), uDaylight), cloudLayer*0.12);
      // Mirror four arcs around the horizon. Integer periods keep the north/south seam closed.
      if (uDaylight < .6 && uThemeMode < 1.5 && y < .48) {
        float arc = az * .636619772 + .61 + .085*sin(az*3.);
        float height = .071 + y*1.23 + .017*sin(az*5.) + .009*cos(az*9.);
        // Supply a continuous angular derivative across the atan wrap.
        vec2 dAz=vec2(dFdx(arc),dFdy(arc));
        dAz-=4.*round(dAz*.25);
        vec3 valley=textureGrad(uValley,vec2(arc,height),vec2(dAz.x,dFdx(height)),vec2(dAz.y,dFdy(height))).rgb;
        float veil = smoothstep(-.012,.076,y)*(1.-smoothstep(.3,.48,y));
        float aerial = .10 + .32*(1.-smoothstep(.02,.16,y));
        vec3 hills = mix(valley*vec3(.86,.89,.92),uHorizonColor,aerial*.62);
        hills *= mix(.59,1.,smoothstep(.0,.32,uDaylight));
        float cinemaSky = uSkyFilm*smoothstep(.20,.248,y);
        float mask = (1.-.94*uSuperAurora*smoothstep(.04,.2,y)*(1.-uSkyFilm)) * (1.-.78*cinemaSky);
        // Soft amber haze low over the valley, below the cinema surface.
        float mist = 1.-smoothstep(.01,.135,abs(y-.042));
        hills = mix(hills,vec3(.49,.356,.29),mist*.22*(1.-uSkyFilm));
        col = mix(col,hills,veil*mask*uValleyReady);
      }
      // Restore stars lost to the valley composite, without lighting the slopes.
      float openSky = smoothstep(.116,.179,y);
      float darkSky = 1.-smoothstep(.38,.86,uDaylight);
      float cinema = 1.-.94*uSkyFilm;
      col += skyStars * openSky * dusk * cinema * 1.16;
      if (y > .105 && y < .78 && darkSky > .001) {
        // Integer harmonics and circular sampling close the seam at +/- pi.
        float t = uTime*.115;
        float sweep = sin(az*3.+t);
        float curl = sin(az*8.-t*.72+1.6*sweep);
        float base = .173+.034*sweep+.023*curl+.008*sin(az*17.+t);
        float rise = y-base;
        float lean = az + y*.13 + .014*curl;
        vec2 ring = vec2(cos(lean),sin(lean));
        // Reuse the smooth and fine channels of the existing periodic texture.
        vec4 silk = texture2D(uSkyGrain,ring*1.35+vec2(t*.052,y*.12));
        float folds = smoothstep(.17,.8,silk.r+.08*curl);
        float rays = .70+.30*silk.a+.23*(silk.g-.5);
        float lower = smoothstep(-.032,.009,rise)*exp(-max(0.,rise)*12.);
        float hem = exp(-abs(rise)*59.);
        float high = y-(.219+.042*cos(az*4.-t*.91)+.025*curl);
        float veil = smoothstep(-.048,.024,high)*exp(-max(0.,high)*9.);
        float strength = (.63+.37*min(uAuroraBoost,2.1))*(.92+.08*sin(t*1.7+az*2.));
        vec3 mint = uThemeMode>1.5 ? vec3(.08,.84,1.) :
          (uThemeMode>.5 ? vec3(.12,.88,.94) : vec3(.12,1.,.51));
        vec3 lilac = uThemeMode>1.5 ? vec3(.98,.19,.68) : vec3(.64,.26,1.);
        vec3 glow = mix(mint,lilac,smoothstep(.02,.19,rise)) *
          (lower*(.31+.64*folds)*rays + hem*(.064+.099*folds));
        glow += mix(vec3(.12,.48,.96),lilac,.73+.25*curl) * veil * (.14+.34*(1.-folds))*rays;
        glow *= strength*nightVis*darkSky*openSky*cinema*(1.-.74*uSuperAurora);
        col += glow/(1.+glow*.82);
      }
      vec3 moonRight = normalize(cross(uMoonDirection, vec3(0.0,1.0,0.0)));
      vec3 moonUp = cross(moonRight,uMoonDirection);
      vec2 lunar = vec2(dot(dir,moonRight),dot(dir,moonUp)) / 0.028;
      float lunarRadius = length(lunar);
      if (dot(dir,uMoonDirection) > 0.0 && lunarRadius < 3.0) {
        float fullness = 0.5 - 0.5 * cos(uMoonPhase * 6.28318);
        float moonVis = (1.0 - uSkyFilm) * (0.38 + 0.62 * fullness) * (0.28 + 0.72 * nightVis);
        col += vec3(0.53,0.65,1.0) * exp(-lunarRadius*lunarRadius*0.85) * 0.44 * moonVis;
        if (lunarRadius < 1.0) {
          vec3 normal = vec3(lunar,sqrt(max(0.0,1.0-dot(lunar,lunar))));
          vec2 uv = vec2(0.5+atan(normal.x,normal.z)/6.28318,0.5+asin(normal.y)/3.14159);
          vec3 craters = texture2D(uMoonMap,uv).rgb;
          float phaseAngle = (0.5 - uMoonPhase) * 6.28318;
          vec3 moonSun = normalize(vec3(sin(phaseAngle), 0.16, cos(phaseAngle)));
          float light = mix(0.24, 1.0, smoothstep(-0.22, 0.26, dot(normal, moonSun)));
          vec3 disk = mix(vec3(0.59,0.65,0.8),vec3(1.0,0.95,0.86),craters.r)*light;
          float diskMask = (1.0-smoothstep(0.966,1.0,lunarRadius)) * (0.45 + 0.55 * nightVis);
          col = mix(col,disk,diskMask * (1.0 - uSkyFilm));
        }
      }
      // Red Planet Mars (magical Elon touch in upper winter sky with crisp desert basins & polar cap)
      if (uMarsVis > 0.02 && dot(dir, uMarsDirection) > 0.0) {
        vec3 marsRight = normalize(cross(uMarsDirection, vec3(0.0, 1.0, 0.0)));
        vec3 marsUp = cross(marsRight, uMarsDirection);
        vec2 marsCoord = vec2(dot(dir, marsRight), dot(dir, marsUp)) / 0.025;
        float marsRadius = length(marsCoord);
        if (marsRadius < 3.4) {
          float mVis = uMarsVis * (0.35 + 0.65 * nightVis);
          col += vec3(1.0, 0.45, 0.22) * exp(-marsRadius * marsRadius * 0.95) * 0.34 * mVis;
          if (marsRadius < 1.0) {
            vec3 mNormal = vec3(marsCoord, sqrt(max(0.0, 1.0 - dot(marsCoord, marsCoord))));
            vec2 mUv = vec2(fract(0.5 + atan(mNormal.x, mNormal.z) / 6.28318 + uTime * 0.008), 0.5 + asin(mNormal.y) / 3.14159);
            vec3 mTex = texture2D(uMarsMap, mUv).rgb;
            float basinNoise = winterNoise(vec2(mUv.x * 9.0, mUv.y * 5.0));
            vec3 surfaceCol = mix(mTex * vec3(0.72, 0.42, 0.34), mTex * vec3(1.18, 0.94, 0.80), basinNoise);
            float polarCap = smoothstep(0.78, 0.92, mNormal.y);
            surfaceCol = mix(surfaceCol, vec3(1.0, 0.95, 0.92), polarCap * 0.85);
            vec3 mSun = normalize(vec3(0.60, 0.28, 0.75));
            float mLit = mix(0.22, 1.08, smoothstep(-0.22, 0.38, dot(mNormal, mSun)));
            float limb = mix(0.68, 1.05, sqrt(max(0.0, 1.0 - dot(marsCoord, marsCoord))));
            vec3 mDisk = surfaceCol * mLit * limb;
            float mMask = (1.0 - smoothstep(0.92, 1.0, marsRadius)) * mVis;
            col = mix(col, mDisk, mMask);
          }
        }
      }
      gl_FragColor = vec4(col, 1.0);
    `);
  material.fragmentShader = 'uniform sampler2D uSkyGrain; uniform sampler2D uValley; uniform float uValleyReady; uniform float uSkyFilm; uniform vec3 uMoonDirection;\nuniform sampler2D uMoonMap;\nuniform float uMoonPhase;\nuniform vec3 uMarsDirection;\nuniform sampler2D uMarsMap;\nuniform float uMarsVis;\n' + snowNoise + material.fragmentShader;
}

const midnightHorizonTarget = new THREE.Color('#344572');
const workSkyColor = new THREE.Color();

export function applyChristmasSkyEnv(
  material: THREE.ShaderMaterial,
  env: EnvironmentState,
  live: LiveWorldState,
  beat: number,
  flightFactor: number,
  lightShow = 0
): void {
  const u = material.uniforms;
  u.uThemeMode.value = env.theme === 'cyber2099' ? 2.0 : env.theme === 'nordic' ? 1.0 : 0.0;
  u.uDaylight.value = env.daylightFactor;
  if (u.uMoonPhase) u.uMoonPhase.value = env.moonPhase;
  if (u.uMarsVis && u.uTime) {
    // Mars shines strongly (~70s visible, ~20s softly veiled) & slowly orbits ecliptic in world coordinates
    const wave = 0.5 + 0.5 * Math.sin(u.uTime.value * 0.07 + 1.05);
    u.uMarsVis.value = THREE.MathUtils.smoothstep(wave, 0.14, 0.42);
    const orbitAz = 2.66 + u.uTime.value * 0.0022;
    u.uMarsDirection.value.set(Math.sin(orbitAz), 0.215, -Math.cos(orbitAz)).normalize();
  }
  u.uAuroraBoost.value =
    THREE.MathUtils.clamp(live.auroraLiveBoost, 0.9, 1.7) * 1.12 +
    beat * 0.45 +
    flightFactor * 0.55 +
    lightShow * 1.6;
  u.uTopColor.value.set(env.skyTopColor);
  u.uMidColor.value.set(env.skyMidColor);
  workSkyColor.set(env.skyHorizonColor);
  if (env.theme === 'classic' && env.effectiveSky === 'midnight') {
    workSkyColor.lerp(midnightHorizonTarget, 0.38);
  }
  u.uHorizonColor.value.copy(workSkyColor);
}
