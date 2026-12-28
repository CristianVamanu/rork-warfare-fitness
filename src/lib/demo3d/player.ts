// From talktofit-3d-exercises, MIT License, Copyright (c) 2026 Mustafa Cihat Aykas. See public/demo3d/LICENSE.txt.
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { Library, type Asset, type Framing, type Header, type ReadFile, type Sex } from './asset'
import { paintMuscles, paintSpot } from './paint'
import { Skin, type Weights } from './skin'

export { Library, readClip } from './asset'
export type { ClipHeader, Framing, Header, RigHeader, Sex } from './asset'
export { Skin } from './skin'
export type { Weights } from './skin'

export interface Mistake {
  /** The form to show, for example "tempo". */
  id: string
  /** The part of the body to look at, for example "elbow". */
  region: string
}

export interface PlayerOptions {
  /** Address of the data folder. */
  data: string
  /** Colour of the working muscles. */
  accent?: THREE.ColorRepresentation
  background?: THREE.ColorRepresentation | null
  onFrame?: (frame: number) => void
  /** A click on the body: 1 is the first muscle, 0 is none. */
  onMuscle?: (muscle: number) => void
  /** Reads a data file. By default it is fetched from `data`. */
  read?: ReadFile
  /** Shared by several players, so nothing is fetched twice. */
  library?: Library
  /** The place of the ring on the floor, whenever it changes. */
  onRing?: (ring: { left: number; top: number; width: number; height: number } | null) => void
  /** The member turned or zoomed the view, or it is back where it opened. */
  onTurned?: (turned: boolean) => void
  /** Space in pixels to leave free around the body and the machine. */
  inset?: { top: number; bottom: number; side: number }
}

const FOV = 6
const GOOD = 0x03d173
const BAD = 0xff2417
const STEEL = [0xd4dcde, 0xbac1c2]
const ease = (t: number) => t * t * (3 - 2 * t)
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches

interface View {
  target: THREE.Vector3
  /** From the target to the camera, one unit long. */
  from: THREE.Vector3
  distance: number
}

interface Loaded {
  skin: Skin
  group: THREE.Group
  body: THREE.BufferGeometry
  props: [joint: number | null, object: THREE.Object3D][]
  parts: THREE.Mesh[]
  rigid: THREE.Mesh[]
}

/** Plays one exercise at a time in a canvas. */
export class ExercisePlayer {
  readonly library: Library
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 200)
  private readonly controls: OrbitControls
  private readonly size: ResizeObserver
  private readonly paint = {
    tint: { value: new THREE.Color() },
    bias: { value: 0 },
    gain: { value: 0 },
    most: { value: 0 },
  }
  private readonly accent = new THREE.Color()
  private readonly skins = new Map<Sex, Promise<THREE.Texture>>()
  private loaded: Loaded | null = null
  private request: AbortController | null = null
  private raf = 0
  private last = 0
  private clock = 0
  private running = true
  private weights: Weights = { good: 1 }
  private change: { from: Weights; to: string; time: number } | null = null
  private home: View | null = null
  private turned = false
  private settle: { from: THREE.Spherical; time: number } | null = null
  private opacity: number[] = []
  private muscle = 0
  private mistake: Mistake | null = null
  private wrong = false
  speed = 1
  private points: number[] | null = null
  private footprint: [number, number, number] = [0, 0, 0.5]
  /** Two lights behind the body. They take the theme colour. */
  private readonly rim = [-1, 1].map(() => new THREE.DirectionalLight(0xffffff, 2.6))

  constructor(
    readonly canvas: HTMLCanvasElement,
    /** The callbacks may be changed when the player gets a new place on the page. */
    readonly options: PlayerOptions,
  ) {
    this.library = options.library ?? new Library(options.data.replace(/\/$/, ''), options.read)
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio))
    this.setColors(options.accent ?? 0xff5a4e, options.background ?? null)
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xb9c3cf, 0.85))
    for (const [strength, ...at] of [[2.5, -2.5, 5, 3.5], [0.5, 2, 2, -3], [0.3, 1, 0, 2]]) {
      const light = new THREE.DirectionalLight(0xffffff, strength)
      light.position.set(at[0], at[1], at[2])
      this.scene.add(light)
    }
    for (const light of this.rim) this.scene.add(light)
    this.controls = new OrbitControls(this.camera, canvas)
    this.controls.enablePan = false
    this.controls.addEventListener('change', () => this.wake())
    // Only a hand on it fires 'start'; a plain tap does not turn anything.
    this.controls.addEventListener('end', () => {
      const home = this.home
      if (!home || this.settle) return
      const at = this.camera.position.clone().sub(this.controls.target)
      const turn = at.angleTo(home.from)
      this.moved(turn > 0.02 || Math.abs(at.length() / home.distance - 1) > 0.02)
    })
    this.size = new ResizeObserver(() => this.resize())
    this.size.observe(canvas)
    let down = [0, 0]
    canvas.addEventListener('pointerdown', (e) => (down = [e.clientX, e.clientY]))
    canvas.addEventListener('pointerup', (e) => {
      if (Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 5) this.pick(e)
    })
  }

  /** The phone took the 3D view away (it does, in the background). */
  get lost() {
    return this.renderer.getContext().isContextLost()
  }

  get playing() {
    return this.running
  }

  get frame() {
    return Math.floor(this.clock)
  }

  get frames() {
    return this.loaded?.skin.frames ?? 0
  }

  get fps() {
    return this.loaded?.skin.clip.header.fps ?? 30
  }

  /** `opacity` is the strength of each muscle of the clip, from 0 to 1. */
  /**
   * `points` are the outermost points of the body and the machine over the
   * whole movement, right and wrong (see survey). One camera spot that
   * holds them all means nothing is cut off and the camera never jumps.
   */
  async load(id: string, sex: Sex, opacity: number[] = [], points: number[] | null = null) {
    this.request?.abort()
    const request = (this.request = new AbortController())
    const clip = await this.library.clip(id, sex)
    if (request.signal.aborted) return false
    const { rig, prop, stationary, pieces = [], rigid = [] } = clip.header
    const [bones, moving, fixed, texture, ...machine] = await Promise.all([
      this.library.rig(rig),
      prop ? this.library.equipment(prop) : null,
      stationary ? this.library.equipment(stationary) : null,
      this.texture(sex),
      ...[...pieces.map(([name]) => name), ...rigid].map((name) => this.library.equipment(name)),
    ])
    if (request.signal.aborted) return false
    const skin = new Skin(clip, bones)
    // The last exercise goes only once this one is drawn: they share compiled shaders, and those are slow to make again.
    const before = this.loaded
    if (before) this.scene.remove(before.group)

    const group = new THREE.Group()
    const body = new THREE.BufferGeometry()
    const count = skin.weld.length
    for (const [name, size] of [['position', 3], ['normal', 3], ['paint', 1]] as const) {
      body.setAttribute(name, new THREE.BufferAttribute(new Float32Array(count * size), size))
    }
    body.setAttribute('uv', new THREE.BufferAttribute(bones.array('uv', Uint16Array), 2, true))
    body.setIndex(new THREE.BufferAttribute(skin.indices, 1))
    const figure = new THREE.Mesh(body, this.skinMaterial(texture))
    figure.frustumCulled = false
    group.add(figure)

    if (fixed) group.add(equipment(fixed))
    const props: Loaded['props'] = []
    if (moving) {
      const mesh = equipment(moving)
      const joints = skin.propJoints.length ? skin.propJoints : [null]
      joints.forEach((joint, i) => props.push([joint, i ? mesh.clone() : mesh]))
      group.add(...props.map(([, object]) => object))
    }
    const parts: THREE.Mesh[] = []
    for (const part of clip.header.parts ?? []) {
      const mesh = primitive(part)
      group.add(mesh)
      if (part.length === 4) parts.push(mesh)
      else stretch(mesh, part, 4)
    }
    machine.forEach((asset, i) => {
      const mesh = equipment(asset)
      if (i < pieces.length) place(mesh, pieces[i].slice(1) as number[], 0)
      group.add(mesh)
    })
    const turning = rigid.length ? (group.children.slice(-rigid.length) as THREE.Mesh[]) : []
    if (clip.header.water) group.add(surface(clip.header.water))
    if (clip.header.shadows && !clip.header.water) group.add(floor(clip.header.shadows))
    this.scene.add(group)
    this.loaded = { skin, group, body, props, parts, rigid: turning }

    this.points = points
    this.last = 0
    this.weights = { good: 1 }
    this.change = this.mistake = null
    this.wrong = false
    this.muscle = 0
    this.opacity = opacity.map((o) => 0.35 + 0.65 * o)
    this.home = this.view(clip.header.camera)
    this.look(this.home)
    this.draw()
    this.repaint()
    if (before) {
      this.renderer.render(this.scene, this.camera)
      discard(before.group)
    }
    this.wake()
    return true
  }

  /** Fetch an exercise ahead of time, so that showing it does not wait for the network. */
  async prime(id: string, sex: Sex) {
    await Promise.all([this.library.prime(id, sex), this.texture(sex)])
  }

  /** Stop, keeping the 3D view itself for the next exercise. */
  park() {
    this.request?.abort()
    this.points = null
    this.home = null
    this.settle = null
    this.turned = false
    this.controls.enabled = true
    this.last = 0
    cancelAnimationFrame(this.raf)
    this.raf = 0
  }

  /** Back to the view it opened with, zoom included. */
  reset() {
    if (!this.home) return
    if (still()) { this.look(this.home); this.moved(false); this.wake(); return }
    const from = this.camera.position.clone().sub(this.controls.target)
    this.controls.enabled = false
    this.settle = { from: new THREE.Spherical().setFromVector3(from), time: 0 }
    this.wake()
  }

  private moved(turned: boolean) {
    if (turned === this.turned) return
    this.turned = turned
    this.options.onTurned?.(turned)
  }

  play() {
    this.running = true
    this.wake()
  }

  pause() {
    this.running = false
    this.wake()
  }

  seek(frame: number) {
    if (!this.frames) return
    this.clock = ((Math.round(frame) % this.frames) + this.frames) % this.frames
    this.draw()
    this.wake()
  }

  /** Show one muscle, or all of them with 0. */
  select(muscle: number) {
    this.muscle = muscle
    this.repaint()
    this.wake()
  }

  /** Move to a mistake and mark its place. `wrong` picks the mistake or the good form. */
  compare(mistake: Mistake | null, wrong = true) {
    if (!this.loaded) return
    this.mistake = mistake
    this.wrong = Boolean(mistake) && wrong
    const to = this.wrong ? mistake!.id : 'good'
    if (still()) {
      this.change = null
      this.weights = { [to]: 1 }
      this.draw()
    } else if (this.weights[to] !== 1) {
      this.change = { from: { ...this.weights }, to, time: 0 }
    } else {
      this.change = null
    }
    this.repaint()
    this.wake()
  }

  setColors(accent: THREE.ColorRepresentation, background: THREE.ColorRepresentation | null, rim = accent) {
    this.accent.set(accent)
    for (const light of this.rim) light.color.set(rim)
    this.scene.background = background === null ? null : new THREE.Color(background)
    this.repaint()
    this.wake()
  }

  dispose() {
    this.request?.abort()
    cancelAnimationFrame(this.raf)
    this.size.disconnect()
    this.controls.dispose()
    this.clear()
    for (const skin of this.skins.values()) void skin.then((t) => t.dispose())
    this.renderer.dispose()
    this.renderer.forceContextLoss()
  }

  private clear() {
    if (!this.loaded) return
    this.scene.remove(this.loaded.group)
    discard(this.loaded.group)
    this.loaded = null
  }

  private texture(sex: Sex) {
    let skin = this.skins.get(sex)
    if (!skin) {
      skin = new THREE.TextureLoader().loadAsync(this.library.skin(sex)).then((texture) => {
        texture.colorSpace = THREE.SRGBColorSpace
        // The rigs count v from the top of the picture.
        texture.flipY = false
        texture.needsUpdate = true
        texture.anisotropy = 4
        return texture
      })
      skin.catch(() => this.skins.delete(sex))
      this.skins.set(sex, skin)
    }
    return skin
  }

  private skinMaterial(map: THREE.Texture) {
    const material = new THREE.MeshStandardMaterial({ map, color: 0xcad5e1, roughness: 0.6, side: THREE.DoubleSide })
    material.onBeforeCompile = (shader) => {
      for (const [name, uniform] of Object.entries(this.paint)) shader.uniforms['paint_' + name] = uniform
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float paint;\nvarying float vPaint;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPaint = paint;')
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nvarying float vPaint;\nuniform vec3 paint_tint;\nuniform float paint_bias, paint_gain, paint_most;',
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          float mark = smoothstep(0.0, 1.0, clamp(paint_bias + vPaint * paint_gain, 0.0, 1.0));
          diffuseColor.rgb = mix(diffuseColor.rgb, paint_tint, paint_most * mark);`,
        )
    }
    return material
  }

  private repaint() {
    if (!this.loaded) return
    const { skin, body } = this.loaded
    const radius = this.mistake && skin.clip.header.guides?.[this.mistake.id]?.radius
    const spot = this.mistake && radius ? paintSpot(skin, this.mistake.region, radius) : null
    // Right form: the working muscles go green too, with the spot to watch brightest.
    const good = spot && !this.wrong ? paintMuscles(skin, this.opacity, 0) : null
    const weights = spot && good ? spot.map((w, i) => Math.max(w, good[i] * 0.55)) : spot ?? paintMuscles(skin, this.opacity, this.muscle)
    const { tint, bias, gain, most } = this.paint
    if (spot) {
      tint.value.set(this.wrong ? BAD : GOOD)
      most.value = 0.9
      bias.value = 0
      gain.value = 1.2
    } else {
      tint.value.copy(this.accent)
      most.value = 0.95
      bias.value = 0
      gain.value = 1
    }
    const paint = body.getAttribute('paint') as THREE.BufferAttribute
    skin.weld.forEach((id, i) => paint.setX(i, weights[id]))
    paint.needsUpdate = true
  }

  private draw() {
    if (!this.loaded) return
    const { skin, body, props, parts, rigid } = this.loaded
    skin.pose(this.frame, this.weights)
    const position = body.getAttribute('position').array as Float32Array
    const normal = body.getAttribute('normal').array as Float32Array
    for (let i = 0; i < skin.weld.length; i++) {
      const k = 3 * skin.weld[i]
      for (let c = 0; c < 3; c++) {
        position[3 * i + c] = skin.points[k + c]
        normal[3 * i + c] = skin.normals[k + c]
      }
    }
    body.getAttribute('position').needsUpdate = true
    body.getAttribute('normal').needsUpdate = true
    for (const [joint, object] of props) {
      if (joint === null) object.position.copy(skin.bar)
      else skin.hold(joint, object.position, object.quaternion)
    }
    parts.forEach((part, i) => stretch(part, skin.ends, 6 * i))
    rigid.forEach((part, i) => place(part, skin.places, 7 * i))
    this.options.onFrame?.(this.frame)
  }

  private wake() {
    this.raf ||= requestAnimationFrame((time) => this.tick(time))
  }

  private tick(time: number) {
    this.raf = 0
    // A tab in the background must not jump ahead when it comes back.
    const dt = Math.min(1 / 12, this.last ? (time - this.last) / 1000 : 0)
    this.last = time
    let stale = false
    if (this.loaded) {
      if (this.change) {
        const change = this.change
        change.time += dt
        const t = Math.min(1, change.time / 0.6)
        this.weights = Object.fromEntries(Object.entries(change.from).map(([k, w]) => [k, w * (1 - ease(t))]))
        this.weights[change.to] = (this.weights[change.to] ?? 0) + ease(t)
        if (t === 1) {
          this.weights = { [change.to]: 1 }
          this.change = null
        }
        stale = true
      }
      if (this.running) {
        const before = this.frame
        const rush = this.loaded.skin.rushes ? (this.weights.tempo ?? 0) : 0
        this.clock = (this.clock + dt * this.fps * this.speed * (1 + rush)) % this.frames
        stale ||= before !== this.frame
      }
      if (stale) this.draw()
    }
    if (this.settle && this.home) {
      this.settle.time += dt
      const t = Math.min(1, this.settle.time / 0.35)
      const to = new THREE.Spherical().setFromVector3(this.home.from.clone().multiplyScalar(this.home.distance))
      const { radius, phi, theta } = this.settle.from
      // The short way round.
      const turn = Math.atan2(Math.sin(to.theta - theta), Math.cos(to.theta - theta))
      const k = ease(t)
      const at = new THREE.Spherical(radius + (to.radius - radius) * k, phi + (to.phi - phi) * k, theta + turn * k)
      this.controls.target.copy(this.home.target)
      this.camera.position.setFromSpherical(at).add(this.home.target)
      this.camera.lookAt(this.home.target)
      if (t === 1) {
        this.settle = null
        this.look(this.home)
        this.controls.enabled = true
        this.moved(false)
      }
    }
    const { x, z } = this.camera.position
    const d = Math.hypot(x, z) || 1
    this.rim.forEach((light, i) => {
      const side = i ? 3.6 : -3.6
      light.position.set((-x * 5 + z * side) / d, 1.8, (-z * 5 - x * side) / d)
    })
    this.renderer.render(this.scene, this.camera)
    if (this.loaded && (this.running || this.change || this.settle)) this.wake()
    else this.last = 0
  }

  private view({ center, from, height, width }: Framing): View {
    const target = new THREE.Vector3(...center)
    const out = new THREE.Vector3(...from).normalize()
    const half = Math.tan(THREE.MathUtils.degToRad(FOV / 2))
    const { clientWidth: w, clientHeight: h } = this.canvas
    if (!this.points?.length || !w || !h) return { target, from: out, distance: Math.max(height, width / this.camera.aspect) / (2 * half) }
    const { top, bottom, side } = this.options.inset ?? { top: 16, bottom: 40, side: 10 }
    // Slope of the view on each side, less the free space.
    const [x, t, b] = [half * this.camera.aspect * (1 - (2 * side) / w), half * (1 - (2 * top) / h), half * (1 - (2 * bottom) / h)]
    let [right, left, high, low] = [-Infinity, Infinity, -Infinity, Infinity]
    for (let i = 0; i < this.points.length; i += 3) {
      const [u, v, near] = [this.points[i], this.points[i + 1], this.points[i + 2]]
      right = Math.max(right, u + near * x)
      left = Math.min(left, u - near * x)
      high = Math.max(high, v + near * t)
      low = Math.min(low, v - near * b)
    }
    const tall = (high - low) / (t + b)
    const distance = Math.max((right - left) / (2 * x), tall)
    const across = new THREE.Vector3(0, 1, 0).cross(out).normalize()
    const above = out.clone().cross(across)
    target.addScaledVector(across, (left + right) / 2).addScaledVector(above, high - distance * t + ((distance - tall) * (t + b)) / 2)
    return { target, from: out, distance }
  }

  /**
   * Walk through the whole movement once, right and wrong, and note how far it
   * reaches and where it touches the floor. The camera then has one spot that
   * holds everything, and the ring on the floor has everything inside it.
   */
  survey(mistakes: string[]) {
    if (!this.loaded) return
    const { group, body, props, skin } = this.loaded
    const { center, from } = skin.clip.header.camera
    const f = new THREE.Vector3(...from).normalize()
    const x = new THREE.Vector3(0, 1, 0).cross(f).normalize()
    const y = f.clone().cross(x)
    const o = new THREE.Vector3(...center)
    const v = new THREE.Vector3()
    const kept = { weights: this.weights, clock: this.clock }
    const points: number[] = []
    const ground: number[] = []
    const moving = new Set<THREE.Object3D>(props.map(([, object]) => object))
    for (const id of ['good', ...mistakes]) {
      for (let k = 0; k < 8; k++) {
        this.weights = { [id]: 1 }
        this.clock = (k * this.frames) / 8
        this.draw()
        group.updateMatrixWorld(true)
        group.traverse((object) => {
          if (!(object instanceof THREE.Mesh) || !object.visible) return
          const at = object.geometry.getAttribute('position') as THREE.BufferAttribute
          if (at.count <= 4) return
          const step = Math.max(1, Math.floor(at.count / 500))
          const stands = id === 'good' && (k === 0 || object.geometry === body || moving.has(object))
          for (let i = 0; i < at.count; i += stands ? 2 : step) {
            v.fromBufferAttribute(at, i).applyMatrix4(object.matrixWorld)
            if (stands && v.y < 0.1) ground.push(v.x, v.z)
            if (i % step && stands) continue
            v.sub(o)
            if (Number.isFinite(v.x)) points.push(v.dot(x), v.dot(y), v.dot(f))
          }
        })
      }
    }
    this.weights = kept.weights
    this.clock = kept.clock
    this.draw()
    // Smallest circle round everything that touches the floor.
    let [cx, cz, r] = [ground[0] ?? center[0], ground[1] ?? center[2], ground.length ? 0 : 0.5]
    for (let n = 1; n <= 120 && ground.length; n++) {
      let [far, most] = [0, -1]
      for (let i = 0; i < ground.length; i += 2) {
        const d = Math.hypot(ground[i] - cx, ground[i + 1] - cz)
        if (d > most) [far, most] = [i, d]
      }
      r = most
      cx += (ground[far] - cx) / (n + 1)
      cz += (ground[far + 1] - cz) / (n + 1)
    }
    this.points = points
    this.footprint = [cx, cz, r]
    this.home = this.view(skin.clip.header.camera)
    this.look(this.home)
    this.options.onRing?.(this.ring())
    this.wake()
  }

  /** Where the ring on the floor sits in the canvas, in pixels. */
  private ring() {
    const [x, z, r] = this.footprint
    const { clientWidth: w, clientHeight: h } = this.canvas
    if (!this.home || !w || !h) return null
    const { target, from, distance } = this.home
    const across = new THREE.Vector3(0, 1, 0).cross(from).normalize()
    const above = from.clone().cross(across)
    const q = new THREE.Vector3(x, 0, z).sub(target)
    const scale = h / (2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * (distance - q.dot(from)))
    const width = Math.min(w - 12, 2 * scale * Math.max(0.6, r + 0.17))
    const left = Math.min(w - 6 - width / 2, Math.max(6 + width / 2, w / 2 + q.dot(across) * scale))
    return { left, top: h / 2 - q.dot(above) * scale, width, height: width * Math.abs(from.y) * 1.25 }
  }

  private look({ target, from, distance }: View) {
    this.settle = null
    this.controls.enabled = true
    this.moved(false)
    this.controls.target.copy(target)
    this.camera.position.copy(target).addScaledVector(from, distance)
    this.camera.lookAt(target)
  }

  private resize() {
    const { clientWidth, clientHeight } = this.canvas
    if (!clientWidth || !clientHeight) return
    this.renderer.setSize(clientWidth, clientHeight, false)
    this.camera.aspect = clientWidth / clientHeight
    this.camera.updateProjectionMatrix()
    const header = this.loaded?.skin.clip.header
    if (header) {
      this.home = this.view(header.camera)
      this.look(this.home)
      if (this.points) this.options.onRing?.(this.ring())
    }
    this.wake()
  }

  private pick(event: PointerEvent) {
    if (!this.loaded || !this.options.onMuscle) return
    const box = this.canvas.getBoundingClientRect()
    const ray = new THREE.Raycaster()
    ray.setFromCamera(
      new THREE.Vector2(((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2),
      this.camera,
    )
    const { points, triangles, clip } = this.loaded.skin
    const [a, b, c, hit] = [0, 0, 0, 0].map(() => new THREE.Vector3())
    let nearest = Infinity
    let muscle = 0
    let start = 0
    clip.header.counts.forEach((size, group) => {
      for (let i = start; i < start + size; i += 3) {
        a.fromArray(points, 3 * triangles[i])
        b.fromArray(points, 3 * triangles[i + 1])
        c.fromArray(points, 3 * triangles[i + 2])
        if (!ray.ray.intersectTriangle(a, b, c, false, hit)) continue
        const distance = hit.distanceTo(ray.ray.origin)
        if (distance < nearest) {
          nearest = distance
          muscle = group
        }
      }
      start += size
    })
    this.options.onMuscle(muscle)
  }
}

function discard(group: THREE.Group) {
  group.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return
    object.geometry.dispose()
    for (const material of [object.material].flat() as THREE.Material[]) {
      if (material instanceof THREE.MeshBasicMaterial) material.map?.dispose()
      material.dispose()
    }
  })
}

function equipment(asset: Asset<Header>) {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(asset.floats('positions'), 3))
  geometry.setAttribute('normal', new THREE.BufferAttribute(asset.floats('normals'), 3))
  geometry.setIndex(new THREE.BufferAttribute(asset.array('indices', Uint16Array), 1))
  let start = 0
  const materials = asset.header.colors.map((color, i) => {
    geometry.addGroup(start, asset.header.counts[i], i)
    start += asset.header.counts[i]
    return new THREE.MeshStandardMaterial({ color, roughness: 0.6, side: THREE.DoubleSide })
  })
  return new THREE.Mesh(geometry, materials)
}

/** Benches, bands and machines are made of cylinders, boxes and balls. */
function primitive([shape, width, depth, color]: number[]) {
  const geometry =
    shape === 0 ? new THREE.CylinderGeometry(0.5, 0.5, 1, 24) : shape === 1 ? new THREE.BoxGeometry() : new THREE.SphereGeometry(0.5, 24, 16)
  const roughness = STEEL.includes(color) ? 0.35 : 0.72
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness }))
  mesh.scale.set(width, 1, depth)
  return mesh
}

const up = new THREE.Vector3(0, 1, 0)
const head = new THREE.Vector3()
const tail = new THREE.Vector3()

function stretch(mesh: THREE.Mesh, ends: ArrayLike<number>, at: number) {
  tail.set(ends[at], ends[at + 1], ends[at + 2])
  head.set(ends[at + 3], ends[at + 4], ends[at + 5])
  const length = tail.distanceTo(head)
  mesh.visible = length > 0.0001
  if (!mesh.visible) return
  mesh.position.lerpVectors(tail, head, 0.5)
  mesh.scale.y = length
  mesh.quaternion.setFromUnitVectors(up, head.sub(tail).divideScalar(length))
}

function place(mesh: THREE.Mesh, at: ArrayLike<number>, i: number) {
  mesh.position.set(at[i], at[i + 1], at[i + 2])
  mesh.quaternion.set(at[i + 3], at[i + 4], at[i + 5], at[i + 6]).normalize()
}

/** The surface of a pool: see-through, so the body stays visible above and below it. */
function surface(height: number) {
  const water = new THREE.MeshStandardMaterial({ color: 0x4aa3d8, roughness: 0.15, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 3.3), water)
  mesh.rotation.x = -Math.PI / 2
  mesh.position.y = height
  mesh.renderOrder = 5
  return mesh
}

function floor(spots: [number, number, number, number][]) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 512
  const ctx = canvas.getContext('2d')!
  for (const [x, z, radius, opacity] of spots) {
    const [cx, cy, r] = [(x + 1.25) * 204.8, (z + 1.25) * 204.8, radius * 204.8]
    const fade = ctx.createRadialGradient(cx, cy, 0, cx, cy, r)
    fade.addColorStop(0, `rgba(0, 0, 0, ${opacity})`)
    fade.addColorStop(1, 'rgba(0, 0, 0, 0)')
    ctx.fillStyle = fade
    ctx.fillRect(0, 0, 512, 512)
  }
  const map = new THREE.CanvasTexture(canvas)
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2.5, 2.5),
    new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
  )
  mesh.rotation.x = -Math.PI / 2
  return mesh
}
