// Scene-group GPU teardown helper for Pune world switches.
// Disposes InstancedMesh instance buffers alongside geometries, materials, and owned texture maps.
export function disposeGroupResources(group, externalNormalMap) {
  const seen = new Set();
  const free = r => {
    if (!r || seen.has(r) || r === externalNormalMap) return;
    seen.add(r);
    r.dispose?.();
  };
  group.traverse(o => {
    if (o.isInstancedMesh && typeof o.dispose === 'function') free(o);
    free(o.geometry);
    const m = o.material;
    if (!m) return;
    for (const mm of Array.isArray(m) ? m : [m]) {
      free(mm.map);
      free(mm.emissiveMap);
      free(mm.alphaMap);
      free(mm.normalMap);
      free(mm.bumpMap);
      free(mm);
    }
  });
}
