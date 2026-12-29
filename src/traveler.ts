import { trailCap } from './trail-gear'
import { textile } from './textile'
import * as T from 'three'
import { walkPhase } from './gait'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { cyclingKit, ridingGlasses } from './riding-gear'
import { library, closeModel, type CloseUp } from './assets'
import { compact } from './budget'
import { v } from './geometry'
import { clamp, Route } from './route'

const X = v(1),
  Z = v(0, 0, 1)
const location = (o: T.Object3D) => v().setFromMatrixPosition(o.matrixWorld)
const rotation = (o: T.Object3D) =>
  new T.Quaternion().setFromRotationMatrix(new T.Matrix4().extractRotation(o.matrixWorld))

// The wrists sit just behind the brake hoods. Express the palm and grip in
// the bicycle's basis so the thumbs stay inside the hoods when the hips sway.
function grip(get: (name: string) => T.Object3D, side: number) {
  const y = v(0.138 * side, -0.367, 0.92).normalize()
  const z = v(-0.167 * side, 0.88, 0.42).normalize()
  const x = v().crossVectors(y, z).normalize()
  z.crossVectors(x, y)
  const wrist = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x, y, z))
  const direction = v(0, 1, 0)
  const digits = [
    [
      'index',
      [
        [0.007, -0.014, 0.032],
        [-0.011, -0.019, 0.009],
        [-0.018, -0.013, -0.007],
      ],
    ],
    [
      'middle',
      [
        [-0.001, -0.019, 0.033],
        [-0.018, -0.016, 0.012],
        [-0.019, -0.004, -0.012],
      ],
    ],
    [
      'ring',
      [
        [-0.012, -0.016, 0.027],
        [-0.021, -0.007, 0.005],
        [-0.012, 0.002, -0.017],
      ],
    ],
    [
      'pinky',
      [
        [-0.014, -0.014, 0.019],
        [-0.017, -0.005, 0.003],
        [-0.007, 0.008, -0.013],
      ],
    ],
    [
      'thumb',
      [
        [-0.031, -0.022, 0.018],
        [-0.008, -0.016, 0.029],
        [0.002, -0.017, 0.018],
      ],
    ],
  ] as const
  for (const [finger, targets] of digits) {
    const parent = wrist.clone()
    targets.forEach(([dx, dy, dz], i) => {
      const bone = get(finger + '_0' + (i + 1))
      const d = v(dx * side, dy, dz)
        .normalize()
        .applyQuaternion(parent.clone().invert())
      const change = new T.Quaternion().setFromUnitVectors(
        direction.clone().applyQuaternion(bone.quaternion),
        d,
      )
      bone.quaternion.premultiply(change)
      parent.multiply(bone.quaternion)
    })
  }
  return { wrist, hold: v(side * 0.222, 0.959, 0.455) }
}
function orient(joint: T.Object3D, desired: T.Quaternion) {
  joint.quaternion.copy(rotation(joint.parent!).invert().multiply(desired))
  joint.updateMatrixWorld(true)
}
function aim(joint: T.Object3D, next: T.Object3D, target: T.Vector3) {
  const base = location(joint)
  const q = new T.Quaternion().setFromUnitVectors(
    location(next).sub(base).normalize(),
    target.clone().sub(base).normalize(),
  )
  orient(joint, q.multiply(rotation(joint)))
}
// Protract the clavicle before solving the arm. A more upright torso on
// descents can put the lever beyond the reach of a locked elbow. Rotate
// around the sternum rather than resizing the forearm or moving the hand.
function reachHood(upper: T.Object3D, forearm: T.Object3D, hand: T.Object3D, hold: T.Vector3) {
  const shoulder = upper.parent!
  const origin = location(shoulder),
    socket = location(upper),
    elbow = location(forearm)
  const length = socket.distanceTo(elbow) + elbow.distanceTo(location(hand))
  const reach = socket.distanceTo(hold)
  const margin = length - 0.015
  if (reach <= margin) return
  const radius = socket.distanceTo(origin)
  const aimAt = hold.clone().sub(origin)
  const d = aimAt.length()
  if (d < 0.01 || radius < 0.001) return
  aimAt.multiplyScalar(1 / d)
  // Blend into the small amount of clavicle roll so there's no visible snap
  // as a pedal stroke goes through bottom dead centre.
  const error = reach - margin
  const target = margin + (0.006 * error) / (0.006 + error)
  const along = clamp((d * d + radius * radius - target * target) / (2 * d), -radius, radius)
  const perpendicular = socket.sub(origin)
  perpendicular.addScaledVector(aimAt, -perpendicular.dot(aimAt)).normalize()
  const p = origin
    .addScaledVector(aimAt, along)
    .addScaledVector(perpendicular, Math.sqrt(Math.max(0, radius * radius - along * along)))
  aim(shoulder, upper, p)
}
function chain(first: T.Object3D, second: T.Object3D, end: T.Object3D, goal: T.Vector3, pole: T.Vector3) {
  // Cosine rule with a pole vector fixes the bending plane for each leg and arm.
  const pivot = location(first),
    axis = goal.clone().sub(pivot)
  const a = pivot.distanceTo(location(second)),
    b = location(second).distanceTo(location(end))
  const d = clamp(axis.length(), Math.abs(a - b) + 0.00001, a + b - 0.00001)
  const along = (d * d + a * a - b * b) / (2 * d)
  axis.normalize()
  const perpendicular = pole.addScaledVector(axis, -pole.dot(axis)).normalize()
  const hinge = pivot
    .addScaledVector(axis, along)
    .addScaledVector(perpendicular, Math.sqrt(Math.max(0, a * a - along * along)))
  aim(first, second, hinge)
  aim(second, end, goal)
}

type DetailContext = { renderer: T.WebGLRenderer; include: (object: T.Object3D) => void }
export class Traveler {
  readonly root = new T.Group()
  private riderMaterials = new Map<T.Material, T.Material>()
  private hidden = false
  private frame = new T.Group()
  private bike: T.Group
  private cyclist: T.Object3D
  private walker: T.Object3D
  private mix: T.AnimationMixer
  private walking: T.AnimationAction
  private idle: T.AnimationAction
  private get = (name: string) => this.cyclist.getObjectByName(name)!
  private defaults = new Map<T.Object3D, T.Quaternion>()
  private axle!: T.Object3D
  private wheels!: T.Object3D[]
  private pedals!: T.Object3D[]
  private hip: T.Object3D
  private glasses?: T.Group
  private casters: T.Mesh[] = []
  private shadows = true
  private skins?: [T.SkinnedMesh, T.SkinnedMesh]
  private requested = new Set<CloseUp>()
  private retryAt = 0
  private walkHead: T.Object3D
  private eyelids = { value: 0 }
  private limbs: {
    upper: T.Object3D
    forearm: T.Object3D
    hand: T.Object3D
    thigh: T.Object3D
    calf: T.Object3D
    foot: T.Object3D
    side: number
    footRest: T.Quaternion
    wrist: T.Quaternion
    hold: T.Vector3
  }[]
  constructor(
    private detailContext: DetailContext,
    private jersey?: number,
    rides = true,
  ) {
    this.bike = library['road-bicycle2'].scene.clone()
    this.cyclist = clone(library.cyclist2.scene)
    const hike = library.hiker2
    this.walker = clone(hike.scene)
    this.walkHead = this.walker.getObjectByName('head')!
    this.mix = new T.AnimationMixer(this.walker)
    this.walking = this.mix.clipAction(hike.animations.find((a) => a.name === 'walk')!).play()
    this.idle = this.mix.clipAction(hike.animations.find((a) => a.name === 'idle')!).play()
    this.bindBike()
    this.hip = this.get('hips')
    this.limbs = ['L', 'R'].map((side, i) => {
      const joint = (key: string) => this.get(key + '_' + side)
      return {
        upper: joint('upperarm'),
        forearm: joint('forearm'),
        hand: joint('hand'),
        thigh: joint('thigh'),
        calf: joint('calf'),
        foot: joint('foot'),
        side: i === 0 ? 1 : -1,
        footRest: rotation(joint('foot')),
        ...grip(joint, i === 0 ? 1 : -1),
      }
    })
    this.frame.rotation.y = Math.PI
    this.root.add(this.frame)
    this.frame.add(this.cyclist, this.bike, this.walker)
    if (jersey) {
      if (rides) this.walker.removeFromParent()
      else {
        this.bike.removeFromParent()
        this.cyclist.removeFromParent()
      }
    }
    if (!jersey || rides) this.glasses = ridingGlasses(this.get('head'))
    if (!jersey || !rides) trailCap(this.walker.getObjectByName('head')!)
    this.prepare(this.root)
    if (!jersey || rides)
      this.cyclist.traverse((o) => {
        if (o instanceof T.SkinnedMesh) {
          cyclingKit(o, jersey)
          textile(o, true, this.eyelids)
        }
      })
    if (!jersey || !rides)
      this.walker.traverse((o) => {
        if (o instanceof T.SkinnedMesh) textile(o, false, this.eyelids)
      })
    this.cyclist.scale.setScalar(1.145)
    this.walker.scale.setScalar(1.04)
    this.cyclist.traverse((o) => {
      if (o instanceof T.Bone) {
        this.defaults.set(o, o.quaternion.clone())
      }
    })
    this.walking.setEffectiveWeight(0)
  }
  private bindBike() {
    this.axle = this.bike.getObjectByName('cranks')!
    this.wheels = ['wheel_R', 'wheel_F'].map((n) => this.bike.getObjectByName(n)!)
    this.pedals = ['pedal_L', 'pedal_R'].map((n) => this.bike.getObjectByName(n)!)
  }
  private prepare(group: T.Object3D) {
    const jersey = this.jersey
    const separate = (m: T.Material) => {
      if (!this.riderMaterials.has(m)) this.riderMaterials.set(m, m.clone())
      return this.riderMaterials.get(m)!
    }
    group.traverse((o) => {
      if (o instanceof T.Mesh) {
        o.material = Array.isArray(o.material) ? o.material.map(separate) : separate(o.material)
        if (jersey && o.castShadow) {
          this.casters.push(o)
          o.castShadow = this.shadows
        }
        if (!jersey) {
          // The player still casts a shadow in first person. The depth pass
          // has its own hooks, so suppress only the direct eye draw, leaving
          // the silhouette in mirrors. Restore the shared geometry at once.
          let count = -1
          o.onBeforeRender = (_r, _scene, camera, geo) => {
            if (this.hidden && !camera.userData.mirror) {
              count = geo.drawRange.count
              geo.drawRange.count = 0
            }
          }
          o.onAfterRender = (_r, _scene, _camera, geo) => {
            if (count !== -1) {
              geo.drawRange.count = count
              count = -1
            }
          }
        }
      }
    })
  }
  requestDetail(rides: boolean, close = false) {
    if ((compact && !close) || performance.now() < this.retryAt) return
    this.request(rides ? 'cyclist0' : 'hiker0')
    if (rides && !this.jersey) this.request('road-bicycle0')
  }
  private request(name: CloseUp) {
    if (this.requested.has(name)) return
    this.requested.add(name)
    closeModel(this.detailContext.renderer, name).then(
      ({ scene }) => {
        if (name === 'road-bicycle0') {
          // Preserve the current pedalling phase when the full bicycle arrives.
          const old = this.bike,
            cranks = this.axle,
            wheels = this.wheels,
            pedals = this.pedals
          this.bike = scene.clone()
          this.bike.visible = old.visible
          this.bindBike()
          this.axle.quaternion.copy(cranks.quaternion)
          for (let i = 0; i < 2; i++) {
            this.wheels[i].quaternion.copy(wheels[i].quaternion)
            this.pedals[i].quaternion.copy(pedals[i].quaternion)
          }
          this.prepare(this.bike)
          this.detailContext.include(this.bike)
          this.frame.add(this.bike)
          // The next animation frame can be deferred while exploring the
          // map. Place the replacement in the same space as the current IK pose.
          this.bike.updateWorldMatrix(true, true)
          old.removeFromParent()
          const unused = new Set<T.Material>()
          old.traverse((o) => {
            if (o instanceof T.Mesh)
              for (const m of Array.isArray(o.material) ? o.material : [o.material]) unused.add(m)
          })
          for (const [source, mat] of this.riderMaterials)
            if (unused.has(mat)) {
              this.riderMaterials.delete(source)
              mat.dispose()
            }
          return
        }
        // Both skins have identical joints and bind matrices. Keep animating
        // a single skeleton, including for the guest's near and far meshes.
        const model = name === 'cyclist0' ? this.cyclist : this.walker
        const low = model.getObjectByProperty('isSkinnedMesh', true) as T.SkinnedMesh
        const high = (scene.getObjectByProperty('isSkinnedMesh', true) as T.SkinnedMesh).clone(false)
        high.skeleton = low.skeleton
        high.visible = !this.jersey
        this.prepare(high)
        if (name === 'cyclist0') cyclingKit(high, this.jersey)
        textile(high, name === 'cyclist0', this.eyelids)
        this.detailContext.include(high)
        low.parent!.add(high)
        if (this.jersey) this.skins = [low, high]
        else low.visible = false
      },
      () => {
        // A temporary asset error cannot interrupt pedalling or collecting.
        this.requested.delete(name)
        this.retryAt = performance.now() + 30000
      },
    )
  }
  detail(near: boolean, shadow: boolean) {
    if (this.glasses) this.glasses.visible = shadow
    if (this.skins) {
      this.skins[0].visible = !near
      this.skins[1].visible = near
    }
    if (this.shadows !== shadow) {
      for (const mesh of this.casters) mesh.castShadow = shadow
      this.shadows = shadow
    }
  }
  firstPerson(on: boolean) {
    this.hidden = on
  }
  update(bike: boolean, distance: number, speed: number, time: number, crank?: number, cadence?: number) {
    this.bike.visible = this.cyclist.visible = bike
    this.walker.visible = !bike
    const rolling = clamp(speed / (bike ? 2 : 1))
    if (!bike) {
      this.idle.setEffectiveWeight(1 - rolling)
      this.walking.setEffectiveWeight(rolling)
      this.walking.time = walkPhase(distance) * this.walking.getClip().duration
      this.idle.time = time % this.idle.getClip().duration
      this.mix.update(0)
      // The descent is quicker than the lid opening again. Offset the
      // oncoming walker and keep eyes open at the reduced-motion rest pose.
      const beat = (time + (this.jersey ? 1.92 : 0) + 0.31 * Math.sin(time * 0.81)) % 7.8
      const blink = beat - (beat < 4.42 ? 2.93 : 6.24)
      this.eyelids.value = 1 - T.MathUtils.smoothstep(Math.abs(blink), 0.017, blink < 0 ? 0.087 : 0.143)
      this.walkHead.rotateX(0.044 + 0.024 * Math.sin(time * 1.73))
      this.walkHead.rotateY(
        0.049 * Math.sin(time * 0.84) + 0.118 * Math.sin(time * 0.35) * Math.sin(time * 1.23),
      )
      return
    }
    const angle = (crank ?? distance * 1.08) + 0.61
    const pushing = cadence === undefined ? rolling : clamp(cadence / 5)
    for (const wheel of this.wheels) wheel.rotation.x = distance / 0.336
    this.axle.rotation.x = angle
    for (const pedal of this.pedals) pedal.rotation.x = -angle
    for (const [o, q] of this.defaults) o.quaternion.copy(q)
    const sway = 0.013 * pushing * Math.cos(angle)
    this.cyclist.position.set(
      sway,
      1.075 - 0.885 * 1.145 + 0.004 * Math.sin(2 * time) + 0.006 * pushing * Math.cos(angle * 2),
      -0.192,
    )
    // Settle a little taller on the hoods when the freewheel engages.
    // The hand and foot targets below stay constrained to the bicycle.
    const relax = (1 - pushing) * rolling
    const breath = Math.sin(time * 2.14)
    this.hip.rotateX(0.29 - relax * 0.017)
    this.get('spine').rotateX(0.34 - 0.029 * relax + 0.007 * breath)
    this.get('spine1').rotateX(0.235)
    this.get('chest')
      .rotateX(0.095 - 0.04 * relax + 0.009 * breath)
      .rotateZ(0.021 * pushing * Math.sin(angle))
    this.get('neck').rotateX(-0.32)
    this.get('head')
      .rotateX(-0.48 + 0.061 * relax - 0.012 * breath + 0.015 * Math.cos(angle * 2) * pushing)
      .rotateY(0.035 * Math.sin(time * 0.76) + 0.046 * Math.sin(time * 0.42) * Math.sin(time * 0.87))
    this.hip.rotateOnWorldAxis(Z, -sway * 1.3)
    // Solve in bicycle coordinates independently of heading or the world origin.
    for (const obj of [this.cyclist, this.bike]) {
      obj.updateMatrix()
      obj.matrixWorld.copy(obj.matrix)
      for (const child of obj.children) child.updateMatrixWorld(true)
    }
    this.limbs.forEach((l, i) => {
      const s = l.side
      const footTilt = 0.13 + Math.cos(angle) * s * 0.17
      const ankle = location(this.pedals[i]).add(v(0.033 * s, 0.097 + footTilt * 0.084, -0.072))
      chain(l.thigh, l.calf, l.foot, ankle, v(0.032 * s, 0, 1))
      orient(l.foot, new T.Quaternion().setFromAxisAngle(X, footTilt).multiply(l.footRest))
      reachHood(l.upper, l.forearm, l.hand, l.hold)
      chain(l.upper, l.forearm, l.hand, l.hold, v(0.4 * s, -1, -0.62))
      orient(l.hand, l.wrist)
    })
    this.root.updateMatrixWorld(true)
  }
}

// Opposing traffic is anchored in route coordinates. It keeps its own cadence
// when the player coasts, stops or resumes the saved ride.
export class OtherTravelers {
  readonly root = new T.Group()
  private people
  private clocks = [0, 0, 0]
  private last = [0, 0, 0]
  private visible = new T.Frustum()
  private view = new T.Matrix4()
  private bounds = new T.Sphere(new T.Vector3(), 2.1)
  private nearby = false
  constructor(
    private route: Route,
    detailContext: DetailContext,
  ) {
    this.people = [
      { rig: new Traveler(detailContext, 0xf45836), offset: 119, speed: 5.7, interval: 448, bike: true },
      { rig: new Traveler(detailContext, 0xd6e54c), offset: 339, speed: 6.5, interval: 579, bike: true },
      {
        rig: new Traveler(detailContext, 0x47ae8e, false),
        offset: 203,
        speed: 1.36,
        interval: 706,
        bike: false,
      },
    ]

    for (const p of this.people) {
      this.root.add(p.rig.root)
      p.rig.root.visible = false
    }
  }
  update(
    m: number,
    dt: number,
    high: boolean,
    reduced: boolean,
    camera: T.PerspectiveCamera,
    origin: T.Vector3,
    direction: 1 | -1 = 1,
  ) {
    const before = this.nearby
    this.visible.setFromProjectionMatrix(
      this.view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    )
    let animate = false
    for (const [i, p] of this.people.entries()) {
      const obj = p.rig.root
      const drift = (this.clocks[i] += reduced ? 0 : dt * p.speed)
      const n = Math.ceil((direction * m + drift - p.offset - 28) / p.interval)
      const where = direction * (n * p.interval + p.offset - drift),
        d = direction * (where - m)
      const visible =
        where > 17 &&
        where < this.route.total - 26 &&
        d < (high ? 152 : 92) &&
        (p.bike || (this.route.link(where).code !== 1 && !this.route.link(where).noFoot)) &&
        (!this.route.link(where).oneway || this.route.link(where).both) &&
        (!this.route.link(where).cycle || this.route.link(where).both) &&
        !(reduced && d < 0)
      if (!visible) {
        obj.visible = false
        continue
      }
      const frame = this.route.frame(where)
      const ball = this.bounds
      ball.center.copy(frame.p).add(origin)
      ball.center.y += 0.91
      const distance = ball.center.distanceTo(camera.position)
      // Leave room for the lateral offset and shadows just outside the view.
      ball.radius = 3.37 + (distance < 31 ? 7.5 : 0)
      if (!this.visible.intersectsSphere(ball)) {
        obj.visible = false
        continue
      }
      const shadow = distance < 32
      if (shadow) animate = true
      if (high && distance < 42) p.rig.requestDetail(p.bike)
      p.rig.detail(high && distance < 21, shadow)
      // Smaller figures need fewer skeleton evaluations in the distance.
      if (obj.visible && Math.abs(where - this.last[i]) < Math.max(0, (distance - 18) * 0.0019)) continue
      this.last[i] = where
      obj.visible = true
      const site = this.route.link(where)
      const walkLane = !p.bike && site.segregated && !site.structure && !site.shared
      const x = site.cycle
        ? Math.abs(this.route.rideOffset(where))
        : walkLane
          ? this.route.half(where) + 1.54
          : (p.bike ? 0.48 : 0.72) * this.route.half(where)
      obj.position.copy(frame.offset(walkLane ? -x : -direction * x, 0.013))
      obj.rotation.set(-direction * Math.asin(frame.f.y), frame.yaw + (direction > 0 ? Math.PI : 0), 0, 'YXZ')
      p.rig.update(p.bike, drift, p.speed, drift / p.speed)
    }
    this.nearby = animate && !reduced
    return this.nearby || before
  }
}
