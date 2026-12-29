import fs from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import sharp from 'sharp'
export const dir = (process.env.MATERIAL_OUT || 'public/assets') + '/'
const target = process.platform + '-' + process.arch
export const basis = resolve(
  'node_modules/@gpu-tex-enc/basis/bin/' +
    target +
    '/' +
    (process.platform === 'win32' ? 'basisu.exe' : 'basisu'),
)
export async function compress(input, slot, name, size, small, compact = false) {
  const key = name + '-' + slot
  const source = '.cache/basis/' + key + '.png'
  const out = dir + (small ? 'mobile/' : '') + key + '.ktx2'
  const mode =
    slot === 'normal' ? ['-normal_map', '-mip_renorm'] : slot === 'orm' ? ['-linear'] : ['-mip_srgb']
  await sharp(input).resize(size).png({ compressionLevel: 1 }).toFile(source)
  // KTX blocks cannot be flipped by WebGL. Match TextureLoader's convention
  // at encode time and retain linear-light mips, including detail normals.
  // ETC1S for secondary colour/ORM maps. Retain UASTC for tangent
  // normals, road aggregate, masonry and fine facade joints.
  const format = compact
    ? ['-q', '255', '-comp_level', '2', '-no_alpha']
    : ['-uastc', '-uastc_level', '2', '-ktx2_zstandard_level', '9']
  execFileSync(
    basis,
    [
      '-file',
      source,
      '-output_file',
      out,
      '-ktx2',
      ...format,
      '-y_flip',
      '-mipmap',
      '-max_threads',
      '5',
      ...mode,
    ],
    { windowsHide: true },
  )
  await fs.unlink(source)
}
await fs.mkdir('.cache/basis', { recursive: true })
await fs.mkdir(dir + 'mobile', { recursive: true })
await fs.mkdir(dir, { recursive: true })
// The sky uses a custom logarithmic transfer. Keep the RGB triplet linear
// through storage and filtering, with a single mip level sampled explicitly.
export async function skyTexture(image, name, small) {
  const source = '.cache/basis/sky-' + name + '.png'
  const out = dir + (small ? 'mobile/' : '') + name + '.ktx2'
  await image.png({ compressionLevel: 1 }).toFile(source)
  try {
    execFileSync(
      basis,
      [
        '-file',
        source,
        '-output_file',
        out,
        '-ktx2',
        '-uastc',
        '-uastc_level',
        '3',
        '-y_flip',
        '-linear',
        '-max_threads',
        '5',
        '-ktx2_zstandard_level',
        '12',
      ],
      { windowsHide: true },
    )
  } finally {
    await fs.unlink(source)
  }
}
