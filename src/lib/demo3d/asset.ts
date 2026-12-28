// From talktofit-3d-exercises, MIT License, Copyright (c) 2026 Mustafa Cihat Aykas. See public/demo3d/LICENSE.txt.
/** Reads the files described in docs/FORMAT.md. */

export type Sex = 'male' | 'female'
export type Vec3 = [number, number, number]

export interface Framing {
  center: Vec3
  from: Vec3
  height: number
  width: number
  radius?: number
}

export interface Header {
  layout: Record<string, [offset: number, bytes: number]>
  counts: number[]
  colors: number[]
}

export interface ClipHeader extends Header {
  rig: string
  rigHash: string
  fps: number
  steps: number[][]
  paths: Record<string, string>
  offsets?: string[]
  timings?: Record<string, string>
  overheadSwitch?: string
  prop?: string
  propJoints?: string[]
  stationary?: string
  /** Machines that stand still: name, position, and turn as a quaternion. */
  pieces?: [string, number, number, number, number, number, number, number][]
  /** Machine parts that move as they are. Their places are in the section `<path>Rigid`. */
  rigid?: string[]
  parts?: number[][]
  /** Height of a water surface. */
  water?: number
  shadows?: [number, number, number, number][]
  bounds?: [Vec3, Vec3]
  camera: Framing
  guides?: Record<string, Framing>
}

export interface RigHeader extends Header {
  joints: string[]
}

type Numbers = Float32Array | Uint16Array | Uint8Array
type Maker<T extends Numbers> = {
  new (buffer: ArrayBuffer, offset: number, length: number): T
  BYTES_PER_ELEMENT: number
}

export class Asset<H extends Header = Header> {
  constructor(
    readonly header: H,
    private readonly bytes: ArrayBuffer,
    private readonly start = 0,
  ) {}

  has(key: string) {
    return key in this.header.layout
  }

  array<T extends Numbers>(key: string, Type: Maker<T>): T {
    const span = this.header.layout[key]
    if (!span) throw new Error(`Missing section "${key}"`)
    const [offset, size] = span
    const from = this.start + offset
    if (offset < 0 || from + size > this.bytes.byteLength || size % Type.BYTES_PER_ELEMENT) {
      throw new Error(`Damaged section "${key}"`)
    }
    return new Type(this.bytes, from, size / Type.BYTES_PER_ELEMENT)
  }

  floats(key: string) {
    return this.array(key, Float32Array)
  }
}

/** A clip is one file: "TTF1", the payload offset, a JSON header, the payload. */
export function readClip(bytes: ArrayBuffer): Asset<ClipHeader> {
  const view = new DataView(bytes)
  if (bytes.byteLength < 16 || view.getUint32(0) !== 0x54544631) throw new Error('Not a TTF1 clip')
  const start = view.getUint32(4, true)
  if (start < 16 || start % 16 || start >= bytes.byteLength) throw new Error('Damaged TTF1 clip')
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 8, start - 8))) as ClipHeader
  return new Asset(header, bytes, start)
}

import { DEMO_EDITION } from './find'

export type ReadFile = (path: string, signal?: AbortSignal) => Promise<ArrayBuffer>

const fetchFile = (base: string): ReadFile => async (path, signal) => {
  const response = await fetch(`${base}/${path}?v=${DEMO_EDITION}`, { signal })
  if (!response.ok) throw new Error(`${response.status} for ${path}`)
  return response.arrayBuffer()
}

// A whole workout fits, so going back and forth in it never waits.
const KEEP_CLIPS = 16
const KEEP_EQUIPMENT = 32

/** Fetches clips, and keeps the rigs and equipment that many clips share. */
export class Library {
  private readonly shared = new Map<string, Promise<Asset>>()
  private readonly clips = new Map<string, Promise<Asset<ClipHeader>>>()
  private readonly read: ReadFile

  constructor(readonly base: string, read?: ReadFile) {
    this.read = read ?? fetchFile(base)
  }

  /** The last few clips stay in memory, so switching body or going back is instant. */
  clip(id: string, sex: Sex) {
    const path = `clips/${id}-${sex}.bin`
    const kept = this.clips.get(path)
    const clip = kept ?? this.read(path).then(readClip)
    this.clips.delete(path)
    this.clips.set(path, clip)
    if (!kept) clip.catch(() => this.clips.delete(path))
    if (this.clips.size > KEEP_CLIPS) this.clips.delete(this.clips.keys().next().value as string)
    return clip
  }

  rig(name: string) {
    return this.pair('rigs', name) as Promise<Asset<RigHeader>>
  }

  equipment(name: string) {
    return this.pair('equipment', name)
  }

  skin(sex: Sex) {
    return `${this.base}/skins/${sex}.webp?v=${DEMO_EDITION}`
  }

  /** Fetch everything one exercise needs, so that showing it does not wait for the network. */
  async prime(id: string, sex: Sex) {
    const { rig, prop, stationary, pieces = [], rigid = [] } = (await this.clip(id, sex)).header
    await Promise.all([
      this.rig(rig),
      ...[prop, stationary, ...pieces.map(([name]) => name), ...rigid].map((name) => name && this.equipment(name)),
    ])
  }

  private pair(folder: string, name: string) {
    const path = `${folder}/${name}.bin`
    let asset = this.shared.get(path)
    if (!asset) {
      asset = this.read(path).then((bytes) => readClip(bytes) as unknown as Asset)
      // A failed download may be tried again.
      asset.catch(() => this.shared.delete(path))
    }
    // The ones used last stay.
    this.shared.delete(path)
    this.shared.set(path, asset)
    if (this.shared.size > KEEP_EQUIPMENT) {
      for (const old of this.shared.keys()) if (!old.startsWith('rigs/')) { this.shared.delete(old); break }
    }
    return asset
  }
}
