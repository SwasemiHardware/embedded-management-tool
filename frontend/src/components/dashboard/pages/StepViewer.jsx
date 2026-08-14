import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
// ======================================================================
//  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
//  Embedded Management Tool. All rights reserved.
// ======================================================================
const _EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL';

let occtInstance = null;

async function getOcct() {
    if (!occtInstance) {
        const createOcctImportJs = (await import('occt-import-js')).default;
        occtInstance = await createOcctImportJs({
            locateFile: (path) => `/wasm/${path}`
        });
    }
    return occtInstance;
}

export default function StepViewer({ url, containerStyle }) {
    const containerRef = useRef(null);

    useEffect(() => {
        const el = containerRef.current;
        if (!el || !url) return;

        const w = el.clientWidth || 400;
        const h = el.clientHeight || 300;

        const scene = new THREE.Scene();
        scene.background = new THREE.Color(0xffffff);

        const camera = new THREE.PerspectiveCamera(40, w / h, 0.01, 10000);
        camera.position.set(5, 4, 5);

        const renderer = new THREE.WebGLRenderer({ antialias: true });
        renderer.setSize(w, h);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        el.appendChild(renderer.domElement);

        const controls = new OrbitControls(camera, renderer.domElement);
        controls.enableDamping = true;
        controls.dampingFactor = 0.1;
        controls.target.set(0, 0, 0);
        controls.update();

        const ambient = new THREE.AmbientLight(0xffffff, 0.6);
        scene.add(ambient);
        const dir1 = new THREE.DirectionalLight(0xffffff, 1.0);
        dir1.position.set(5, 10, 7);
        scene.add(dir1);
        const dir2 = new THREE.DirectionalLight(0xffffff, 0.4);
        dir2.position.set(-3, 5, -5);
        scene.add(dir2);

        let animId;
        const animate = () => {
            animId = requestAnimationFrame(animate);
            controls.update();
            renderer.render(scene, camera);
        };
        animate();

        let group = null;
        let cancelled = false;

        (async () => {
            try {
                const occt = await getOcct();
                if (cancelled) return;

                const res = await fetch(url);
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const buffer = await res.arrayBuffer();
                const result = occt.ReadStepFile(new Uint8Array(buffer), null);
                if (!result.success) throw new Error('STEP parse failed');
                if (cancelled) return;

                group = new THREE.Group();
                const defaultColor = new THREE.Color(0.58, 0.63, 0.78);
                result.meshes.forEach((m) => {
                    const pos = m.attributes.position.array;
                    if (!pos || pos.length < 3) return;
                    const positions = pos instanceof Float32Array ? pos : new Float32Array(pos);
                    // Convert Z-up to Y-up for Three.js (Altium STEP files are Z-up)
                    for (let vi = 0; vi < positions.length; vi += 3) {
                        const y = positions[vi + 1];
                        positions[vi + 1] = positions[vi + 2];
                        positions[vi + 2] = -y;
                    }
                    const indexArr = m.index?.array;
                    const indices = indexArr ? (indexArr instanceof Uint32Array ? indexArr : new Uint32Array(indexArr)) : null;

                    if (indices && m.brep_faces?.length > 0) {
                        m.brep_faces.forEach((face) => {
                            const fc = face.color;
                            const color = fc ? new THREE.Color(fc[0], fc[1], fc[2]) : defaultColor;
                            const start = face.first * 3;
                            const end = (face.last + 1) * 3;
                            const faceIndices = indices.slice(start, end);
                            const geom = new THREE.BufferGeometry();
                            geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
                            geom.setIndex(new THREE.BufferAttribute(faceIndices, 1));
                            geom.computeVertexNormals();
                            geom.computeBoundingSphere();
                            const mat = new THREE.MeshStandardMaterial({
                                color, metalness: 0.2, roughness: 0.35, side: THREE.DoubleSide
                            });
                            group.add(new THREE.Mesh(geom, mat));
                        });
                    } else {
                        const geom = new THREE.BufferGeometry();
                        geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
                        if (indices) geom.setIndex(new THREE.BufferAttribute(indices, 1));
                        geom.computeVertexNormals();
                        geom.computeBoundingSphere();
                        const c = m.color || [0.58, 0.63, 0.78];
                        const mat = new THREE.MeshStandardMaterial({
                            color: new THREE.Color(c[0], c[1], c[2]),
                            metalness: 0.2, roughness: 0.35, side: THREE.DoubleSide,
                        });
                        group.add(new THREE.Mesh(geom, mat));
                    }
                });

                if (group.children.length === 0) {
                    throw new Error('No meshes found in STEP file');
                }

                scene.add(group);

                const box = new THREE.Box3().setFromObject(group);
                const center = box.getCenter(new THREE.Vector3());
                const size = box.getSize(new THREE.Vector3());
                const maxDim = Math.max(size.x, size.y, size.z);

                if (maxDim > 0) {
                    const fitScale = 2 / maxDim;
                    group.scale.setScalar(fitScale);
                    group.position.copy(center.clone().multiplyScalar(-fitScale));

                    const dist = maxDim * fitScale * 2.5;
                    camera.position.set(dist * 0.7, dist * 0.5, dist * 0.7);
                    controls.target.set(0, 0, 0);
                    controls.update();
                }

            } catch (err) {
                console.error('StepViewer error:', err);
                const div = document.createElement('div');
                div.style.cssText = 'position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#ef4444;font-size:11px;background:rgba(0,0,0,0.5);z-index:10;padding:12px;text-align:center;word-break:break-all';
                div.textContent = err?.message || 'Failed to load 3D model';
                el.appendChild(div);
            }
        })();

        const ro = new ResizeObserver(() => {
            const w2 = el.clientWidth;
            const h2 = el.clientHeight;
            if (w2 && h2) {
                camera.aspect = w2 / h2;
                camera.updateProjectionMatrix();
                renderer.setSize(w2, h2);
            }
        });
        ro.observe(el);

        return () => {
            cancelled = true;
            cancelAnimationFrame(animId);
            ro.disconnect();
            controls.dispose();
            renderer.dispose();
            if (el.contains(renderer.domElement)) el.removeChild(renderer.domElement);
        };
    }, [url]);

    return <div ref={containerRef} style={{ width: '100%', height: '100%', position: 'relative', ...containerStyle }} />;
}
