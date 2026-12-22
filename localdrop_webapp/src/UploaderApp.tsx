import { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import JSZip from 'jszip';

const CHUNK_SIZE = 1 * 1024 * 1024;

type AppView = 'upload' | 'share';

interface DropInfo {
  dropId: string;
  pairCode: string;
  correctCode: number;
  filename: string;
  size: number;
  shareUrl: string;
  expiresAt: number;
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1000;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

function getFileIconName(name: string): string {
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'avif'].includes(ext)) return 'image';
  if (['mp4', 'mov', 'avi', 'mkv', 'webm', 'm4v'].includes(ext)) return 'play_circle';
  if (['zip', 'rar', '7z', 'tar', 'gz', 'bz2'].includes(ext)) return 'folder_zip';
  return 'insert_drive_file';
}

function useToast() {
  const [toast, setToast] = useState<{ msg: string; kind: 'success' | 'error' | 'info'; show: boolean } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = (msg: string, kind: 'success' | 'error' | 'info' = 'info') => {
    if (timer.current) clearTimeout(timer.current);
    setToast({ msg, kind, show: true });
    timer.current = setTimeout(() => setToast(t => (t ? { ...t, show: false } : null)), 3000);
  };

  const ToastEl = toast ? (
    <div className={`toast ${toast.kind} ${toast.show ? 'show' : ''}`} role="status" aria-live="polite">
      <span className="material-icons-round" aria-hidden="true">
        {toast.kind === 'success' ? 'check_circle' : toast.kind === 'error' ? 'error' : 'info'}
      </span>
      {toast.msg}
    </div>
  ) : null;

  return { showToast, ToastEl };
}

function BrandHeader() {
  return (
    <header className="brand-header">
      <a className="brand" href="/" aria-label="LocalDrop home">
        <img src="/favicon.jpeg" alt="" className="brand-mark" />
        <span>LocalDrop</span>
      </a>
      <a className="how-link" href="#how-it-works">
        How it works
        <span className="material-icons-round" aria-hidden="true">south_east</span>
      </a>
    </header>
  );
}

function Workflow() {
  const steps = [
    ['Upload file', 'Choose one or more files.'],
    ['Create drop', 'Establish the drop to upload.'],
    ['Share code, link or QR', 'Send the drop details to the receiver.'],
    ['Select passcode', 'Receiver selects the PIN shown by sender.'],
    ['Download starts', 'The file downloads after PIN verification.'],
  ];

  return (
    <section className="workflow" id="how-it-works" aria-labelledby="workflow-title">
      <h2 id="workflow-title">How LocalDrop works</h2>
      <ol>
        {steps.map(([title, detail], index) => (
          <li key={title}>
            <span className="step-number" aria-hidden="true">{index + 1}</span>
            <span>
              <strong>{title}</strong>
              <small>{detail}</small>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function CrossDeviceIllustration() {
  return (
    <div className="cross-device-illustration" aria-label="Files transferring between devices" role="img">
      <div className="illustration-laptop">
        <div className="laptop-screen-content">
          <div className="device-mini-ui laptop-mini-ui">
            <div className="mini-brand">
              <span className="mini-brand-mark material-icons-round">bolt</span>
              <strong>LocalDrop</strong>
            </div>
            <div className="laptop-mini-body">
              <strong className="laptop-mini-title">Drop it.<br />Share it.</strong>
              <div className="laptop-mini-drop">
                <span className="material-icons-round">cloud_upload</span>
                <span>Choose files</span>
              </div>
              <div className="laptop-mini-action">Create drop</div>
            </div>
          </div>
        </div>
        <img src="/laptop-frame.png" alt="" aria-hidden="true" />
      </div>
      <div className="transfer-path" aria-hidden="true">
        <span></span><span></span><span></span>
      </div>
      <div className="illustration-phone">
        <div className="phone-screen-content">
          <div className="device-mini-ui phone-mini-ui">
            <div className="mini-brand">
              <span className="mini-brand-mark material-icons-round">bolt</span>
              <strong>LocalDrop</strong>
            </div>
            <strong className="phone-mini-title">Drop it.<br />Share it.</strong>
            <div className="phone-mini-card">
              <strong>Send files</strong>
              <span className="phone-mini-upload">
                <span className="material-icons-round">cloud_upload</span>
                Choose files
              </span>
              <span className="phone-mini-action">Create drop</span>
            </div>
          </div>
        </div>
        <img className="phone-frame-desktop" src="/phone-frame.png" alt="" aria-hidden="true" />
        <img className="phone-frame-mobile" src="/mobile-phone-frame.png" alt="" aria-hidden="true" />
      </div>
    </div>
  );
}

function UploadPage({ onDropCreated }: { onDropCreated: (info: DropInfo) => void }) {
  const [files, setFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressLabel, setProgressLabel] = useState('');
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const { showToast, ToastEl } = useToast();
  const [receiveCode, setReceiveCode] = useState('');
  const [resolvingCode, setResolvingCode] = useState(false);
  const [receiveError, setReceiveError] = useState('');

  const receiveByCode = async () => {
    if (receiveCode.length !== 8 || resolvingCode) return;
    setResolvingCode(true);
    setReceiveError('');
    try {
      const response = await fetch(`/api/resolve-pairing?code=${encodeURIComponent(receiveCode)}`);
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Pairing code not found');
      window.location.href = `/receive/${result.dropId}`;
    } catch (err) {
      setReceiveError(err instanceof Error ? err.message : 'Could not find that drop');
    } finally {
      setResolvingCode(false);
    }
  };

  const handleFiles = (newFiles: FileList | null) => {
    if (!newFiles) return;
    setFiles(prev => [...prev, ...Array.from(newFiles)]);
  };

  const removeFile = (index: number) => setFiles(prev => prev.filter((_, i) => i !== index));

  const toBase64Chunk = (buffer: ArrayBuffer): string => {
    let binary = '';
    const bytes = new Uint8Array(buffer);
    for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
    return window.btoa(binary);
  };

  const handleUpload = async () => {
    if (files.length === 0 || uploading) return;
    setUploading(true);
    setProgress(0);
    abortControllerRef.current = new AbortController();
    const signal = abortControllerRef.current.signal;

    try {
      let uploadBlob: Blob;
      let finalFilename: string;

      if (files.length === 1) {
        uploadBlob = files[0];
        finalFilename = files[0].name;
      } else {
        setProgressLabel('Zipping files');
        const zip = new JSZip();
        files.forEach(f => zip.file(f.name, f));
        uploadBlob = await zip.generateAsync({ type: 'blob' }, metadata => {
          setProgress(Math.round(metadata.percent * 0.1));
        });
        finalFilename = `LocalDrop_${files.length}_Files.zip`;
      }

      const dropId = Math.floor(100000 + Math.random() * 900000).toString();
      const totalChunks = Math.ceil(uploadBlob.size / CHUNK_SIZE);

      for (let i = 0; i < totalChunks; i++) {
        const start = i * CHUNK_SIZE;
        const chunk = uploadBlob.slice(start, Math.min(start + CHUNK_SIZE, uploadBlob.size));
        const chunkData = toBase64Chunk(await chunk.arrayBuffer());
        setProgressLabel(`Uploading chunk ${i + 1} of ${totalChunks}`);

        const res = await fetch('/api/upload-chunk', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chunkData, dropId, chunkIndex: i }),
          signal,
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || `Chunk ${i} upload failed (HTTP ${res.status})`);
        }
        setProgress(10 + Math.round(((i + 1) / totalChunks) * 85));
      }

      setProgressLabel('Finalizing drop');
      const finalRes = await fetch('/api/finalize-drop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dropId,
          filename: finalFilename,
          size: uploadBlob.size,
          mimeType: uploadBlob.type || 'application/octet-stream',
          totalChunks,
        }),
        signal,
      });
      if (!finalRes.ok) throw new Error('Finalize failed');
      const { correctCode } = await finalRes.json();

      setProgress(100);
      setProgressLabel('Creating pairing code');
      const shareUrl = `${window.location.origin}/receive/${dropId}`;
      const pairRes = await fetch('/api/create-pairing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dropId }),
        signal,
      });
      if (!pairRes.ok) throw new Error('Could not create a laptop pairing code');
      const { pairCode } = await pairRes.json();

      onDropCreated({ dropId, pairCode, correctCode, filename: finalFilename, size: uploadBlob.size, shareUrl, expiresAt: Date.now() + 15 * 60 * 1000 });
    } catch (err: unknown) {
      if ((err as Error).name === 'AbortError') showToast('Upload cancelled', 'info');
      else showToast(err instanceof Error ? err.message : 'Upload failed', 'error');
      setUploading(false);
      setProgress(0);
      setProgressLabel('');
    }
  };

  const handleCancelClick = () => abortControllerRef.current?.abort();
  const totalSize = files.reduce((acc, file) => acc + file.size, 0);

  return (
    <>
      <section className="transfer-section" aria-labelledby="send-title">
        <div className="section-heading">
          <div>
            <span className="eyebrow">Send</span>
            <h2 id="send-title">Send files</h2>
          </div>
          {files.length > 0 && <span className="selection-count">{files.length} {files.length === 1 ? 'file' : 'files'} · {formatBytes(totalSize)}</span>}
        </div>

        <input ref={inputRef} type="file" multiple hidden onChange={e => handleFiles(e.target.files)} />
        <div
          className={`drop-zone ${dragging ? 'dragging' : ''}`}
          onDragEnter={e => { e.preventDefault(); if (!uploading) setDragging(true); }}
          onDragOver={e => e.preventDefault()}
          onDragLeave={e => { e.preventDefault(); setDragging(false); }}
          onDrop={e => {
            e.preventDefault();
            setDragging(false);
            if (!uploading) handleFiles(e.dataTransfer.files);
          }}
        >
          <span className="drop-icon material-icons-round" aria-hidden="true">cloud_upload</span>
          <div>
            <strong>{files.length ? 'Add more files' : 'Choose files to share'}</strong>
            <span>{files.length ? 'or drop them here' : 'or drag and drop here'}</span>
          </div>
          <button type="button" className="secondary-button" onClick={() => inputRef.current?.click()} disabled={uploading}>
            <span className="material-icons-round" aria-hidden="true">{files.length ? 'add' : 'folder_open'}</span>
            {files.length ? 'Add files' : 'Choose files'}
          </button>
        </div>

        {files.length > 0 && (
          <div className="file-list" aria-label="Selected files">
            {files.map((file, index) => (
              <div className="file-item" key={`${file.name}-${file.size}-${index}`}>
                <span className="file-item-icon material-icons-round" aria-hidden="true">{getFileIconName(file.name)}</span>
                <div className="file-item-info">
                  <strong title={file.name}>{file.name}</strong>
                  <span>{formatBytes(file.size)} · Ready</span>
                </div>
                {!uploading && (
                  <button className="icon-button" type="button" aria-label={`Remove ${file.name}`} onClick={() => removeFile(index)}>
                    <span className="material-icons-round" aria-hidden="true">close</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {uploading ? (
          <div className="upload-progress" aria-live="polite">
            <div className="progress-header">
              <span>{progressLabel}</span>
              <strong>{progress}%</strong>
            </div>
            <div className="progress-track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
              <div className="progress-fill" style={{ width: `${progress}%` }} />
            </div>
            <button className="cancel-button" type="button" onClick={handleCancelClick}>
              <span className="material-icons-round" aria-hidden="true">close</span>
              Cancel transfer
            </button>
          </div>
        ) : (
          <button className="primary-button" type="button" onClick={() => void handleUpload()} disabled={files.length === 0}>
            <span className="material-icons-round" aria-hidden="true">bolt</span>
            Create drop
          </button>
        )}
      </section>

      <div className="section-divider"><span>Receive</span></div>

      <section className="transfer-section receive-section" aria-labelledby="receive-title">
        <div className="section-heading compact">
          <div>
            <span className="eyebrow">Receive</span>
            <h2 id="receive-title">Receive files</h2>
          </div>
        </div>
        <label htmlFor="pairing-code">8-character pairing code</label>
        <div className="receive-row">
          <input
            id="pairing-code"
            type="text"
            inputMode="text"
            autoComplete="off"
            placeholder="ABCD1234"
            value={receiveCode}
            onChange={e => setReceiveCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8))}
            maxLength={8}
            onKeyDown={e => { if (e.key === 'Enter') void receiveByCode(); }}
            disabled={uploading || resolvingCode}
          />
          <button className="receive-button" type="button" onClick={() => void receiveByCode()} disabled={receiveCode.length !== 8 || uploading || resolvingCode}>
            {resolvingCode ? 'Resolving…' : 'Receive'}
            <span className="material-icons-round" aria-hidden="true">arrow_forward</span>
          </button>
        </div>
        <p className="helper-text">Enter the pairing code shown by the sender.</p>
        {receiveError && <p className="inline-error" role="alert"><span className="material-icons-round" aria-hidden="true">error</span>{receiveError}</p>}
      </section>
      {ToastEl}
    </>
  );
}

function SharePage({ info, onReset }: { info: DropInfo; onReset: () => void }) {
  const { showToast, ToastEl } = useToast();
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const remainingMs = Math.max(0, info.expiresAt - now);
  const remainingMinutes = Math.floor(remainingMs / 60000);
  const remainingSeconds = Math.floor((remainingMs % 60000) / 1000);

  const copyText = async (text: string, successMessage: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(successMessage, 'success');
      return true;
    } catch {
      showToast('Could not copy to the clipboard', 'error');
      return false;
    }
  };

  const shareCode = async () => {
    try {
      if (navigator.share) {
        await navigator.share({ title: 'LocalDrop file', text: `Pairing code: ${info.pairCode}`, url: info.shareUrl });
      } else {
        setCopiedCode(await copyText(info.pairCode, 'Pairing code copied'));
        window.setTimeout(() => setCopiedCode(false), 2000);
      }
    } catch (err) {
      if (!(err instanceof Error) || err.name !== 'AbortError') showToast('Could not share the pairing code', 'error');
    }
  };

  const copyLink = async () => {
    if (await copyText(info.shareUrl, 'Link copied')) {
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  return (
    <section className="share-page" aria-labelledby="share-title">
      <div className="success-heading">
        <span className="success-icon material-icons-round" aria-hidden="true">check_circle</span>
        <div>
          <span className="eyebrow">Upload complete</span>
          <h2 id="share-title">Your drop is ready</h2>
        </div>
      </div>

      <div className="share-file">
        <span className="file-item-icon material-icons-round" aria-hidden="true">cloud_done</span>
        <div>
          <strong title={info.filename}>{info.filename}</strong>
          <span>{formatBytes(info.size)}</span>
        </div>
      </div>

      <div className="share-main">
        <div className="qr-card">
          <QRCodeSVG value={info.shareUrl} size={176} bgColor="#ffffff" fgColor="#081B17" level="H" includeMargin />
          <span>Scan to receive</span>
        </div>
        <div className="share-details">
          <div className="code-card">
            <span>Pairing code</span>
            <strong>{info.pairCode}</strong>
            <button type="button" className="copy-icon-button" onClick={() => void shareCode()} aria-label="Share pairing code">
              <span className="material-icons-round" aria-hidden="true">{copiedCode ? 'check' : 'share'}</span>
              <span>{copiedCode ? 'Copied' : 'Share'}</span>
            </button>
          </div>
          <div className="pin-card">
            <span>Verification PIN</span>
            <strong>{String(info.correctCode).padStart(2, '0')}</strong>
            <small>Tell this PIN to the receiver</small>
          </div>
        </div>
      </div>

      <div className="expiry-row" role="status">
        <span className="material-icons-round" aria-hidden="true">schedule</span>
        <span>Drop expires in <strong>{remainingMinutes}:{String(remainingSeconds).padStart(2, '0')}</strong></span>
      </div>

      <div className="share-link-row">
        <div className="share-url" title={info.shareUrl}>{info.shareUrl}</div>
        <button type="button" className="secondary-button" onClick={() => void copyLink()}>
          <span className="material-icons-round" aria-hidden="true">{copiedLink ? 'check' : 'content_copy'}</span>
          {copiedLink ? 'Copied' : 'Copy link'}
        </button>
      </div>

      <button type="button" className="reset-button" onClick={onReset}>
        <span className="material-icons-round" aria-hidden="true">refresh</span>
        Create another drop
      </button>
      {ToastEl}
    </section>
  );
}

export default function UploaderApp() {
  const [view, setView] = useState<AppView>('upload');
  const [dropInfo, setDropInfo] = useState<DropInfo | null>(null);

  return (
    <div className="site-shell">
      <BrandHeader />
      <main className="main-grid">
        <section className="hero-panel" aria-labelledby="hero-title">
          <div className="hero-copy">
            <div className="hero-title-row">
              <h1 id="hero-title">Drop it.<br />Share it.</h1>
              <span className="hero-bolt material-icons-round" aria-hidden="true">bolt</span>
            </div>
            <p>Transfer files between devices with a pairing code and PIN.</p>
          </div>
          <CrossDeviceIllustration />
        </section>

        <section className="functional-card" aria-label="LocalDrop transfer">
          {view === 'upload' ? (
            <UploadPage onDropCreated={info => { setDropInfo(info); setView('share'); }} />
          ) : dropInfo ? (
            <SharePage info={dropInfo} onReset={() => { setDropInfo(null); setView('upload'); }} />
          ) : null}
        </section>
        <Workflow />
      </main>
      <footer className="app-footer">
        <span>Up to ~500 MB</span>
        <span>Drops expire in 15 min</span>
        <span>Keep the tab open during upload</span>
      </footer>
    </div>
  );
}
