import { useEffect, useState } from 'react';

interface DropMeta {
  filename: string;
  size: number;
  mimeType: string;
  totalChunks: number;
  options: number[];
  expiresAt: number;
}

type ReceiveState = 'loading' | 'awaiting' | 'correct' | 'wrong' | 'downloading' | 'done' | 'error';

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1000;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

function getFileIconName(filename: string): string {
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
  if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'avif'].includes(ext)) return 'image';
  if (['mp4', 'mov', 'avi', 'mkv', 'webm', 'm4v'].includes(ext)) return 'play_circle';
  if (['zip', 'rar', '7z', 'tar', 'gz', 'bz2'].includes(ext)) return 'folder_zip';
  return 'insert_drive_file';
}

export default function ReceiveApp({ dropId }: { dropId: string }) {
  const [meta, setMeta] = useState<DropMeta | null>(null);
  const [state, setState] = useState<ReceiveState>('loading');
  const [errorMsg, setErrorMsg] = useState('');
  const [selectedCode, setSelectedCode] = useState<number | null>(null);
  const [downloadProgress, setDownloadProgress] = useState(0);

  useEffect(() => {
    fetch(`/api/get-drop?dropId=${encodeURIComponent(dropId)}`)
      .then(async response => {
        if (!response.ok) {
          const body = await response.json().catch(() => ({ error: response.statusText }));
          throw new Error(body.error || 'Failed to load drop');
        }
        return response.json();
      })
      .then((data: DropMeta) => {
        setMeta(data);
        setState('awaiting');
      })
      .catch(err => {
        setErrorMsg(err instanceof Error ? err.message : 'The drop could not be loaded');
        setState('error');
      });
  }, [dropId]);

  const handlePinSelect = async (code: number) => {
    if (state !== 'awaiting' || !meta) return;
    setSelectedCode(code);
    setState('downloading');
    setDownloadProgress(2);

    try {
      const chunks: ArrayBuffer[] = [];

      for (let i = 0; i < meta.totalChunks; i++) {
        const response = await fetch('/api/download-chunk', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dropId, selectedCode: code, chunkIndex: i }),
        });

        if (response.status === 403) {
          setState('wrong');
          window.setTimeout(() => {
            setState('awaiting');
            setSelectedCode(null);
          }, 1200);
          return;
        }

        if (!response.ok) {
          const body = await response.json().catch(() => ({ error: 'Download failed' }));
          throw new Error(body.error || 'Download failed');
        }

        const json = await response.json();
        const binary = atob(json.data);
        const bytes = new Uint8Array(binary.length);
        for (let j = 0; j < binary.length; j++) bytes[j] = binary.charCodeAt(j);
        chunks.push(bytes.buffer);
        setDownloadProgress(Math.round(((i + 1) / meta.totalChunks) * 100));
      }

      setState('correct');
      const blob = new Blob(chunks, { type: meta.mimeType || 'application/octet-stream' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = meta.filename || 'download';
      document.body.appendChild(anchor);
      anchor.click();
      window.setTimeout(() => {
        URL.revokeObjectURL(url);
        document.body.removeChild(anchor);
        setState('done');
      }, 650);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Download failed');
      setState('error');
    }
  };

  return (
    <div className="receiver-shell">
      <header className="brand-header receiver-header">
        <a className="brand" href="/" aria-label="LocalDrop home">
          <img src="/favicon.jpeg" alt="" className="brand-mark" />
          <span>LocalDrop</span>
        </a>
      </header>

      <main className="receiver-main">
        <section className="receiver-card" aria-live="polite">
          {state === 'loading' && (
            <div className="state-view">
              <div className="spinner" aria-hidden="true" />
              <h1>Loading drop</h1>
              <p>Checking the drop information…</p>
            </div>
          )}

          {state === 'error' && (
            <div className="state-view">
              <span className="state-icon danger material-icons-round" aria-hidden="true">link_off</span>
              <h1>Drop unavailable</h1>
              <p role="alert">{errorMsg}</p>
              <button className="primary-button" type="button" onClick={() => { window.location.href = '/'; }}>
                <span className="material-icons-round" aria-hidden="true">home</span>
                Go home
              </button>
            </div>
          )}

          {state === 'done' && (
            <div className="state-view">
              <span className="state-icon complete material-icons-round" aria-hidden="true">download_done</span>
              <h1>Download complete</h1>
              <p>Your file has been sent to your device.</p>
              <button className="primary-button" type="button" onClick={() => { window.location.href = '/'; }}>
                <span className="material-icons-round" aria-hidden="true">add_circle</span>
                Drop a file
              </button>
            </div>
          )}

          {(state === 'awaiting' || state === 'wrong' || state === 'downloading' || state === 'correct') && (
            <>
              {meta && (
                <div className="receiver-file">
                  <span className="file-item-icon material-icons-round" aria-hidden="true">{getFileIconName(meta.filename)}</span>
                  <div>
                    <strong title={meta.filename}>{meta.filename}</strong>
                    <span>{formatBytes(meta.size)}</span>
                  </div>
                </div>
              )}

              {(state === 'awaiting' || state === 'wrong') && (
                <div className="pin-panel">
                  <span className="eyebrow">Verification</span>
                  <h1>{state === 'wrong' ? 'That PIN is not correct' : 'Select the two-digit PIN'}</h1>
                  <p>{state === 'wrong' ? 'Try another option from the choices below.' : 'Choose the PIN shown by the sender.'}</p>
                  <div className={`pin-grid ${state === 'wrong' ? 'has-error' : ''}`}>
                    {meta?.options.map(code => (
                      <button
                        key={code}
                        type="button"
                        className={`pin-button ${state === 'wrong' && code === selectedCode ? 'wrong' : ''}`}
                        onClick={() => void handlePinSelect(code)}
                      >
                        {String(code).padStart(2, '0')}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {(state === 'downloading' || state === 'correct') && (
                <div className="state-view download-state">
                  {state === 'correct' ? (
                    <span className="state-icon complete material-icons-round" aria-hidden="true">lock_open</span>
                  ) : (
                    <div className="spinner" aria-hidden="true" />
                  )}
                  <h1>{state === 'correct' ? 'PIN verified' : 'Verifying and downloading'}</h1>
                  {state === 'downloading' && (
                    <div className="download-progress">
                      <div className="progress-header"><span>Downloading</span><strong>{downloadProgress}%</strong></div>
                      <div className="progress-track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={downloadProgress}>
                        <div className="progress-fill" style={{ width: `${downloadProgress}%` }} />
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </section>
      </main>
    </div>
  );
}
