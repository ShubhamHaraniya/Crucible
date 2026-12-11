/* Runs user code in the browser. Pyodide is self-hosted under /pyodide/ (copied from node_modules on install),
   and harness.py is the same file the backend uses to verify question packs. */
import harness from '../../backend/app/harness.py?raw'

let ready = null

function boot() {
  ready ??= (async () => {
    const base = `${self.location.origin}/pyodide/`
    const { loadPyodide } = await import(/* @vite-ignore */ `${base}pyodide.mjs`)
    const py = await loadPyodide({ indexURL: base })
    py.FS.mkdirTree('/crucible')
    py.FS.writeFile('/crucible/harness.py', harness)
    py.runPython('import sys\nsys.path.insert(0, "/crucible")\nimport harness')
    return py
  })()
  return ready
}

self.onmessage = async ({ data }) => {
  const { id, request } = data
  try {
    const py = await boot()
    if (request === 'warm') return self.postMessage({ id, result: { ok: true } })
    py.globals.set('crucible_request', JSON.stringify(request))
    const out = py.runPython('harness.run_json(crucible_request)')
    self.postMessage({ id, result: JSON.parse(out) })
  } catch (e) {
    self.postMessage({ id, error: String(e?.message || e) })
  }
}
