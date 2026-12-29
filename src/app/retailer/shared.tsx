'use client';

import { useState } from 'react';

export const S: Record<string, React.CSSProperties> = {
  page: { minHeight: '100vh', background: '#0a0a0f', color: '#fff', fontFamily: "'Segoe UI', system-ui, sans-serif" },
  header: { background: 'rgba(0,0,0,0.8)', borderBottom: '1px solid rgba(254,140,69,0.2)', padding: '10px 16px', display: 'flex', flexWrap: 'wrap' as const, alignItems: 'center', justifyContent: 'space-between', gap: 10, minHeight: 56, position: 'sticky', top: 0, zIndex: 50, backdropFilter: 'blur(12px)' },
  content: { maxWidth: 960, margin: '0 auto', padding: '32px 16px' },
  card: { background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 16, padding: 24, marginBottom: 24 },
  label: { color: 'rgba(255,255,255,0.4)', fontSize: 11, letterSpacing: 2, textTransform: 'uppercase' as const, marginBottom: 6 },
  input: { width: '100%', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: '10px 14px', color: '#fff', fontSize: 14, outline: 'none', boxSizing: 'border-box' as const },
  btn: { background: 'linear-gradient(135deg,#fe8c45,#ca2826)', color: '#fff', border: 'none', borderRadius: 8, padding: '12px 24px', fontWeight: 700, cursor: 'pointer', fontSize: 14 },
  btnGhost: { background: 'rgba(255,255,255,0.05)', color: '#fff', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: '8px 16px', cursor: 'pointer', fontSize: 13, textDecoration: 'none' },
  statRow: { display: 'flex', gap: 16, flexWrap: 'wrap' as const, marginBottom: 24 },
  stat: { background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 12, padding: '16px 20px', flex: '1 1 140px', minWidth: 120 },
};

/** Pill toggle — always sets explicit colors (never `undefined`, which would drop the dark background). */
export const toggleStyle = (active: boolean): React.CSSProperties => ({
  ...S.btnGhost,
  padding: '6px 14px',
  fontSize: 12,
  fontWeight: active ? 700 : 500,
  background: active ? 'rgba(254,140,69,0.18)' : 'rgba(255,255,255,0.05)',
  border: `1px solid ${active ? 'rgba(254,140,69,0.5)' : 'rgba(255,255,255,0.12)'}`,
  color: active ? '#fe8c45' : 'rgba(255,255,255,0.85)',
});

export const inr = (n: number) => `₹${(n ?? 0).toLocaleString('en-IN')}`;
export const origin = () => (typeof window !== 'undefined' ? window.location.origin : '');

export function waLink(phone: string | null | undefined, text: string) {
  const p = (phone ?? '').replace(/\D/g, '').slice(-10);
  return `https://wa.me/${p.length === 10 ? `91${p}` : ''}?text=${encodeURIComponent(text)}`;
}

export function CopyBtn({ text, label = '📋 Copy' }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => { navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1800); };
  return <button onClick={copy} style={{ ...S.btnGhost, padding: '5px 12px', fontSize: 12, color: copied ? '#22c55e' : '#fff' }}>{copied ? '✓ Copied' : label}</button>;
}

export function WaBtn({ phone, text, label = 'WhatsApp' }: { phone?: string | null; text: string; label?: string }) {
  return <a href={waLink(phone, text)} target="_blank" rel="noreferrer" style={{ ...S.btnGhost, padding: '5px 12px', fontSize: 12, color: '#25D366', borderColor: 'rgba(37,211,102,0.3)' }}>🟢 {label}</a>;
}

// ── Row share actions: three same-size labelled buttons that never wrap or overlap ──
export const actionBtn: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 4,
  height: 30, padding: '0 10px', borderRadius: 7, fontSize: 12, fontWeight: 600,
  whiteSpace: 'nowrap', cursor: 'pointer', textDecoration: 'none', boxSizing: 'border-box',
  background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.14)', color: '#fff',
};
export function ShareActions({ url, path, phone, message }: { url: string; path: string; phone?: string | null; message: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => { navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1800); };
  return (
    <div className="rt-share" style={{ display: 'flex', gap: 6, flexWrap: 'nowrap' }}>
      <a href={waLink(phone, message)} target="_blank" rel="noreferrer" title="Send on WhatsApp"
        style={{ ...actionBtn, color: '#25D366', borderColor: 'rgba(37,211,102,0.35)', background: 'rgba(37,211,102,0.08)' }}>WhatsApp</a>
      <button onClick={copy} title="Copy link" style={{ ...actionBtn, minWidth: 64, color: copied ? '#22c55e' : '#fff' }}>{copied ? '✓ Copied' : 'Copy'}</button>
      <a href={path} target="_blank" rel="noreferrer" title="Open ticket page" style={actionBtn}>Open</a>
    </div>
  );
}

