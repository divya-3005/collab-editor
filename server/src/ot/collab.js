export const MAX_STEPS_PER_DOC = 2000

const documentStates = new Map()
const evictionTimers = new Map()

export function initCollabState(documentId, initialHtml = '') {
  cancelEviction(documentId)
  if (!documentStates.has(documentId)) {
    documentStates.set(documentId, {
      baseHtml: initialHtml || '',
      baseVersion: 0,
      lastSavedVersion: 0,
      version: 0,
      steps: [],
    })
  }
  return documentStates.get(documentId)
}

export function getCollabState(documentId) {
  return initCollabState(documentId, '')
}

export function peekCollabState(documentId) {
  return documentStates.get(documentId) || null
}

// Keep baseHtml aligned with baseVersion: never prune steps without a saved checkpoint,
// otherwise full-sync replays older HTML against newer step indices.
export function addSteps(documentId, steps, clientID) {
  const state = getCollabState(documentId)
  if (state.steps.length + steps.length > MAX_STEPS_PER_DOC) {
    return null
  }

  for (const step of steps) {
    state.steps.push({ step, clientID })
  }
  state.version += steps.length
  return state.version
}

export function updateCheckpoint(documentId, html, version) {
  const state = documentStates.get(documentId)
  if (!state) return false
  if (typeof version !== 'number' || !Number.isInteger(version)) return false
  if (version < state.baseVersion || version > state.version) return false

  if (version > state.lastSavedVersion) {
    state.lastSavedVersion = version
  }
  if (version === state.baseVersion) {
    state.baseHtml = html || ''
    return true
  }

  const dropCount = version - state.baseVersion
  state.steps = state.steps.slice(dropCount)
  state.baseVersion = version
  state.baseHtml = html || ''
  return true
}

export function getStepsSince(documentId, fromVersion) {
  const state = getCollabState(documentId)

  if (!Number.isInteger(fromVersion) || fromVersion < state.baseVersion || fromVersion > state.version) {
    return {
      steps: [],
      clientIDs: [],
      currentVersion: state.version,
      baseVersion: state.baseVersion,
      needsFullSync: true,
    }
  }

  if (fromVersion === state.version) {
    return {
      steps: [],
      clientIDs: [],
      currentVersion: state.version,
      baseVersion: state.baseVersion,
      needsFullSync: false,
    }
  }

  const relevant = state.steps.slice(fromVersion - state.baseVersion)
  return {
    steps: relevant.map(e => e.step),
    clientIDs: relevant.map(e => e.clientID),
    currentVersion: state.version,
    baseVersion: state.baseVersion,
    needsFullSync: false,
  }
}

export function getFullSyncState(documentId) {
  const state = getCollabState(documentId)
  return {
    baseHtml: state.baseHtml,
    baseVersion: state.baseVersion,
    version: state.version,
    steps: state.steps.map(e => e.step),
    clientIDs: state.steps.map(e => e.clientID),
  }
}

export function resetDocument(documentId, newHtml = '') {
  cancelEviction(documentId)
  const fresh = {
    baseHtml: newHtml || '',
    baseVersion: 0,
    lastSavedVersion: 0,
    version: 0,
    steps: [],
  }
  documentStates.set(documentId, fresh)
  return fresh
}

export function evictDocument(documentId) {
  cancelEviction(documentId)
  documentStates.delete(documentId)
}

export function scheduleEviction(documentId, delayMs = 30_000, onEvict = null) {
  cancelEviction(documentId)
  const timer = setTimeout(() => {
    evictionTimers.delete(documentId)
    documentStates.delete(documentId)
    if (onEvict) onEvict(documentId)
  }, delayMs)
  if (typeof timer.unref === 'function') timer.unref()
  evictionTimers.set(documentId, timer)
}

export function cancelEviction(documentId) {
  const existing = evictionTimers.get(documentId)
  if (existing) {
    clearTimeout(existing)
    evictionTimers.delete(documentId)
  }
}
