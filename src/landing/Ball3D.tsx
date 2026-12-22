import { Environment, Lightformer } from '@react-three/drei'
import { Canvas, useFrame } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'

function leather() {
  const c = document.createElement('canvas')
  c.width = c.height = 512
  const g = c.getContext('2d')!
  g.fillStyle = '#808080'
  g.fillRect(0, 0, 512, 512)
  for (let i = 0; i < 9000; i++) {
    const v = 95 + Math.random() * 65
    g.fillStyle = `rgba(${v},${v},${v},.5)`
    g.beginPath()
    g.arc(Math.random() * 512, Math.random() * 512, Math.random() * 2.4, 0, 7)
    g.fill()
  }
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(4, 2)
  return t
}

const ROWS = [-0.17, -0.1, 0.1, 0.17]
const PER_ROW = 78

function Stitches() {
  const ref = useRef<THREE.InstancedMesh>(null)
  useLayoutEffect(() => {
    const o = new THREE.Object3D()
    let i = 0
    ROWS.forEach((y, row) => {
      const r = Math.sqrt(1 - y * y) * 1.012
      for (let k = 0; k < PER_ROW; k++) {
        const a = (k / PER_ROW) * Math.PI * 2
        o.position.set(Math.cos(a) * r, y, Math.sin(a) * r)
        o.lookAt(0, y, 0)
        o.rotateZ(row % 2 ? 0.7 : -0.7)
        o.updateMatrix()
        ref.current!.setMatrixAt(i++, o.matrix)
      }
    })
    ref.current!.instanceMatrix.needsUpdate = true
  }, [])
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, ROWS.length * PER_ROW]}>
      <capsuleGeometry args={[0.0085, 0.04, 3, 6]} />
      <meshStandardMaterial color="#ffe08a" metalness={0.75} roughness={0.28} />
    </instancedMesh>
  )
}

function Ball({ still }: { still: boolean }) {
  const outer = useRef<THREE.Group>(null)
  const inner = useRef<THREE.Group>(null)
  const bump = useMemo(leather, [])
  useFrame(({ pointer }, dt) => {
    if (still || !outer.current || !inner.current) return
    const d = Math.min(dt, 0.05)
    inner.current.rotation.y += d * 0.45
    const scroll = scrollY / innerHeight
    outer.current.rotation.x = THREE.MathUtils.damp(outer.current.rotation.x, 0.35 - pointer.y * 0.35 + scroll * 2.4, 4, d)
    outer.current.rotation.z = THREE.MathUtils.damp(outer.current.rotation.z, 0.5 + pointer.x * 0.3, 4, d)
  })
  return (
    <group ref={outer} rotation={[0.35, 0, 0.5]} scale={1.52}>
      <group ref={inner}>
        <mesh>
          <sphereGeometry args={[1, 72, 56]} />
          <meshPhysicalMaterial color="#15100a" roughness={0.36} metalness={0.25} clearcoat={0.85} clearcoatRoughness={0.22} bumpMap={bump} bumpScale={0.7} />
        </mesh>
        {[-0.045, 0, 0.045].map((y) => (
          <mesh key={y} position-y={y} rotation-x={Math.PI / 2}>
            <torusGeometry args={[Math.sqrt(1 - y * y) * 1.001, y === 0 ? 0.017 : 0.022, 10, 130]} />
            <meshStandardMaterial color={y === 0 ? '#7a5518' : '#f5c542'} metalness={0.95} roughness={0.24} />
          </mesh>
        ))}
        <Stitches />
      </group>
    </group>
  )
}

function Dust({ still }: { still: boolean }) {
  const ref = useRef<THREE.Points>(null)
  const geometry = useMemo(() => {
    const p = new Float32Array(150 * 3)
    for (let i = 0; i < 150; i++) {
      const r = 1.9 + Math.random() * 1.7
      const a = Math.random() * Math.PI * 2
      p.set([Math.cos(a) * r, (Math.random() - 0.5) * 4.4, Math.sin(a) * r], i * 3)
    }
    return new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(p, 3))
  }, [])
  useFrame((_, dt) => { if (!still && ref.current) ref.current.rotation.y += Math.min(dt, 0.05) * 0.07 })
  return <points ref={ref} geometry={geometry}><pointsMaterial color="#f5c542" size={0.032} transparent opacity={0.8} sizeAttenuation depthWrite={false} /></points>
}

export default function Ball3D({ still = false, active = true, onReady }: { still?: boolean; active?: boolean; onReady?: () => void }) {
  return (
    <Canvas aria-hidden dpr={[1, 1.75]} camera={{ position: [0, 0, 5.2], fov: 40 }} frameloop={still ? 'demand' : active ? 'always' : 'never'}
      gl={{ antialias: true, alpha: true, powerPreference: 'low-power', preserveDrawingBuffer: still }} onCreated={() => requestAnimationFrame(() => onReady?.())}>
      <ambientLight intensity={0.35} />
      <directionalLight position={[4, 5, 5]} intensity={2.6} color="#ffe9b0" />
      <pointLight position={[-4, -2, 3]} intensity={28} color="#ff9f0a" />
      <Environment resolution={128} frames={1}>
        <Lightformer intensity={3} color="#fff1b8" position={[3, 4, 3]} scale={[5, 2, 1]} />
        <Lightformer intensity={2.2} color="#f5c542" position={[-4, 0, 2]} scale={[1, 6, 1]} />
        <Lightformer intensity={1.3} color="#ffffff" position={[0, -4, 1]} scale={[6, 1, 1]} />
      </Environment>
      <Ball still={still} />
      <Dust still={still} />
    </Canvas>
  )
}
