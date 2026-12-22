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
  let retrying = false;
  let overlay = null;

  function discardPendingSave() {
    if (!pendingSave) return;
    const prev = pendingSave;
    pendingSave = null;
    prev.resolve(false);
  }

  function applyDeferredSave(mapId, token, seed) {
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
        onRetry: () => {
          retrying = true;
          try {
            return activeRetry?.();
          } finally {
            retrying = false;
          }
        }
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
    const preservePending = retrying && pendingSave?.mapId === mapId;
    activeAbort?.abort();
    activeAbort = null;
    activeRetry = null;
    activeSource = source;
    activeMapId = mapId;
    if (preservePending) pendingSave.token = token;
    else discardPendingSave();
    return runEnsureMapReady(mapId, token, retry, source);
  }

  async function loadThenInit(mapId, seed, options = {}) {
    const source = options?.source === 'save' ? 'save' : 'user';
    if (source === 'save' && activeSource === 'user' && activeAbort !== null) {
      return false;
    }
    const token = ++requestToken;
    const preservePending = retrying && pendingSave?.mapId === mapId;
    activeAbort?.abort();
    activeAbort = null;
    activeRetry = null;
    activeSource = source;
    activeMapId = mapId;
    if (preservePending) pendingSave.token = token;
    else discardPendingSave();
    if (isMapReady(mapId)) {
      activeSource = null;
      activeMapId = null;
      overlay?.hide();
      return applyDeferredSave(mapId, token, seed);
    }
    const retry = typeof options === 'function'
      ? options
      : (typeof options?.retry === 'function' ? options.retry : () => loadThenInit(mapId, seed, { source }));
    const ok = await runEnsureMapReady(mapId, token, retry, source);
    if (!ok || token !== requestToken) {
      // Retain pendingSave across Retry when this load failed with Retry available; discard on Cancel/navigation/import error.
      if (pendingSave?.token === token && (token !== requestToken || !activeRetry)) {
        discardPendingSave();
      } else if (pendingSave?.token === token && source === 'save') {
        // Report this failed attempt while retaining its latest snapshot for the Retry continuation.
        pendingSave.resolve(false);
      }
      return false;
    }
    return applyDeferredSave(mapId, token, seed);
  }

  async function runForSave({ mapId, seed, getCurrentMapId, isValidMap = Boolean, ensureMapBuilt, onSwitchReady, onApply }) {
    const currentMapId = getCurrentMapId();
    const targetMapId = mapId && isValidMap(mapId) ? mapId : null;
    const switchesMap = Boolean(targetMapId && targetMapId !== currentMapId);
    const hasActiveUserLoad = activeSource === 'user' && activeAbort !== null;

    if (hasActiveUserLoad) {
      // Clear any earlier deferred save before inspecting this newer save (without cancelling the player's load)
      // so a stale deferred save can never overwrite a newer current-map or other-destination save.
      discardPendingSave();
      if (switchesMap) {
        if (targetMapId !== activeMapId) return false;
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
      const reuseLoad = activeSource === 'save' && activeMapId === targetMapId && activeAbort !== null;
      discardPendingSave();
      if (!reuseLoad) {
        // The deferred snapshot, not the original caller, owns application after loading/Retry.
        void loadThenInit(targetMapId, seed, { source: 'save' });
      }
      return new Promise(resolve => {
        pendingSave = { token: requestToken, mapId: targetMapId, seed, ensureMapBuilt, onSwitchReady, onApply, resolve };
      });
    }

    if (activeSource === 'save' || switchesMap) {
      cancel();
    } else if (pendingSave) {
      // A newer current-map save supersedes any deferred save left over from a failed Retry overlay.
      discardPendingSave();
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
