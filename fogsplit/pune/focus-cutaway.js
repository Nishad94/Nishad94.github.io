// A focus-only cutaway changes individual static instances, never their shared mesh or material.
export function createFocusCutaway() {
  const saved = new Map();
  function clear() {
    for (const [object, instances] of saved) {
      for (const [id, matrix] of instances) object.instanceMatrix.array.set(matrix, id * 16);
      object.instanceMatrix.needsUpdate = true;
    }
    saved.clear();
  }
  return {
    clear,
    focus(hits) {
      clear();
      for (const { object, instanceId: id } of hits) {
        if (!object?.isInstancedMesh || !Number.isInteger(id) || id < 0 || id >= object.count) continue;
        let instances = saved.get(object);
        if (!instances) saved.set(object, instances = new Map());
        if (instances.has(id)) continue;
        const array = object.instanceMatrix.array, offset = id * 16;
        instances.set(id, array.slice(offset, offset + 16));
        array.fill(0, offset, offset + 16);
        array[offset + 15] = 1;
        object.instanceMatrix.needsUpdate = true;
      }
    }
  };
}
