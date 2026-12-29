'use client';

import Link from 'next/link';

export interface MatkaOrder {
  market: { name: string; openTime: string; closeTime: string; openDatetime?: string | null; closeDatetime?: string | null };
  result: { openPatti: string | null; openAnk: number | null; closePatti: string | null; closeAnk: number | null; jodi: string | null } | null;
  customerName: string | null;
  placedAt: string;
  retailer: { name: string; code: string; phone: string | null } | null;
  bets: { betType: string; betValue: string; session: string; amount: number; potentialWin: number; status: string; wonAmount: number; prizePaidAt: string | null }[];
}

const LABEL: Record<string, string> = {
  SINGLE_ANK: 'Single Ank', JODI: 'Jodi', SINGLE_PATTI: 'Single Patti', DOUBLE_PATTI: 'Double Patti',
  TRIPLE_PATTI: 'Triple Patti', HALF_SANGAM: 'Half Sangam', FULL_SANGAM: 'Full Sangam',
};
const inr = (n: number) => `₹${(n ?? 0).toLocaleString('en-IN')}`;
const fmtDate = (d?: string | null) => d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : '—';
const fmtTime = (d?: string | null, fallback?: string) => d ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' }) : (fallback ?? '—');

const bgStyle: React.CSSProperties = { minHeight: '100vh', background: 'linear-gradient(135deg, #0a0a0f 0%, #120d1a 50%, #0a0a0f 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px 16px', fontFamily: "'Segoe UI', system-ui, sans-serif" };
const cardStyle: React.CSSProperties = { background: 'linear-gradient(135deg, rgba(155,89,182,0.10), rgba(202,40,38,0.06))', border: '1px solid rgba(155,89,182,0.3)', borderRadius: 24, overflow: 'hidden' };

export default function MoneyBankOrder({ order }: { order: MatkaOrder }) {
  const { market, result, bets, retailer, customerName, placedAt } = order;
  const many = bets.length > 1;
  const winners = bets.filter(b => b.status === 'WON');
  const pending = bets.filter(b => b.status === 'ACTIVE');
  const totalWon = winners.reduce((s, b) => s + b.wonAmount, 0);
  const unpaid = winners.filter(b => !b.prizePaidAt);
  const unpaidAmount = unpaid.reduce((s, b) => s + b.wonAmount, 0);
  const totalStake = bets.reduce((s, b) => s + b.amount, 0);
  const totalPotential = bets.reduce((s, b) => s + b.potentialWin, 0);

  let bg = 'rgba(255,203,82,0.12)', color = '#ffcb52', title = '⏳ Result Pending', sub = `Open ${fmtTime(market.openDatetime, market.openTime)} · Close ${fmtTime(market.closeDatetime, market.closeTime)}`;
  if (winners.length > 0) {
    bg = 'rgba(34,197,94,0.12)'; color = '#22c55e';
    title = `🏆 ${winners.length} winning bet${winners.length > 1 ? 's' : ''}!`;
    sub = `You won ${inr(totalWon)}${pending.length ? ` · ${pending.length} still waiting for result` : ''}`;
  } else if (pending.length === 0) {
    bg = 'rgba(239,68,68,0.10)'; color = '#ef4444'; title = '✕ No win this time'; sub = 'Better luck next time!';
  }

  return (
    <div style={bgStyle}>
      <div style={{ width: '100%', maxWidth: 480 }}>
        <div style={{ textAlign: 'center', marginBottom: 24 }}>
          <Link href="/" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, textDecoration: 'none', marginBottom: 18 }}>
            <span style={{ fontSize: 24 }}>🎰</span>
            <span style={{ color: '#fe8c45', fontWeight: 900, fontSize: 20, letterSpacing: 1 }}>KismatHub</span>
          </Link>
          <h1 style={{ color: '#fff', fontWeight: 900, fontSize: 25, margin: 0 }}>{many ? `Your ${bets.length} Money Bank Bets` : 'Your Money Bank Bet'}</h1>
          <p style={{ color: 'rgba(255,255,255,0.5)', fontSize: 14, margin: '6px 0 0' }}>{market.name}</p>
        </div>

        <div style={cardStyle}>
          {/* Result strip */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', textAlign: 'center', borderBottom: '1px dashed rgba(155,89,182,0.3)', background: 'rgba(0,0,0,0.2)' }}>
            {[
              { k: 'Open', v: result?.openPatti ? `${result.openPatti}-${result.openAnk}` : '—' },
              { k: 'Jodi', v: result?.jodi ?? '—' },
              { k: 'Close', v: result?.closePatti ? `${result.closePatti}-${result.closeAnk}` : '—' },
            ].map(x => (
              <div key={x.k} style={{ padding: '14px 6px' }}>
                <p style={{ color: 'rgba(255,255,255,0.4)', fontSize: 11, letterSpacing: 1.5, textTransform: 'uppercase', margin: '0 0 4px' }}>{x.k}</p>
                <p style={{ color: x.v === '—' ? 'rgba(255,255,255,0.3)' : '#ffcb52', fontWeight: 900, fontSize: 19, fontFamily: 'monospace', margin: 0 }}>{x.v}</p>
              </div>
            ))}
          </div>

          <div style={{ padding: '18px 22px', background: bg, textAlign: 'center', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
            <p style={{ color, fontWeight: 800, fontSize: 18, margin: '0 0 4px' }}>{title}</p>
            <p style={{ color, opacity: 0.85, fontSize: 13, margin: 0 }}>{sub}</p>
          </div>

          {winners.length > 0 && retailer && (
            <div style={{ padding: '14px 22px', background: unpaid.length === 0 ? 'rgba(34,197,94,0.06)' : 'rgba(255,203,82,0.08)', borderBottom: '1px solid rgba(255,255,255,0.05)', textAlign: 'center' }}>
              {unpaid.length === 0 ? (
                <p style={{ color: '#22c55e', fontSize: 13, margin: 0, fontWeight: 600 }}>✓ Winnings handed over by {retailer.name} on {fmtDate(winners[winners.length - 1].prizePaidAt)}</p>
              ) : (
                <>
                  <p style={{ color: '#ffcb52', fontSize: 14, margin: '0 0 4px', fontWeight: 700 }}>How to collect your winnings</p>
                  <p style={{ color: 'rgba(255,255,255,0.7)', fontSize: 13, margin: 0 }}>
                    Show this page to <strong style={{ color: '#fff' }}>{retailer.name}</strong> ({retailer.code}) to collect {inr(unpaidAmount)}.
                    {retailer.phone && <> Call: <a href={`tel:${retailer.phone}`} style={{ color: '#fe8c45' }}>{retailer.phone}</a></>}
                  </p>
                </>
              )}
            </div>
          )}

          {/* Bets */}
          <div style={{ padding: '16px 18px 4px' }}>
            {bets.map((b, i) => {
              const w = b.status === 'WON', l = b.status === 'LOST';
              return (
                <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '10px 12px', marginBottom: 8, borderRadius: 12,
                  background: w ? 'rgba(34,197,94,0.12)' : 'rgba(0,0,0,0.25)', border: `1px solid ${w ? 'rgba(34,197,94,0.45)' : 'rgba(255,255,255,0.07)'}` }}>
                  <div style={{ minWidth: 0 }}>
                    <p style={{ margin: 0, color: w ? '#22c55e' : l ? 'rgba(255,255,255,0.45)' : '#fe8c45', fontWeight: 900, fontSize: 20, fontFamily: 'monospace', letterSpacing: 1.5 }}>{b.betValue}</p>
                    <p style={{ margin: '2px 0 0', color: 'rgba(255,255,255,0.5)', fontSize: 12 }}>
                      {LABEL[b.betType] ?? b.betType}{['JODI', 'FULL_SANGAM', 'HALF_SANGAM'].includes(b.betType) ? '' : ` · ${b.session === 'CLOSE' ? 'Close' : 'Open'}`} · {inr(b.amount)}
                    </p>
                  </div>
                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <p style={{ margin: 0, fontSize: 13, fontWeight: 700, color: w ? '#22c55e' : l ? 'rgba(255,255,255,0.35)' : '#ffcb52' }}>
                      {w ? `Won ${inr(b.wonAmount)}` : l ? 'Not a winner' : 'Waiting'}
                    </p>
                    {!w && !l && <p style={{ margin: '2px 0 0', fontSize: 11, color: 'rgba(255,255,255,0.4)' }}>Win {inr(b.potentialWin)}</p>}
                  </div>
                </div>
              );
            })}
          </div>

          <div style={{ padding: '8px 22px 20px' }}>
            {[
              { label: 'Market', value: market.name },
              { label: 'Total played', value: `${bets.length} bet${many ? 's' : ''} · ${inr(totalStake)}` },
              ...(pending.length ? [{ label: 'Max possible win', value: inr(totalPotential) }] : []),
              { label: 'Placed', value: fmtDate(placedAt) },
              ...(customerName ? [{ label: 'Customer', value: customerName }] : []),
              ...(retailer ? [{ label: 'Sold by', value: `${retailer.name} (${retailer.code})` }] : []),
            ].map(({ label, value }) => (
              <div key={label} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '9px 0', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                <span style={{ color: 'rgba(255,255,255,0.4)', fontSize: 13 }}>{label}</span>
                <span style={{ color: '#fff', fontWeight: 600, fontSize: 13, textAlign: 'right' }}>{value}</span>
              </div>
            ))}
          </div>
        </div>

        <div style={{ textAlign: 'center', marginTop: 22 }}>
          <Link href="/games/matka" style={{ display: 'inline-block', background: 'linear-gradient(135deg,#9B59B6,#6C3483)', color: '#fff', padding: '12px 30px', borderRadius: 999, fontWeight: 700, fontSize: 14, textDecoration: 'none' }}>🎰 Play Money Bank</Link>
        </div>
      </div>
    </div>
  );
}
