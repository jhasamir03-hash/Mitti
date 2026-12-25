import * as THREE from 'three'

/** uniforms shared by every terrain material */
export const shared = {
  uTime: { value: 0 },
  /** strength of the light the player holds */
  uHeld: { value: 0 },
  uSky: { value: new THREE.Color(0.5, 0.7, 1) },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uSunGlow: { value: 1 },
}

const VERT_HEAD = `#include <common>
attribute vec4 aLight;
attribute vec4 aTint;
varying vec4 vL;
varying vec3 vTint;
varying vec3 vWp;
uniform float uTime;`

const LIGHT = `
  float lit = vL.x * vL.x * 0.75 + vL.x * 0.25;
  float held = uHeld * pow(clamp(1.0 - length(vViewPosition) / 13.0, 0.0, 1.0), 1.6);
  float lamp = max(vL.y * vL.y, held);
  reflectedLight.directDiffuse *= smoothstep(0.35, 0.95, vL.x) * mix(1.0, vL.z, 0.35);
  reflectedLight.indirectDiffuse *= lit * vL.z;
  reflectedLight.indirectDiffuse += diffuseColor.rgb * (vec3(1.15, 0.72, 0.38) * lamp + vec3(0.022, 0.024, 0.032)) * vL.z;`

function patch(m: THREE.MeshLambertMaterial, water: boolean) {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared)
    s.vertexShader = s.vertexShader.replace('#include <common>', VERT_HEAD).replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vL = aLight; vTint = aTint.rgb;
      vec3 wp = (modelMatrix * vec4(position, 1.0)).xyz;
      ${water
        ? `transformed.y += aLight.w * (sin(wp.x * 0.9 + uTime * 1.3) + sin(wp.z * 1.1 + uTime * 1.7)) * 0.035;`
        : `transformed.x += aLight.w * sin(uTime * 1.6 + wp.x * 0.7 + wp.z * 0.5 + wp.y * 0.4) * 0.09;
           transformed.z += aLight.w * cos(uTime * 1.3 + wp.z * 0.8 + wp.x * 0.3) * 0.06;`}
      vWp = wp;`,
    )
    let f = s.fragmentShader.replace(
      '#include <common>',
      `#include <common>
      varying vec4 vL; varying vec3 vTint; varying vec3 vWp;
      uniform float uTime; uniform float uHeld; uniform vec3 uSky; uniform vec3 uSunDir; uniform float uSunGlow;`,
    )
    if (!water)
      f = f.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        if (diffuseColor.a < 0.5) discard;
        diffuseColor.rgb *= mix(vec3(1.0), vTint, clamp((1.0 - diffuseColor.a) * 4.64, 0.0, 1.0));
        diffuseColor.a = 1.0;`,
      )
    f = f.replace('#include <aomap_fragment>', LIGHT)
    if (water)
      f = f.replace(
        '#include <opaque_fragment>',
        `vec3 V = normalize(cameraPosition - vWp);
        vec2 r = vec2(sin(vWp.x * 1.7 + uTime * 1.4) + sin(vWp.z * 2.9 - uTime * 1.9), cos(vWp.z * 1.9 + uTime * 1.2) + sin(vWp.x * 3.3 + uTime * 2.1)) * 0.045;
        vec3 N = normalize(vec3(r.x, 1.0, r.y));
        float fres = pow(1.0 - abs(dot(V, N)), 3.0);
        float open = vL.x * vL.x;
        outgoingLight = mix(outgoingLight, uSky * open, fres * 0.75);
        outgoingLight += vec3(1.0, 0.86, 0.6) * pow(max(dot(reflect(-V, N), uSunDir), 0.0), 160.0) * uSunGlow * open * 1.6;
        diffuseColor.a = mix(0.7, 0.96, fres);
        #include <opaque_fragment>`,
      )
    s.fragmentShader = f
  }
  m.customProgramCacheKey = () => (water ? 'mitti-water' : 'mitti-terrain')
}

export function makeMaterials(atlas: THREE.Texture) {
  // alphaTest here is for the shadow pass; the terrain shader discards on its own
  const terrain = new THREE.MeshLambertMaterial({ map: atlas, alphaTest: 0.5 })
  patch(terrain, false)
  const water = new THREE.MeshLambertMaterial({ map: atlas, transparent: true, side: THREE.DoubleSide, depthWrite: false })
  patch(water, true)
  return { terrain, water }
}
