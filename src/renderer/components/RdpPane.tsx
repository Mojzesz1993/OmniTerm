import React, { useCallback, useEffect, useRef, useState } from 'react';
import initWasm, {
  ClipboardData,
  DesktopSize,
  DeviceEvent,
  Extension,
  InputTransaction,
  RotationUnit,
  Session,
  SessionBuilder,
  setup as setupIronRdp,
} from 'ironrdp-wasm';
import {
  ClipboardCopy,
  Columns2,
  Loader2,
  Maximize2,
  Monitor,
  RefreshCw,
  Rows2,
  ShieldAlert,
  X,
} from 'lucide-react';
import type { PaneLeaf } from '../../shared/types';
import { getTranslations } from '../../shared/i18n';
import { useAppStore } from '../store/useAppStore';
import { CODE_TO_SCANCODE, mapMouseButton } from '../rdp/scancodes';

interface RdpPaneProps {
  tabId: string;
  leaf: PaneLeaf;
  isActive: boolean;
  isMultiPane: boolean;
  tabVisible: boolean;
}

let wasmInitPromise: Promise<void> | null = null;

function ensureIronRdpInitialized(): Promise<void> {
  if (!wasmInitPromise) {
    wasmInitPromise = window.omniterm.rdp
      .getWasmBytes()
      .then((bytes) => initWasm({ module_or_path: bytes }))
      .then(() => {
        try {
          setupIronRdp('warn');
        } catch {
          // Ignore if logger was already initialized
        }
      });
  }
  return wasmInitPromise;
}

export const RdpPane: React.FC<RdpPaneProps> = ({
  tabId,
  leaf,
  isActive,
  isMultiPane,
  tabVisible,
}) => {
  const {
    settings,
    setActivePane,
    closePane,
    splitActivePane,
    updateSessionStatus,
    pushToast,
  } = useAppStore();

  const t = getTranslations(settings?.locale ?? 'pl');

  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sessionRef = useRef<Session | null>(null);
  const connectingRef = useRef(false);

  const [cursorStyle, setCursorStyle] = useState<string>('default');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reconnectTick, setReconnectTick] = useState(0);
  const [desktopDims, setDesktopDims] = useState<{ w: number; h: number }>({
    w: 1280,
    h: 720,
  });

  const disconnectSession = useCallback(() => {
    const sess = sessionRef.current;
    sessionRef.current = null;
    if (sess) {
      try {
        sess.shutdown();
      } catch {
        // ignore
      }
      try {
        sess.free();
      } catch {
        // ignore
      }
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    const startRdp = async () => {
      if (!leaf.rdpConnectionId || !canvasRef.current || connectingRef.current) return;
      connectingRef.current = true;
      setErrorMsg(null);
      updateSessionStatus(leaf.sessionId, 'connecting');

      try {
        await ensureIronRdpInitialized();
        if (cancelled) return;

        const ticket = await window.omniterm.rdp.createTicket(leaf.rdpConnectionId);
        if (cancelled) return;

        // Compute optimal initial resolution (either configured or fitted to pane size)
        const stageEl = stageRef.current;
        const measuredW = stageEl ? Math.max(640, Math.floor(stageEl.clientWidth) & ~1) : 1280;
        const measuredH = stageEl ? Math.max(480, Math.floor(stageEl.clientHeight) & ~1) : 720;
        const targetW = ticket.width > 0 ? ticket.width : measuredW;
        const targetH = ticket.height > 0 ? ticket.height : measuredH;

        setDesktopDims({ w: targetW, h: targetH });
        const canvas = canvasRef.current;
        canvas.width = targetW;
        canvas.height = targetH;

        const builder = new SessionBuilder();
        builder.username(ticket.username);
        builder.password(ticket.password);
        if (ticket.domain) {
          builder.serverDomain(ticket.domain);
        }
        builder.destination(ticket.destination);
        builder.proxyAddress(ticket.proxyAddress);
        builder.authToken(ticket.authToken);
        builder.desktopSize(new DesktopSize(targetW, targetH));
        builder.renderCanvas(canvas);
        builder.extension(new Extension('enable_credssp', ticket.enableCredssp));

        builder.canvasResizedCallback((newW: number, newH: number) => {
          if (newW > 0 && newH > 0) {
            setDesktopDims({ w: newW, h: newH });
          }
        });

        builder.setCursorStyleCallback(
          (
            kind: string,
            data?: string,
            hotspotX?: number,
            hotspotY?: number
          ) => {
            if (kind === 'hidden') {
              setCursorStyle('none');
            } else if (kind === 'url' && data) {
              setCursorStyle(`url(${data}) ${hotspotX ?? 0} ${hotspotY ?? 0}, auto`);
            } else {
              setCursorStyle('default');
            }
          }
        );

        builder.remoteClipboardChangedCallback((clipData: ClipboardData) => {
          try {
            const items = clipData.items();
            for (const item of items) {
              const mime = item.mimeType();
              if (mime.startsWith('text/')) {
                const val = item.value();
                if (typeof val === 'string' && val.length > 0) {
                  navigator.clipboard.writeText(val).catch(() => {});
                  break;
                }
              }
            }
          } catch {
            // ignore clipboard sync errors
          }
        });

        builder.forceClipboardUpdateCallback(() => {
          navigator.clipboard
            .readText()
            .then((text) => {
              const s = sessionRef.current;
              if (s && text) {
                const data = new ClipboardData();
                data.addText('text/plain', text);
                s.onClipboardPaste(data).catch(() => {});
              }
            })
            .catch(() => {});
        });

        const session = await builder.connect();
        if (cancelled) {
          try {
            session.shutdown();
            session.free();
          } catch {
            // ignore
          }
          return;
        }

        sessionRef.current = session;
        updateSessionStatus(leaf.sessionId, 'connected');
        canvas.focus();

        // Run RDP event loop until closed or error
        session
          .run()
          .then((info) => {
            if (cancelled) return;
            const reason = info?.reason?.() || t.rdp.disconnected;
            updateSessionStatus(leaf.sessionId, 'closed', reason);
            setErrorMsg(reason);
            sessionRef.current = null;
          })
          .catch((err) => {
            if (cancelled) return;
            const msg = extractIronErrorMessage(err);
            updateSessionStatus(leaf.sessionId, 'error', msg);
            setErrorMsg(msg);
            sessionRef.current = null;
          });
      } catch (err) {
        if (!cancelled) {
          const msg = extractIronErrorMessage(err);
          updateSessionStatus(leaf.sessionId, 'error', msg);
          setErrorMsg(msg);
        }
      } finally {
        connectingRef.current = false;
      }
    };

    startRdp();

    return () => {
      cancelled = true;
      disconnectSession();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leaf.rdpConnectionId, reconnectTick]);

  // Refocus canvas when tab becomes active
  useEffect(() => {
    if (tabVisible && isActive && leaf.status === 'connected') {
      canvasRef.current?.focus();
    }
  }, [tabVisible, isActive, leaf.status]);

  const mapPointerCoords = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    const x = Math.max(0, Math.min(canvas.width - 1, Math.round((e.clientX - rect.left) * scaleX)));
    const y = Math.max(0, Math.min(canvas.height - 1, Math.round((e.clientY - rect.top) * scaleY)));
    return { x, y };
  };

  const applySingleEvent = (ev: DeviceEvent) => {
    const sess = sessionRef.current;
    if (!sess) return;
    try {
      const tx = new InputTransaction();
      tx.addEvent(ev);
      sess.applyInputs(tx);
    } catch {
      // ignore transient input errors
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!sessionRef.current) return;
    const { x, y } = mapPointerCoords(e);
    applySingleEvent(DeviceEvent.mouseMove(x, y));
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    setActivePane(tabId, leaf.paneId);
    canvasRef.current?.focus();
    if (!sessionRef.current) return;
    const { x, y } = mapPointerCoords(e);
    const tx = new InputTransaction();
    tx.addEvent(DeviceEvent.mouseMove(x, y));
    tx.addEvent(DeviceEvent.mouseButtonPressed(mapMouseButton(e.button)));
    try {
      sessionRef.current.applyInputs(tx);
    } catch {
      // ignore
    }
  };

  const handleMouseUp = (e: React.MouseEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    if (!sessionRef.current) return;
    applySingleEvent(DeviceEvent.mouseButtonReleased(mapMouseButton(e.button)));
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (!sessionRef.current) return;
    const vertical = Math.abs(e.deltaY) >= Math.abs(e.deltaX);
    const delta = vertical ? -Math.round(e.deltaY) : Math.round(e.deltaX);
    if (delta === 0) return;
    applySingleEvent(DeviceEvent.wheelRotations(vertical, delta, RotationUnit.Pixel));
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLCanvasElement>) => {
    // Allow OmniTerm Command Palette (Ctrl+Shift+P) through
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.code === 'KeyP') {
      return;
    }
    e.preventDefault();
    e.stopPropagation();

    const sess = sessionRef.current;
    if (!sess) return;

    const scancode = CODE_TO_SCANCODE[e.code];
    if (scancode !== undefined) {
      applySingleEvent(DeviceEvent.keyPressed(scancode));
    } else if (e.key.length === 1) {
      applySingleEvent(DeviceEvent.unicodePressed(e.key));
    }
  };

  const handleKeyUp = (e: React.KeyboardEvent<HTMLCanvasElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.code === 'KeyP') {
      return;
    }
    e.preventDefault();
    e.stopPropagation();

    const sess = sessionRef.current;
    if (!sess) return;

    const scancode = CODE_TO_SCANCODE[e.code];
    if (scancode !== undefined) {
      applySingleEvent(DeviceEvent.keyReleased(scancode));
    } else if (e.key.length === 1) {
      applySingleEvent(DeviceEvent.unicodeReleased(e.key));
    }
  };

  const handleBlur = () => {
    try {
      sessionRef.current?.releaseAllInputs();
    } catch {
      // ignore
    }
  };

  const sendCtrlAltDel = () => {
    const sess = sessionRef.current;
    if (!sess) return;
    try {
      const txDown = new InputTransaction();
      txDown.addEvent(DeviceEvent.keyPressed(CODE_TO_SCANCODE.ControlLeft));
      txDown.addEvent(DeviceEvent.keyPressed(CODE_TO_SCANCODE.AltLeft));
      txDown.addEvent(DeviceEvent.keyPressed(CODE_TO_SCANCODE.Delete));
      sess.applyInputs(txDown);

      const txUp = new InputTransaction();
      txUp.addEvent(DeviceEvent.keyReleased(CODE_TO_SCANCODE.Delete));
      txUp.addEvent(DeviceEvent.keyReleased(CODE_TO_SCANCODE.AltLeft));
      txUp.addEvent(DeviceEvent.keyReleased(CODE_TO_SCANCODE.ControlLeft));
      sess.applyInputs(txUp);
      canvasRef.current?.focus();
    } catch {
      // ignore
    }
  };

  const handleSyncClipboard = async () => {
    const sess = sessionRef.current;
    if (!sess) return;
    try {
      const text = await navigator.clipboard.readText();
      if (!text) return;
      const data = new ClipboardData();
      data.addText('text/plain', text);
      await sess.onClipboardPaste(data);
      pushToast('Wysłano schowek do sesji RDP', 'success');
      canvasRef.current?.focus();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'warning');
    }
  };

  const handleFitScreen = () => {
    const sess = sessionRef.current;
    const stage = stageRef.current;
    if (!sess || !stage) return;
    const w = Math.max(640, Math.floor(stage.clientWidth) & ~1);
    const h = Math.max(480, Math.floor(stage.clientHeight) & ~1);
    try {
      sess.resize(w, h, 100, w, h);
      setDesktopDims({ w, h });
      canvasRef.current?.focus();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'warning');
    }
  };

  return (
    <div
      className={`terminal-pane ${isActive && isMultiPane ? 'active-multi' : ''}`}
      onMouseDown={() => setActivePane(tabId, leaf.paneId)}
    >
      <div className="pane-toolbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
          <span className={`pane-status-dot ${leaf.status}`} />
          <Monitor size={12} style={{ color: 'var(--accent)' }} />
          <span
            style={{
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              fontWeight: 600,
              color: 'var(--text-primary)',
            }}
          >
            RDP: {leaf.title}
          </span>
          <span className="badge mono">
            {desktopDims.w}×{desktopDims.h}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
          {leaf.status === 'connected' && (
            <>
              <button
                className="icon-btn"
                style={{ height: 22, padding: '0 6px', fontSize: 11 }}
                title={t.rdp.ctrlAltDel}
                onClick={sendCtrlAltDel}
              >
                <ShieldAlert size={12} />
                <span>Ctrl+Alt+Del</span>
              </button>
              <button
                className="icon-btn"
                style={{ height: 22, padding: '0 6px', fontSize: 11 }}
                title={t.rdp.syncClipboard}
                onClick={handleSyncClipboard}
              >
                <ClipboardCopy size={12} />
              </button>
              <button
                className="icon-btn"
                style={{ height: 22, padding: '0 6px', fontSize: 11 }}
                title={t.rdp.fitScreen}
                onClick={handleFitScreen}
              >
                <Maximize2 size={12} />
              </button>
            </>
          )}
          <button
            className="icon-btn"
            style={{ height: 22, minWidth: 22, padding: 0 }}
            title={t.rdp.reconnect}
            onClick={() => {
              disconnectSession();
              setReconnectTick((n) => n + 1);
            }}
          >
            <RefreshCw size={12} />
          </button>
          <button
            className="icon-btn"
            style={{ height: 22, minWidth: 22, padding: 0 }}
            title={t.splitHorizontal}
            onClick={() => {
              setActivePane(tabId, leaf.paneId);
              splitActivePane('horizontal');
            }}
          >
            <Columns2 size={12} />
          </button>
          <button
            className="icon-btn"
            style={{ height: 22, minWidth: 22, padding: 0 }}
            title={t.splitVertical}
            onClick={() => {
              setActivePane(tabId, leaf.paneId);
              splitActivePane('vertical');
            }}
          >
            <Rows2 size={12} />
          </button>
          <button
            className="icon-btn"
            style={{ height: 22, minWidth: 22, padding: 0 }}
            title={t.closePane}
            onClick={() => {
              disconnectSession();
              closePane(tabId, leaf.paneId);
            }}
          >
            <X size={12} />
          </button>
        </div>
      </div>

      <div ref={stageRef} className="rdp-stage">
        <canvas
          ref={canvasRef}
          tabIndex={0}
          className="rdp-canvas"
          style={{
            cursor: cursorStyle,
            display: leaf.status === 'connected' ? 'block' : 'none',
          }}
          onMouseMove={handleMouseMove}
          onMouseDown={handleMouseDown}
          onMouseUp={handleMouseUp}
          onWheel={handleWheel}
          onContextMenu={(e) => e.preventDefault()}
          onKeyDown={handleKeyDown}
          onKeyUp={handleKeyUp}
          onBlur={handleBlur}
        />

        {leaf.status === 'connecting' && (
          <div className="rdp-overlay">
            <Loader2 size={28} className="spin" style={{ color: 'var(--accent)' }} />
            <div style={{ fontSize: 13.5, fontWeight: 600 }}>{t.rdp.connecting}</div>
            <div className="text-muted mono" style={{ fontSize: 12 }}>
              {leaf.title}
            </div>
          </div>
        )}

        {(leaf.status === 'error' || leaf.status === 'closed') && (
          <div className="rdp-overlay">
            <Monitor size={32} style={{ color: leaf.status === 'error' ? 'var(--danger)' : 'var(--text-muted)' }} />
            <div style={{ fontSize: 14, fontWeight: 600 }}>
              {leaf.status === 'error' ? 'Błąd połączenia RDP' : t.rdp.disconnected}
            </div>
            {errorMsg && (
              <div
                className="mono"
                style={{
                  maxWidth: 520,
                  textAlign: 'center',
                  fontSize: 12,
                  color: leaf.status === 'error' ? 'var(--danger)' : 'var(--text-secondary)',
                  background: 'var(--bg-secondary)',
                  border: '1px solid var(--border)',
                  borderRadius: 8,
                  padding: '8px 12px',
                  wordBreak: 'break-word',
                }}
              >
                {errorMsg}
              </div>
            )}
            <button
              className="btn btn-primary"
              onClick={() => {
                disconnectSession();
                setReconnectTick((n) => n + 1);
              }}
            >
              <RefreshCw size={14} /> {t.rdp.reconnect}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

function extractIronErrorMessage(err: unknown): string {
  if (!err) return 'Unknown RDP error';
  if (typeof err === 'string') return err;
  if (typeof err === 'object') {
    const maybeIron = err as {
      backtrace?: () => string;
      kind?: () => number;
      message?: string;
    };
    if (typeof maybeIron.backtrace === 'function') {
      try {
        return maybeIron.backtrace();
      } catch {
        // ignore
      }
    }
    if (typeof maybeIron.message === 'string') {
      return maybeIron.message;
    }
  }
  return String(err);
}
