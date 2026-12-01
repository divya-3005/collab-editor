import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'

export const cursorPluginKey = new PluginKey('liveCursors')

export const LiveCursors = Extension.create({
  name: 'liveCursors',

  addStorage() {
    return {
      cursors: new Map(),
    }
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: cursorPluginKey,

        state: {
          init: () => DecorationSet.empty,

          apply: (tr, oldSet) => {
            let set = oldSet.map(tr.mapping, tr.doc)
            const action = tr.getMeta(cursorPluginKey)

            if (action && action.cursors) {
              const decorations = []

              action.cursors.forEach((user, socketId) => {
                if (user.position === null || user.position === undefined) return
                const pos = Math.max(0, Math.min(user.position, tr.doc.content.size))

                const cursorWidget = document.createElement('span')
                cursorWidget.classList.add('collaboration-cursor__caret')
                cursorWidget.style.borderLeftColor = user.color

                const label = document.createElement('div')
                label.classList.add('collaboration-cursor__label')
                label.style.backgroundColor = user.color
                label.textContent = user.name

                if (!user.showLabel) {
                  label.classList.add('collaboration-cursor__label--hidden')
                }

                cursorWidget.appendChild(label)

                decorations.push(
                  Decoration.widget(pos, cursorWidget, {
                    key: socketId,
                    side: 1,
                    marks: [],
                  })
                )
              })

              set = DecorationSet.create(tr.doc, decorations)
            }

            return set
          },
        },

        props: {
          decorations(state) {
            return this.getState(state)
          },
        },
      }),
    ]
  },
})
