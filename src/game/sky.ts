import * as THREE from 'three'
import { shared } from './materials'
import { hash2, lerp, rng, smooth } from './noise'

/** one full day and night, in seconds */
export const DAY = 1200

const C = (h: string) => new THREE.Color(h)
const DAY_TOP = C('#3f86cf'), DAY_LOW = C('#b9d9ea'), NIGHT_TOP = C('#070b1f'), NIGHT_LOW = C('#18213f'), DUSK = C('#f08a4b'), DUSK_TOP = C('#51508f')
const NETHER_TOP = C('#1c0707'), NETHER_LOW = C('#55180f'), END_TOP = C('#090514'), END_LOW = C('#1d1034')
const tmp = new THREE.Color(), arr = { r: 0, g: 0, b: 0 }

export class Sky {
  readonly group = new THREE.Group()
  readonly light = new THREE.DirectionalLight('#fff', 2)
  readonly hemi = new THREE.HemisphereLight('#fff', '#8a7560', 1.5)
  /** 0 at night, 1 in full day */
  day = 1
  private dome: THREE.ShaderMaterial
  private sun: THREE.Mesh
  private moon: THREE.Mesh
  private stars: THREE.Points
  private clouds: THREE.Mesh
  private top = new THREE.Color()
  private low = new THREE.Color()
  private dir = new THREE.Vector3()

  constructor(private fog: THREE.Fog) {
    const vec = () => ({ value: new THREE.Vector3() })
    // The dome writes display colours directly, matching how three.js applies fog after colour conversion.
    this.dome = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, toneMapped: false,
      uniforms: { top: vec(), low: vec(), glow: vec(), sun: vec(), amt: { value: 0 } },
      vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: `uniform vec3 top, low, glow, sun; uniform float amt; varying vec3 d;
        void main(){ vec3 n = normalize(d); float h = clamp(n.y, 0., 1.);
          vec3 c = mix(low, top, pow(h, .55));
          float s = max(dot(n, normalize(sun)), 0.);
          c = mix(c, glow, amt * pow(s, 3.) * (1. - smoothstep(0.02, .55, h)) * smoothstep(-.05, .06, n.y));
          c += glow * pow(s, 60.) * .35 * step(-0.1, sun.y);
          gl_FragColor = vec4(c, 1.); }`,
    })
    const dome = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 20), this.dome)
    dome.renderOrder = -10
    const disc = (paint: (g: CanvasRenderingContext2D) => void, size: number) => {
      const cv = document.createElement('canvas')
      cv.width = cv.height = 128
      paint(cv.getContext('2d')!)
      const t = new THREE.CanvasTexture(cv)
      t.colorSpace = THREE.SRGBColorSpace
      const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, depthTest: true, fog: false }))
      m.renderOrder = 3
      return m
    }
    this.sun = disc((g) => {
      const q = g.createRadialGradient(64, 64, 10, 64, 64, 64)
      q.addColorStop(0, 'rgba(255,252,232,1)')
      q.addColorStop(0.36, 'rgba(255,244,196,1)')
      q.addColorStop(0.42, 'rgba(255,220,130,.42)')
      q.addColorStop(1, 'rgba(255,196,90,0)')
      g.fillStyle = q
      g.fillRect(0, 0, 128, 128)
    }, 8.5)
    this.moon = disc((g) => {
      g.fillStyle = '#e9ecf6'
      g.beginPath()
      g.arc(64, 64, 34, 0, 7)
      g.fill()
      g.fillStyle = '#c4cadd'
      for (const [x, y, r] of [[52, 54, 8], [76, 70, 10], [60, 82, 5], [78, 48, 5]]) {
        g.beginPath()
        g.arc(x, y, r, 0, 7)
        g.fill()
      }
      // crescent shadow
      g.globalCompositeOperation = 'destination-out'
      g.beginPath()
      g.arc(82, 54, 27, 0, 7)
      g.fill()
    }, 6.5)
    const r = rng(12), p = new Float32Array(900 * 3)
    for (let i = 0; i < 900; i++) {
      const y = r() * 2 - 1, a = r() * 6.283, q = Math.sqrt(1 - y * y)
      p.set([Math.cos(a) * q * 9, y * 9, Math.sin(a) * q * 9], i * 3)
    }
    const sg = new THREE.BufferGeometry()
    sg.setAttribute('position', new THREE.BufferAttribute(p, 3))
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: '#f6f0dc', size: 1.8, sizeAttenuation: false, transparent: true, depthWrite: false, depthTest: true, fog: false }))
    this.stars.renderOrder = -9

    // soft clouds: tiling noise on one large sheet
    const N = 256, cv = document.createElement('canvas')
    cv.width = cv.height = N
    const g = cv.getContext('2d')!, img = g.createImageData(N, N)
    const vn = (x: number, y: number, per: number, s: number) => {
      const X = (x / N) * per, Y = (y / N) * per, xi = Math.floor(X), yi = Math.floor(Y)
      const h = (a: number, b: number) => hash2(a % per, b % per, s)
      const u = smooth(0, 1, X - xi), v = smooth(0, 1, Y - yi)
      return lerp(lerp(h(xi, yi), h(xi + 1, yi), u), lerp(h(xi, yi + 1), h(xi + 1, yi + 1), u), v)
    }
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const n = vn(x, y, 6, 1) * 0.5 + vn(x, y, 12, 2) * 0.27 + vn(x, y, 24, 3) * 0.15 + vn(x, y, 48, 4) * 0.08
        const a = smooth(0.5, 0.72, n), o = (y * N + x) * 4
        img.data[o] = img.data[o + 1] = img.data[o + 2] = 255 - a * 22
        img.data[o + 3] = a * 215
      }
    g.putImageData(img, 0, 0)
    const ct = new THREE.CanvasTexture(cv)
    ct.wrapS = ct.wrapT = THREE.RepeatWrapping
    ct.repeat.set(3, 3)
    ct.colorSpace = THREE.SRGBColorSpace
    this.clouds = new THREE.Mesh(
      new THREE.CircleGeometry(620, 40).rotateX(Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: ct, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide }),
    )
    this.clouds.renderOrder = 1
    this.group.add(dome, this.stars, this.sun, this.moon)
    const cam = this.light.shadow.camera
    cam.near = 1
    cam.far = 220
    this.light.shadow.bias = -0.0006
    this.light.shadow.normalBias = 0.05
    this.setShadow(1024, 42)
  }
  attach(scene: THREE.Scene) {
    scene.add(this.group, this.clouds, this.light, this.light.target, this.hemi)
  }
  setShadow(size: number, extent: number) {
    const s = this.light.shadow, c = s.camera
    s.mapSize.set(size, size)
    s.map?.dispose()
    s.map = null
    c.left = c.bottom = -extent
    c.right = c.top = extent
    c.updateProjectionMatrix()
  }

  /** t: 0 = sunrise, 0.25 = noon, 0.5 = sunset, 0.75 = midnight */
  update(t: number, cam: THREE.Vector3, focus: THREE.Vector3, view: number, under: boolean, dim: 'overworld' | 'nether' | 'end' = 'overworld') {
    const put = (u: string, c: THREE.Color) => {
      c.getRGB(arr as unknown as THREE.RGB, THREE.SRGBColorSpace)
      ;(this.dome.uniforms[u].value as THREE.Vector3).set(arr.r, arr.g, arr.b)
    }
    const a = t * Math.PI * 2, alt = Math.sin(a)
    this.dir.set(Math.cos(a), alt, 0.35).normalize()
    this.group.position.copy(cam)
    this.sun.lookAt(cam)
    this.moon.lookAt(cam)
    this.stars.rotation.set(0.35, 0, a)
    const L = this.light
    // snap the shadow frustum so edges stay still while walking
    const snap = 2
    const fx = Math.round(focus.x / snap) * snap, fy = Math.round(focus.y / snap) * snap, fz = Math.round(focus.z / snap) * snap
    L.target.position.set(fx, fy, fz)

    if (dim !== 'overworld') {
      const nether = dim === 'nether'
      this.sun.visible = false
      this.moon.visible = false
      this.clouds.visible = false
      this.stars.visible = !nether
      this.day = nether ? 0.22 : 0.14
      this.top.copy(nether ? NETHER_TOP : END_TOP)
      this.low.copy(nether ? NETHER_LOW : END_LOW)
      put('top', this.top)
      put('low', this.low)
      put('glow', tmp.copy(this.low))
      ;(this.dome.uniforms.sun.value as THREE.Vector3).set(0.15, 1, 0.1)
      this.dome.uniforms.amt.value = 0
      if (nether) {
        this.fog.color.set('#3c110d')
        this.fog.near = view * 0.32
        this.fog.far = view * 0.86
        L.color.set('#ffc29a')
        L.intensity = 1.4
        L.position.set(fx + 14, fy + 52, fz + 10)
        this.hemi.color.set('#e09a72')
        this.hemi.groundColor.set('#43170f')
        this.hemi.intensity = 1.15
        shared.uSky.value.set('#5a1a12')
        shared.uSunDir.value.set(0.2, 1, 0.15).normalize()
        shared.uSunGlow.value = 0.15
      } else {
        this.fog.color.set('#140c24')
        this.fog.near = view * 0.45
        this.fog.far = view
        L.color.set('#b9a8ff')
        L.intensity = 0.85
        L.position.set(fx + 12, fy + 60, fz + 18)
        this.hemi.color.set('#8a78c2')
        this.hemi.groundColor.set('#170e26')
        this.hemi.intensity = 0.85
        shared.uSky.value.set('#22143a')
        shared.uSunDir.value.set(0.15, 1, 0.2).normalize()
        shared.uSunGlow.value = 0
      }
      ;(this.stars.material as THREE.PointsMaterial).opacity = nether ? 0 : 0.85
      if (under) {
        this.fog.color.set(nether ? '#5a1408' : '#1d1030')
        this.fog.near = 0.5
        this.fog.far = 20
      }
      return
    }

    this.sun.visible = true
    this.moon.visible = true
    this.clouds.visible = true
    this.stars.visible = true
    this.day = smooth(-0.14, 0.2, alt)
    const dusk = 1 - smooth(0.0, 0.42, Math.abs(alt - 0.02))
    this.top.copy(NIGHT_TOP).lerp(DAY_TOP, this.day).lerp(DUSK_TOP, dusk * 0.45)
    this.low.copy(NIGHT_LOW).lerp(DAY_LOW, this.day).lerp(DUSK, dusk * 0.42)
    put('top', this.top)
    put('low', this.low)
    put('glow', tmp.copy(DUSK).lerp(DAY_LOW, this.day * (1 - dusk)))
    ;(this.dome.uniforms.sun.value as THREE.Vector3).copy(this.dir)
    this.dome.uniforms.amt.value = dusk
    if (under) {
      this.fog.color.set('#1d5f7c').multiplyScalar(0.25 + this.day * 0.75)
      this.fog.near = 0.5
      this.fog.far = 20
    } else {
      this.fog.color.copy(this.low)
      this.fog.near = view * 0.55
      this.fog.far = view
    }
    this.sun.position.copy(this.dir).multiplyScalar(500)
    this.moon.position.copy(this.dir).multiplyScalar(-500)
    ;(this.stars.material as THREE.PointsMaterial).opacity = (1 - this.day) ** 2
    const cm = this.clouds.material as THREE.MeshBasicMaterial
    cm.color.set('#fff').lerp(DUSK, dusk * 0.5).multiplyScalar(0.1 + this.day * 0.9)
    this.clouds.position.set(cam.x, 128, cam.z)
    const drift = shared.uTime.value * 1.1
    cm.map!.offset.set(((cam.x + drift) / 1240) * 3, (-cam.z / 1240) * 3)

    const isSun = alt > -0.02
    L.color.set(isSun ? '#fff1d8' : '#8fa8e6').lerp(DUSK, isSun ? dusk * 0.6 : 0)
    L.intensity = isSun ? smooth(-0.02, 0.22, alt) * 2.5 : smooth(0.02, 0.25, -alt) * 0.38
    L.position.copy(this.dir).multiplyScalar(isSun ? 100 : -100).add(L.target.position)
    this.hemi.color.copy(this.top).lerp(tmp.set('#ffffff'), 0.5)
    this.hemi.groundColor.set('#8a7560')
    this.hemi.intensity = 0.34 + this.day * 1.35
    shared.uSky.value.copy(this.low).lerp(this.top, 0.35)
    shared.uSunDir.value.copy(this.dir).multiplyScalar(isSun ? 1 : -1)
    shared.uSunGlow.value = isSun ? this.day : 0.25
  }
}
