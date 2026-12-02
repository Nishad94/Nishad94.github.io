// Pyodide WebAssembly Python 3.12 Sandbox Runner (Isolated Web Worker + Hard Timeout Protection)
// Runs user Python code off the main thread so accidental infinite loops NEVER freeze the 3D Citadel,
// and cleanly serializes deterministic visible/hidden test results as pure JSON!

const PYODIDE_INDEX_URL = 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/';
const PYODIDE_SCRIPT_URL = `${PYODIDE_INDEX_URL}pyodide.js`;
const BOOT_TIMEOUT_MS = 45000;
const EXECUTION_TIMEOUT_MS = 8500;

const HARNESS_PY = `
import io, json, sys, time, traceback

def _sev2_execute(user_code, test_suite_code):
    sys.setrecursionlimit(2000)
    out_buf = io.StringIO()
    err_buf = io.StringIO()
    old_out, old_err = sys.stdout, sys.stderr
    sys.stdout, sys.stderr = out_buf, err_buf
    t_start = time.perf_counter()
    ns = {"__name__": "__main__"}
    compile_error = None
    results = []

    try:
        compiled_user = compile(user_code, "solution.py", "exec")
        exec(compiled_user, ns)
    except SyntaxError as exc:
        compile_error = f"SyntaxError (line {exc.lineno}): {exc.msg}\\n{exc.text or ''}".strip()
    except Exception:
        compile_error = traceback.format_exc()

    if compile_error is None:
        try:
            compiled_tests = compile(test_suite_code, "tests.py", "exec")
            exec(compiled_tests, ns)
        except Exception:
            compile_error = "Test harness error:\\n" + traceback.format_exc()

    if compile_error is None:
        tests = ns.get("TESTS", [])
        for entry in tests:
            name, is_hidden, fn = entry[0], bool(entry[1]), entry[2]
            t0 = time.perf_counter()
            try:
                fn()
                elapsed = round((time.perf_counter() - t0) * 1000.0, 2)
                results.append({"name": str(name), "hidden": is_hidden, "passed": True, "elapsedMs": elapsed, "error": None})
            except AssertionError as exc:
                elapsed = round((time.perf_counter() - t0) * 1000.0, 2)
                msg = str(exc).strip() or "Assertion failed"
                results.append({"name": str(name), "hidden": is_hidden, "passed": False, "elapsedMs": elapsed, "error": msg})
            except Exception as exc:
                elapsed = round((time.perf_counter() - t0) * 1000.0, 2)
                tb = traceback.format_exc().strip().splitlines()
                tail = tb[-1] if tb else f"{type(exc).__name__}: {exc}"
                results.append({"name": str(name), "hidden": is_hidden, "passed": False, "elapsedMs": elapsed, "error": tail})

    sys.stdout, sys.stderr = old_out, old_err
    total_ms = round((time.perf_counter() - t_start) * 1000.0, 2)
    passed_count = sum(1 for r in results if r["passed"])
    total_count = len(results)
    ok = (compile_error is None) and (total_count > 0) and (passed_count == total_count)
    stdout_text = out_buf.getvalue()
    stderr_text = err_buf.getvalue()
    if stderr_text:
        stdout_text = (stdout_text + ("\\n" if stdout_text else "") + stderr_text).strip()

    return json.dumps({
        "ok": ok,
        "compileError": compile_error,
        "passedCount": passed_count,
        "totalCount": total_count,
        "elapsedMs": total_ms,
        "stdout": stdout_text[:4000],
        "results": results
    })
`;

const WORKER_SOURCE = `
let pyodidePromise = null;
const HARNESS_PY = ${JSON.stringify(HARNESS_PY)};

async function ensurePyodide() {
  if (pyodidePromise) return pyodidePromise;
  postMessage({ type: 'status', message: 'Downloading Python 3.12 WebAssembly runtime…' });
  pyodidePromise = (async () => {
    if (typeof self.loadPyodide !== 'function') {
      importScripts(${JSON.stringify(PYODIDE_SCRIPT_URL)});
    }
    postMessage({ type: 'status', message: 'Warming CPython sandbox…' });
    const py = await self.loadPyodide({ indexURL: ${JSON.stringify(PYODIDE_INDEX_URL)} });
    postMessage({ type: 'status', message: 'Python 3.12 ready' });
    return py;
  })();
  try {
    return await pyodidePromise;
  } catch (err) {
    pyodidePromise = null;
    throw err;
  }
}

let harnessInstalled = false;

onmessage = async (ev) => {
  const { id, type, userCode, testSuitePy } = ev.data || {};
  if (type === 'preload') {
    try {
      await ensurePyodide();
      postMessage({ id, type: 'preloaded', ok: true });
    } catch (err) {
      postMessage({ id, type: 'preloaded', ok: false, error: String(err?.message || err) });
    }
    return;
  }

  if (type === 'run') {
    try {
      const py = await ensurePyodide();
      if (!harnessInstalled) {
        await py.runPythonAsync(HARNESS_PY);
        harnessInstalled = true;
      }
      py.globals.set('_sev2_user_code', String(userCode ?? ''));
      py.globals.set('_sev2_test_suite', String(testSuitePy ?? ''));
      postMessage({ id, type: 'exec_start' });
      try {
        const jsonText = await py.runPythonAsync('_sev2_execute(_sev2_user_code, _sev2_test_suite)');
        postMessage({ id, type: 'result', payload: JSON.parse(String(jsonText)) });
      } finally {
        try { py.globals.delete('_sev2_user_code'); } catch (_) {}
        try { py.globals.delete('_sev2_test_suite'); } catch (_) {}
      }
    } catch (err) {
      postMessage({
        id,
        type: 'result',
        payload: {
          ok: false,
          runtimeUnavailable: true,
          compileError: 'Python WebAssembly runtime could not load (check internet connection): ' + String(err?.message || err),
          passedCount: 0,
          totalCount: 0,
          elapsedMs: 0,
          stdout: '',
          results: []
        }
      });
    }
  }
};
`;

let worker = null;
let workerUrl = null;
let ready = false;
let reqSeq = 0;
const pending = new Map();
let activeStatusCb = null;

function destroyWorker(reasonMsg) {
  if (worker) {
    try { worker.terminate(); } catch (_) {}
    worker = null;
  }
  ready = false;
  for (const [id, entry] of pending.entries()) {
    clearTimeout(entry.timer);
    pending.delete(id);
    entry.resolve({
      ok: false,
      timedOut: true,
      compileError: reasonMsg || 'Execution terminated.',
      passedCount: 0,
      totalCount: 0,
      elapsedMs: EXECUTION_TIMEOUT_MS,
      stdout: '',
      results: []
    });
  }
}

function getWorker() {
  if (worker) return worker;
  if (typeof Worker === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined') {
    return null;
  }
  if (!workerUrl) {
    workerUrl = URL.createObjectURL(new Blob([WORKER_SOURCE], { type: 'application/javascript' }));
  }
  worker = new Worker(workerUrl);
  worker.onmessage = (ev) => {
    const msg = ev.data || {};
    if (msg.type === 'status') {
      if (msg.message === 'Python 3.12 ready') ready = true;
      activeStatusCb?.(msg.message);
      return;
    }
    const entry = pending.get(msg.id);
    if (!entry) return;
    if (msg.type === 'exec_start') {
      clearTimeout(entry.timer);
      entry.timer = setTimeout(() => {
        destroyWorker('⏱️ Execution timed out after 8.5s (possible infinite loop or O(N²) slowdown). Sandbox restarted cleanly.');
      }, EXECUTION_TIMEOUT_MS);
      return;
    }
    clearTimeout(entry.timer);
    pending.delete(msg.id);
    if (msg.type === 'preloaded') {
      ready = Boolean(msg.ok);
      entry.resolve(Boolean(msg.ok));
    } else if (msg.type === 'result') {
      entry.resolve(msg.payload);
    }
  };
  worker.onerror = (ev) => {
    destroyWorker('Python sandbox worker error: ' + String(ev?.message || 'check internet connection'));
  };
  return worker;
}

export function isPythonReady() {
  return ready;
}

export function preloadPythonRuntime(onStatus) {
  if (onStatus) activeStatusCb = onStatus;
  if (ready) {
    onStatus?.('Python 3.12 ready');
    return Promise.resolve(true);
  }
  const w = getWorker();
  if (!w) return Promise.resolve(false);
  const id = ++reqSeq;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      resolve(false);
    }, 30000);
    pending.set(id, { resolve, timer });
    w.postMessage({ id, type: 'preload' });
  });
}

export function runPythonChallenge(userCode, challenge, onStatus) {
  if (onStatus) activeStatusCb = onStatus;
  const w = getWorker();
  if (!w) {
    return Promise.resolve({
      ok: false,
      runtimeUnavailable: true,
      compileError: 'Web Workers are unavailable in this browser environment.',
      passedCount: 0,
      totalCount: 0,
      elapsedMs: 0,
      stdout: '',
      results: []
    });
  }

  const id = ++reqSeq;
  return new Promise((resolve) => {
    // Boot timer allows cold WASM download; once worker sends 'exec_start', tightens to strict 8.5s execution kill!
    const timer = setTimeout(() => {
      destroyWorker('⏱️ Python runtime download timed out. Please retry.');
    }, BOOT_TIMEOUT_MS);
    pending.set(id, { resolve, timer });
    w.postMessage({
      id,
      type: 'run',
      userCode: String(userCode ?? ''),
      testSuitePy: String(challenge?.testSuitePy ?? '')
    });
  });
}
