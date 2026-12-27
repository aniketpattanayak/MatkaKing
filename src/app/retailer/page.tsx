'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { authFetch, getToken, clearToken } from '@/lib/auth-client';

interface Series { id: string; name: string; prefix: string; ticketPrice: number; drawAt: string; status: string; prizePool: number; }
interface RetailerInfo {
  id: string; name: string; code: string; phone: string; commissionPct: number; isActive: boolean;
  totalSales: number; totalCommission: number; walletBalance: number; mustChangePassword: boolean;
  unpaidPrizeCount: number; unpaidPrizeAmount: number;
}
interface TicketResult { ticketCode: string; shareToken: string; shareUrl: string; }
interface Sale {
  id: string; placedAt: string; amountPaid: number; status: string; wonAmount: number; shareToken?: string | null; groupToken?: string | null;
  customerName?: string | null; customerPhone?: string | null; prizePaidAt?: string | null;
  ticket?: { ticketCode: string }; series?: { name: string; drawAt: string; status: string };
}
interface PickTicket { ticketId: string; ticketCode: string; isSold: boolean; }
interface PurchaseResult { groupUrl?: string; tickets: TicketResult[]; totalCost: number; commission: number; netCost: number; newBalance: number; customerName: string | null; customerPhone: string | null; seriesName: string; }

type Filter = 'all' | 'active' | 'won' | 'unpaid';

const S: Record<string, React.CSSProperties> = {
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
const toggleStyle = (active: boolean): React.CSSProperties => ({
  ...S.btnGhost,
  padding: '6px 14px',
  fontSize: 12,
  fontWeight: active ? 700 : 500,
  background: active ? 'rgba(254,140,69,0.18)' : 'rgba(255,255,255,0.05)',
  border: `1px solid ${active ? 'rgba(254,140,69,0.5)' : 'rgba(255,255,255,0.12)'}`,
  color: active ? '#fe8c45' : 'rgba(255,255,255,0.85)',
});

const inr = (n: number) => `₹${(n ?? 0).toLocaleString('en-IN')}`;
const origin = () => (typeof window !== 'undefined' ? window.location.origin : '');

function waLink(phone: string | null | undefined, text: string) {
  const p = (phone ?? '').replace(/\D/g, '').slice(-10);
  return `https://wa.me/${p.length === 10 ? `91${p}` : ''}?text=${encodeURIComponent(text)}`;
}

function CopyBtn({ text, label = '📋 Copy' }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => { navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1800); };
  return <button onClick={copy} style={{ ...S.btnGhost, padding: '5px 12px', fontSize: 12, color: copied ? '#22c55e' : '#fff' }}>{copied ? '✓ Copied' : label}</button>;
}

function WaBtn({ phone, text, label = 'WhatsApp' }: { phone?: string | null; text: string; label?: string }) {
  return <a href={waLink(phone, text)} target="_blank" rel="noreferrer" style={{ ...S.btnGhost, padding: '5px 12px', fontSize: 12, color: '#25D366', borderColor: 'rgba(37,211,102,0.3)' }}>🟢 {label}</a>;
}

// ── Row share actions: three same-size labelled buttons that never wrap or overlap ──
const actionBtn: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 4,
  height: 30, padding: '0 10px', borderRadius: 7, fontSize: 12, fontWeight: 600,
  whiteSpace: 'nowrap', cursor: 'pointer', textDecoration: 'none', boxSizing: 'border-box',
  background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.14)', color: '#fff',
};
function ShareActions({ url, path, phone, message }: { url: string; path: string; phone?: string | null; message: string }) {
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

function SaleStatus({ sale, paying, onMarkPaid }: { sale: Sale; paying: boolean; onMarkPaid: () => void }) {
  const color = sale.status === 'WON' ? '#22c55e' : sale.status === 'LOST' ? '#ef4444' : 'rgba(255,255,255,0.5)';
  return (
    <div style={{ color, fontWeight: 600, whiteSpace: 'nowrap' }}>
      {sale.status === 'WON' ? `WON ${inr(sale.wonAmount)}` : sale.status === 'ACTIVE' ? 'Awaiting draw' : sale.status}
      {sale.status === 'WON' && (
        sale.prizePaidAt
          ? <div style={{ color: 'rgba(255,255,255,0.45)', fontSize: 11, fontWeight: 400 }}>✓ Paid {new Date(sale.prizePaidAt).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' })}</div>
          : <div><button onClick={onMarkPaid} disabled={paying} style={{ ...actionBtn, marginTop: 6, height: 26, fontSize: 11, color: '#ffcb52', borderColor: 'rgba(255,203,82,0.4)', background: 'rgba(255,203,82,0.08)' }}>{paying ? '...' : 'Mark prize paid'}</button></div>
      )}
    </div>
  );
}

const drawDate = (d?: string) => d ? new Date(d).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' }) : '—';

// ── Forced password change (first login with default password) ──────────────
function ChangePassword({ onDone }: { onDone: () => void }) {
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setErr('');
    if (next !== confirm) return setErr('New passwords do not match');
    setBusy(true);
    try {
      const r = await authFetch('/api/auth/change-password', { method: 'POST', body: JSON.stringify({ currentPassword: cur, newPassword: next }) });
      const d = await r.json();
      if (!d.ok) return setErr(d.error ?? 'Failed');
      onDone();
    } catch { setErr('Network error'); } finally { setBusy(false); }
  };
  return (
    <div style={{ ...S.card, maxWidth: 420, margin: '40px auto' }}>
      <h2 style={{ fontWeight: 800, fontSize: 18, margin: '0 0 8px' }}>🔐 Set a new password</h2>
      <p style={{ color: 'rgba(255,255,255,0.5)', fontSize: 13, margin: '0 0 20px' }}>Your account was created with your phone number as the password. Please choose a new one before selling tickets.</p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <input type="password" placeholder="Current password (your phone number)" value={cur} onChange={e => setCur(e.target.value)} style={S.input} />
        <input type="password" placeholder="New password (min 6 characters)" value={next} onChange={e => setNext(e.target.value)} style={S.input} />
        <input type="password" placeholder="Confirm new password" value={confirm} onChange={e => setConfirm(e.target.value)} style={S.input} />
        {err && <p style={{ color: '#ef4444', fontSize: 13, margin: 0 }}>{err}</p>}
        <button onClick={submit} disabled={busy} style={{ ...S.btn, opacity: busy ? 0.6 : 1 }}>{busy ? 'Saving...' : 'Save password'}</button>
      </div>
    </div>
  );
}

export default function RetailerPage() {
  const router = useRouter();
  const [retailer, setRetailer] = useState<RetailerInfo | null>(null);
  const [sales, setSales] = useState<Sale[]>([]);
  const [salesTotal, setSalesTotal] = useState(0);
  const [pageSize, setPageSize] = useState(50);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [series, setSeries] = useState<Series[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selectedSeries, setSelectedSeries] = useState('');
  const [mode, setMode] = useState<'qty' | 'pick'>('qty');
  const [quantity, setQuantity] = useState(1);
  const [picked, setPicked] = useState<Set<string>>(new Set());       // selected ticket codes
  const [pickTickets, setPickTickets] = useState<PickTicket[]>([]);
  const [pickQuery, setPickQuery] = useState('');
  const [pickLoading, setPickLoading] = useState(false);
  const [pickMore, setPickMore] = useState<{ hasMore: boolean; nextOffset: number; available: number }>({ hasMore: false, nextOffset: 0, available: 0 });
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [buying, setBuying] = useState(false);
  const [buyError, setBuyError] = useState('');
  const [purchaseResult, setPurchaseResult] = useState<PurchaseResult | null>(null);
  const [payingId, setPayingId] = useState<string | null>(null);

  const loadSales = useCallback(async (opts?: { page?: number; q?: string; filter?: Filter }) => {
    const p = opts?.page ?? page, q = opts?.q ?? query, f = opts?.filter ?? filter;
    const params = new URLSearchParams({ page: String(p), filter: f });
    if (q) params.set('q', q);
    const r = await authFetch(`/api/retailer/buy?${params}`);
    if (r.status === 401 || r.status === 403) { clearToken(); router.push('/'); return null; }
    const d = await r.json();
    if (d.error) throw new Error(d.error);
    setRetailer(d.retailer);
    setSales(d.recentSales ?? []);
    setSalesTotal(d.total ?? 0);
    setPageSize(d.pageSize ?? 50);
    return d;
  }, [page, query, filter, router]);

  const load = useCallback(async () => {
    if (!getToken()) { router.push('/'); return; }
    setLoading(true); setError('');
    try {
      const [d, rSeries] = await Promise.all([loadSales({ page: 1 }), fetch('/api/lottery/series')]);
      if (!d) return;
      const dSeries = await rSeries.json();
      const openSeries = (dSeries.series ?? []).filter((s: Series) => s.status === 'OPEN' && new Date(s.drawAt) > new Date());
      setSeries(openSeries);
      if (openSeries.length > 0) setSelectedSeries(prev => prev && openSeries.some((s: Series) => s.id === prev) ? prev : openSeries[0].id);
    } catch (e: any) { setError(e?.message || 'Failed to load retailer data'); }
    finally { setLoading(false); }
  }, [loadSales, router]);

  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const changeView = async (next: { page?: number; q?: string; filter?: Filter }) => {
    if (next.page !== undefined) setPage(next.page);
    if (next.q !== undefined) setQuery(next.q);
    if (next.filter !== undefined) setFilter(next.filter);
    try { await loadSales(next); } catch (e: any) { setError(e?.message); }
  };

  const PICK_PAGE = 200;
  const loadPickTickets = useCallback(async (offset = 0) => {
    if (!selectedSeries) return;
    setPickLoading(true);
    try {
      const params = new URLSearchParams({ seriesId: selectedSeries, limit: String(PICK_PAGE), offset: String(offset) });
      if (pickQuery.trim()) params.set('q', pickQuery.trim());
      const d = await fetch(`/api/lottery/search?${params}`).then(r => r.json());
      const list: PickTicket[] = d.tickets ?? [];
      setPickTickets(prev => offset === 0 ? list : [...prev, ...list]);
      setPickMore({ hasMore: !!d.hasMore && list.length === PICK_PAGE, nextOffset: d.nextOffset ?? offset + PICK_PAGE, available: d.totalAvailable ?? 0 });
    } catch { /* keep previous list */ }
    finally { setPickLoading(false); }
  }, [selectedSeries, pickQuery]);

  // New series → clear picks
  useEffect(() => { setPicked(new Set()); setPickQuery(''); }, [selectedSeries]);
  // Reload grid when opening picker, changing series, or searching (debounced)
  useEffect(() => {
    if (mode !== 'pick') return;
    const t = setTimeout(() => loadPickTickets(0), pickQuery ? 300 : 0);
    return () => clearTimeout(t);
  }, [mode, loadPickTickets, pickQuery]);

  const togglePick = (code: string) => setPicked(prev => {
    const next = new Set(prev);
    if (next.has(code)) next.delete(code); else if (next.size < 500) next.add(code);
    return next;
  });

  const seriesInfo = series.find(s => s.id === selectedSeries);
  const pickedList = Array.from(picked).sort();
  const count = mode === 'qty' ? quantity : pickedList.length;
  const totalCost = (seriesInfo?.ticketPrice ?? 0) * count;
  const commission = retailer && seriesInfo ? Math.floor(seriesInfo.ticketPrice * retailer.commissionPct / 100) * count : 0;
  const netCost = totalCost - commission;
  const insufficient = !!retailer && netCost > retailer.walletBalance;

  const handleBuy = async () => {
    if (!selectedSeries) return setBuyError('Please select a series');
    if (count < 1) return setBuyError(mode === 'pick' ? 'Tap at least one ticket number to select it' : 'Quantity must be at least 1');
    if (customerPhone && customerPhone.replace(/\D/g, '').length < 10) return setBuyError('Customer phone must be 10 digits');
    setBuying(true); setBuyError(''); setPurchaseResult(null);
    try {
      const body: any = { seriesId: selectedSeries, customerName, customerPhone };
      if (mode === 'pick') body.ticketCodes = pickedList; else body.quantity = quantity;
      const r = await authFetch('/api/retailer/buy', { method: 'POST', body: JSON.stringify(body) });
      const d = await r.json();
      if (!d.ok) { if (mode === 'pick') loadPickTickets(0); return setBuyError(d.error ?? 'Purchase failed'); }
      setPurchaseResult({ ...d, seriesName: seriesInfo?.name ?? '' });
      setCustomerName(''); setCustomerPhone(''); setPicked(new Set());
      if (mode === 'pick') loadPickTickets(0);
      setFilter('all'); setQuery(''); setSearch(''); setPage(1);
      await loadSales({ page: 1, q: '', filter: 'all' });
    } catch { setBuyError('Network error. Try again.'); }
    finally { setBuying(false); }
  };

  const markPaid = async (sale: Sale) => {
    if (payingId) return;
    setPayingId(sale.id);
    try {
      const r = await authFetch('/api/retailer/buy', { method: 'PATCH', body: JSON.stringify({ betId: sale.id }) });
      const d = await r.json();
      if (!d.ok) setError(d.error ?? 'Failed');
      await loadSales();
    } finally { setPayingId(null); }
  };

  const logout = () => { clearToken(); router.push('/'); };

  /** One message, one link for the whole order. */
  const orderMessage = (codes: string[], url: string, seriesName: string) => {
    const word = codes.length === 1 ? 'ticket' : codes.length > 1 ? 'tickets' : 'ticket(s)'; // [] = unknown count (shared from sales list)
    return `🎟️ Your KismatHub lottery ${word} (${seriesName})\n` +
      (codes.length ? `Number${codes.length > 1 ? 's' : ''}: ${codes.join(', ')}\n` : '') +
      `\nSee your ${word} and the result here:\n${url}`;
  };

  const ticketMessage = (codes: string[], urls: string[], seriesName: string) =>
    `🎟️ Your KismatHub lottery ticket${codes.length > 1 ? 's' : ''} (${seriesName})\n` +
    codes.map((c, i) => `${c}: ${urls[i]}`).join('\n') +
    `\n\nOpen the link to check your result after the draw.`;

  if (loading) return <div style={{ ...S.page, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><div style={{ textAlign: 'center' }}><div style={{ width: 44, height: 44, border: '3px solid rgba(255,255,255,0.1)', borderTopColor: '#fe8c45', borderRadius: '50%', animation: 'spin 1s linear infinite', margin: '0 auto 12px' }} /><style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style><p style={{ color: 'rgba(255,255,255,0.4)' }}>Loading...</p></div></div>;
  if (error && !retailer) return <div style={{ ...S.page, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><div style={{ textAlign: 'center' }}><p style={{ color: '#ef4444', marginBottom: 12 }}>{error}</p><button onClick={load} style={S.btn}>Retry</button></div></div>;

  const header = (
    <header style={S.header}>
      <a href="/" style={{ display: 'flex', alignItems: 'center', gap: 8, textDecoration: 'none' }}>
        <span style={{ fontSize: 20 }}>🎰</span>
        <span style={{ color: '#fe8c45', fontWeight: 900, fontSize: 18 }}>KismatHub</span>
      </a>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <span className="rt-head-name" style={{ color: 'rgba(255,255,255,0.5)', fontSize: 13 }}>🏪 {retailer?.name} · {retailer?.code}</span>
        <style>{`@media (max-width: 600px) { .rt-head-name { display: none; } }`}</style>
        <span style={{ background: 'rgba(254,140,69,0.15)', color: '#fe8c45', fontSize: 12, fontWeight: 700, padding: '3px 10px', borderRadius: 999 }}>{inr(retailer?.walletBalance ?? 0)}</span>
        <a href="/dashboard/wallet" style={{ ...S.btnGhost, padding: '5px 12px', fontSize: 12 }}>➕ Add Money</a>
        <button onClick={logout} style={{ ...S.btnGhost, padding: '5px 12px', fontSize: 12 }}>Logout</button>
      </div>
    </header>
  );

  if (retailer?.mustChangePassword) {
    return <div style={S.page}>{header}<main style={S.content}><ChangePassword onDone={() => setRetailer(r => r ? { ...r, mustChangePassword: false } : r)} /></main></div>;
  }

  const totalPages = Math.max(1, Math.ceil(salesTotal / pageSize));

  return (
    <div style={S.page}>
      {header}
      <main style={S.content}>
        <h1 style={{ fontWeight: 900, fontSize: 24, margin: '0 0 24px' }}>Retailer Portal</h1>
        {!retailer?.isActive && (
          <div style={{ ...S.card, borderColor: 'rgba(239,68,68,0.4)', background: 'rgba(239,68,68,0.06)', padding: 16 }}>
            <p style={{ color: '#ef4444', margin: 0, fontSize: 14 }}>Your retailer account is inactive. You can view sales but cannot sell tickets. Contact admin.</p>
          </div>
        )}
        {error && <p style={{ color: '#ef4444', fontSize: 13, marginBottom: 12 }}>{error}</p>}

        <div style={S.statRow}>
          {[
            { label: 'Wallet Balance', value: inr(retailer?.walletBalance ?? 0), color: '#fe8c45' },
            { label: 'Tickets Sold', value: (retailer?.totalSales ?? 0).toString(), color: '#fff' },
            { label: 'Total Commission', value: inr(retailer?.totalCommission ?? 0), color: '#22c55e' },
            { label: 'Commission Rate', value: `${retailer?.commissionPct ?? 0}%`, color: '#ffcb52' },
            { label: 'Prizes to Hand Over', value: `${inr(retailer?.unpaidPrizeAmount ?? 0)} (${retailer?.unpaidPrizeCount ?? 0})`, color: (retailer?.unpaidPrizeCount ?? 0) > 0 ? '#ef4444' : 'rgba(255,255,255,0.5)' },
          ].map(({ label, value, color }) => (
            <div key={label} style={S.stat}>
              <p style={{ ...S.label, marginBottom: 6 }}>{label}</p>
              <p style={{ color, fontWeight: 800, fontSize: 20, margin: 0 }}>{value}</p>
            </div>
          ))}
        </div>

        {(retailer?.unpaidPrizeCount ?? 0) > 0 && (
          <div style={{ ...S.card, borderColor: 'rgba(255,203,82,0.35)', background: 'rgba(255,203,82,0.06)', padding: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <p style={{ color: '#ffcb52', margin: 0, fontSize: 14 }}>🏆 {retailer!.unpaidPrizeCount} winning ticket(s) — prize money ({inr(retailer!.unpaidPrizeAmount)}) was credited to your wallet. Hand it to the customer and mark it paid.</p>
            <button onClick={() => changeView({ filter: 'unpaid', page: 1 })} style={{ ...S.btnGhost, padding: '6px 14px', fontSize: 12 }}>Show them</button>
          </div>
        )}

        <div style={S.card}>
          <h2 style={{ fontWeight: 800, fontSize: 18, margin: '0 0 20px' }}>🎟️ Sell Tickets</h2>
          {series.length === 0 ? (
            <p style={{ color: 'rgba(255,255,255,0.4)', textAlign: 'center', padding: '20px 0' }}>No open lottery series available right now.</p>
          ) : (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16, marginBottom: 16 }}>
                <div>
                  <p style={S.label}>Series</p>
                  <select value={selectedSeries} onChange={e => setSelectedSeries(e.target.value)} style={{ ...S.input, cursor: 'pointer' }}>
                    {series.map(s => <option key={s.id} value={s.id} style={{ background: '#1a1a2e' }}>{s.name} — ₹{s.ticketPrice}/ticket</option>)}
                  </select>
                </div>
                <div>
                  <p style={S.label}>Customer Name (optional)</p>
                  <input value={customerName} maxLength={80} onChange={e => setCustomerName(e.target.value)} placeholder="e.g. Ramesh" style={S.input} />
                </div>
                <div>
                  <p style={S.label}>Customer Phone (optional)</p>
                  <input value={customerPhone} inputMode="numeric" maxLength={14} onChange={e => setCustomerPhone(e.target.value.replace(/[^\d+ ]/g, ''))} placeholder="10-digit mobile" style={S.input} />
                </div>
              </div>

              <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                {([['qty', 'Any tickets'], ['pick', 'Choose numbers']] as const).map(([m, l]) => (
                  <button key={m} onClick={() => setMode(m)} style={toggleStyle(mode === m)}>{l}</button>
                ))}
              </div>
              {mode === 'qty' ? (
                <div style={{ maxWidth: 200, marginBottom: 16 }}>
                  <p style={S.label}>Quantity</p>
                  <input type="number" min={1} max={500} value={quantity} onChange={e => setQuantity(Math.max(1, Math.min(500, parseInt(e.target.value) || 1)))} style={S.input} />
                </div>
              ) : (
                <div style={{ marginBottom: 16 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 10 }}>
                    <p style={{ ...S.label, margin: 0 }}>Tap tickets to select · {pickMore.available.toLocaleString('en-IN')} available</p>
                    <input value={pickQuery} onChange={e => setPickQuery(e.target.value)} placeholder="🔍 Search number, e.g. 0045" style={{ ...S.input, width: 220, padding: '8px 12px', fontSize: 13 }} />
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(96px, 1fr))', gap: 6, maxHeight: 300, overflowY: 'auto', padding: 2 }}>
                    {pickTickets.map(t => {
                      const sel = picked.has(t.ticketCode);
                      return (
                        <button key={t.ticketId} type="button" disabled={t.isSold} onClick={() => togglePick(t.ticketCode)}
                          style={{
                            padding: '9px 4px', borderRadius: 8, fontFamily: 'monospace', fontSize: 13, fontWeight: 700, letterSpacing: 0.5, lineHeight: 1.2,
                            cursor: t.isSold ? 'not-allowed' : 'pointer',
                            background: t.isSold ? 'rgba(255,255,255,0.02)' : sel ? 'rgba(254,140,69,0.2)' : 'rgba(255,255,255,0.05)',
                            border: `1px solid ${t.isSold ? 'rgba(255,255,255,0.04)' : sel ? '#fe8c45' : 'rgba(255,255,255,0.12)'}`,
                            color: t.isSold ? 'rgba(255,255,255,0.2)' : sel ? '#fe8c45' : '#fff',
                          }}>
                          {sel ? '✓ ' : ''}{t.ticketCode}
                          {t.isSold && <span style={{ display: 'block', fontSize: 9, letterSpacing: 1, marginTop: 2, fontFamily: 'inherit' }}>SOLD</span>}
                        </button>
                      );
                    })}
                    {!pickLoading && pickTickets.length === 0 && <p style={{ gridColumn: '1 / -1', color: 'rgba(255,255,255,0.4)', fontSize: 13, textAlign: 'center', padding: 16, margin: 0 }}>No tickets match.</p>}
                  </div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8, flexWrap: 'wrap' }}>
                    {pickMore.hasMore && <button type="button" onClick={() => loadPickTickets(pickMore.nextOffset)} disabled={pickLoading} style={toggleStyle(false)}>{pickLoading ? 'Loading…' : 'Load more'}</button>}
                    {pickLoading && !pickMore.hasMore && <span style={{ color: 'rgba(255,255,255,0.4)', fontSize: 12 }}>Loading…</span>}
                  </div>
                  {pickedList.length > 0 && (
                    <div style={{ marginTop: 12, padding: '10px 12px', borderRadius: 10, background: 'rgba(254,140,69,0.06)', border: '1px solid rgba(254,140,69,0.2)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                        <span style={{ color: '#fe8c45', fontSize: 13, fontWeight: 700 }}>Selected ({pickedList.length})</span>
                        <button type="button" onClick={() => setPicked(new Set())} style={{ ...toggleStyle(false), padding: '3px 10px', fontSize: 11 }}>Clear all</button>
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {pickedList.map(c => (
                          <button key={c} type="button" onClick={() => togglePick(c)} title="Remove"
                            style={{ padding: '4px 8px', borderRadius: 6, fontFamily: 'monospace', fontSize: 12, fontWeight: 700, cursor: 'pointer', background: 'rgba(254,140,69,0.15)', border: '1px solid rgba(254,140,69,0.4)', color: '#fe8c45' }}>
                            {c} ✕
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {seriesInfo && (
                <div style={{ background: 'rgba(254,140,69,0.06)', border: '1px solid rgba(254,140,69,0.15)', borderRadius: 10, padding: '12px 16px', marginBottom: 16, display: 'flex', flexWrap: 'wrap', gap: 20 }}>
                  <div><p style={{ ...S.label, marginBottom: 2 }}>Draw</p><p style={{ color: '#fff', fontSize: 13, margin: 0 }}>{new Date(seriesInfo.drawAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })} IST</p></div>
                  <div><p style={{ ...S.label, marginBottom: 2 }}>Prize Pool</p><p style={{ color: '#ffcb52', fontSize: 13, margin: 0, fontWeight: 700 }}>{inr(seriesInfo.prizePool)}</p></div>
                  <div><p style={{ ...S.label, marginBottom: 2 }}>Ticket Value</p><p style={{ color: '#fff', fontSize: 13, margin: 0 }}>{inr(totalCost)}</p></div>
                  <div><p style={{ ...S.label, marginBottom: 2 }}>Your Commission</p><p style={{ color: '#22c55e', fontSize: 13, margin: 0, fontWeight: 700 }}>−{inr(commission)}</p></div>
                  <div><p style={{ ...S.label, marginBottom: 2 }}>Deducted from wallet</p><p style={{ color: insufficient ? '#ef4444' : '#fe8c45', fontSize: 13, margin: 0, fontWeight: 700 }}>{inr(netCost)}</p></div>
                </div>
              )}
              {insufficient && <p style={{ color: '#ef4444', fontSize: 13, marginBottom: 12 }}>Not enough balance. <a href="/dashboard/wallet" style={{ color: '#fe8c45' }}>Add money</a> to continue.</p>}
              {buyError && <p style={{ color: '#ef4444', fontSize: 13, marginBottom: 12 }}>{buyError}</p>}
              <button onClick={handleBuy} disabled={buying || !retailer?.isActive || insufficient || count < 1} style={{ ...S.btn, opacity: (buying || !retailer?.isActive || insufficient || count < 1) ? 0.5 : 1 }}>
                {buying ? '⏳ Processing...' : `Sell ${count} Ticket${count !== 1 ? 's' : ''}`}
              </button>
            </>
          )}
        </div>

        {purchaseResult && (() => {
          const urls = purchaseResult.tickets.map(t => `${origin()}${t.shareUrl}`);
          const codes = purchaseResult.tickets.map(t => t.ticketCode);
          const orderUrl = purchaseResult.groupUrl ? `${origin()}${purchaseResult.groupUrl}` : null;
          const allText = orderUrl ? orderMessage(codes, orderUrl, purchaseResult.seriesName) : ticketMessage(codes, urls, purchaseResult.seriesName);
          return (
            <div style={{ ...S.card, border: '1px solid rgba(34,197,94,0.3)', background: 'rgba(34,197,94,0.04)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16, gap: 12 }}>
                <div>
                  <h2 style={{ fontWeight: 800, fontSize: 18, margin: '0 0 4px', color: '#22c55e' }}>✅ Sold {codes.length} ticket{codes.length !== 1 ? 's' : ''}{purchaseResult.customerName ? ` to ${purchaseResult.customerName}` : ''}</h2>
                  <p style={{ color: 'rgba(255,255,255,0.4)', fontSize: 13, margin: 0 }}>
                    Deducted {inr(purchaseResult.netCost)} (commission {inr(purchaseResult.commission)}) · Balance: <span style={{ color: '#fe8c45', fontWeight: 700 }}>{inr(purchaseResult.newBalance)}</span>
                  </p>
                </div>
                <button onClick={() => setPurchaseResult(null)} style={{ ...S.btnGhost, padding: '4px 10px', fontSize: 12 }}>✕</button>
              </div>
              {orderUrl ? (
                <div style={{ background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(254,140,69,0.35)', borderRadius: 12, padding: '14px 16px', marginBottom: 14 }}>
                  <p style={{ color: '#fff', fontWeight: 700, fontSize: 14, margin: '0 0 4px' }}>📎 Customer link — {codes.length > 1 ? `all ${codes.length} tickets on one page` : 'ticket page'}</p>
                  <p style={{ color: 'rgba(255,255,255,0.45)', fontSize: 12, margin: '0 0 6px', fontFamily: 'monospace' }}>{codes.join(', ')}</p>
                  <p style={{ color: 'rgba(255,255,255,0.35)', fontSize: 12, margin: '0 0 12px', wordBreak: 'break-all' }}>{orderUrl}</p>
                  <ShareActions url={orderUrl} path={purchaseResult.groupUrl!} phone={purchaseResult.customerPhone} message={allText} />
                </div>
              ) : (
                <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
                  <WaBtn phone={purchaseResult.customerPhone} text={allText} label={`Send all on WhatsApp`} />
                  <CopyBtn text={allText} label="📋 Copy all links" />
                </div>
              )}
              <p style={{ color: 'rgba(255,255,255,0.5)', fontSize: 13, marginBottom: 12 }}>Customer opens the link to see the ticket{codes.length > 1 ? 's' : ''} and result — <strong style={{ color: '#fff' }}>no login required</strong>.</p>
              {codes.length > 1 && <details style={{ marginBottom: 4 }}><summary style={{ color: 'rgba(255,255,255,0.5)', fontSize: 12, cursor: 'pointer', marginBottom: 10 }}>Separate link for each ticket (optional)</summary>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 420, overflowY: 'auto' }}>
                {purchaseResult.tickets.map((t, i) => (
                  <div key={t.shareToken} style={{ background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 10, padding: '12px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                    <div>
                      <p style={{ color: '#fe8c45', fontWeight: 700, fontSize: 15, margin: '0 0 2px', fontFamily: 'monospace', letterSpacing: 2 }}>{t.ticketCode}</p>
                      <p style={{ color: 'rgba(255,255,255,0.35)', fontSize: 12, margin: 0, wordBreak: 'break-all' }}>{urls[i]}</p>
                    </div>
                    <div style={{ flexShrink: 0 }}>
                      <ShareActions url={urls[i]} path={t.shareUrl} phone={purchaseResult.customerPhone}
                        message={ticketMessage([t.ticketCode], [urls[i]], purchaseResult.seriesName)} />
                    </div>
                  </div>
                ))}
              </div>
              </details>}
            </div>
          );
        })()}

        <div style={S.card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
            <h2 style={{ fontWeight: 800, fontSize: 18, margin: 0 }}>📋 Sales <span style={{ color: 'rgba(255,255,255,0.35)', fontSize: 13, fontWeight: 500 }}>({salesTotal})</span></h2>
            <form onSubmit={e => { e.preventDefault(); changeView({ q: search.trim(), page: 1 }); }} style={{ display: 'flex', gap: 8 }}>
              <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Ticket no., customer name or phone" style={{ ...S.input, width: 260, padding: '8px 12px', fontSize: 13 }} />
              <button type="submit" style={{ ...S.btnGhost, padding: '6px 14px', fontSize: 12 }}>Search</button>
              {query && <button type="button" onClick={() => { setSearch(''); changeView({ q: '', page: 1 }); }} style={{ ...S.btnGhost, padding: '6px 10px', fontSize: 12 }}>✕</button>}
            </form>
          </div>
          <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
            {([['all', 'All'], ['active', 'Awaiting draw'], ['won', 'Winners'], ['unpaid', 'Prize not handed over']] as const).map(([f, l]) => (
              <button key={f} onClick={() => changeView({ filter: f, page: 1 })} style={toggleStyle(filter === f)}>{l}</button>
            ))}
          </div>
          {sales.length === 0 ? (
            <p style={{ color: 'rgba(255,255,255,0.3)', textAlign: 'center', padding: '20px 0' }}>{query || filter !== 'all' ? 'No matching sales.' : 'No sales yet.'}</p>
          ) : (
            <>
            <div className="rt-table-wrap" style={{ overflowX: 'auto' }}>
              <style>{`
                .rt-cards { display: none; }
                .rt-cards .rt-share > * { flex: 1; height: 36px; }
                @media (max-width: 760px) {
                  .rt-table-wrap { display: none; }
                  .rt-cards { display: flex; }
                }
                /* The site theme CSS forces table-layout:fixed + cell borders on every table — undo it here */
                .rt-sales { table-layout: auto !important; border: 0 !important; margin: 0 !important; border-collapse: collapse !important; width: 100%; min-width: 860px; font-size: 13px; }
                .rt-sales th, .rt-sales td { border: 0 !important; border-bottom: 1px solid rgba(255,255,255,0.06) !important; vertical-align: middle; }
                .rt-sales tbody tr:hover { background: rgba(255,255,255,0.02); }
              `}</style>
              <table className="rt-sales">
                <thead>
                  <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                    {['Ticket', 'Customer', 'Series', 'Draw', 'Price', 'Status', 'Share with customer'].map(h => (
                      <th key={h} style={{ textAlign: 'left', padding: '8px 12px', color: 'rgba(255,255,255,0.3)', fontWeight: 600, whiteSpace: 'nowrap' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {sales.map(sale => {
                    const sharePath = sale.groupToken ? `/ticket/${sale.groupToken}` : sale.shareToken ? `/ticket/${sale.shareToken}` : null;
                    const shareUrl = sharePath ? `${origin()}${sharePath}` : null;
                    return (
                      <tr key={sale.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                        <td style={{ padding: '10px 12px', fontFamily: 'monospace', color: '#fe8c45', fontWeight: 700, letterSpacing: 1, whiteSpace: 'nowrap' }}>{sale.ticket?.ticketCode ?? '—'}</td>
                        <td style={{ padding: '10px 12px', color: '#fff', minWidth: 130, maxWidth: 190, wordBreak: 'break-word', lineHeight: 1.35 }}>
                          {sale.customerName || sale.customerPhone ? (
                            <>
                              <div>{sale.customerName ?? '—'}</div>
                              {sale.customerPhone && <div style={{ color: 'rgba(255,255,255,0.4)', fontSize: 11 }}>{sale.customerPhone}</div>}
                            </>
                          ) : <span style={{ color: 'rgba(255,255,255,0.2)' }}>—</span>}
                        </td>
                        <td style={{ padding: '10px 12px', color: '#fff', whiteSpace: 'nowrap' }}>{sale.series?.name ?? '—'}</td>
                        <td style={{ padding: '10px 12px', color: 'rgba(255,255,255,0.5)', whiteSpace: 'nowrap' }}>{drawDate(sale.series?.drawAt)}</td>
                        <td style={{ padding: '10px 12px', color: '#fff', whiteSpace: 'nowrap' }}>₹{sale.amountPaid}</td>
                        <td style={{ padding: '10px 12px' }}>
                          <SaleStatus sale={sale} paying={payingId === sale.id} onMarkPaid={() => markPaid(sale)} />
                        </td>
                        <td style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>
                          {shareUrl ? (
                            <ShareActions url={shareUrl} path={sharePath!} phone={sale.customerPhone}
                              message={orderMessage([], shareUrl, sale.series?.name ?? '')} />
                          ) : <span style={{ color: 'rgba(255,255,255,0.2)', fontSize: 12 }}>—</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Phones: one card per sale, share buttons always visible */}
            <div className="rt-cards" style={{ flexDirection: 'column', gap: 10 }}>
              {sales.map(sale => {
                const sharePath = sale.groupToken ? `/ticket/${sale.groupToken}` : sale.shareToken ? `/ticket/${sale.shareToken}` : null;
                    const shareUrl = sharePath ? `${origin()}${sharePath}` : null;
                return (
                  <div key={sale.id} style={{ background: 'rgba(0,0,0,0.25)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, padding: 14 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, marginBottom: 8 }}>
                      <span style={{ fontFamily: 'monospace', color: '#fe8c45', fontWeight: 700, fontSize: 15, letterSpacing: 1 }}>{sale.ticket?.ticketCode ?? '—'}</span>
                      <div style={{ textAlign: 'right', fontSize: 12 }}><SaleStatus sale={sale} paying={payingId === sale.id} onMarkPaid={() => markPaid(sale)} /></div>
                    </div>
                    {(sale.customerName || sale.customerPhone) && (
                      <p style={{ margin: '0 0 4px', fontSize: 13, color: '#fff', wordBreak: 'break-word' }}>
                        👤 {sale.customerName ?? ''}{sale.customerPhone && <span style={{ color: 'rgba(255,255,255,0.45)' }}>{sale.customerName ? ' · ' : ''}{sale.customerPhone}</span>}
                      </p>
                    )}
                    <p style={{ margin: '0 0 12px', fontSize: 12, color: 'rgba(255,255,255,0.5)' }}>
                      {sale.series?.name ?? '—'} · Draw {drawDate(sale.series?.drawAt)} · ₹{sale.amountPaid}
                    </p>
                    {shareUrl && (
                      <ShareActions url={shareUrl} path={sharePath!} phone={sale.customerPhone}
                        message={orderMessage([], shareUrl, sale.series?.name ?? '')} />
                    )}
                  </div>
                );
              })}
            </div>
            </>
          )}
          {totalPages > 1 && (
            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 12, marginTop: 16 }}>
              <button disabled={page <= 1} onClick={() => changeView({ page: page - 1 })} style={{ ...S.btnGhost, padding: '5px 12px', fontSize: 12, opacity: page <= 1 ? 0.4 : 1 }}>← Prev</button>
              <span style={{ color: 'rgba(255,255,255,0.5)', fontSize: 13 }}>Page {page} of {totalPages}</span>
              <button disabled={page >= totalPages} onClick={() => changeView({ page: page + 1 })} style={{ ...S.btnGhost, padding: '5px 12px', fontSize: 12, opacity: page >= totalPages ? 0.4 : 1 }}>Next →</button>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
