import { Extension } from '@tiptap/core'
import { EditorState } from '@tiptap/pm/state'
import { DOMParser as PMDOMParser } from '@tiptap/pm/model'
import { collab, sendableSteps, getVersion } from 'prosemirror-collab'

export const Collaboration = Extension.create({
  name: 'collaboration',

  addOptions() {
    return {
      version: 0,
      clientID: null,
      onSendSteps: null,
      isApplyingRemote: null,
      isPreviewing: null,
    }
  },

  addStorage() {
    return {
      clientID: this.options.clientID || `client-${Math.random().toString(36).slice(2)}`,
      plugin: null,
    }
  },

  addProseMirrorPlugins() {
    const clientID = this.options.clientID || this.storage.clientID
    this.storage.clientID = clientID
    const plugin = collab({
      version: this.options.version,
      clientID,
    })
    this.storage.plugin = plugin
    return [plugin]
  },

  onTransaction({ transaction }) {
    const { onSendSteps, isApplyingRemote, isPreviewing } = this.options
    if (!onSendSteps) return
    if (isApplyingRemote?.current) return
    if (isPreviewing?.current) return
    if (!transaction.docChanged) return

    const sendable = sendableSteps(this.editor.state)
    if (!sendable) return
    onSendSteps()
  },
})

// Swaps the collab plugin in place and replaces the doc without firing
// onTransaction so hydrating from DB or resetting a version never emits steps.
export function resetEditorCollabState(editor, html = '', version = 0, isApplyingRemoteRef = null) {
  if (!editor || editor.isDestroyed) return

  const collabExt = editor.extensionManager.extensions.find(e => e.name === 'collaboration')
  const wrapper = document.createElement('div')
  wrapper.innerHTML = html || ''
  const newDoc = PMDOMParser.fromSchema(editor.schema).parse(wrapper)

  if (isApplyingRemoteRef) isApplyingRemoteRef.current = true
  try {
    let newPlugins = editor.state.plugins
    if (collabExt) {
      const clientID = collabExt.storage.clientID
      const freshPlugin = collab({ version, clientID })
      newPlugins = editor.state.plugins.map(p =>
        p === collabExt.storage.plugin ? freshPlugin : p
      )
      collabExt.storage.plugin = freshPlugin
    }

    const newState = EditorState.create({
      schema: editor.schema,
      doc: newDoc,
      plugins: newPlugins,
    })

    editor.view.updateState(newState)
    editor.emit('transaction', { editor, transaction: newState.tr })
  } finally {
    if (isApplyingRemoteRef) isApplyingRemoteRef.current = false
  }
}

export { sendableSteps, getVersion }
