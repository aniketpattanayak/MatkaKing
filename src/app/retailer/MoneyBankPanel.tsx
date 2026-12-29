'use client';

import { useState, useEffect, useCallback } from 'react';
import { authFetch } from '@/lib/auth-client';
import { validateBetValue, type MatkaBetEnum } from '@/lib/matka';
import { S, toggleStyle, inr, origin, actionBtn, ShareActions } from './shared';

interface Market {
  id: string; name: string; openTime: string; closeTime: string; openDatetime?: string | null; closeDatetime?: string | null;
  openDeclared: boolean; openPatti: string | null; openAnk: number | null; rates: Record<string, number>;
}
interface CartItem { betType: MatkaBetEnum; betValue: string; session: 'OPEN' | 'CLOSE'; amount: number; }
interface Sale {
  id: string; placedAt: string; betType: string; betValue: string; session: string; amount: number; potentialWin: number;
  status: string; wonAmount: number; customerName?: string | null; customerPhone?: string | null; prizePaidAt?: string | null;
  groupToken?: string | null; market?: { name: string };
}
interface OrderResult {
  count: number; totalCost: number; commission: number; netCost: number; newBalance: number; potentialWin: number;
  customerName: string | null; customerPhone: string | null; marketName: string; groupUrl: string;
  bets: { label: string; betValue: string; session: string; amount: number; betType: string }[];
}
type Filter = 'all' | 'active' | 'won' | 'unpaid';

const GAMES: { key: MatkaBetEnum; label: string; hint: string; placeholder: string; maxLen: number; sessionless?: boolean }[] = [
  { key: 'SINGLE_ANK',   label: 'Single Ank',   hint: 'One digit 0-9',                       placeholder: '5',       maxLen: 1 },
  { key: 'JODI',         label: 'Jodi',         hint: 'Two digits 00-99 (open ank + close ank)', placeholder: '45',  maxLen: 2, sessionless: true },
  { key: 'SINGLE_PATTI', label: 'Single Patti', hint: '3 different digits',                  placeholder: '123',     maxLen: 3 },
  { key: 'DOUBLE_PATTI', label: 'Double Patti', hint: '3 digits, two the same',              placeholder: '112',     maxLen: 3 },
  { key: 'TRIPLE_PATTI', label: 'Triple Patti', hint: '3 same digits',                       placeholder: '777',     maxLen: 3 },
  { key: 'HALF_SANGAM',  label: 'Half Sangam',  hint: 'Open patti - close ank',              placeholder: '123-5',   maxLen: 5, sessionless: true },
  { key: 'FULL_SANGAM',  label: 'Full Sangam',  hint: 'Open patti - close patti',            placeholder: '123-456', maxLen: 7, sessionless: true },
];
const LABEL = Object.fromEntries(GAMES.map(g => [g.key, g.label])) as Record<string, string>;
const OPEN_SETTLED = ['SINGLE_ANK', 'SINGLE_PATTI', 'DOUBLE_PATTI', 'TRIPLE_PATTI'];
const fmtTime = (d?: string | null, fallback?: string) => d ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' }) : (fallback ?? '');
const betLine = (b: { betType: string; betValue: string; session: string; amount: number }) =>
  `${LABEL[b.betType] ?? b.betType} ${b.betValue}${['JODI', 'HALF_SANGAM', 'FULL_SANGAM'].includes(b.betType) ? '' : ` (${b.session === 'CLOSE' ? 'Close' : 'Open'})`} – ${inr(b.amount)}`;

function orderMessage(market: string, bets: { betType: string; betValue: string; session: string; amount: number }[], url: string) {
  return `🎰 KismatHub Money Bank\nMarket: ${market}\n${bets.map(betLine).join('\n')}\n\nCheck your result here:\n${url}`;
}

export default function MoneyBankPanel({ active, onBalance, onChanged }: { active: boolean; onBalance: (b: number) => void; onChanged: () => void }) {
  const [markets, setMarkets] = useState<Market[]>([]);
  const [commissionPct, setCommissionPct] = useState(0);
  const [marketId, setMarketId] = useState('');
  const [game, setGame] = useState<MatkaBetEnum>('SINGLE_ANK');
  const [session, setSession] = useState<'OPEN' | 'CLOSE'>('OPEN');
  const [value, setValue] = useState('');
  const [amount, setAmount] = useState('10');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [addError, setAddError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sellError, setSellError] = useState('');
  const [result, setResult] = useState<OrderResult | null>(null);

  const [sales, setSales] = useState<Sale[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [unpaid, setUnpaid] = useState({ count: 0, amount: 0 });
  const [payingId, setPayingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (next: { page?: number; q?: string; filter?: Filter } = {}) => {
    const params = new URLSearchParams({ page: String(next.page ?? page), filter: next.filter ?? filter });
    const q = next.q ?? query; if (q) params.set('q', q);
    const r = await authFetch(`/api/retailer/matka?${params}`);
    const d = await r.json();
    if (!r.ok) throw new Error(d.error ?? 'Failed to load Money Bank');
    setMarkets(d.markets ?? []);
    setCommissionPct(d.commissionPct ?? 0);
    setSales(d.sales ?? []); setTotal(d.total ?? 0); setPageSize(d.pageSize ?? 50);
    setUnpaid({ count: d.unpaidPrizeCount ?? 0, amount: d.unpaidPrizeAmount ?? 0 });
    setMarketId(prev => (d.markets ?? []).some((m: Market) => m.id === prev) ? prev : (d.markets?.[0]?.id ?? ''));
  }, [page, filter, query]);

  useEffect(() => { load().catch(e => setSellError(e.message)).finally(() => setLoading(false)); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const market = markets.find(m => m.id === marketId);
  const g = GAMES.find(x => x.key === game)!;
  const openDone = !!market?.openDeclared;
  const gameBlocked = (k: MatkaBetEnum) => openDone && (k === 'JODI' || k === 'FULL_SANGAM');

  // After the open result is declared only close-side bets are allowed
  useEffect(() => {
    if (openDone) { setSession('CLOSE'); if (gameBlocked(game)) setGame('SINGLE_ANK'); }
  }, [openDone]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setCart([]); setAddError(''); }, [marketId]);

  const changeView = (next: { page?: number; q?: string; filter?: Filter }) => {
    if (next.page !== undefined) setPage(next.page);
    if (next.q !== undefined) setQuery(next.q);
    if (next.filter !== undefined) setFilter(next.filter);
    load(next).catch(e => setSellError(e.message));
  };

  const addToList = () => {
    setAddError('');
    const v = value.trim();
    const err = validateBetValue(game, v);
    if (err) return setAddError(err);
    const amt = Math.floor(Number(amount));
    if (!Number.isFinite(amt) || amt < 1) return setAddError('Enter an amount of at least ₹1');
    const sess: 'OPEN' | 'CLOSE' = g.sessionless ? 'OPEN' : session;
    if (openDone && OPEN_SETTLED.includes(game) && sess === 'OPEN') return setAddError('Open result is declared — choose CLOSE.');
    if (cart.length >= 100) return setAddError('Max 100 bets in one order');
    setCart(c => [...c, { betType: game, betValue: v, session: sess, amount: amt }]);
    setValue('');
  };

  const totalCost = cart.reduce((s, b) => s + b.amount, 0);
  const commission = cart.reduce((s, b) => s + Math.floor(b.amount * commissionPct / 100), 0);
  const netCost = totalCost - commission;
  const maxWin = cart.reduce((s, b) => s + b.amount * (market?.rates?.[b.betType] ?? 0), 0);

  const placeOrder = async () => {
    if (!market || cart.length === 0) return;
    setBusy(true); setSellError(''); setResult(null);
    try {
      const r = await authFetch('/api/retailer/matka', {
        method: 'POST',
        body: JSON.stringify({ marketId: market.id, bets: cart, customerName: customerName.trim() || undefined, customerPhone: customerPhone.trim() || undefined }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error ?? 'Could not place bets');
      setResult(d); setCart([]); setCustomerName(''); setCustomerPhone('');
      onBalance(d.newBalance); onChanged();
      setPage(1); await load({ page: 1 });
    } catch (e: any) { setSellError(e.message); }
    finally { setBusy(false); }
  };

  const markPaid = async (betId: string) => {
    setPayingId(betId);
    try {
      const r = await authFetch('/api/retailer/matka', { method: 'PATCH', body: JSON.stringify({ betId }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error ?? 'Failed');
      await load(); onChanged();
    } catch (e: any) { setSellError(e.message); }
    finally { setPayingId(null); }
  };

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  if (loading) return <div style={S.card}><p style={{ color: 'rgba(255,255,255,0.4)', margin: 0 }}>Loading Money Bank…</p></div>;

  return (
    <>
      {unpaid.count > 0 && (
        <div style={{ ...S.card, borderColor: 'rgba(255,203,82,0.35)', background: 'rgba(255,203,82,0.06)', padding: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <p style={{ color: '#ffcb52', margin: 0, fontSize: 14 }}>🏆 {unpaid.count} winning Money Bank bet(s): {inr(unpaid.amount)} was credited to your wallet. Hand it to the customer and mark it paid.</p>
          <button onClick={() => changeView({ filter: 'unpaid', page: 1 })} style={{ ...S.btnGhost, padding: '6px 14px', fontSize: 12 }}>Show them</button>
        </div>
      )}

      <div style={S.card}>
        <h2 style={{ fontWeight: 800, fontSize: 18, margin: '0 0 20px' }}>🎰 Sell Money Bank</h2>
        {markets.length === 0 ? (
          <p style={{ color: 'rgba(255,255,255,0.45)', textAlign: 'center', padding: '20px 0', margin: 0 }}>No Money Bank market is open for betting right now. Markets appear here from their ticket sale time until close.</p>
        ) : (
          <>
            <p style={S.label}>Market</p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
              {markets.map(m => <button key={m.id} onClick={() => setMarketId(m.id)} style={toggleStyle(m.id === marketId)}>{m.name}</button>)}
            </div>
            {market && (
              <p style={{ color: 'rgba(255,255,255,0.45)', fontSize: 12, margin: '0 0 18px' }}>
                Open result {fmtTime(market.openDatetime, market.openTime)} · Close result {fmtTime(market.closeDatetime, market.closeTime)}
                {openDone && <> · <span style={{ color: '#ffcb52', fontWeight: 700 }}>Open declared: {market.openPatti}-{market.openAnk}, only Close bets now</span></>}
              </p>
            )}

            <p style={S.label}>Game</p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
              {GAMES.map(x => (
                <button key={x.key} disabled={gameBlocked(x.key)} onClick={() => { setGame(x.key); setValue(''); setAddError(''); }}
                  style={{ ...toggleStyle(x.key === game), opacity: gameBlocked(x.key) ? 0.35 : 1, cursor: gameBlocked(x.key) ? 'not-allowed' : 'pointer' }}>
                  {x.label} <span style={{ opacity: 0.6, fontWeight: 500 }}>×{market?.rates?.[x.key] ?? 0}</span>
                </button>
              ))}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 14, marginBottom: 12 }}>
              {!g.sessionless && (
                <div>
                  <p style={S.label}>Session</p>
                  <div style={{ display: 'flex', gap: 8 }}>
                    {(['OPEN', 'CLOSE'] as const).map(s => (
                      <button key={s} disabled={openDone && s === 'OPEN'} onClick={() => setSession(s)}
                        style={{ ...toggleStyle(session === s), flex: 1, padding: '9px 0', opacity: openDone && s === 'OPEN' ? 0.35 : 1 }}>{s === 'OPEN' ? 'Open' : 'Close'}</button>
                    ))}
                  </div>
                </div>
              )}
              <div>
                <p style={S.label}>Number <span style={{ textTransform: 'none', letterSpacing: 0 }}>({g.hint})</span></p>
                <input value={value} maxLength={g.maxLen} placeholder={g.placeholder} inputMode={g.maxLen > 3 ? 'text' : 'numeric'}
                  onChange={e => setValue(e.target.value.replace(g.maxLen > 3 ? /[^\d-]/g : /\D/g, ''))}
                  onKeyDown={e => { if (e.key === 'Enter') addToList(); }}
                  style={{ ...S.input, fontFamily: 'monospace', fontSize: 18, letterSpacing: 2, fontWeight: 700 }} />
              </div>
              <div>
                <p style={S.label}>Amount (₹)</p>
                <input type="number" min={1} value={amount} onChange={e => setAmount(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') addToList(); }} style={S.input} />
                <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                  {[10, 50, 100, 500].map(a => <button key={a} onClick={() => setAmount(String(a))} style={{ ...toggleStyle(Number(amount) === a), padding: '3px 10px', fontSize: 11 }}>₹{a}</button>)}
                </div>
              </div>
            </div>

            {game === 'SINGLE_ANK' && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
                {Array.from({ length: 10 }, (_, i) => String(i)).map(d => (
                  <button key={d} onClick={() => setValue(d)} style={{ ...toggleStyle(value === d), width: 40, height: 40, padding: 0, fontSize: 16, fontFamily: 'monospace' }}>{d}</button>
                ))}
              </div>
            )}

            {addError && <p style={{ color: '#ef4444', fontSize: 13, margin: '0 0 10px' }}>{addError}</p>}
            <button onClick={addToList} disabled={!active} style={{ ...S.btnGhost, padding: '10px 18px', fontWeight: 700, borderColor: 'rgba(254,140,69,0.5)', color: '#fe8c45', background: 'rgba(254,140,69,0.08)', marginBottom: 18 }}>
              ➕ Add {value ? `${g.label} ${value}` : 'bet'} · {inr(Math.floor(Number(amount)) || 0)}
            </button>

            {cart.length > 0 && (
              <div style={{ background: 'rgba(0,0,0,0.25)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, padding: 14, marginBottom: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <p style={{ ...S.label, margin: 0 }}>Bets in this order ({cart.length})</p>
                  <button onClick={() => setCart([])} style={{ ...S.btnGhost, padding: '3px 10px', fontSize: 11 }}>Clear all</button>
                </div>
                {cart.map((b, i) => (
                  <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '7px 0', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                    <span style={{ fontSize: 14 }}>
                      <span style={{ color: '#fe8c45', fontFamily: 'monospace', fontWeight: 800, fontSize: 16, marginRight: 8 }}>{b.betValue}</span>
                      <span style={{ color: 'rgba(255,255,255,0.6)' }}>{betLine(b).replace(` ${b.betValue}`, '')}</span>
                    </span>
                    <button onClick={() => setCart(c => c.filter((_, j) => j !== i))} style={{ ...S.btnGhost, padding: '2px 9px', fontSize: 12 }}>✕</button>
                  </div>
                ))}
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12, marginBottom: 16 }}>
              <div><p style={S.label}>Customer name (optional)</p><input value={customerName} onChange={e => setCustomerName(e.target.value)} placeholder="e.g. Ramesh" style={S.input} /></div>
              <div><p style={S.label}>Customer phone (optional)</p><input value={customerPhone} onChange={e => setCustomerPhone(e.target.value)} placeholder="10-digit mobile" inputMode="tel" style={S.input} /></div>
            </div>

            {cart.length > 0 && (
              <div style={{ background: 'rgba(254,140,69,0.06)', border: '1px solid rgba(254,140,69,0.2)', borderRadius: 10, padding: '12px 16px', marginBottom: 16, display: 'flex', gap: 22, flexWrap: 'wrap', fontSize: 13 }}>
                <span>Customer pays <strong>{inr(totalCost)}</strong></span>
                <span style={{ color: '#22c55e' }}>Your commission {inr(commission)} ({commissionPct}%)</span>
                <span style={{ color: '#fe8c45' }}>Wallet deduction <strong>{inr(netCost)}</strong></span>
                <span style={{ color: 'rgba(255,255,255,0.5)' }}>Max win {inr(maxWin)}</span>
              </div>
            )}

            {sellError && <p style={{ color: '#ef4444', fontSize: 13, margin: '0 0 12px' }}>{sellError}</p>}
            <button onClick={placeOrder} disabled={busy || cart.length === 0 || !active}
              style={{ ...S.btn, width: '100%', opacity: busy || cart.length === 0 || !active ? 0.5 : 1, cursor: busy || cart.length === 0 ? 'not-allowed' : 'pointer' }}>
              {busy ? 'Placing…' : cart.length === 0 ? 'Add at least one bet' : `Place ${cart.length} bet${cart.length > 1 ? 's' : ''} · Deduct ${inr(netCost)}`}
            </button>
          </>
        )}
      </div>

      {result && (() => {
        const url = `${origin()}${result.groupUrl}`;
        const msg = orderMessage(result.marketName, result.bets, url);
        return (
          <div style={{ ...S.card, border: '1px solid rgba(34,197,94,0.3)', background: 'rgba(34,197,94,0.04)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 14 }}>
              <div>
                <h2 style={{ fontWeight: 800, fontSize: 18, margin: '0 0 4px', color: '#22c55e' }}>✅ {result.count} Money Bank bet{result.count > 1 ? 's' : ''} placed{result.customerName ? ` for ${result.customerName}` : ''}</h2>
                <p style={{ color: 'rgba(255,255,255,0.45)', fontSize: 13, margin: 0 }}>{result.marketName} · Deducted {inr(result.netCost)} (commission {inr(result.commission)}) · Balance <span style={{ color: '#fe8c45', fontWeight: 700 }}>{inr(result.newBalance)}</span></p>
              </div>
              <button onClick={() => setResult(null)} style={{ ...S.btnGhost, padding: '4px 10px', fontSize: 12 }}>✕</button>
            </div>
            <div style={{ background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(254,140,69,0.35)', borderRadius: 12, padding: '14px 16px' }}>
              <p style={{ color: '#fff', fontWeight: 700, fontSize: 14, margin: '0 0 4px' }}>📎 Customer link: all bets and the result on one page</p>
              <p style={{ color: 'rgba(255,255,255,0.45)', fontSize: 12, margin: '0 0 6px', fontFamily: 'monospace' }}>{result.bets.map(b => b.betValue).join(', ')}</p>
              <p style={{ color: 'rgba(255,255,255,0.35)', fontSize: 12, margin: '0 0 12px', wordBreak: 'break-all' }}>{url}</p>
              <ShareActions url={url} path={result.groupUrl} phone={result.customerPhone} message={msg} />
            </div>
          </div>
        );
      })()}

      <div style={S.card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 14 }}>
          <h2 style={{ fontWeight: 800, fontSize: 18, margin: 0 }}>📋 Money Bank Sales <span style={{ color: 'rgba(255,255,255,0.35)', fontSize: 13, fontWeight: 500 }}>({total})</span></h2>
          <form onSubmit={e => { e.preventDefault(); changeView({ q: search.trim(), page: 1 }); }} style={{ display: 'flex', gap: 8 }}>
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Number, customer, phone, market" style={{ ...S.input, width: 240, padding: '8px 12px', fontSize: 13 }} />
            <button type="submit" style={{ ...S.btnGhost, padding: '6px 14px', fontSize: 12 }}>Search</button>
            {query && <button type="button" onClick={() => { setSearch(''); changeView({ q: '', page: 1 }); }} style={{ ...S.btnGhost, padding: '6px 10px', fontSize: 12 }}>✕</button>}
          </form>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
          {([['all', 'All'], ['active', 'Waiting'], ['won', 'Won'], ['unpaid', 'Prize not handed over']] as [Filter, string][]).map(([k, l]) => (
            <button key={k} onClick={() => changeView({ filter: k, page: 1 })} style={toggleStyle(filter === k)}>{l}</button>
          ))}
        </div>

        {sales.length === 0 ? (
          <p style={{ color: 'rgba(255,255,255,0.4)', textAlign: 'center', padding: '20px 0', margin: 0 }}>No Money Bank sales{query || filter !== 'all' ? ' match this filter' : ' yet'}.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {sales.map(s => {
              const w = s.status === 'WON', l = s.status === 'LOST';
              const path = s.groupToken ? `/ticket/${s.groupToken}` : '';
              return (
                <div key={s.id} style={{ background: 'rgba(0,0,0,0.25)', border: `1px solid ${w ? 'rgba(34,197,94,0.35)' : 'rgba(255,255,255,0.07)'}`, borderRadius: 12, padding: '12px 14px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 14, justifyContent: 'space-between' }}>
                  <div style={{ minWidth: 170, flex: '1 1 200px' }}>
                    <p style={{ margin: 0, fontSize: 14 }}>
                      <span style={{ color: '#fe8c45', fontFamily: 'monospace', fontWeight: 800, fontSize: 18, marginRight: 8 }}>{s.betValue}</span>
                      <span style={{ color: 'rgba(255,255,255,0.7)' }}>{LABEL[s.betType] ?? s.betType}{['JODI', 'HALF_SANGAM', 'FULL_SANGAM'].includes(s.betType) ? '' : ` · ${s.session === 'CLOSE' ? 'Close' : 'Open'}`}</span>
                    </p>
                    <p style={{ margin: '3px 0 0', color: 'rgba(255,255,255,0.4)', fontSize: 12 }}>
                      {s.market?.name} · {inr(s.amount)} · {new Date(s.placedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })}
                      {s.customerName ? ` · ${s.customerName}` : ''}{s.customerPhone ? ` · ${s.customerPhone}` : ''}
                    </p>
                  </div>
                  <div style={{ minWidth: 120, color: w ? '#22c55e' : l ? '#ef4444' : 'rgba(255,255,255,0.55)', fontWeight: 600, fontSize: 13 }}>
                    {w ? `WON ${inr(s.wonAmount)}` : l ? 'LOST' : `Waiting · win ${inr(s.potentialWin)}`}
                    {w && (s.prizePaidAt
                      ? <div style={{ color: 'rgba(255,255,255,0.45)', fontSize: 11, fontWeight: 400 }}>✓ Paid {new Date(s.prizePaidAt).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' })}</div>
                      : <div><button onClick={() => markPaid(s.id)} disabled={payingId === s.id} style={{ ...actionBtn, marginTop: 6, height: 26, fontSize: 11, color: '#ffcb52', borderColor: 'rgba(255,203,82,0.4)', background: 'rgba(255,203,82,0.08)' }}>{payingId === s.id ? '...' : 'Mark prize paid'}</button></div>)}
                  </div>
                  {path && <ShareActions url={`${origin()}${path}`} path={path} phone={s.customerPhone}
                    message={orderMessage(s.market?.name ?? '', [s], `${origin()}${path}`)} />}
                </div>
              );
            })}
          </div>
        )}
        {totalPages > 1 && (
          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 12, marginTop: 16 }}>
            <button disabled={page <= 1} onClick={() => changeView({ page: page - 1 })} style={{ ...S.btnGhost, padding: '5px 12px', fontSize: 12, opacity: page <= 1 ? 0.4 : 1 }}>← Prev</button>
            <span style={{ color: 'rgba(255,255,255,0.5)', fontSize: 13 }}>Page {page} of {totalPages}</span>
            <button disabled={page >= totalPages} onClick={() => changeView({ page: page + 1 })} style={{ ...S.btnGhost, padding: '5px 12px', fontSize: 12, opacity: page >= totalPages ? 0.4 : 1 }}>Next →</button>
          </div>
        )}
      </div>
    </>
  );
}
