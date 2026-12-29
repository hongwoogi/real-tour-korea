import { expect, test } from '@playwright/test'
import * as T from 'three'
import { registerInstances, Visibility } from '../src/visibility'

test('같은 인스턴스 버퍼를 여러 번 재배열해도 색과 위치가 대응하고 가려진 물체가 복원된다', () => {
  const root = new T.Group(),
    parent = new T.Group(),
    view = new Visibility()
  root.add(parent)
  const count = 321
  const mesh = new T.InstancedMesh(new T.SphereGeometry(0.4, 12, 8), new T.MeshStandardMaterial(), count)
  const initial = []
  for (let i = 0; i < count; i++) {
    const x = ((i % 27) - 13) * 5,
      y = i * 0.001,
      z = -Math.floor(i / 27) * 7 - 3
    const m = new T.Matrix4().makeRotationY(i * 0.88).setPosition(x, y, z)
    mesh.setMatrixAt(i, m)
    mesh.setColorAt(i, new T.Color(i / count, 0.47, 1 - i / count))
    initial.push({ x, y, z })
  }
  parent.add(mesh)
  registerInstances(parent, mesh, 0, 59, [])
  const camera = new T.PerspectiveCamera(61, 1.4, 0.05, 220)
  const sunlight = new T.Vector3(0.54, 0.65, 0.1).normalize()
  const matrix = new T.Matrix4(),
    colour = new T.Color()
  let checks = 0
  const seen = new Set<number>()
  for (let step = 0; step < 36; step++) {
    camera.position.set(60 * Math.sin(step * 0.59), 0.6, 18 * Math.cos(step * 0.37) - 19)
    camera.lookAt(61 * Math.sin(step * 0.91), 0.4, -58)
    camera.updateMatrixWorld()
    view.update(camera, root, sunlight)
    const version = mesh.instanceMatrix.version
    view.update(camera, root, sunlight)
    expect(mesh.instanceMatrix.version).toBe(version)
    const ids = new Set()
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix)
      mesh.getColorAt(i, colour)
      const { x, y, z } = new T.Vector3().setFromMatrixPosition(matrix)
      const id = Math.round(colour.r * count)
      if (initial[id].x !== x || Math.abs(y - initial[id].y) > 0.00001 || initial[id].z !== z)
        throw Error('Matrix/canopy mismatch')
      if (camera.position.distanceTo(new T.Vector3(x, y, z)) > 59.001) throw Error('Distance cut failed')
      seen.add(id)
      ids.add(id)
      checks++
    }
    expect(ids.size).toBe(mesh.count)
  }
  expect(seen.size).toBeGreaterThan(265)
  expect(checks).toBeGreaterThan(1200)
  mesh.dispose()
  mesh.geometry.dispose()
  mesh.material.dispose()
})

test('가까운 나무의 첫 그림자와 원거리 그림자가 각 한 번 그려진다', () => {
  const root = new T.Group(),
    parent = new T.Group(),
    culling = new Visibility()
  root.add(parent)
  const view = new T.PerspectiveCamera(60, 1, 0.1, 220)
  const scene = new T.Scene(),
    renderer = {} as T.WebGLRenderer
  const batch = (high: boolean) => {
    const mesh = new T.InstancedMesh(new T.BoxGeometry(2, 4, 2), new T.MeshStandardMaterial(), 2)
    mesh.setMatrixAt(0, new T.Matrix4().makeTranslation(0, 0, -6))
    mesh.setMatrixAt(1, new T.Matrix4().makeTranslation(2, 0, -10))
    mesh.setColorAt(0, new T.Color())
    mesh.setColorAt(1, new T.Color())
    mesh.castShadow = true
    mesh.userData.detail = high
    parent.add(mesh)
    registerInstances(parent, mesh, high ? 0 : 30, high ? 30 : 0, [])
    return mesh
  }
  const meshes = [batch(true), batch(false)]
  const shadowPass = (cascade: number) => {
    const camera = new T.OrthographicCamera(-100, 100, 100, -100, 0.01, 250)
    camera.userData.cascade = cascade
    return meshes.map((mesh) => {
      if (!mesh.visible || !mesh.layers.test(view.layers)) return 0
      const args = [renderer, scene, view, camera, mesh.geometry, mesh.material, parent] as const
      mesh.onBeforeShadow(...args)
      const drawn = mesh.count
      mesh.onAfterShadow(...args)
      return drawn
    })
  }
  const counts = () => meshes.map((mesh) => mesh.count)
  for (const [z, expected] of [
    [0, [2, 0]],
    [22, [1, 1]],
    [40, [0, 2]],
  ] as const) {
    view.position.z = z
    view.updateMatrixWorld()
    culling.update(view, root, new T.Vector3(0.5, 1, 0).normalize())
    expect(counts()).toEqual(expected)
    expect(shadowPass(0)).toEqual(expected)
    expect(shadowPass(1)).toEqual([0, 2])
    expect(shadowPass(2)).toEqual([0, 2])
    expect(counts()).toEqual(expected)
  }
  meshes.forEach((mesh) => {
    mesh.dispose()
    mesh.geometry.dispose()
    mesh.material.dispose()
  })
})
