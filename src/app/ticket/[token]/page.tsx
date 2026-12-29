'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import MoneyBankOrder, { type MatkaOrder } from './MoneyBankOrder';

interface Ticket {
  ticketCode: string; status: string; wonAmount: number; amountPaid: number; placedAt: string;
  prizePaidAt: string | null; customerName: string | null; isWinner: boolean; prizeRank: number | null;
  series: { name?: string; drawAt?: string; status?: string; prizePool?: number; firstPrize?: number; secondPrize?: number; thirdPrize?: number };
  retailer: { name: string; code: string; phone: string | null } | null;
}

const inr = (n: number) => `₹${(n ?? 0).toLocaleString('en-IN')}`;
const fmtDateTime = (d?: string) => d ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' }) + ' IST' : '—';
const fmtDate = (d?: string | null) => d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : '—';
const won = (t: Ticket) => t.status === 'WON' || (t.isWinner && t.wonAmount > 0);
const rankLabel = (r: number | null) => r === 1 ? '🏆 1st Prize' : r === 2 ? '🥈 2nd Prize' : r === 3 ? '🥉 3rd Prize' : '🏆 Winner';

const bgStyle: React.CSSProperties = { minHeight: '100vh', background: 'linear-gradient(135deg, #0a0a0f 0%, #0d0d1a 50%, #0a0f0a 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px 16px', fontFamily: "'Segoe UI', system-ui, sans-serif" };
const cardStyle: React.CSSProperties = { background: 'linear-gradient(135deg, rgba(254,140,69,0.08), rgba(202,40,38,0.06))', border: '1px solid rgba(254,140,69,0.25)', borderRadius: 24, overflow: 'hidden' };

export default function PublicTicketPage({ params }: { params: { token: string } }) {
  const [tickets, setTickets] = useState<Ticket[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState('');
  const [matka, setMatka]     = useState<MatkaOrder | null>(null);

  useEffect(() => {
    fetch(`/api/ticket/${params.token}`)
      .then(r => r.json())
      .then(d => { if (d.ok && d.kind === 'matka') setMatka(d.matka); else if (d.ok) setTickets(d.tickets ?? (d.ticket ? [d.ticket] : [])); else setError(d.error ?? 'Ticket not found'); })
      .catch(() => setError('Failed to load ticket'))
      .finally(() => setLoading(false));
  }, [params.token]);

  if (loading) return <div style={bgStyle}><div style={{ textAlign: 'center', color: '#fff' }}><div style={{ width: 48, height: 48, border: '4px solid rgba(255,255,255,0.1)', borderTopColor: '#fe8c45', borderRadius: '50%', animation: 'spin 1s linear infinite', margin: '0 auto 16px' }} /><p style={{ color: 'rgba(255,255,255,0.5)' }}>Loading your ticket...</p><style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style></div></div>;
  if (matka) return <MoneyBankOrder order={matka} />;
  if (error || !tickets?.length) return <div style={bgStyle}><div style={{ textAlign: 'center', color: '#fff', maxWidth: 380 }}><p style={{ fontSize: 56, marginBottom: 16 }}>🎟️</p><h2 style={{ fontWeight: 800, marginBottom: 12 }}>Ticket Not Found</h2><p style={{ color: 'rgba(255,255,255,0.5)', marginBottom: 24 }}>{error || 'Ticket not found'}</p><Link href="/" style={{ display: 'inline-block', background: 'linear-gradient(135deg,#fe8c45,#ca2826)', color: '#fff', padding: '12px 28px', borderRadius: 999, fontWeight: 700, textDecoration: 'none' }}>Go to Homepage</Link></div></div>;

  const first = tickets[0];
  const { series, retailer, customerName, placedAt } = first;
  const many = tickets.length > 1;
  const drawn = series?.status === 'DRAWN';
  const winners = tickets.filter(won);
  const totalWon = winners.reduce((s, t) => s + t.wonAmount, 0);
  const unpaid = winners.filter(t => !t.prizePaidAt);
  const unpaidAmount = unpaid.reduce((s, t) => s + t.wonAmount, 0);
  const totalPaid = tickets.reduce((s, t) => s + t.amountPaid, 0);

  // ── Overall status banner ──
  let statusBg = 'rgba(255,203,82,0.12)', statusColor = '#ffcb52', statusText = '⏳ Draw Pending';
  let statusSubtext = `Draw: ${fmtDateTime(series?.drawAt)}`;
  if (drawn && winners.length > 0) {
    statusBg = 'rgba(34,197,94,0.12)'; statusColor = '#22c55e';
    statusText = many ? `🏆 ${winners.length} winning ticket${winners.length > 1 ? 's' : ''}!` : `${rankLabel(first.prizeRank)} Winner!`;
    statusSubtext = `You won ${inr(totalWon)}`;
  } else if (drawn) {
    statusBg = 'rgba(239,68,68,0.10)'; statusColor = '#ef4444';
    statusText = many ? '✕ No winning tickets this time' : '✕ Not a Winner This Time'; statusSubtext = 'Better luck next draw!';
  }

  const prizeRows = [{ rank: '🥇 1st Prize', amount: series?.firstPrize }, { rank: '🥈 2nd Prize', amount: series?.secondPrize }, { rank: '🥉 3rd Prize', amount: series?.thirdPrize }].filter(r => (r.amount ?? 0) > 0);

  return (
    <div style={bgStyle}>
      <div style={{ width: '100%', maxWidth: 460 }}>
        <div style={{ textAlign: 'center', marginBottom: 28 }}>
          <Link href="/" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, textDecoration: 'none', marginBottom: 20 }}>
            <span style={{ fontSize: 24 }}>🎰</span>
            <span style={{ color: '#fe8c45', fontWeight: 900, fontSize: 20, letterSpacing: 1 }}>KismatHub</span>
          </Link>
          <h1 style={{ color: '#fff', fontWeight: 900, fontSize: 26, margin: 0 }}>{many ? `Your ${tickets.length} Lottery Tickets` : 'Your Lottery Ticket'}</h1>
        </div>

        <div style={cardStyle}>
          {/* Ticket number(s) */}
          <div style={{ background: 'linear-gradient(135deg, rgba(254,140,69,0.2), rgba(202,40,38,0.15))', padding: many ? '22px 20px' : '28px 24px', textAlign: 'center', borderBottom: '1px dashed rgba(254,140,69,0.2)' }}>
            <p style={{ color: 'rgba(255,255,255,0.5)', fontSize: 12, letterSpacing: 2, textTransform: 'uppercase', margin: '0 0 10px' }}>{many ? 'Ticket Numbers' : 'Ticket Number'}</p>
            {many ? (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: 8, textAlign: 'left' }}>
                {tickets.map(t => {
                  const w = drawn && won(t);
                  const lost = drawn && !w;
                  return (
                    <div key={t.ticketCode} style={{ padding: '10px 12px', borderRadius: 12, background: w ? 'rgba(34,197,94,0.15)' : 'rgba(0,0,0,0.25)', border: `1px solid ${w ? 'rgba(34,197,94,0.5)' : 'rgba(255,255,255,0.08)'}` }}>
                      <p style={{ color: w ? '#22c55e' : lost ? 'rgba(255,255,255,0.45)' : '#fe8c45', fontWeight: 800, fontSize: 17, fontFamily: 'monospace', letterSpacing: 1.5, margin: 0 }}>{t.ticketCode}</p>
                      <p style={{ margin: '3px 0 0', fontSize: 11, fontWeight: 600, color: w ? '#22c55e' : lost ? 'rgba(255,255,255,0.35)' : '#ffcb52' }}>
                        {w ? `${rankLabel(t.prizeRank)} · ${inr(t.wonAmount)}` : lost ? 'Not a winner' : 'Draw pending'}
                      </p>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p style={{ color: '#fe8c45', fontWeight: 900, fontSize: 42, fontFamily: 'monospace', letterSpacing: 4, margin: 0 }}>{first.ticketCode}</p>
            )}
            <p style={{ color: 'rgba(255,255,255,0.4)', fontSize: 13, margin: '10px 0 0' }}>{series?.name}</p>
          </div>

          {/* Overall status */}
          <div style={{ padding: '20px 24px', background: statusBg, borderBottom: '1px solid rgba(255,255,255,0.05)', textAlign: 'center' }}>
            <p style={{ color: statusColor, fontWeight: 800, fontSize: 18, margin: '0 0 4px' }}>{statusText}</p>
            {statusSubtext && <p style={{ color: statusColor, opacity: 0.8, fontSize: 14, margin: 0 }}>{statusSubtext}</p>}
          </div>

          {/* Prize claim */}
          {drawn && winners.length > 0 && retailer && (
            <div style={{ padding: '16px 24px', background: unpaid.length === 0 ? 'rgba(34,197,94,0.06)' : 'rgba(255,203,82,0.08)', borderBottom: '1px solid rgba(255,255,255,0.05)', textAlign: 'center' }}>
              {unpaid.length === 0 ? (
                <p style={{ color: '#22c55e', fontSize: 13, margin: 0, fontWeight: 600 }}>
                  ✓ Prize{winners.length > 1 ? 's' : ''} handed over by {retailer.name} on {fmtDate(winners[winners.length - 1].prizePaidAt)}
                </p>
              ) : (
                <>
                  <p style={{ color: '#ffcb52', fontSize: 14, margin: '0 0 4px', fontWeight: 700 }}>How to claim your prize</p>
                  <p style={{ color: 'rgba(255,255,255,0.7)', fontSize: 13, margin: 0 }}>
                    Show this page to <strong style={{ color: '#fff' }}>{retailer.name}</strong> ({retailer.code}) to collect {inr(unpaidAmount)}.
                    {retailer.phone && <> Call: <a href={`tel:${retailer.phone}`} style={{ color: '#fe8c45' }}>{retailer.phone}</a></>}
                  </p>
                  {unpaid.length < winners.length && <p style={{ color: '#22c55e', fontSize: 12, margin: '6px 0 0' }}>{winners.length - unpaid.length} prize(s) already handed over.</p>}
                </>
              )}
            </div>
          )}

          {/* Details */}
          <div style={{ padding: '20px 24px' }}>
            {[
              { label: 'Series', value: series?.name },
              { label: 'Draw Date', value: fmtDateTime(series?.drawAt) },
              { label: 'Prize Pool', value: inr(series?.prizePool ?? 0) },
              many
                ? { label: 'Tickets', value: `${tickets.length} × ${inr(first.amountPaid)} = ${inr(totalPaid)}` }
                : { label: 'Ticket Price', value: inr(first.amountPaid) },
              { label: 'Purchased', value: fmtDate(placedAt) },
              ...(customerName ? [{ label: 'Customer', value: customerName }] : []),
              ...(retailer ? [{ label: 'Sold by', value: `${retailer.name} (${retailer.code})` }] : []),
            ].map(({ label, value }) => (
              <div key={label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '10px 0', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                <span style={{ color: 'rgba(255,255,255,0.4)', fontSize: 13 }}>{label}</span>
                <span style={{ color: '#fff', fontWeight: 600, fontSize: 13, textAlign: 'right', maxWidth: '60%' }}>{value}</span>
              </div>
            ))}
          </div>

          {prizeRows.length > 0 && (
            <div style={{ padding: '0 24px 24px' }}>
              <p style={{ color: 'rgba(255,255,255,0.3)', fontSize: 11, letterSpacing: 1, textTransform: 'uppercase', margin: '0 0 12px' }}>Prize Structure</p>
              {prizeRows.map(({ rank, amount }) => (
                <div key={rank} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0' }}>
                  <span style={{ color: 'rgba(255,255,255,0.5)', fontSize: 13 }}>{rank}</span>
                  <span style={{ color: '#ffcb52', fontWeight: 700, fontSize: 13 }}>{inr(amount ?? 0)}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div style={{ textAlign: 'center', marginTop: 24 }}>
          <p style={{ color: 'rgba(255,255,255,0.3)', fontSize: 12, marginBottom: 12 }}>Want to buy your own tickets?</p>
          <Link href="/games/lottery" style={{ display: 'inline-block', background: 'linear-gradient(135deg,#fe8c45,#ca2826)', color: '#fff', padding: '12px 32px', borderRadius: 999, fontWeight: 700, fontSize: 14, textDecoration: 'none' }}>🎟️ Buy Lottery Tickets</Link>
        </div>
      </div>
    </div>
  );
}
