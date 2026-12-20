// Coordinates on-demand map preparation (e.g. Pune) with strict request-token ownership
// so map switches and cancellations never leak stale overlays, downloads, or abort handles.
export function createMapLoadController({
  isMapReady,
  prepareMap,
  loadOverlayModules,
  onReady,
  overlayOptions = {},
  pollIntervalMs = 120,
  onError = err => console.warn('Pune load failed', err),
  setTimer = (fn, ms) => setInterval(fn, ms),
  clearTimer = id => clearInterval(id)
}) {
  let requestToken = 0;
  let activeAbort = null;
  let activeRetry = null;
  let activeSource = null;
  let activeMapId = null;
  let pendingSave = null;
  let overlay = null;

  function discardPendingSave() {
    if (!pendingSave) return;
    const prev = pendingSave;
    pendingSave = null;
    prev.resolve(false);
  }

  function cancel() {
    requestToken++;
    activeAbort?.abort();
    activeAbort = null;
    activeRetry = null;
    activeSource = null;
    activeMapId = null;
    discardPendingSave();
    overlay?.hide();
  }

  async function runEnsureMapReady(mapId, token, retry, source = 'user') {
    if (isMapReady(mapId)) {
      if (token === requestToken) {
        activeRetry = null;
        activeSource = null;
        activeMapId = null;
        overlay?.hide();
      }
      return token === requestToken;
    }

    // Create and publish the abort controller before any await so an early map switch
    // during dynamic import() cancels this request cleanly.
    const controller = new AbortController();
    activeAbort = controller;
    activeRetry = retry;
    activeSource = source;
    activeMapId = mapId;
    let timer = null;
    let succeeded = false;

    const isCurrent = () => token === requestToken && !controller.signal.aborted;

    try {
      let modules;
      try {
        modules = await loadOverlayModules();
      } catch (err) {
        if (isCurrent()) {
          activeRetry = null;
          activeSource = null;
          activeMapId = null;
          onError?.(err);
        }
        return false;
      }

      if (!isCurrent()) return false;

      const { createLoadingOverlay, IDLE_SNAPSHOT, failedSnapshot } = modules;
      overlay ||= createLoadingOverlay({
        ...overlayOptions,
        onCancel: () => cancel(),
        onRetry: () => activeRetry?.()
      });

      if (!isCurrent()) return false;

      overlay.reset();
      overlay.show();

      let tracker = null;
      let failure = null;
      const poll = () => {
        if (!isCurrent()) return;
        overlay.update(failure || (tracker ? tracker.snapshot() : IDLE_SNAPSHOT));
      };
      timer = setTimer(poll, pollIntervalMs);
      poll();

      try {
        await prepareMap(mapId, {
          signal: controller.signal,
          onTracker: t => {
            if (isCurrent()) tracker = t;
          }
        });
        // Cancel or map switch can land while the last step is finishing; never enter a map the player backed out of.
        if (!isCurrent()) {
          if (token === requestToken && controller.signal.aborted) {
            activeRetry = null;
            activeSource = null;
            activeMapId = null;
            overlay.hide();
          }
          return false;
        }
        poll();
        overlay.hide();
        activeRetry = null;
        activeSource = null;
        activeMapId = null;
        succeeded = true;
        return true;
      } catch (err) {
        if (token !== requestToken) return false;
        if (controller.signal.aborted) {
          activeRetry = null;
          activeSource = null;
          activeMapId = null;
          overlay.hide();
          return false;
        }
        // Failures before preparePune publishes a tracker (manifest request) have no snapshot of their own.
        if (!tracker) failure = failedSnapshot(err);
        poll(); // failed snapshot: overlay shows the error and the Retry button
        // Abort sibling fetches still running under Promise.all (e.g. loadPuneData) before releasing activeAbort.
        if (!controller.signal.aborted) controller.abort();
        onError?.(err);
        return false;
      }
    } finally {
      if (timer != null) clearTimer(timer);
      if (!succeeded && !controller.signal.aborted) controller.abort();
      if (activeAbort === controller) {
        activeAbort = null;
        activeMapId = null;
      }
    }
  }

  async function ensureMapReady(mapId, retry, options = {}) {
    const source = options?.source === 'save' ? 'save' : 'user';
    if (source === 'save' && activeSource === 'user' && activeAbort !== null) {
      return false;
    }
    const token = ++requestToken;
    activeAbort?.abort();
    activeAbort = null;
    activeRetry = null;
    activeSource = source;
    activeMapId = mapId;
    discardPendingSave();
    return runEnsureMapReady(mapId, token, retry, source);
  }

  async function loadThenInit(mapId, seed, options = {}) {
    const source = options?.source === 'save' ? 'save' : 'user';
    if (source === 'save' && activeSource === 'user' && activeAbort !== null) {
      return false;
    }
    const token = ++requestToken;
    activeAbort?.abort();
    activeAbort = null;
    activeRetry = null;
    activeSource = source;
    activeMapId = mapId;
    discardPendingSave();
    if (isMapReady(mapId)) {
      activeSource = null;
      activeMapId = null;
      overlay?.hide();
      onReady?.(mapId, seed);
      return true;
    }
    const retry = typeof options === 'function'
      ? options
      : (typeof options?.retry === 'function' ? options.retry : () => loadThenInit(mapId, seed, { source }));
    const ok = await runEnsureMapReady(mapId, token, retry, source);
    if (!ok || token !== requestToken) {
      if (pendingSave?.token === token) discardPendingSave();
      return false;
    }
    const deferred = pendingSave && pendingSave.token === token && pendingSave.mapId === mapId
      ? pendingSave
      : null;
    if (deferred) pendingSave = null;
    else if (pendingSave?.token === token) discardPendingSave();
    onReady?.(mapId, deferred?.seed ?? seed);
    if (deferred) {
      if (token !== requestToken) {
        deferred.resolve(false);
        return false;
      }
      const built = !deferred.ensureMapBuilt || deferred.ensureMapBuilt(mapId);
      if (built) deferred.onApply?.();
      deferred.resolve(Boolean(built));
    }
    return true;
  }

  async function runForSave({ mapId, seed, getCurrentMapId, isValidMap = Boolean, ensureMapBuilt, onSwitchReady, onApply }) {
    const currentMapId = getCurrentMapId();
    const targetMapId = mapId && isValidMap(mapId) ? mapId : null;
    const switchesMap = Boolean(targetMapId && targetMapId !== currentMapId);
    const hasActiveUserLoad = activeSource === 'user' && activeAbort !== null;

    if (hasActiveUserLoad) {
      // Background world saves must never cancel or hide an in-flight player-initiated map switch.
      // When a room save targets the pending destination (e.g. Pune room invite loading while still on SF),
      // defer the latest matching save until that user load succeeds, and discard it if navigation changes.
      if (switchesMap) {
        if (targetMapId !== activeMapId) return false;
        discardPendingSave();
        const pendingToken = requestToken;
        return new Promise(resolve => {
          pendingSave = {
            token: pendingToken,
            mapId: targetMapId,
            seed,
            ensureMapBuilt,
            onSwitchReady,
            onApply,
            resolve
          };
        });
      }
      const activeMap = targetMapId || currentMapId;
      if (ensureMapBuilt && !ensureMapBuilt(activeMap)) return false;
      onApply?.();
      return true;
    }

    if (switchesMap && !isMapReady(targetMapId)) {
      const retry = () => runForSave({ mapId, seed, getCurrentMapId, isValidMap, ensureMapBuilt, onSwitchReady, onApply });
      const loadPromise = loadThenInit(targetMapId, seed, { retry, source: 'save' });
      const token = requestToken;
      const ok = await loadPromise;
      if (!ok || token !== requestToken) return false;
      if (ensureMapBuilt && !ensureMapBuilt(targetMapId)) return false;
      onApply?.();
      return true;
    }

    if (activeSource === 'save' || switchesMap) {
      cancel();
    }
    if (switchesMap) {
      onSwitchReady?.(targetMapId, seed);
    }
    const activeMap = targetMapId || currentMapId;
    if (ensureMapBuilt && !ensureMapBuilt(activeMap)) return false;
    onApply?.();
    return true;
  }

  return {
    loadThenInit,
    ensureMapReady,
    runForSave,
    cancel,
    getActiveAbort: () => activeAbort,
    getActiveSource: () => activeSource,
    getActiveMapId: () => activeMapId
  };
}
