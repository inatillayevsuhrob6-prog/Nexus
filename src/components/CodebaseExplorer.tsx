import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, FileCode2, Folder, FolderOpen, Search } from 'lucide-react';
import type { Translations } from '../i18n';

export interface TreeNode {
  name: string;
  path: string;
  type: 'dir' | 'file';
  size?: number;
  children?: TreeNode[];
}

function flattenFiles(nodes: TreeNode[]): TreeNode[] {
  const out: TreeNode[] = [];
  for (const n of nodes) {
    if (n.type === 'file') out.push(n);
    if (n.children) out.push(...flattenFiles(n.children));
  }
  return out;
}

interface CodebaseExplorerProps {
  initialPath?: string;
  authToken: string;
  onAuthExpired: () => void;
  t: Translations['codebase'];
}

export const CodebaseExplorer: React.FC<CodebaseExplorerProps> = ({
  initialPath,
  authToken,
  onAuthExpired,
  t,
}) => {
  const [tree, setTree] = useState<TreeNode[]>([]);
  const [expandedDirs, setExpandedDirs] = useState<Record<string, boolean>>({
    app: true,
    'app/bot': true,
    'app/bot/handlers': true,
    'app/services': true,
    'app/db': true,
    'app/security': true,
    tests: true,
    alembic: true,
  });
  const [selectedPath, setSelectedPath] = useState<string>(initialPath || 'app/main.py');

  useEffect(() => {
    if (initialPath) {
      setSelectedPath(initialPath);
    }
  }, [initialPath]);
  const [fileContent, setFileContent] = useState<string>('');
  const [fileBytes, setFileBytes] = useState<number>(0);
  const [loadingTree, setLoadingTree] = useState<boolean>(true);
  const [loadingFile, setLoadingFile] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [copied, setCopied] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    setLoadingTree(true);
    fetch('/api/project/tree', {
      headers: { Authorization: `Bearer ${authToken}` },
    })
      .then((res) => {
        if (res.status === 401) {
          onAuthExpired();
          return null;
        }
        return res.json();
      })
      .then((data) => {
        if (!active || !data) return;
        setTree(data.tree ?? []);
        setLoadingTree(false);
      })
      .catch(() => {
        if (!active) return;
        setError('Loyiha fayllari daraxtini yuklab bo‘lmadi.');
        setLoadingTree(false);
      });
    return () => {
      active = false;
    };
  }, [authToken, onAuthExpired]);

  useEffect(() => {
    if (!selectedPath) return;
    let active = true;
    setLoadingFile(true);
    setError(null);
    fetch(`/api/project/file?path=${encodeURIComponent(selectedPath)}`, {
      headers: { Authorization: `Bearer ${authToken}` },
    })
      .then(async (res) => {
        if (res.status === 401) {
          onAuthExpired();
          return null;
        }
        if (!res.ok) throw new Error('Faylni o‘qishda xatolik');
        return res.json();
      })
      .then((data) => {
        if (!active || !data) return;
        setFileContent(data.content ?? '');
        setFileBytes(data.bytes ?? 0);
        setLoadingFile(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Xatolik');
        setLoadingFile(false);
      });
    return () => {
      active = false;
    };
  }, [selectedPath, authToken, onAuthExpired]);

  const allFiles = useMemo(() => flattenFiles(tree), [tree]);
  const filteredFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return null;
    return allFiles.filter((f) => f.path.toLowerCase().includes(q));
  }, [allFiles, searchQuery]);

  const toggleDir = (dirPath: string) => {
    setExpandedDirs((prev) => ({ ...prev, [dirPath]: !prev[dirPath] }));
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(fileContent);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const renderTree = (nodes: TreeNode[], depth = 0) => {
    return nodes.map((node) => {
      if (node.type === 'dir') {
        const isOpen = !!expandedDirs[node.path];
        return (
          <div key={node.path}>
            <button
              type="button"
              onClick={() => toggleDir(node.path)}
              style={{ paddingLeft: `${depth * 14 + 10}px` }}
              className="w-full flex items-center gap-2 py-1.5 pr-2 text-left text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 rounded transition-colors"
            >
              {isOpen ? (
                <FolderOpen className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              ) : (
                <Folder className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              )}
              <span className="truncate">{node.name}</span>
            </button>
            {isOpen && node.children && <div>{renderTree(node.children, depth + 1)}</div>}
          </div>
        );
      }

      const active = selectedPath === node.path;
      return (
        <button
          key={node.path}
          type="button"
          onClick={() => setSelectedPath(node.path)}
          style={{ paddingLeft: `${depth * 14 + 10}px` }}
          className={`w-full flex items-center justify-between gap-2 py-1.5 pr-2 text-left text-xs rounded transition-colors ${
            active
              ? 'bg-blue-50 text-blue-700 font-semibold dark:bg-blue-950/60 dark:text-blue-300'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70'
          }`}
        >
          <span className="flex items-center gap-2 min-w-0">
            <FileCode2 className="w-3.5 h-3.5 shrink-0 opacity-75" />
            <span className="truncate">{node.name}</span>
          </span>
        </button>
      );
    });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 overflow-hidden min-h-[640px]">
      {/* Left File Tree */}
      <div className="lg:col-span-4 xl:col-span-3 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 flex flex-col">
        <div className="p-3 border-b border-slate-200 dark:border-slate-800">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.searchPlaceholder}
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            />
          </div>
          <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500 font-mono tabular-nums">
            <span>nexus_ai_manager/</span>
            <span>{t.filesCount(allFiles.length)}</span>
          </div>
        </div>

        <div className="p-2 overflow-y-auto max-h-[580px] space-y-0.5">
          {loadingTree ? (
            <div className="p-4 space-y-2">
              <div className="h-4 bg-slate-100 dark:bg-slate-800 rounded animate-pulse" />
              <div className="h-4 bg-slate-100 dark:bg-slate-800 rounded animate-pulse w-4/5" />
              <div className="h-4 bg-slate-100 dark:bg-slate-800 rounded animate-pulse w-3/5" />
            </div>
          ) : filteredFiles ? (
            filteredFiles.length > 0 ? (
              filteredFiles.map((file) => (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => setSelectedPath(file.path)}
                  className={`w-full flex items-center gap-2 px-2.5 py-1.5 text-left text-xs rounded ${
                    selectedPath === file.path
                      ? 'bg-blue-50 text-blue-700 font-semibold dark:bg-blue-950/60 dark:text-blue-300'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <FileCode2 className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{file.path}</span>
                </button>
              ))
            ) : (
              <p className="p-4 text-xs text-slate-500">{t.noMatch}</p>
            )
          ) : (
            renderTree(tree)
          )}
        </div>
      </div>

      {/* Right Source Viewer */}
      <div className="lg:col-span-8 xl:col-span-9 flex flex-col min-w-0">
        <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 bg-slate-50/70 dark:bg-slate-950/40">
          <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 min-w-0">
            <span className="font-mono font-medium truncate">{selectedPath}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-slate-400 shrink-0">{fileBytes.toLocaleString()} B</span>
          </div>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? t.copied : t.copy}</span>
          </button>
        </div>

        <div className="flex-1 overflow-auto max-h-[580px] p-4 bg-slate-950 text-slate-100">
          {error ? (
            <p className="text-xs text-rose-400">{error}</p>
          ) : loadingFile ? (
            <p className="text-xs text-slate-400 font-mono">{t.loading}</p>
          ) : (
            <pre className="text-xs leading-relaxed font-mono whitespace-pre overflow-x-auto">
              <code>{fileContent}</code>
            </pre>
          )}
        </div>
      </div>
    </div>
  );
};
