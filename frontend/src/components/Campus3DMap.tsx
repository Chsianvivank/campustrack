import React, { Component, ErrorInfo, ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, OrbitControls, Line } from '@react-three/drei';
import * as THREE from 'three';
import {
  Building2,
  Compass,
  Eye,
  Flame,
  Layers,
  MapPin,
  Navigation,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { CampusBuilding, Category, PathwayEdge, PathwayNode, ReportItem, RouteResponse } from '../types';

// --- WebGL Error Boundary & Fallback ---
class WebGLErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { hasError: boolean }
> {
  constructor(props: { fallback: ReactNode; children: ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }
  componentDidCatch(_err: Error, _info: ErrorInfo) {}
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

function isWebGLSupported(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return !!(
      window.WebGLRenderingContext &&
      (canvas.getContext('webgl2') || canvas.getContext('webgl') || canvas.getContext('experimental-webgl'))
    );
  } catch {
    return false;
  }
}

// --- 3D Scene Subcomponents ---

const ProceduralTree: React.FC<{ position: [number, number, number]; scale?: number }> = ({
  position,
  scale = 1,
}) => (
  <group position={position} scale={scale}>
    <mesh position={[0, 1.0, 0]} castShadow>
      <cylinderGeometry args={[0.18, 0.26, 2.0, 7]} />
      <meshStandardMaterial color="#6b4f35" roughness={0.9} />
    </mesh>
    <mesh position={[0, 2.6, 0]} castShadow>
      <dodecahedronGeometry args={[1.35, 0]} />
      <meshStandardMaterial color="#2f7a4d" roughness={0.85} />
    </mesh>
    <mesh position={[0.45, 3.2, 0.25]} castShadow>
      <dodecahedronGeometry args={[0.9, 0]} />
      <meshStandardMaterial color="#3b8c5a" roughness={0.85} />
    </mesh>
  </group>
);

const ParkedCar: React.FC<{ position: [number, number, number]; color: string }> = ({ position, color }) => (
  <group position={position}>
    <mesh position={[0, 0.35, 0]} castShadow>
      <boxGeometry args={[1.6, 0.5, 3.0]} />
      <meshStandardMaterial color={color} roughness={0.4} metalness={0.3} />
    </mesh>
    <mesh position={[0, 0.72, -0.15]} castShadow>
      <boxGeometry args={[1.35, 0.4, 1.6]} />
      <meshStandardMaterial color="#cbd5e1" roughness={0.2} metalness={0.5} />
    </mesh>
  </group>
);

const StreetLamp: React.FC<{ position: [number, number, number] }> = ({ position }) => (
  <group position={position}>
    <mesh position={[0, 1.7, 0]} castShadow>
      <cylinderGeometry args={[0.06, 0.09, 3.4, 6]} />
      <meshStandardMaterial color="#334155" metalness={0.6} roughness={0.4} />
    </mesh>
    <mesh position={[0, 3.45, 0]}>
      <sphereGeometry args={[0.2, 8, 8]} />
      <meshStandardMaterial color="#fef08a" emissive="#fde047" emissiveIntensity={0.6} />
    </mesh>
  </group>
);

const CampusGroundAndLandscaping: React.FC<{
  nodes: PathwayNode[];
  edges: PathwayEdge[];
}> = ({ nodes, edges }) => {
  const nodeMap = useMemo(() => {
    const m = new Map<number, PathwayNode>();
    nodes.forEach((n) => m.set(n.id, n));
    return m;
  }, [nodes]);

  const treeCoords: [number, number, number, number][] = [
    [-26, 0, 24, 1.05],
    [-22, 0, 14, 0.95],
    [-34, 0, -16, 1.1],
    [-10, 0, 31, 0.95],
    [22, 0, 31, 1.0],
    [25, 0, 18, 1.05],
    [27, 0, -19, 1.0],
    [12, 0, -26, 0.95],
    [-2, 0, 6, 0.85],
    [8, 0, 3, 0.9],
    [-12, 0, -14, 0.85],
    [12, 0, -10, 0.85],
    [-29, 0, -26, 1.05],
    [24, 0, 33, 1.0],
  ];

  return (
    <group>
      {/* Base RNSIT Channasandra campus terrain */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-2, -0.05, 4]} receiveShadow>
        <planeGeometry args={[105, 98]} />
        <meshStandardMaterial color="#dbe5d4" roughness={0.95} />
      </mesh>

      {/* Manicured campus lawns */}
      {[
        [1.5, 11.0, 10, 11],
        [-2.0, -7.5, 8, 9],
        [6.0, 22.0, 7, 10],
        [-19.0, 26.0, 14, 10],
      ].map(([x, z, w, d], i) => (
        <mesh key={i} rotation={[-Math.PI / 2, 0, 0]} position={[x, -0.01, z]} receiveShadow>
          <planeGeometry args={[w, d]} />
          <meshStandardMaterial color="#9ec596" roughness={0.9} />
        </mesh>
      ))}

      {/* Dr. Vishnuvardhan Road (South Frontage) & 23rd Cross Road (East) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 42.5]} receiveShadow>
        <planeGeometry args={[96, 6.2]} />
        <meshStandardMaterial color="#334155" roughness={0.85} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[29.5, 0.01, 6]} receiveShadow>
        <planeGeometry args={[5.5, 80]} />
        <meshStandardMaterial color="#334155" roughness={0.85} />
      </mesh>

      {/* Main Gate Two-Wheeler & Visitor Parking Zone */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[7.1, 0.02, 34.1]} receiveShadow>
        <planeGeometry args={[9.5, 6.5]} />
        <meshStandardMaterial color="#475569" roughness={0.85} />
      </mesh>
      <ParkedCar position={[4.5, 0.05, 34.1]} color="#2563eb" />
      <ParkedCar position={[7.1, 0.05, 34.1]} color="#e2e8f0" />
      <ParkedCar position={[9.7, 0.05, 34.1]} color="#0f172a" />

      {/* Dr. R. N. Shetty Statue & Central Plaza */}
      <group position={[0.2, 0.06, 11.0]}>
        <mesh receiveShadow>
          <cylinderGeometry args={[3.2, 3.5, 0.16, 24]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.7} />
        </mesh>
        <mesh position={[0, 0.75, 0]} castShadow>
          <boxGeometry args={[1.6, 1.4, 1.6]} />
          <meshStandardMaterial color="#64748b" roughness={0.5} />
        </mesh>
        <mesh position={[0, 1.9, 0]} castShadow>
          <cylinderGeometry args={[0.38, 0.45, 1.2, 12]} />
          <meshStandardMaterial color="#b45309" metalness={0.45} roughness={0.35} />
        </mesh>
      </group>

      {/* Central Courtyard Fountain (between Admin, CSE & New CSE) */}
      <mesh position={[-4.5, 0.06, -13.0]} receiveShadow>
        <cylinderGeometry args={[3.4, 3.6, 0.14, 24]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.7} />
      </mesh>
      <mesh position={[-4.5, 0.35, -13.0]} castShadow receiveShadow>
        <cylinderGeometry args={[1.6, 1.8, 0.55, 20]} />
        <meshStandardMaterial color="#94a3b8" roughness={0.5} />
      </mesh>
      <mesh position={[-4.5, 0.58, -13.0]}>
        <cylinderGeometry args={[1.35, 1.35, 0.12, 20]} />
        <meshStandardMaterial color="#38bdf8" roughness={0.15} metalness={0.2} />
      </mesh>

      {/* Canara Bank Extension Counter Pavilion (East of Admin Block) */}
      <group position={[15.8, 0, -16.5]}>
        <mesh position={[0, 1.2, 0]} castShadow receiveShadow>
          <boxGeometry args={[2.6, 2.4, 2.4]} />
          <meshStandardMaterial color="#f1f5f9" roughness={0.5} />
        </mesh>
        <mesh position={[0, 2.55, 0]} castShadow>
          <boxGeometry args={[2.8, 0.35, 2.6]} />
          <meshStandardMaterial color="#0284c7" roughness={0.4} />
        </mesh>
      </group>

      {/* RNSIT Outdoor Basketball Court (beside Mech & EEE Block) */}
      <group position={[22.0, 0.03, -15.5]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[5.5, 7.2]} />
          <meshStandardMaterial color="#c26d48" roughness={0.8} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
          <ringGeometry args={[0.85, 1.0, 24]} />
          <meshBasicMaterial color="#ffffff" />
        </mesh>
      </group>

      {/* Paved Stone Walkways along Pathway Graph */}
      {edges.map((e) => {
        const a = nodeMap.get(e.from_node_id);
        const b = nodeMap.get(e.to_node_id);
        if (!a || !b) return null;
        const dx = b.pos_x - a.pos_x;
        const dz = b.pos_z - a.pos_z;
        const len = Math.hypot(dx, dz);
        const angle = Math.atan2(dx, dz);
        const cx = (a.pos_x + b.pos_x) / 2;
        const cz = (a.pos_z + b.pos_z) / 2;
        return (
          <mesh key={e.id} position={[cx, 0.03, cz]} rotation={[0, angle, 0]} receiveShadow>
            <boxGeometry args={[2.1, 0.06, len + 0.8]} />
            <meshStandardMaterial color="#cbd5e1" roughness={0.85} />
          </mesh>
        );
      })}

      {/* Trees & Street Lamps */}
      {treeCoords.map(([x, y, z, s], idx) => (
        <ProceduralTree key={idx} position={[x, y, z]} scale={s} />
      ))}
      {[
        [-2.2, 0, 26],
        [2.2, 0, 10],
        [-8, 0, -2],
        [8, 0, -2],
        [-2.2, 0, -14],
      ].map(([x, y, z], idx) => (
        <StreetLamp key={idx} position={[x, y, z]} />
      ))}
    </group>
  );
};

const PulsingBeacon: React.FC<{
  position: [number, number, number];
  color: string;
  count: number;
  hasMatch: boolean;
}> = ({ position, color, count, hasMatch }) => {
  const ref = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (ref.current) {
      ref.current.position.y = position[1] + Math.sin(clock.getElapsedTime() * 2.5) * 0.35;
      ref.current.rotation.y = clock.getElapsedTime() * 1.1;
    }
  });

  if (count === 0) return null;
  return (
    <group>
      <mesh ref={ref} position={position} castShadow>
        <octahedronGeometry args={[0.95, 0]} />
        <meshStandardMaterial
          color={hasMatch ? '#4f46e5' : color}
          emissive={hasMatch ? '#4f46e5' : color}
          emissiveIntensity={0.45}
        />
      </mesh>
    </group>
  );
};

const BuildingMesh: React.FC<{
  building: CampusBuilding;
  isSelected: boolean;
  showHeatmap: boolean;
  showLabels: boolean;
  onSelect: (b: CampusBuilding) => void;
}> = ({ building, isSelected, showHeatmap, showLabels, onSelect }) => {
  const [hovered, setHovered] = useState(false);
  const totalReports = building.lost_count + building.found_count;
  const hasMatch = building.match_count > 0;

  const markerColor =
    building.lost_count > 0 && building.found_count > 0
      ? '#6366f1'
      : building.lost_count > 0
      ? '#f59e0b'
      : '#10b981';

  const w = building.width;
  const d = building.depth;
  const h = building.height;

  const renderArchitecture = () => {
    switch (building.code) {
      case 'GATE':
        return (
          <group>
            {/* Left & Right stone pillars */}
            <mesh position={[-4.5, 2.6, 0]} castShadow receiveShadow>
              <boxGeometry args={[1.6, 5.2, 2.2]} />
              <meshStandardMaterial color="#334155" roughness={0.6} />
            </mesh>
            <mesh position={[4.5, 2.6, 0]} castShadow receiveShadow>
              <boxGeometry args={[1.6, 5.2, 2.2]} />
              <meshStandardMaterial color="#334155" roughness={0.6} />
            </mesh>
            {/* Overhead arch beam */}
            <mesh position={[0, 4.9, 0]} castShadow>
              <boxGeometry args={[11.2, 1.1, 2.4]} />
              <meshStandardMaterial color="#0f172a" roughness={0.4} />
            </mesh>
            {/* Security booth */}
            <mesh position={[-2.6, 1.4, 1.8]} castShadow receiveShadow>
              <boxGeometry args={[2.4, 2.8, 2.4]} />
              <meshStandardMaterial color="#e2e8f0" roughness={0.5} />
            </mesh>
          </group>
        );
      case 'LIB':
        return (
          <group>
            {/* Podium base */}
            <mesh position={[0, 0.5, 0]} castShadow receiveShadow>
              <boxGeometry args={[w + 1.4, 1.0, d + 1.4]} />
              <meshStandardMaterial color="#cbd5e1" roughness={0.7} />
            </mesh>
            {/* Main stone & glass reading volume */}
            <mesh position={[0, h * 0.42 + 0.8, 0]} castShadow receiveShadow>
              <boxGeometry args={[w, h * 0.78, d]} />
              <meshStandardMaterial color="#f1f5f9" roughness={0.5} />
            </mesh>
            {/* Glass curtain band */}
            <mesh position={[0, h * 0.45 + 0.8, 0]}>
              <boxGeometry args={[w + 0.15, h * 0.36, d + 0.15]} />
              <meshStandardMaterial color="#38bdf8" roughness={0.15} metalness={0.35} transparent opacity={0.82} />
            </mesh>
            {/* Rooftop glass rotunda skylight */}
            <mesh position={[0, h * 0.92, 0]} castShadow>
              <cylinderGeometry args={[Math.min(w, d) * 0.34, Math.min(w, d) * 0.4, 2.0, 16]} />
              <meshStandardMaterial color="#4f46e5" roughness={0.25} metalness={0.3} />
            </mesh>
          </group>
        );
      case 'TEMPLE':
        return (
          <group>
            <mesh position={[0, 0.4, 0]} castShadow receiveShadow>
              <boxGeometry args={[w, 0.8, d]} />
              <meshStandardMaterial color="#fed7aa" roughness={0.7} />
            </mesh>
            <mesh position={[0, 2.1, 0]} castShadow receiveShadow>
              <boxGeometry args={[w * 0.72, 2.6, d * 0.72]} />
              <meshStandardMaterial color="#fff7ed" roughness={0.6} />
            </mesh>
            {/* Stepped Shikhara tower */}
            <mesh position={[0, 4.4, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
              <coneGeometry args={[w * 0.38, 2.8, 4]} />
              <meshStandardMaterial color="#ea580c" roughness={0.5} />
            </mesh>
          </group>
        );
      case 'CANT':
        return (
          <group>
            <mesh position={[0, h * 0.35, 0]} castShadow receiveShadow>
              <boxGeometry args={[w, h * 0.7, d]} />
              <meshStandardMaterial color="#fef3c7" roughness={0.7} />
            </mesh>
            {/* Pitched roof */}
            <mesh position={[0, h * 0.85, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
              <coneGeometry args={[w * 0.72, 3.0, 4]} />
              <meshStandardMaterial color="#b45309" roughness={0.65} />
            </mesh>
            {/* Outdoor dining canopy */}
            <mesh position={[w * 0.55, 2.2, 0]} castShadow>
              <boxGeometry args={[4.5, 0.25, d * 0.8]} />
              <meshStandardMaterial color="#f59e0b" roughness={0.5} />
            </mesh>
          </group>
        );
      case 'AUDI':
        return (
          <group>
            <mesh position={[0, h * 0.35, 0]} castShadow receiveShadow>
              <boxGeometry args={[w, h * 0.65, d]} />
              <meshStandardMaterial color="#ede9fe" roughness={0.6} />
            </mesh>
            {/* Curved barrel vault roof */}
            <mesh position={[0, h * 0.68, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
              <cylinderGeometry args={[w * 0.48, w * 0.48, d, 16, 1, false, -Math.PI / 2, Math.PI]} />
              <meshStandardMaterial color="#6d28d9" roughness={0.4} metalness={0.25} />
            </mesh>
          </group>
        );
      case 'ADMIN':
        return (
          <group>
            <mesh position={[0, h * 0.4, 0]} castShadow receiveShadow>
              <boxGeometry args={[w, h * 0.8, d]} />
              <meshStandardMaterial color="#e2e8f0" roughness={0.6} />
            </mesh>
            {/* Front portico columns */}
            {[-4, -1.5, 1.5, 4].map((cx, i) => (
              <mesh key={i} position={[cx, 3.2, d / 2 + 0.6]} castShadow>
                <cylinderGeometry args={[0.32, 0.38, 6.4, 10]} />
                <meshStandardMaterial color="#f8fafc" roughness={0.4} />
              </mesh>
            ))}
            {/* Clock tower */}
            <mesh position={[0, h + 1.4, 0]} castShadow>
              <boxGeometry args={[3.4, 3.8, 3.4]} />
              <meshStandardMaterial color="#334155" roughness={0.5} />
            </mesh>
          </group>
        );
      default:
        // Multi-floor Academic / Sports Block with recessed glass bands & rooftop parapet
        return (
          <group>
            <mesh position={[0, h / 2, 0]} castShadow receiveShadow>
              <boxGeometry args={[w, h, d]} />
              <meshStandardMaterial
                color={building.building_type === 'hostel' ? '#fef9c3' : '#f8fafc'}
                roughness={0.6}
              />
            </mesh>
            {/* Window floor bands */}
            {Array.from({ length: Math.max(1, building.floors) }).map((_, fi) => (
              <mesh key={fi} position={[0, 1.8 + fi * 2.8, 0]}>
                <boxGeometry args={[w + 0.14, 1.15, d + 0.14]} />
                <meshStandardMaterial
                  color={building.accent_color}
                  roughness={0.2}
                  metalness={0.35}
                  transparent
                  opacity={0.78}
                />
              </mesh>
            ))}
            {/* Roof parapet */}
            <mesh position={[0, h + 0.35, 0]} castShadow>
              <boxGeometry args={[w * 0.94, 0.7, d * 0.94]} />
              <meshStandardMaterial color="#475569" roughness={0.6} />
            </mesh>
          </group>
        );
    }
  };

  return (
    <group
      position={[building.pos_x, building.pos_y, building.pos_z]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(building);
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        setHovered(true);
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        setHovered(false);
        document.body.style.cursor = 'auto';
      }}
    >
      {renderArchitecture()}

      {/* Selection or hover base highlight ring */}
      {(isSelected || hovered) && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.08, 0]}>
          <ringGeometry args={[Math.max(w, d) * 0.58, Math.max(w, d) * 0.65, 32]} />
          <meshBasicMaterial color={isSelected ? '#4f46e5' : '#64748b'} />
        </mesh>
      )}

      {/* Real-data Heatmap / Activity Density Overlay */}
      {showHeatmap && totalReports > 0 && (
        <group>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.09, 0]}>
            <circleGeometry args={[5.5 + totalReports * 1.4, 32]} />
            <meshBasicMaterial
              color={totalReports >= 3 ? '#ef4444' : totalReports === 2 ? '#f59e0b' : '#3b82f6'}
              transparent
              opacity={0.32}
            />
          </mesh>
          <mesh position={[w / 2 + 1.2, (totalReports * 2.2) / 2, d / 2 + 1.2]}>
            <cylinderGeometry args={[0.55, 0.55, totalReports * 2.2, 12]} />
            <meshStandardMaterial
              color={totalReports >= 3 ? '#ef4444' : '#f59e0b'}
              emissive={totalReports >= 3 ? '#dc2626' : '#d97706'}
              emissiveIntensity={0.4}
              transparent
              opacity={0.85}
            />
          </mesh>
        </group>
      )}

      {/* Floating 3D Report Marker */}
      <PulsingBeacon
        position={[0, h + 3.2, 0]}
        color={markerColor}
        count={totalReports}
        hasMatch={hasMatch}
      />

      {/* Crisp HTML Building Label */}
      {showLabels && (
        <Html position={[0, h + (totalReports > 0 ? 5.1 : 2.3), 0]} center zIndexRange={[5, 0]}>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelect(building);
            }}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold shadow-md border whitespace-nowrap transition-transform hover:scale-105 ${
              isSelected
                ? 'bg-indigo-600 text-white border-indigo-500'
                : 'bg-white/95 text-slate-800 border-slate-200'
            }`}
          >
            <span className="font-mono text-[10px] opacity-75 mr-1">{building.code}</span>
            {building.name.split(' (')[0]}
            {totalReports > 0 && (
              <span className="ml-1.5 inline-flex items-center gap-1 px-1.5 py-0.2 rounded-full text-[10px] bg-slate-900 text-white">
                {building.lost_count > 0 && <span className="text-amber-300">{building.lost_count}L</span>}
                {building.found_count > 0 && <span className="text-emerald-300">{building.found_count}F</span>}
              </span>
            )}
          </button>
        </Html>
      )}
    </group>
  );
};

const RouteOverlay3D: React.FC<{ route: RouteResponse | null }> = ({ route }) => {
  if (!route || route.path.length < 2) return null;
  const points = route.path.map((p) => new THREE.Vector3(p.pos_x, p.pos_y + 0.55, p.pos_z));
  const start = points[0];
  const end = points[points.length - 1];

  return (
    <group>
      <Line points={points} color="#4f46e5" lineWidth={5} />
      <mesh position={[start.x, 1.3, start.z]}>
        <cylinderGeometry args={[0.5, 0.5, 2.2, 16]} />
        <meshStandardMaterial color="#10b981" emissive="#10b981" emissiveIntensity={0.5} />
      </mesh>
      <mesh position={[end.x, 1.5, end.z]}>
        <coneGeometry args={[0.9, 2.2, 16]} />
        <meshStandardMaterial color="#4f46e5" emissive="#4f46e5" emissiveIntensity={0.6} />
      </mesh>
    </group>
  );
};

const CameraController: React.FC<{
  preset: { pos: [number, number, number]; target: [number, number, number]; nonce: number };
}> = ({ preset }) => {
  const { camera } = useThree();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const controlsRef = useRef<any>(null);

  useEffect(() => {
    camera.position.set(...preset.pos);
    if (controlsRef.current) {
      controlsRef.current.target.set(...preset.target);
      controlsRef.current.update();
    }
  }, [preset, camera]);

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      maxPolarAngle={Math.PI / 2.12}
      minDistance={16}
      maxDistance={115}
    />
  );
};

// --- Main Exported 3D Campus Intelligence Map Component ---

interface Campus3DMapProps {
  buildings: CampusBuilding[];
  categories: Category[];
  reports: ReportItem[];
  selectedBuildingId: number | null;
  onSelectBuilding: (buildingId: number | null) => void;
  onReportHere?: (type: 'lost' | 'found', buildingId: number) => void;
  onClaimReport?: (report: ReportItem) => void;
  externalRouteTargetId?: number | null;
}

export const Campus3DMap: React.FC<Campus3DMapProps> = ({
  buildings,
  categories,
  reports,
  selectedBuildingId,
  onSelectBuilding,
  onReportHere,
  onClaimReport,
  externalRouteTargetId,
}) => {
  const [nodes, setNodes] = useState<PathwayNode[]>([]);
  const [edges, setEdges] = useState<PathwayEdge[]>([]);
  const [showHeatmap, setShowHeatmap] = useState(false);
  const [showLabels, setShowLabels] = useState(true);
  const [force2DFallback, setForce2DFallback] = useState(() => !isWebGLSupported());

  // Filters connected to database
  const [filterType, setFilterType] = useState<'all' | 'lost' | 'found'>('all');
  const [filterCategoryId, setFilterCategoryId] = useState<string>('');
  const [filterDateFrom, setFilterDateFrom] = useState<string>('');

  // Route finder state
  const [routeStartId, setRouteStartId] = useState<string>('');
  const [routeEndId, setRouteEndId] = useState<string>('');
  const [activeRoute, setActiveRoute] = useState<RouteResponse | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);

  const [cameraPreset, setCameraPreset] = useState<{
    pos: [number, number, number];
    target: [number, number, number];
    nonce: number;
  }>({
    pos: [0, 52, 66],
    target: [-3, 0, 2],
    nonce: 0,
  });

  useEffect(() => {
    apiRequest<{ nodes: PathwayNode[]; edges: PathwayEdge[] }>('/api/campus/pathways')
      .then((res) => {
        setNodes(res.nodes);
        setEdges(res.edges);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (buildings.length > 0 && !routeStartId) {
      const gate = buildings.find((b) => b.code === 'GATE') || buildings[0];
      setRouteStartId(String(gate.id));
    }
  }, [buildings, routeStartId]);

  useEffect(() => {
    if (externalRouteTargetId && routeStartId) {
      setRouteEndId(String(externalRouteTargetId));
      computeRoute(Number(routeStartId), externalRouteTargetId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalRouteTargetId]);

  // Filtered reports + building counts synced to filter state
  const filteredReports = useMemo(() => {
    return reports.filter((r) => {
      if (filterType !== 'all' && r.report_type !== filterType) return false;
      if (filterCategoryId && r.category_id !== Number(filterCategoryId)) return false;
      if (filterDateFrom && r.incident_date < filterDateFrom) return false;
      return true;
    });
  }, [reports, filterType, filterCategoryId, filterDateFrom]);

  const buildingsWithFilteredCounts = useMemo(() => {
    return buildings.map((b) => {
      const bReports = filteredReports.filter((r) => r.building_id === b.id && r.status !== 'Closed' && r.status !== 'Returned');
      return {
        ...b,
        lost_count: bReports.filter((r) => r.report_type === 'lost').length,
        found_count: bReports.filter((r) => r.report_type === 'found').length,
        match_count: bReports.filter((r) => r.status === 'Potential Match').length,
      };
    });
  }, [buildings, filteredReports]);

  const selectedBuilding = useMemo(
    () => buildingsWithFilteredCounts.find((b) => b.id === selectedBuildingId) || null,
    [buildingsWithFilteredCounts, selectedBuildingId]
  );

  const selectedBuildingReports = useMemo(
    () => (selectedBuilding ? filteredReports.filter((r) => r.building_id === selectedBuilding.id) : []),
    [filteredReports, selectedBuilding]
  );

  const computeRoute = async (fromId: number, toId: number) => {
    setRouteLoading(true);
    setRouteError(null);
    try {
      const res = await apiRequest<RouteResponse>(
        `/api/campus/route?from_building_id=${fromId}&to_building_id=${toId}`
      );
      setActiveRoute(res);
      const dest = buildings.find((b) => b.id === toId);
      if (dest) {
        onSelectBuilding(dest.id);
      }
    } catch (err) {
      setRouteError(err instanceof Error ? err.message : 'Unable to compute route');
    } finally {
      setRouteLoading(false);
    }
  };

  const handleBuildingClick = (b: CampusBuilding) => {
    onSelectBuilding(b.id);
    setCameraPreset((prev) => ({
      pos: [b.pos_x + 18, 22, b.pos_z + 24],
      target: [b.pos_x, 2, b.pos_z],
      nonce: prev.nonce + 1,
    }));
  };

  const resetCamera = () => {
    setCameraPreset((prev) => ({ pos: [0, 52, 66], target: [-3, 0, 2], nonce: prev.nonce + 1 }));
  };

  const fallback2DView = (
    <div className="p-5 bg-slate-50 rounded-2xl border border-slate-200">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h3 className="font-display font-semibold text-slate-900">
            2D Campus Directory View (Fallback)
          </h3>
          <p className="text-xs text-slate-500">
            RNSIT Bengaluru (Channasandra) campus locations connected to live database reports.
          </p>
        </div>
        {isWebGLSupported() && (
          <button
            type="button"
            onClick={() => setForce2DFallback(false)}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 text-white"
          >
            Switch to 3D Campus
          </button>
        )}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {buildingsWithFilteredCounts.map((b) => (
          <button
            key={b.id}
            type="button"
            onClick={() => onSelectBuilding(b.id)}
            className={`text-left p-4 rounded-xl border transition-all ${
              selectedBuildingId === b.id
                ? 'bg-indigo-50 border-indigo-400 shadow-sm'
                : 'bg-white border-slate-200 hover:border-slate-300'
            }`}
          >
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-mono font-semibold text-indigo-600">{b.code}</span>
              <span className="text-xs text-slate-500">
                {b.lost_count} Lost · {b.found_count} Found
              </span>
            </div>
            <p className="font-semibold text-sm text-slate-900">{b.name}</p>
            <p className="text-xs text-slate-500 mt-1 line-clamp-2">{b.description}</p>
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Honest Sample Campus Notice & Filter Toolbar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-medium">
            <Building2 className="w-3.5 h-3.5 text-indigo-600" />
            RNSIT Bengaluru Campus (OSM-Referenced) · Reported Locations Only (Not Live GPS)
          </span>

          <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50">
            {(['all', 'lost', 'found'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setFilterType(t)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium capitalize transition-colors ${
                  filterType === t ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter map by category"
            value={filterCategoryId}
            onChange={(e) => setFilterCategoryId(e.target.value)}
            className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white text-slate-700"
          >
            <option value="">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <input
            aria-label="Filter reports from date"
            type="date"
            value={filterDateFrom}
            onChange={(e) => setFilterDateFrom(e.target.value)}
            className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white text-slate-700"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowHeatmap((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
              showHeatmap
                ? 'bg-amber-50 border-amber-300 text-amber-800'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Flame className="w-3.5 h-3.5" />
            Activity Heatmap
          </button>
          <button
            type="button"
            onClick={() => setShowLabels((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
              showLabels
                ? 'bg-indigo-50 border-indigo-200 text-indigo-700'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            Labels
          </button>
          <button
            type="button"
            onClick={() => setForce2DFallback((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
          >
            <Eye className="w-3.5 h-3.5" />
            {force2DFallback ? '3D View' : '2D Fallback'}
          </button>
        </div>
      </div>

      {/* Main 3D Viewport + Building Intelligence Drawer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className={selectedBuilding ? 'lg:col-span-8' : 'lg:col-span-12'}>
          {force2DFallback ? (
            fallback2DView
          ) : (
            <WebGLErrorBoundary fallback={fallback2DView}>
              <div className="relative h-[540px] w-full rounded-2xl overflow-hidden border border-slate-200 bg-gradient-to-b from-sky-100 via-sky-50 to-slate-100 shadow-sm">
                <Canvas
                  shadows
                  dpr={[1, 1.75]}
                  camera={{ position: [0, 48, 66], fov: 45, near: 0.5, far: 300 }}
                  onPointerMissed={() => onSelectBuilding(null)}
                >
                  <color attach="background" args={['#eef6ff']} />
                  <fog attach="fog" args={['#eef6ff', 85, 190]} />
                  <ambientLight intensity={0.65} />
                  <directionalLight
                    position={[35, 55, 30]}
                    intensity={1.15}
                    castShadow
                    shadow-mapSize-width={1024}
                    shadow-mapSize-height={1024}
                    shadow-camera-left={-55}
                    shadow-camera-right={55}
                    shadow-camera-top={55}
                    shadow-camera-bottom={-55}
                  />
                  <hemisphereLight args={['#e0f2fe', '#94a3b8', 0.35]} />

                  <CameraController preset={cameraPreset} />
                  <CampusGroundAndLandscaping nodes={nodes} edges={edges} />
                  <RouteOverlay3D route={activeRoute} />

                  {buildingsWithFilteredCounts.map((b) => (
                    <BuildingMesh
                      key={b.id}
                      building={b}
                      isSelected={selectedBuildingId === b.id}
                      showHeatmap={showHeatmap}
                      showLabels={showLabels}
                      onSelect={handleBuildingClick}
                    />
                  ))}
                </Canvas>

                {/* Camera View Controls Overlay */}
                <div className="absolute top-3 left-3 flex flex-wrap gap-1.5 z-20">
                  <button
                    type="button"
                    onClick={resetCamera}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/95 backdrop-blur border border-slate-200 text-xs font-medium text-slate-700 shadow-sm hover:bg-white"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset Camera
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setCameraPreset((p) => ({ pos: [0, 88, 4], target: [0, 0, -2], nonce: p.nonce + 1 }))
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/95 backdrop-blur border border-slate-200 text-xs font-medium text-slate-700 shadow-sm hover:bg-white"
                  >
                    <Compass className="w-3.5 h-3.5" />
                    Top-Down
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setCameraPreset((p) => ({ pos: [18, 18, 58], target: [10, 2, 26], nonce: p.nonce + 1 }))
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/95 backdrop-blur border border-slate-200 text-xs font-medium text-slate-700 shadow-sm hover:bg-white"
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    Entrance View
                  </button>
                </div>

                {/* Legend Overlay */}
                <div className="absolute bottom-3 left-3 px-3 py-2 rounded-xl bg-white/95 backdrop-blur border border-slate-200 shadow-sm flex flex-wrap items-center gap-3 text-[11px] text-slate-600 z-20">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                    Lost Reports
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                    Found Reports
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-indigo-600" />
                    Potential Match / Route
                  </span>
                  <span className="text-slate-400 hidden sm:inline">Drag to orbit · Scroll to zoom · Click building</span>
                </div>
              </div>
            </WebGLErrorBoundary>
          )}
        </div>

        {/* Building Intelligence Side Panel */}
        {selectedBuilding && (
          <aside className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 shadow-sm p-4 flex flex-col max-h-[540px]">
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <span className="text-[11px] font-mono font-semibold text-indigo-600 uppercase">
                  {selectedBuilding.code} · {selectedBuilding.building_type}
                </span>
                <h3 className="font-display font-bold text-slate-900 text-base">
                  {selectedBuilding.name}
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close building panel"
                onClick={() => onSelectBuilding(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 mt-2.5 mb-3">{selectedBuilding.description}</p>

            <div className="grid grid-cols-3 gap-2 mb-3">
              <div className="p-2 rounded-xl bg-amber-50 border border-amber-100 text-center">
                <div className="text-lg font-bold text-amber-800">{selectedBuilding.lost_count}</div>
                <div className="text-[11px] text-amber-700">Lost</div>
              </div>
              <div className="p-2 rounded-xl bg-emerald-50 border border-emerald-100 text-center">
                <div className="text-lg font-bold text-emerald-800">{selectedBuilding.found_count}</div>
                <div className="text-[11px] text-emerald-700">Found</div>
              </div>
              <div className="p-2 rounded-xl bg-indigo-50 border border-indigo-100 text-center">
                <div className="text-lg font-bold text-indigo-800">{selectedBuilding.match_count}</div>
                <div className="text-[11px] text-indigo-700">Matches</div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 mb-3">
              {onReportHere && (
                <>
                  <button
                    type="button"
                    onClick={() => onReportHere('lost', selectedBuilding.id)}
                    className="flex-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white"
                  >
                    Report Lost Here
                  </button>
                  <button
                    type="button"
                    onClick={() => onReportHere('found', selectedBuilding.id)}
                    className="flex-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white"
                  >
                    Report Found Here
                  </button>
                </>
              )}
              {routeStartId && Number(routeStartId) !== selectedBuilding.id && (
                <button
                  type="button"
                  onClick={() => {
                    setRouteEndId(String(selectedBuilding.id));
                    computeRoute(Number(routeStartId), selectedBuilding.id);
                  }}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-50 hover:bg-indigo-100 text-indigo-700"
                >
                  <Navigation className="w-3.5 h-3.5" />
                  Show Walking Route Here
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Reported Items at This Location ({selectedBuildingReports.length})
              </h4>
              {selectedBuildingReports.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                  No reports match the current filters at this building.
                </div>
              ) : (
                selectedBuildingReports.map((rep) => (
                  <div
                    key={`${rep.report_type}-${rep.id}`}
                    className="p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                          rep.report_type === 'lost'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {rep.report_type.toUpperCase()} · {rep.status}
                      </span>
                      <span className="text-[11px] text-slate-400">{rep.incident_date}</span>
                    </div>
                    <p className="text-xs font-semibold text-slate-900">{rep.item_name}</p>
                    <p className="text-[11px] text-slate-600 line-clamp-2">{rep.description}</p>
                    {rep.report_type === 'found' &&
                      rep.status !== 'Returned' &&
                      rep.status !== 'Closed' &&
                      onClaimReport && (
                        <button
                          type="button"
                          onClick={() => onClaimReport(rep)}
                          className="mt-1 text-[11px] font-semibold text-emerald-700 hover:underline"
                        >
                          Submit Ownership Claim →
                        </button>
                      )}
                  </div>
                ))
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Smart Route Finder Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[180px]">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Starting Point
            </label>
            <select
              value={routeStartId}
              onChange={(e) => setRouteStartId(e.target.value)}
              className="w-full text-sm border border-slate-200 rounded-xl px-3 py-2 bg-white"
            >
              {buildings.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.code} — {b.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex-1 min-w-[180px]">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Destination Building
            </label>
            <select
              value={routeEndId}
              onChange={(e) => setRouteEndId(e.target.value)}
              className="w-full text-sm border border-slate-200 rounded-xl px-3 py-2 bg-white"
            >
              <option value="">Select destination...</option>
              {buildings.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.code} — {b.name}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            disabled={!routeStartId || !routeEndId || routeLoading}
            onClick={() => computeRoute(Number(routeStartId), Number(routeEndId))}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white transition-colors"
          >
            <Navigation className="w-4 h-4" />
            {routeLoading ? 'Calculating...' : 'Find 3D Route'}
          </button>
          {activeRoute && (
            <button
              type="button"
              onClick={() => setActiveRoute(null)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-medium bg-slate-100 hover:bg-slate-200 text-slate-700"
            >
              <RotateCcw className="w-4 h-4" />
              Reset Route
            </button>
          )}
        </div>

        {routeError && (
          <p className="mt-2 text-xs text-rose-600 flex items-center gap-1">
            <ShieldAlert className="w-3.5 h-3.5" />
            {routeError}
          </p>
        )}

        {activeRoute && (
          <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <span className="inline-flex items-center gap-1.5 font-semibold text-indigo-700">
                <Sparkles className="w-4 h-4" />
                {activeRoute.start_label} → {activeRoute.end_label}
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-indigo-50 text-indigo-800 border border-indigo-100">
                ~{activeRoute.total_distance_meters} m (Approx. {activeRoute.estimated_walk_minutes} min walk)
              </span>
            </div>
            <div className="text-xs text-slate-500">
              {activeRoute.disclaimer} Path: {activeRoute.path.map((p) => p.label).join(' → ')}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
