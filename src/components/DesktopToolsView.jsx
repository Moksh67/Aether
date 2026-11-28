import { useMemo, useState } from 'react';

const SUB_TABS = [
  { id: 'apps', label: 'Apps' },
  { id: 'web', label: 'Web' },
  { id: 'folders', label: 'Folders' },
  { id: 'clipboard', label: 'Clipboard' },
  { id: 'quick', label: 'Quick' },
];

const CLIPBOARD_ACTIONS = [
  { id: 'summarize', label: 'Summarize' },
  { id: 'explain', label: 'Explain' },
  { id: 'rewrite', label: 'Rewrite' },
  { id: 'key_points', label: 'Key Points' },
];

const STEP_TYPES = [
  { id: 'open_app', label: 'Open App' },
  { id: 'open_website', label: 'Open Website' },
  { id: 'open_folder', label: 'Open Folder' },
  { id: 'show_tab', label: 'Show Aether Tab' },
  { id: 'music_play_playlist', label: 'Play Playlist' },
];

const TAB_CHOICES = [
  { id: 'chat', label: 'Chat' },
  { id: 'tasks', label: 'Tasks' },
  { id: 'reminders', label: 'Reminders' },
  { id: 'notes', label: 'Notes' },
  { id: 'tools', label: 'Tools' },
  { id: 'music', label: 'Music' },
];

export function DesktopToolsView({ desktop, music }) {
  const [subTab, setSubTab] = useState('apps');

  // Apps state
  const [appSearch, setAppSearch] = useState('');
  const [newAppName, setNewAppName] = useState('');
  const [editingAppId, setEditingAppId] = useState(null);
  const [editingAppName, setEditingAppName] = useState('');

  // Websites state
  const [webSearch, setWebSearch] = useState('');
  const [showAddWeb, setShowAddWeb] = useState(false);
  const [webName, setWebName] = useState('');
  const [webUrl, setWebUrl] = useState('');
  const [editingWebId, setEditingWebId] = useState(null);

  // Folders state
  const [folderSearch, setFolderSearch] = useState('');
  const [newFolderName, setNewFolderName] = useState('');
  const [editingFolderId, setEditingFolderId] = useState(null);
  const [editingFolderName, setEditingFolderName] = useState('');

  // Quick Actions state
  const [showQaBuilder, setShowQaBuilder] = useState(false);
  const [editingQaId, setEditingQaId] = useState(null);
  const [qaName, setQaName] = useState('');
  const [qaDescription, setQaDescription] = useState('');
  const [qaSteps, setQaSteps] = useState([]);
  const [confirmRunId, setConfirmRunId] = useState(null);

  const playlists = music?.library?.playlists || [];

  const filteredApps = useMemo(() => {
    const q = appSearch.trim().toLowerCase();
    if (!q) return desktop.apps;
    return desktop.apps.filter((a) => a.name.toLowerCase().includes(q));
  }, [desktop.apps, appSearch]);

  const filteredWebsites = useMemo(() => {
    const q = webSearch.trim().toLowerCase();
    if (!q) return desktop.websites;
    return desktop.websites.filter(
      (w) => w.name.toLowerCase().includes(q) || w.url.toLowerCase().includes(q),
    );
  }, [desktop.websites, webSearch]);

  const filteredFolders = useMemo(() => {
    const q = folderSearch.trim().toLowerCase();
    if (!q) return desktop.folders;
    return desktop.folders.filter((f) => f.name.toLowerCase().includes(q));
  }, [desktop.folders, folderSearch]);

  const handleRegisterApp = async () => {
    const res = await desktop.selectAndRegisterApp({ name: newAppName.trim() || undefined });
    if (res?.ok) setNewAppName('');
  };

  const handleSaveAppRename = async (id) => {
    if (!editingAppName.trim()) return;
    const res = await desktop.updateApp({ id, name: editingAppName.trim() });
    if (res?.ok) {
      setEditingAppId(null);
      setEditingAppName('');
    }
  };

  const handleSaveWebsite = async (e) => {
    e.preventDefault();
    if (!webName.trim() || !webUrl.trim()) return;
    const res = editingWebId
      ? await desktop.updateWebsite({ id: editingWebId, name: webName.trim(), url: webUrl.trim() })
      : await desktop.addWebsite({ name: webName.trim(), url: webUrl.trim() });
    if (res?.ok) {
      setShowAddWeb(false);
      setEditingWebId(null);
      setWebName('');
      setWebUrl('');
    }
  };

  const handleRegisterFolder = async () => {
    const res = await desktop.selectAndRegisterFolder({ name: newFolderName.trim() || undefined });
    if (res?.ok) setNewFolderName('');
  };

  const handleSaveFolderRename = async (id) => {
    if (!editingFolderName.trim()) return;
    const res = await desktop.updateFolder({ id, name: editingFolderName.trim() });
    if (res?.ok) {
      setEditingFolderId(null);
      setEditingFolderName('');
    }
  };

  const defaultTargetForStep = (type) => {
    if (type === 'open_app') return desktop.apps[0]?.id || '';
    if (type === 'open_website') return desktop.websites[0]?.id || '';
    if (type === 'open_folder') return desktop.folders[0]?.id || '';
    if (type === 'music_play_playlist') return playlists[0]?.id || '';
    return '';
  };

  const openNewQaBuilder = () => {
    const defaultType = desktop.apps.length > 0 ? 'open_app' : 'show_tab';
    setEditingQaId(null);
    setQaName('');
    setQaDescription('');
    setQaSteps([
      defaultType === 'show_tab'
        ? { type: 'show_tab', tab: 'tasks', label: 'Open tasks view' }
        : { type: 'open_app', targetId: desktop.apps[0].id, label: `Open ${desktop.apps[0].name}` },
    ]);
    setShowQaBuilder(true);
  };

  const openEditQaBuilder = (qa) => {
    setEditingQaId(qa.id);
    setQaName(qa.name || '');
    setQaDescription(qa.description || '');
    setQaSteps(Array.isArray(qa.steps) ? qa.steps.map((s) => ({ ...s })) : []);
    setShowQaBuilder(true);
  };

  const handleAddStep = () => {
    setQaSteps((prev) => [...prev, { type: 'show_tab', tab: 'chat', label: 'Open chat view' }]);
  };

  const handleStepTypeChange = (index, nextType) => {
    setQaSteps((prev) =>
      prev.map((step, i) => {
        if (i !== index) return step;
        if (nextType === 'show_tab') {
          return { type: 'show_tab', tab: 'tasks', label: 'Open tasks view' };
        }
        const targetId = defaultTargetForStep(nextType);
        return { type: nextType, targetId, label: '' };
      }),
    );
  };

  const handleSaveQuickAction = async (e) => {
    e.preventDefault();
    if (!qaName.trim() || qaSteps.length === 0) return;
    const payload = {
      name: qaName.trim(),
      description: qaDescription.trim(),
      steps: qaSteps,
    };
    const res = editingQaId
      ? await desktop.updateQuickAction({ id: editingQaId, ...payload })
      : await desktop.createQuickAction(payload);
    if (res?.ok) {
      setShowQaBuilder(false);
      setEditingQaId(null);
      setQaName('');
      setQaDescription('');
      setQaSteps([]);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
      {/* Sub-navigation */}
      <div className="px-3 py-1.5 border-b border-white/[0.06] bg-[#0b0e16]/70 grid grid-cols-5 gap-1 shrink-0">
        {SUB_TABS.map((t) => {
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`px-1.5 py-1 rounded-lg text-[10.5px] font-medium transition-all cursor-pointer ${
                active
                  ? 'bg-violet-500/25 border border-violet-400/40 text-violet-100'
                  : 'border border-transparent text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Error banner */}
      {desktop.error && (
        <div
          role="alert"
          className="mx-3 mt-2 rounded-xl border border-rose-500/35 bg-rose-950/40 px-2.5 py-1.5 text-[11px] text-rose-200 flex items-center justify-between gap-2 shrink-0"
        >
          <span className="truncate">{desktop.error}</span>
          <button
            type="button"
            onClick={desktop.clearError}
            className="text-[10px] text-rose-300 hover:text-white cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Body */}
      <div className="flex-1 overflow-y-auto panel-scrollbar px-3 py-2.5 space-y-2.5">
        {subTab === 'apps' && (
          <>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={appSearch}
                onChange={(e) => setAppSearch(e.target.value)}
                placeholder="Search apps..."
                className="flex-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-[11.5px] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/50"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={newAppName}
                onChange={(e) => setNewAppName(e.target.value)}
                placeholder="Optional display name"
                className="flex-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-[11.5px] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-violet-400/50"
              />
              <button
                type="button"
                onClick={handleRegisterApp}
                className="px-2.5 py-1.5 rounded-lg bg-gradient-to-r from-violet-500/30 to-cyan-500/30 border border-cyan-400/35 text-[11px] font-medium text-white hover:brightness-110 transition-all cursor-pointer shrink-0"
              >
                + Add App
              </button>
            </div>

            <p className="text-[10px] text-slate-500">
              Only shortcuts explicitly registered here can be launched by Aether (.exe or .lnk).
            </p>

            {filteredApps.length === 0 ? (
              <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4 text-center text-[11.5px] text-slate-400">
                No matching applications registered.
              </div>
            ) : (
              <div className="space-y-1.5">
                {filteredApps.map((app) => (
                  <div
                    key={app.id}
                    className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-2.5 py-2 flex items-center justify-between gap-2"
                  >
                    {editingAppId === app.id ? (
                      <div className="flex-1 flex items-center gap-1.5">
                        <input
                          type="text"
                          value={editingAppName}
                          onChange={(e) => setEditingAppName(e.target.value)}
                          className="flex-1 rounded-lg border border-cyan-400/40 bg-[#0d111a] px-2 py-1 text-[11.5px] text-white focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => void handleSaveAppRename(app.id)}
                          className="px-2 py-1 rounded-lg bg-cyan-500/25 text-[10.5px] text-cyan-100 cursor-pointer"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingAppId(null)}
                          className="px-2 py-1 rounded-lg bg-white/[0.06] text-[10.5px] text-slate-300 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[12px] font-medium text-slate-100 truncate">
                              {app.name}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-white/[0.06] text-[9px] uppercase text-slate-400">
                              {app.appType || 'app'}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => void desktop.launchApp(app.id)}
                            className="px-2 py-1 rounded-lg bg-cyan-500/20 border border-cyan-400/35 text-[10.5px] font-medium text-cyan-100 hover:bg-cyan-500/30 cursor-pointer"
                          >
                            Launch
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingAppId(app.id);
                              setEditingAppName(app.name);
                            }}
                            className="px-1.5 py-1 rounded-lg bg-white/[0.05] text-[10px] text-slate-300 hover:text-white cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => void desktop.removeApp(app.id)}
                            className="px-1.5 py-1 rounded-lg bg-rose-500/10 text-[10px] text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                          >
                            Remove
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {subTab === 'web' && (
          <>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={webSearch}
                onChange={(e) => setWebSearch(e.target.value)}
                placeholder="Search websites..."
                className="flex-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-[11.5px] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/50"
              />
              <button
                type="button"
                onClick={() => {
                  setShowAddWeb((v) => !v);
                  setEditingWebId(null);
                  setWebName('');
                  setWebUrl('');
                }}
                className="px-2.5 py-1.5 rounded-lg bg-gradient-to-r from-violet-500/30 to-cyan-500/30 border border-cyan-400/35 text-[11px] font-medium text-white cursor-pointer shrink-0"
              >
                {showAddWeb ? 'Close' : '+ Add Site'}
              </button>
            </div>

            {showAddWeb && (
              <form
                onSubmit={handleSaveWebsite}
                className="rounded-xl border border-white/10 bg-white/[0.03] p-2.5 space-y-2"
              >
                <input
                  type="text"
                  value={webName}
                  onChange={(e) => setWebName(e.target.value)}
                  placeholder="Shortcut name (e.g. Docs)"
                  className="w-full rounded-lg border border-white/10 bg-[#0c1019] px-2.5 py-1.5 text-[11.5px] text-white placeholder:text-slate-500 focus:outline-none"
                />
                <input
                  type="url"
                  value={webUrl}
                  onChange={(e) => setWebUrl(e.target.value)}
                  placeholder="https://example.com"
                  className="w-full rounded-lg border border-white/10 bg-[#0c1019] px-2.5 py-1.5 text-[11.5px] text-white placeholder:text-slate-500 focus:outline-none"
                />
                <div className="flex justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddWeb(false);
                      setEditingWebId(null);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-white/[0.06] text-[11px] text-slate-300 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-2.5 py-1 rounded-lg bg-cyan-500/30 border border-cyan-400/40 text-[11px] font-medium text-white cursor-pointer"
                  >
                    {editingWebId ? 'Update' : 'Save'}
                  </button>
                </div>
              </form>
            )}

            <div className="space-y-1.5">
              {filteredWebsites.map((site) => (
                <div
                  key={site.id}
                  className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-2.5 py-2 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[12px] font-medium text-slate-100 truncate">
                        {site.name}
                      </span>
                      {site.isPredefined && (
                        <span className="px-1.5 py-0.5 rounded bg-violet-500/20 text-[9px] text-violet-200">
                          Preset
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] text-slate-400 truncate select-text">{site.url}</p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => void desktop.openWebsite(site.id)}
                      className="px-2 py-1 rounded-lg bg-cyan-500/20 border border-cyan-400/35 text-[10.5px] font-medium text-cyan-100 hover:bg-cyan-500/30 cursor-pointer"
                    >
                      Open
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingWebId(site.id);
                        setWebName(site.name);
                        setWebUrl(site.url);
                        setShowAddWeb(true);
                      }}
                      className="px-1.5 py-1 rounded-lg bg-white/[0.05] text-[10px] text-slate-300 hover:text-white cursor-pointer"
                    >
                      Edit
                    </button>
                    {!site.isPredefined && (
                      <button
                        type="button"
                        onClick={() => void desktop.removeWebsite(site.id)}
                        className="px-1.5 py-1 rounded-lg bg-rose-500/10 text-[10px] text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {subTab === 'folders' && (
          <>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={folderSearch}
                onChange={(e) => setFolderSearch(e.target.value)}
                placeholder="Search folders..."
                className="flex-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-[11.5px] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/50"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder="Optional folder shortcut name"
                className="flex-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-[11.5px] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-violet-400/50"
              />
              <button
                type="button"
                onClick={handleRegisterFolder}
                className="px-2.5 py-1.5 rounded-lg bg-gradient-to-r from-violet-500/30 to-cyan-500/30 border border-cyan-400/35 text-[11px] font-medium text-white cursor-pointer shrink-0"
              >
                + Add Folder
              </button>
            </div>

            <p className="text-[10px] text-slate-500">
              Folder paths remain protected inside the main process and open in File Explorer.
            </p>

            {filteredFolders.length === 0 ? (
              <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4 text-center text-[11.5px] text-slate-400">
                No folder shortcuts saved yet.
              </div>
            ) : (
              <div className="space-y-1.5">
                {filteredFolders.map((folder) => (
                  <div
                    key={folder.id}
                    className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-2.5 py-2 flex items-center justify-between gap-2"
                  >
                    {editingFolderId === folder.id ? (
                      <div className="flex-1 flex items-center gap-1.5">
                        <input
                          type="text"
                          value={editingFolderName}
                          onChange={(e) => setEditingFolderName(e.target.value)}
                          className="flex-1 rounded-lg border border-cyan-400/40 bg-[#0d111a] px-2 py-1 text-[11.5px] text-white focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => void handleSaveFolderRename(folder.id)}
                          className="px-2 py-1 rounded-lg bg-cyan-500/25 text-[10.5px] text-cyan-100 cursor-pointer"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingFolderId(null)}
                          className="px-2 py-1 rounded-lg bg-white/[0.06] text-[10.5px] text-slate-300 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="min-w-0 flex-1">
                          <span className="text-[12px] font-medium text-slate-100 truncate block">
                            {folder.name}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => void desktop.openFolder(folder.id)}
                            className="px-2 py-1 rounded-lg bg-cyan-500/20 border border-cyan-400/35 text-[10.5px] font-medium text-cyan-100 hover:bg-cyan-500/30 cursor-pointer"
                          >
                            Open
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingFolderId(folder.id);
                              setEditingFolderName(folder.name);
                            }}
                            className="px-1.5 py-1 rounded-lg bg-white/[0.05] text-[10px] text-slate-300 hover:text-white cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => void desktop.removeFolder(folder.id)}
                            className="px-1.5 py-1 rounded-lg bg-rose-500/10 text-[10px] text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                          >
                            Remove
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {subTab === 'clipboard' && (
          <>
            <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-[12px] font-medium text-slate-100">Clipboard Assistant</h3>
                  <p className="text-[10px] text-slate-400">
                    Manual only — reads clipboard only when you click Read.
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-white/[0.06] text-[10px] text-slate-300 shrink-0">
                  {desktop.clipboardCharCount} chars
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void desktop.readClipboard()}
                  className="px-2.5 py-1.5 rounded-lg bg-gradient-to-r from-violet-500/30 to-cyan-500/30 border border-cyan-400/35 text-[11px] font-medium text-white cursor-pointer"
                >
                  Read Clipboard
                </button>
                <button
                  type="button"
                  onClick={desktop.clearClipboardPreview}
                  disabled={!desktop.clipboardText && !desktop.clipboardAiResult}
                  className="px-2.5 py-1.5 rounded-lg bg-white/[0.06] text-[11px] text-slate-300 disabled:opacity-40 cursor-pointer"
                >
                  Clear
                </button>
              </div>

              <div className="rounded-lg border border-white/[0.08] bg-[#0b0e16] p-2 min-h-[72px] max-h-[110px] overflow-y-auto panel-scrollbar">
                {desktop.clipboardText ? (
                  <p className="text-[11px] text-slate-200 whitespace-pre-wrap break-words select-text">
                    {desktop.clipboardText}
                  </p>
                ) : (
                  <p className="text-[11px] text-slate-500">
                    Click &quot;Read Clipboard&quot; to inspect your current clipboard text.
                  </p>
                )}
              </div>

              <div className="grid grid-cols-4 gap-1">
                {CLIPBOARD_ACTIONS.map((act) => (
                  <button
                    key={act.id}
                    type="button"
                    disabled={!desktop.clipboardText.trim() || desktop.clipboardStreaming}
                    onClick={() => void desktop.runClipboardAi(act.id)}
                    className="px-1.5 py-1.5 rounded-lg border border-white/10 bg-white/[0.04] text-[10.5px] font-medium text-slate-200 hover:bg-violet-500/20 hover:border-violet-400/35 disabled:opacity-40 transition-all cursor-pointer"
                  >
                    {act.label}
                  </button>
                ))}
              </div>
            </div>

            {(desktop.clipboardAiResult || desktop.clipboardStreaming) && (
              <div className="rounded-xl border border-cyan-400/25 bg-[#0e1422] p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10.5px] font-medium uppercase tracking-wide text-cyan-300">
                    {desktop.clipboardStreaming
                      ? `Generating (${desktop.clipboardAiAction || 'AI'})…`
                      : `Result (${desktop.clipboardAiAction || 'AI'})`}
                  </span>
                  <button
                    type="button"
                    disabled={!desktop.clipboardAiResult || desktop.clipboardStreaming}
                    onClick={() => void desktop.writeClipboardResult(desktop.clipboardAiResult)}
                    className="px-2 py-1 rounded-lg bg-cyan-500/20 border border-cyan-400/40 text-[10.5px] font-medium text-cyan-100 disabled:opacity-40 cursor-pointer"
                  >
                    {desktop.clipboardCopied ? 'Copied!' : 'Copy Result'}
                  </button>
                </div>
                <div className="text-[11.5px] leading-relaxed text-slate-100 whitespace-pre-wrap break-words select-text max-h-[160px] overflow-y-auto panel-scrollbar">
                  {desktop.clipboardAiResult || 'Thinking…'}
                </div>
              </div>
            )}
          </>
        )}

        {subTab === 'quick' && (
          <>
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] text-slate-400">
                Chain saved apps, websites, folders, tabs, or playlists.
              </p>
              <button
                type="button"
                onClick={() => (showQaBuilder ? setShowQaBuilder(false) : openNewQaBuilder())}
                className="px-2.5 py-1.5 rounded-lg bg-gradient-to-r from-violet-500/30 to-cyan-500/30 border border-cyan-400/35 text-[11px] font-medium text-white cursor-pointer shrink-0"
              >
                {showQaBuilder ? 'Close' : '+ New Action'}
              </button>
            </div>

            {desktop.quickActionRun && (
              <div className="rounded-xl border border-violet-400/30 bg-violet-950/25 p-2.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-violet-100">
                    {desktop.quickActionRun.name} — {desktop.quickActionRun.status}
                  </span>
                  {desktop.quickActionRun.status === 'running' && (
                    <button
                      type="button"
                      onClick={() => void desktop.cancelQuickActionRun(desktop.quickActionRun.runId)}
                      className="px-2 py-0.5 rounded bg-rose-500/25 border border-rose-400/40 text-[10px] text-rose-100 cursor-pointer"
                    >
                      Cancel
                    </button>
                  )}
                </div>
                <div className="space-y-1">
                  {(desktop.quickActionRun.steps || []).map((sr) => (
                    <div key={sr.index} className="text-[10.5px] flex items-center justify-between gap-2">
                      <span className="text-slate-300 truncate">
                        {sr.index + 1}. {sr.label || sr.type}
                      </span>
                      <span
                        className={
                          sr.status === 'completed'
                            ? 'text-emerald-300'
                            : sr.status === 'failed'
                              ? 'text-rose-300'
                              : sr.status === 'cancelled' || sr.status === 'canceled'
                                ? 'text-amber-300'
                                : 'text-cyan-300'
                        }
                      >
                        {sr.status}
                      </span>
                    </div>
                  ))}
                </div>
                {(desktop.quickActionRun.steps || []).find((s) => s.status === 'failed')?.error && (
                  <p className="text-[10.5px] text-rose-300">
                    {desktop.quickActionRun.steps.find((s) => s.status === 'failed').error}
                  </p>
                )}
              </div>
            )}

            {showQaBuilder && (
              <form
                onSubmit={handleSaveQuickAction}
                className="rounded-xl border border-white/10 bg-white/[0.03] p-2.5 space-y-2"
              >
                <input
                  type="text"
                  value={qaName}
                  onChange={(e) => setQaName(e.target.value)}
                  placeholder="Quick Action name (e.g. Morning Focus)"
                  className="w-full rounded-lg border border-white/10 bg-[#0c1019] px-2.5 py-1.5 text-[11.5px] text-white placeholder:text-slate-500 focus:outline-none"
                />
                <input
                  type="text"
                  value={qaDescription}
                  onChange={(e) => setQaDescription(e.target.value)}
                  placeholder="Optional description"
                  className="w-full rounded-lg border border-white/10 bg-[#0c1019] px-2.5 py-1.5 text-[11px] text-slate-200 placeholder:text-slate-500 focus:outline-none"
                />

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10.5px] font-medium text-slate-300">Steps</span>
                    <button
                      type="button"
                      onClick={handleAddStep}
                      className="text-[10.5px] text-cyan-300 hover:text-cyan-200 cursor-pointer"
                    >
                      + Add Step
                    </button>
                  </div>

                  {qaSteps.map((step, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg border border-white/[0.08] bg-[#0b0e16] p-1.5 flex items-center gap-1.5"
                    >
                      <select
                        value={step.type}
                        onChange={(e) => handleStepTypeChange(idx, e.target.value)}
                        className="rounded bg-[#141926] border border-white/10 px-1.5 py-1 text-[10.5px] text-slate-200"
                      >
                        {STEP_TYPES.map((st) => (
                          <option key={st.id} value={st.id}>
                            {st.label}
                          </option>
                        ))}
                      </select>

                      {step.type === 'show_tab' ? (
                        <select
                          value={step.tab || 'chat'}
                          onChange={(e) =>
                            setQaSteps((prev) =>
                              prev.map((s, i) =>
                                i === idx
                                  ? { ...s, tab: e.target.value, label: `Open ${e.target.value}` }
                                  : s,
                              ),
                            )
                          }
                          className="flex-1 min-w-0 rounded bg-[#141926] border border-white/10 px-1.5 py-1 text-[10.5px] text-slate-200"
                        >
                          {TAB_CHOICES.map((tc) => (
                            <option key={tc.id} value={tc.id}>
                              {tc.label}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <select
                          value={step.targetId || ''}
                          onChange={(e) =>
                            setQaSteps((prev) =>
                              prev.map((s, i) =>
                                i === idx ? { ...s, targetId: e.target.value } : s,
                              ),
                            )
                          }
                          className="flex-1 min-w-0 rounded bg-[#141926] border border-white/10 px-1.5 py-1 text-[10.5px] text-slate-200"
                        >
                          <option value="">Select target…</option>
                          {(step.type === 'open_app'
                            ? desktop.apps
                            : step.type === 'open_website'
                              ? desktop.websites
                              : step.type === 'open_folder'
                                ? desktop.folders
                                : playlists
                          ).map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.name}
                            </option>
                          ))}
                        </select>
                      )}

                      <button
                        type="button"
                        onClick={() => setQaSteps((prev) => prev.filter((_, i) => i !== idx))}
                        className="px-1.5 py-1 rounded text-[10px] text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>

                <div className="flex justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowQaBuilder(false)}
                    className="px-2.5 py-1 rounded-lg bg-white/[0.06] text-[11px] text-slate-300 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!qaName.trim() || qaSteps.length === 0}
                    className="px-2.5 py-1 rounded-lg bg-cyan-500/30 border border-cyan-400/40 text-[11px] font-medium text-white disabled:opacity-40 cursor-pointer"
                  >
                    {editingQaId ? 'Update' : 'Create'}
                  </button>
                </div>
              </form>
            )}

            {desktop.quickActions.length === 0 ? (
              <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4 text-center text-[11.5px] text-slate-400">
                No Quick Actions yet. Create a reusable multi-step workflow above.
              </div>
            ) : (
              <div className="space-y-1.5">
                {desktop.quickActions.map((qa) => (
                  <div
                    key={qa.id}
                    className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-2.5 py-2 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-[12px] font-medium text-slate-100 truncate">{qa.name}</p>
                        {qa.description && (
                          <p className="text-[10px] text-slate-400 truncate">{qa.description}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {confirmRunId === qa.id ? (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmRunId(null);
                                void desktop.executeQuickAction(qa.id);
                              }}
                              className="px-2 py-1 rounded-lg bg-emerald-500/25 border border-emerald-400/40 text-[10.5px] font-medium text-emerald-100 cursor-pointer"
                            >
                              Confirm ({qa.steps?.length || 0})
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmRunId(null)}
                              className="px-1.5 py-1 rounded-lg bg-white/[0.06] text-[10px] text-slate-300 cursor-pointer"
                            >
                              No
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmRunId(qa.id)}
                            className="px-2 py-1 rounded-lg bg-cyan-500/20 border border-cyan-400/35 text-[10.5px] font-medium text-cyan-100 hover:bg-cyan-500/30 cursor-pointer"
                          >
                            Run
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditQaBuilder(qa)}
                          className="px-1.5 py-1 rounded-lg bg-white/[0.05] text-[10px] text-slate-300 hover:text-white cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => void desktop.deleteQuickAction(qa.id)}
                          className="px-1.5 py-1 rounded-lg bg-rose-500/10 text-[10px] text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {(qa.steps || []).map((st, idx) => (
                        <span
                          key={idx}
                          className="px-1.5 py-0.5 rounded bg-white/[0.05] text-[9.5px] text-slate-300"
                        >
                          {idx + 1}. {st.label || st.type}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
