import { useState } from 'react'
import { Clock, X } from 'lucide-react'

export default function HistoryPanel({
  open,
  canEdit,
  versions,
  loadingVersions,
  previewingVersion,
  onSaveSnapshot,
  onPreviewVersion,
  onClose,
}) {
  const [snapshotName, setSnapshotName] = useState('')
  const [saving, setSaving] = useState(false)

  const handleSave = async (e) => {
    e.preventDefault()
    setSaving(true)
    try {
      await onSaveSnapshot(snapshotName.trim())
      setSnapshotName('')
    } finally {
      setSaving(false)
    }
  }

  return (
    <aside
      className={`fixed lg:absolute top-12 lg:top-0 right-0 bottom-0 w-80 max-w-[90vw] bg-[#faf9f5] dark:bg-[#141413] border-l border-stone-200 dark:border-stone-800 transition-transform duration-200 flex flex-col z-30 shadow-xl lg:shadow-none print-hidden ${
        open ? 'translate-x-0' : 'translate-x-full'
      }`}
    >
      <div className="px-4 py-3 border-b border-stone-200 dark:border-stone-800 flex justify-between items-center bg-white dark:bg-[#181817]">
        <span className="text-xs font-semibold text-stone-700 dark:text-stone-200">
          Version History
        </span>
        <button
          onClick={onClose}
          className="p-1 rounded text-stone-400 hover:text-stone-900 dark:hover:text-stone-100"
          aria-label="Close history panel"
        >
          <X size={14} />
        </button>
      </div>

      {canEdit && (
        <form onSubmit={handleSave} className="p-3 bg-white dark:bg-[#181817] border-b border-stone-200 dark:border-stone-800 space-y-2">
          <input
            type="text"
            value={snapshotName}
            onChange={(e) => setSnapshotName(e.target.value)}
            placeholder="Label (optional)"
            maxLength={100}
            disabled={!!previewingVersion || saving}
            className="w-full text-xs bg-stone-50 dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-md px-2.5 py-1.5 outline-none focus:ring-1 focus:ring-brand text-stone-900 dark:text-stone-100 disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={saving || !!previewingVersion}
            className="w-full text-xs font-medium bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 hover:opacity-90 py-1.5 rounded-md transition-opacity disabled:opacity-50"
          >
            {saving ? 'Saving…' : previewingVersion ? 'Exit preview to save' : 'Save snapshot'}
          </button>
        </form>
      )}

      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {loadingVersions ? (
          <p className="text-xs text-center text-stone-500 py-6">Loading…</p>
        ) : versions.length === 0 ? (
          <div className="text-center py-10 px-4 text-xs text-stone-400">
            <Clock size={20} className="mx-auto mb-2 opacity-40" />
            <p>No snapshots yet.</p>
          </div>
        ) : (
          versions.map((v) => (
            <div
              key={v.id}
              onClick={() => onPreviewVersion(v)}
              className={`p-2.5 rounded-md cursor-pointer border text-xs transition-colors ${
                previewingVersion?.id === v.id
                  ? 'bg-white dark:bg-stone-800 border-stone-300 dark:border-stone-700'
                  : 'border-transparent hover:bg-white dark:hover:bg-stone-900/60 hover:border-stone-200 dark:hover:border-stone-800'
              }`}
            >
              <div className="flex justify-between items-center text-stone-900 dark:text-stone-100 font-medium mb-0.5 gap-2">
                <span className="truncate">{v.name || `Version ${v.versionNumber}`}</span>
                <span className="text-[10px] text-stone-400 font-mono flex-shrink-0">
                  v{v.versionNumber}
                </span>
              </div>
              <div className="text-[11px] text-stone-500">
                {new Date(v.createdAt).toLocaleString()}
              </div>
            </div>
          ))
        )}
      </div>
    </aside>
  )
}
