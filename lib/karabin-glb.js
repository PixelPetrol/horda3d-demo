// ╔══════════════ KARABIN NONNY Z BLENDERA (28.11.2026) ══════════════╗
// Bogaty model karabinu do widoku z pierwszej osoby: `assets/modele/karabin_nonny.glb`, budowany skryptem
// `narzedzia/blender/karabin_nonny.py` (kolory i wypalone zacienienie w wierzchołkach, bez tekstur).
// Ten moduł zamienia GLB na części w formacie materiału skrzyń (`materialSkrzyn`): geometria BEZ indeksu
// z atrybutami position / normal / color / aFx. aFx.y (połysk metalu) bierze się z drugiego zestawu kolorów
// w pliku (`Fx`, kanał R), aFx.z = 1 to obrys — odwrócona powłoka doklejona tu, w przeglądarce (0 dodatkowych
// draw calli, tak samo jak w modelach z kodu).
// Zwraca { korpus, ziarna, szklo, zamek }: każda część to THREE.Group ustawiona w swoim punkcie obrotu
// (początek obiektu w Blenderze), z jedną siatką w środku — gra animuje je jak części modelu z kodu.
// ╚═══════════════════════════════════════════════════════════════════╝

function doTablicy(attr, ile) {
  // atrybut glTF bywa znormalizowaną liczbą całkowitą (kolory) — getX/getY/getZ oddają już wartości 0..1
  const n = attr.count, out = new Float32Array(n * ile);
  for (let i = 0; i < n; i++) {
    out[i * ile] = attr.getX(i);
    if (ile > 1) out[i * ile + 1] = attr.getY(i);
    if (ile > 2) out[i * ile + 2] = attr.getZ(i);
  }
  return out;
}

// geometria w formacie materiału skrzyń + opcjonalny obrys (odwrócona powłoka o grubości `w`)
function przygotuj(THREE, zrodlo, w, kolObrysu) {
  const g = zrodlo.index ? zrodlo.toNonIndexed() : zrodlo;
  const n = g.attributes.position.count;
  const P = doTablicy(g.attributes.position, 3), N = doTablicy(g.attributes.normal, 3);
  const kol = g.attributes.color, fx = g.attributes.color_1;
  const C = kol ? doTablicy(kol, 3) : new Float32Array(n * 3).fill(0.8);
  const extra = w > 0 ? n : 0;
  const p2 = new Float32Array((n + extra) * 3), n2 = new Float32Array((n + extra) * 3), c2 = new Float32Array((n + extra) * 3), f2 = new Float32Array((n + extra) * 4);
  p2.set(P); n2.set(N); c2.set(C);
  for (let i = 0; i < n; i++) f2[i * 4 + 1] = fx ? fx.getX(i) : 0;       // aFx.y = metal
  if (w > 0) {
    // uśrednione normalne wierzchołków leżących w tym samym miejscu (gładka powłoka także na ostrych krawędziach)
    const mapa = new Map(), klucz = i => Math.round(P[i * 3] * 4000) + ',' + Math.round(P[i * 3 + 1] * 4000) + ',' + Math.round(P[i * 3 + 2] * 4000);
    const K = new Array(n);
    for (let i = 0; i < n; i++) {
      const k = (K[i] = klucz(i)); let a = mapa.get(k);
      if (!a) mapa.set(k, (a = [0, 0, 0]));
      a[0] += N[i * 3]; a[1] += N[i * 3 + 1]; a[2] += N[i * 3 + 2];
    }
    for (const a of mapa.values()) { const l = Math.hypot(a[0], a[1], a[2]) || 1; a[0] /= l; a[1] /= l; a[2] /= l; }
    for (let t = 0; t + 2 < n; t += 3) {
      const kol3 = [t, t + 2, t + 1];                                   // odwrócone nawinięcie
      for (let q = 0; q < 3; q++) {
        const i = kol3[q], o = n + t + q, a = mapa.get(K[i]);
        p2[o * 3] = P[i * 3] + a[0] * w; p2[o * 3 + 1] = P[i * 3 + 1] + a[1] * w; p2[o * 3 + 2] = P[i * 3 + 2] + a[2] * w;
        n2[o * 3] = a[0]; n2[o * 3 + 1] = a[1]; n2[o * 3 + 2] = a[2];
        c2[o * 3] = kolObrysu[0]; c2[o * 3 + 1] = kolObrysu[1]; c2[o * 3 + 2] = kolObrysu[2];
        f2[o * 4 + 2] = 1;                                              // aFx.z = obrys (bez światła)
      }
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(p2, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(n2, 3));
  out.setAttribute('color', new THREE.BufferAttribute(c2, 3));
  out.setAttribute('aFx', new THREE.BufferAttribute(f2, 4));
  out.computeBoundingBox(); out.computeBoundingSphere();
  return out;
}

export async function wczytajKarabinGLB(THREE, GLTFLoader, url, o = {}) {
  const gltf = await new GLTFLoader().loadAsync(url);
  const obrys = o.obrys == null ? 0.003 : o.obrys, kolObrysu = o.kolorObrysu || [0.008, 0.004, 0.006];
  const czesci = {}; let trojkaty = 0;
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse(ob => {
    if (!ob.isMesh) return;
    const nazwa = ob.name.replace(/[^a-z]/gi, '');
    const szklo = nazwa === 'szklo';
    const geo = przygotuj(THREE, ob.geometry, szklo || nazwa === 'ziarna' ? 0 : obrys, kolObrysu);
    const mesh = new THREE.Mesh(geo, szklo && o.matSzklo ? o.matSzklo : o.mat);
    if (szklo) mesh.renderOrder = 2;
    mesh.frustumCulled = false;                                          // broń jest zawsze w kadrze, a części się poruszają
    const grupa = new THREE.Group();
    grupa.name = nazwa; grupa.position.copy(ob.position); grupa.add(mesh);
    czesci[nazwa] = grupa; trojkaty += geo.attributes.position.count / 3;
  });
  czesci._trojkaty = trojkaty;
  return czesci;
}
