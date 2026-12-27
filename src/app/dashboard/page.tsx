'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Ticket, Dices, RotateCcw, Trophy, Wallet, TrendingUp, Star, Copy } from 'lucide-react';
import Header from '@/components/layout/Header';
import { authFetch, getCachedUser, fetchCurrentUser, getToken } from '@/lib/auth-client';
import { toast } from 'sonner';

type Tab = 'overview' | 'tickets' | 'matka' | 'results' | 'winners';

function DashPagination({ page, setPage, total, pageSize=30 }: { page:number, setPage:(p:number)=>void, total:number, pageSize?:number }) {
  const totalPages = Math.ceil(total / pageSize);
  if (totalPages <= 1) return null;
  const pages = Array.from({length: Math.min(totalPages, 7)}, (_, i) => {
    if (totalPages <= 7) return i + 1;
    if (page <= 4) return i + 1;
    if (page >= totalPages - 3) return totalPages - 6 + i;
    return page - 3 + i;
  });
  return (
    <div style={{display:'flex',gap:6,padding:'12px 14px',borderTop:'1px solid var(--Border)',alignItems:'center',flexWrap:'wrap'}}>
      <span style={{fontSize:12,color:'var(--Secondary)',marginRight:4}}>
        {((page-1)*pageSize)+1}–{Math.min(page*pageSize,total)} of {total}
      </span>
      {page > 1 && <button onClick={()=>setPage(page-1)} style={{padding:'4px 10px',borderRadius:7,border:'1px solid var(--Border)',background:'var(--Bg-3)',color:'var(--Secondary)',fontSize:12,cursor:'pointer'}}>‹</button>}
      {pages.map(p=>(
        <button key={p} onClick={()=>setPage(p)} style={{padding:'4px 10px',borderRadius:7,border:'none',fontSize:13,fontWeight:700,cursor:'pointer',minWidth:32,
          background:p===page?'linear-gradient(270deg,#fe8c45,#ca2826)':'var(--Bg-3)',
          color:p===page?'#fff':'var(--Secondary)'}}>
          {p}
        </button>
      ))}
      {page < totalPages && <button onClick={()=>setPage(page+1)} style={{padding:'4px 10px',borderRadius:7,border:'1px solid var(--Border)',background:'var(--Bg-3)',color:'var(--Secondary)',fontSize:12,cursor:'pointer'}}>›</button>}
    </div>
  );
}

export default function DashboardPage() {
  const router = useRouter();
  const [tab,          setTab]          = useState<Tab>('overview');
  const [user,         setUser]         = useState<any>(null);
  const [wallet,       setWallet]       = useState<any>(null);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [lotteryBets,  setLotteryBets]  = useState<any[]>([]);
  const [matkaBets,    setMatkaBets]    = useState<any[]>([]);
  const [wins,         setWins]         = useState<any[]>([]);
  const [lotteryWinners, setLotteryWinners] = useState<any[]>([]);
  const [winnersLoading, setWinnersLoading] = useState(false);
  const [lotteryPage,  setLotteryPage]  = useState(1);
  const [matkaPage,    setMatkaPage]    = useState(1);
  const [winsPage,     setWinsPage]     = useState(1);
  const [loading,      setLoading]      = useState(true);

  useEffect(() => {
    if (!getToken()) { router.push('/'); return; }
    const u = getCachedUser();
    if (u) setUser(u);
    fetchCurrentUser().then(u => { if (u) setUser(u); });
    loadAll();
    fetch('/api/cron/lottery-autodraw', { cache:'no-store' }).catch(()=>{});
  }, []);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [walletRes, ticketsRes, resultsRes] = await Promise.all([
        authFetch('/api/user/wallet').then(r => r.json()).catch(() => ({})),
        authFetch('/api/lottery/my-tickets').then(r => r.json()).catch(() => ({ bets: [] })),
        authFetch('/api/user/results').then(r => r.json()).catch(() => ({ matkaBets: [], lotteryBets: [], transactions: [] })),
      ]);
      if (walletRes.wallet)        setWallet(walletRes.wallet);
      if (walletRes.transactions)  setTransactions(walletRes.transactions);
      if (ticketsRes.bets)         setLotteryBets(ticketsRes.bets);
      if (resultsRes.matkaBets)    setMatkaBets(resultsRes.matkaBets);
      if (resultsRes.transactions) setWins(resultsRes.transactions);
    } catch(e) { console.error(e); }
    setLoading(false);
  };

  const totalWon      = wins.reduce((s, t) => s + (t.coins ?? 0), 0);
  const activeTickets = lotteryBets.filter(b => b.series?.status === 'OPEN').length;
  const wonTickets    = lotteryBets.filter(b => b.ticket?.isWinner).length;

  const statusColor = (s: string) => ({
    ACTIVE:'#ffcb52', WON:'#2ECC71', LOST:'#ef4444', REFUNDED:'#3498DB',
    OPEN:'#2ECC71', CLOSED:'#ef4444', DRAWN:'#9B59B6',
  }[s] ?? 'var(--Secondary)');

  const card: React.CSSProperties = {
    background:'var(--Bg-2)', borderRadius:16, border:'1px solid var(--Border)', overflow:'hidden'
  };

  if (loading) return (
    <>
      <Header />
      <div style={{ paddingTop:160, textAlign:'center', color:'var(--Secondary)' }}>
        <div style={{ width:48, height:48, border:'3px solid rgba(254,140,69,0.2)', borderTop:'3px solid #fe8c45', borderRadius:'50%', animation:'spin 0.8s linear infinite', margin:'0 auto 16px' }}/>
        <p>Loading your dashboard...</p>
        <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
      </div>
    </>
  );

  return (
    <>
      <Header />
      <div style={{ paddingTop:100, minHeight:'100vh' }}>
        <div className="tf-container" style={{ paddingTop:28, paddingBottom:60 }}>

          {/* Header row */}
          <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', flexWrap:'wrap', gap:14, marginBottom:24 }}>
            <div>
              <h1 style={{ fontWeight:900, fontSize:28, marginBottom:4 }}>My Dashboard</h1>
              <p style={{ color:'var(--Secondary)', fontSize:14 }}>Welcome back, {user?.name ?? 'Player'}</p>
            </div>
            <Link href="/dashboard/wallet" className="tf-btn" style={{ height:44, fontSize:14, padding:'0 24px', display:'flex', alignItems:'center', gap:8, background:'linear-gradient(270deg,#2ECC71,#16a34a)' }}>
              <Wallet size={16}/> �� Add Coins / Recharge
            </Link>
          </div>

          {/* Stats */}
          <div style={{ display:'grid', gridTemplateColumns:'repeat(2,1fr)', gap:12, marginBottom:20 }}>
            {[
              { label:'Wallet Balance', value:`${(wallet?.balance ?? 0).toLocaleString()} Coins`, Icon:Wallet, color:'#ffcb52' },
              { label:'Active Tickets', value:activeTickets, Icon:Ticket, color:'#3498DB' },
              { label:'Total Won', value:`${totalWon.toLocaleString()} Coins`, Icon:Trophy, color:'#2ECC71' },
              { label:'Matka Bets', value:matkaBets.length, Icon:Dices, color:'#9B59B6' },
            ].map(s => (
              <div key={s.label} style={{ ...card, padding:'18px 20px' }}>
                <div style={{ width:38, height:38, borderRadius:10, background:`${s.color}18`, border:`1px solid ${s.color}40`, display:'flex', alignItems:'center', justifyContent:'center', marginBottom:12 }}>
                  <s.Icon size={18} color={s.color}/>
                </div>
                <div style={{ fontWeight:900, fontSize:20, color:s.color, marginBottom:2 }}>{s.value}</div>
                <div style={{ fontSize:11, color:'var(--Secondary)', textTransform:'uppercase', fontWeight:700 }}>{s.label}</div>
              </div>
            ))}
          </div>

          {/* Referral */}
          {user?.referralCode && (
            <div style={{ background:'var(--Bg-2)', border:'1px solid rgba(255,203,82,0.3)', borderRadius:16, padding:'18px 22px', marginBottom:20, display:'flex', alignItems:'center', justifyContent:'space-between', flexWrap:'wrap', gap:14 }}>
              <div>
                <p style={{fontWeight:900,fontSize:15,color:'#ffcb52',marginBottom:4}}>🎁 Your Referral Code — Earn 20 coins per invite</p>
                <p style={{fontSize:12,color:'var(--Secondary)'}}>Share with friends. They get +10 coins on signup, you get +20 coins.</p>
              </div>
              <div style={{display:'flex',alignItems:'center',gap:10}}>
                <div style={{background:'var(--Bg-3)',border:'1px solid rgba(255,203,82,0.4)',borderRadius:10,padding:'10px 18px',fontFamily:'monospace',fontWeight:900,fontSize:18,color:'#ffcb52',letterSpacing:2}}>
                  {user.referralCode.slice(0,10).toUpperCase()}
                </div>
                <button onClick={()=>{ navigator.clipboard.writeText(user.referralCode.slice(0,10).toUpperCase()).then(()=>toast.success('Copied!')).catch(()=>{}); }} style={{height:44,padding:'0 18px',borderRadius:10,border:'none',background:'linear-gradient(270deg,#fe8c45,#ca2826)',color:'#fff',fontWeight:800,fontSize:14,cursor:'pointer',display:'flex',alignItems:'center',gap:6}}>
                  <Copy size={14}/> Copy
                </button>
              </div>
            </div>
          )}

          {/* Tabs */}
          <div className='dash-tabs' style={{ background:'var(--Bg-2)', borderRadius:14, padding:4, marginBottom:20, border:'1px solid var(--Border)' }}>
            {([
              ['overview','Overview',TrendingUp],
              ['tickets','My Lottery Tickets',Ticket],
              ['matka','My Matka Bets',Dices],
              ['results','Win History',Trophy],
              ['winners','🏆 Winners',Star],
            ] as const).map(([k,l,Icon]) => (
              <button key={k} onClick={()=>setTab(k as Tab)} style={{ display:'flex', alignItems:'center', gap:6, flex:1, padding:'10px 0', borderRadius:11, border:'none', cursor:'pointer', fontWeight:700, fontSize:13, justifyContent:'center', background:tab===k?'linear-gradient(270deg,#fe8c45,#ca2826)':'transparent', color:tab===k?'#fff':'var(--Secondary)' }}>
                <Icon size={14}/> {l}
              </button>
            ))}
          </div>

          {/* OVERVIEW */}
          {tab==='overview' && (
            <div className='two-col' style={{ gap:16 }}>
              <div style={card}>
                <div style={{ padding:'14px 18px', borderBottom:'1px solid var(--Border)', background:'rgba(0,0,0,0.15)' }}>
                  <h4 style={{ fontWeight:700, fontSize:15 }}>Recent Transactions</h4>
                </div>
                {transactions.length === 0 ? (
                  <div style={{ padding:'40px', textAlign:'center', color:'var(--Secondary)', fontSize:13 }}>No transactions yet</div>
                ) : transactions.slice(0,3).map((t,i) => (
                  <div key={i} style={{ padding:'12px 18px', borderBottom:'1px solid rgba(255,255,255,0.03)', display:'flex', justifyContent:'space-between', alignItems:'center' }}>
                    <div>
                      <p style={{ fontWeight:600, fontSize:13 }}>{t.type.replace(/_/g,' ')}</p>
                      <p style={{ fontSize:11, color:'var(--Secondary)' }}>{new Date(t.createdAt).toLocaleDateString('en-IN',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}</p>
                    </div>
                    <span style={{ fontWeight:700, fontSize:14, color:['WIN_CREDIT','DEPOSIT','BONUS','COMMISSION'].includes(t.type)?'#2ECC71':'#ef4444' }}>
                      {['WIN_CREDIT','DEPOSIT','BONUS','COMMISSION'].includes(t.type)?'+':'-'}{(t.coins||t.amount||0).toLocaleString()}
                    </span>
                  </div>
                ))}
                <div style={{ padding:'12px 18px' }}>
                  <Link href="/dashboard/wallet" style={{ fontSize:13, color:'var(--Main-color)', fontWeight:600 }}>View all transactions →</Link>
                </div>
              </div>
              <div style={{ display:'flex', flexDirection:'column', gap:12 }}>
                {[
                  { href:'/games/lottery', Icon:Ticket,    label:'Buy Lottery Tickets', sub:'Search & pick your lucky numbers', color:'#3498DB' },
                  { href:'/games/matka',   Icon:Dices,     label:'Play Money Bank',      sub:"Place bets on today's markets",    color:'#9B59B6' },
                  ...(user?.role === 'RETAILER' ? [{ href:'/retailer', Icon:Ticket, label:'Retailer Portal', sub:'Buy tickets for customers · View commissions', color:'#8b5cf6' }] : []),
                  { href:'/dashboard/wallet', Icon:Wallet, label:'Add Coins',            sub:'Deposit via UPI — instant credit', color:'#ffcb52' },
                ].map(item => (
                  <Link key={item.href} href={item.href} style={{ ...card, padding:'16px 20px', display:'flex', alignItems:'center', gap:14, textDecoration:'none' }}>
                    <div style={{ width:42, height:42, borderRadius:12, background:`${item.color}18`, border:`1px solid ${item.color}40`, display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
                      <item.Icon size={20} color={item.color}/>
                    </div>
                    <div>
                      <p style={{ fontWeight:700, fontSize:14, marginBottom:2, color:'var(--White)' }}>{item.label}</p>
                      <p style={{ fontSize:12, color:'var(--Secondary)' }}>{item.sub}</p>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {/* LOTTERY TICKETS */}
          {tab==='tickets' && (
            <div style={card}>
              <div style={{ padding:'14px 18px', borderBottom:'1px solid var(--Border)', background:'rgba(0,0,0,0.15)', display:'flex', justifyContent:'space-between', alignItems:'center' }}>
                <h4 style={{ fontWeight:700, fontSize:15 }}>My Lottery Tickets ({lotteryBets.length})</h4>
                <Link href="/games/lottery" className="tf-btn" style={{ height:36, fontSize:12, padding:'0 16px' }}>Buy More</Link>
              </div>
              {lotteryBets.length === 0 ? (
                <div style={{ padding:'60px', textAlign:'center', color:'var(--Secondary)' }}>
                  <Ticket size={48} style={{ marginBottom:16, opacity:0.3 }}/>
                  <p style={{ marginBottom:16 }}>No tickets purchased yet</p>
                  <Link href="/games/lottery" className="tf-btn" style={{ height:44, fontSize:14, padding:'0 28px' }}>Buy Tickets</Link>
                </div>
              ) : (
                <>
                  <div style={{ padding:'10px 12px', display:'flex', flexDirection:'column', gap:8 }}>
                    {lotteryBets.slice((lotteryPage-1)*30, lotteryPage*30).map((b:any,i:number) => {
                      const isWon  = b.status==='WON';
                      const isLost = b.status==='LOST';
                      const wonAmt = b.wonAmount || b.winAmount || 0;
                      const dateStr = b.placedAt||b.createdAt ? new Date(b.placedAt||b.createdAt).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'}) : '—';
                      const statusBg = isWon?'rgba(46,204,113,0.12)':isLost?'rgba(239,68,68,0.08)':'rgba(255,203,82,0.1)';
                      const statusBorder = isWon?'rgba(46,204,113,0.3)':isLost?'rgba(239,68,68,0.25)':'rgba(255,203,82,0.3)';
                      return (
                        <div key={i} style={{ background:statusBg, border:`1px solid ${statusBorder}`, borderRadius:12, padding:'12px 14px' }}>
                          <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:6 }}>
                            <div>
                              <span style={{ fontFamily:'monospace', fontWeight:900, fontSize:18, color:'#ffcb52', letterSpacing:2 }}>{b.ticket?.ticketCode ?? '—'}</span>
                              <span style={{ marginLeft:10, fontSize:12, color:'var(--Secondary)' }}>{b.series?.name ?? ''}</span>
                            </div>
                            <span style={{ padding:'3px 10px', borderRadius:999, fontSize:11, fontWeight:700, background:isWon?'rgba(46,204,113,0.2)':isLost?'rgba(239,68,68,0.15)':'rgba(255,203,82,0.2)', color:statusColor(b.status) }}>
                              {isWon?'🏆 Won':isLost?'✕ Lost':'⏳ Active'}
                            </span>
                          </div>
                          <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', flexWrap:'wrap', gap:6 }}>
                            <div style={{ display:'flex', gap:14, alignItems:'center', flexWrap:'wrap' }}>
                              <span style={{ fontSize:12 }}>Paid: <strong>₹{b.amountPaid}</strong></span>
                              {isWon && wonAmt > 0 && <span style={{ fontSize:12, color:'#2ECC71', fontWeight:700 }}>+₹{wonAmt.toLocaleString()} Won!</span>}
                              {/* Retailer attribution */}
                              {b.retailer && (
                                <span style={{ fontSize:11, background:'rgba(99,102,241,0.15)', color:'#a78bfa', padding:'2px 8px', borderRadius:999, border:'1px solid rgba(99,102,241,0.3)' }}>
                                  🏪 via {b.retailer.name} ({b.retailer.code})
                                </span>
                              )}
                            </div>
                            <div style={{ display:'flex', gap:10, alignItems:'center' }}>
                              {b.series?.status === 'DRAWN' && !isWon && !isLost && <span style={{ fontSize:11, color:'#f59e0b' }}>⏳ Result pending</span>}
                              <span style={{ fontSize:11, color:'var(--Secondary)' }}>{dateStr}</span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <DashPagination page={lotteryPage} setPage={setLotteryPage} total={lotteryBets.length}/>
                </>
              )}
            </div>
          )}

          {/* MATKA BETS */}
          {tab==='matka' && (
            <div style={card}>
              <div style={{ padding:'14px 18px', borderBottom:'1px solid var(--Border)', background:'rgba(0,0,0,0.15)', display:'flex', justifyContent:'space-between', alignItems:'center' }}>
                <h4 style={{ fontWeight:700, fontSize:15 }}>My Matka Bets ({matkaBets.length})</h4>
                <Link href="/games/matka" className="tf-btn" style={{ height:36, fontSize:12, padding:'0 16px' }}>Place Bet</Link>
              </div>
              {matkaBets.length > 0 && <p style={{fontSize:12,color:'var(--Secondary)',padding:'8px 14px',borderBottom:'1px solid var(--Border)'}}>{matkaBets.filter((b:any)=>b.status==='ACTIVE').length} active · {matkaBets.filter((b:any)=>b.status==='WON').length} won · {matkaBets.filter((b:any)=>b.status==='LOST').length} lost</p>}
              {matkaBets.length === 0 ? (
                <div style={{ padding:'60px', textAlign:'center', color:'var(--Secondary)' }}>
                  <Dices size={48} style={{ marginBottom:16, opacity:0.3 }}/>
                  <p style={{ marginBottom:16 }}>No matka bets placed yet</p>
                  <Link href="/games/matka" className="tf-btn" style={{ height:44, fontSize:14, padding:'0 28px' }}>Play Matka</Link>
                </div>
              ) : (
                <>
                  <table style={{ width:'100%', borderCollapse:'collapse' }}>
                    <thead><tr style={{ background:'rgba(0,0,0,0.2)' }}>
                      {['Market','Bet Type','Number','Session','Amount','Win Amount','Status','Date'].map(h=>(
                        <th key={h} style={{ padding:'10px 14px', textAlign:'left', fontSize:11, fontWeight:700, color:'var(--Secondary)', textTransform:'uppercase' }}>{h}</th>
                      ))}
                    </tr></thead>
                    <tbody>
                      {matkaBets.slice((matkaPage-1)*30, matkaPage*30).map((b:any,i:number) => (
                        <tr key={i} style={{ borderBottom:'1px solid rgba(255,255,255,0.03)' }}>
                          <td style={{ padding:'12px 14px', fontWeight:600, fontSize:13 }}>{b.market?.name ?? '—'}</td>
                          <td style={{ padding:'12px 14px', fontSize:12, color:'var(--Secondary)' }}>{b.betType}</td>
                          <td style={{ padding:'12px 14px', fontFamily:'monospace', fontWeight:700, fontSize:15, color:'#ffcb52' }}>{b.betValue}</td>
                          <td style={{ padding:'12px 14px', fontSize:12 }}>
                            <span style={{ padding:'1px 8px', borderRadius:999, fontSize:10, fontWeight:700, background:b.session==='OPEN'?'rgba(46,204,113,0.15)':'rgba(52,152,219,0.15)', color:b.session==='OPEN'?'#2ECC71':'#3498DB' }}>{b.session}</span>
                          </td>
                          <td style={{ padding:'12px 14px', fontWeight:700 }}>₹{b.amount}</td>
                          <td style={{ padding:'12px 14px', fontWeight:700, color:'#2ECC71' }}>
                            {(b.wonAmount||b.winAmount||0)>0 ? <strong style={{color:'#2ECC71'}}>+₹{(b.wonAmount||b.winAmount).toLocaleString()}</strong> : <span style={{color:'var(--Secondary)'}}>—</span>}
                          </td>
                          <td style={{ padding:'12px 14px' }}>
                            <span style={{ padding:'2px 10px', borderRadius:999, fontSize:10, fontWeight:700, background: b.status==='WON'?'rgba(46,204,113,0.15)':b.status==='LOST'?'rgba(239,68,68,0.1)':'rgba(255,203,82,0.15)', color: statusColor(b.status) }}>
                              {b.status==='WON'?'🏆 WON':b.status==='LOST'?'❌ LOST':b.status==='ACTIVE'?'⏳ Active':b.status}
                            </span>
                          </td>
                          <td style={{ padding:'12px 14px', fontSize:11, color:'var(--Secondary)' }}>
                            {b.placedAt ? new Date(b.placedAt).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'}) : b.createdAt ? new Date(b.createdAt).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'}) : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <DashPagination page={matkaPage} setPage={setMatkaPage} total={matkaBets.length}/>
                </>
              )}
            </div>
          )}

          {/* WIN HISTORY */}
          {tab==='results' && (
            <div>
              <div style={{ display:'grid', gridTemplateColumns:'repeat(3,1fr)', gap:14, marginBottom:20 }}>
                {[
                  { label:'Total Winnings', value:`₹${totalWon.toLocaleString()} Coins`, color:'#2ECC71' },
                  { label:'Lottery Wins',   value:wonTickets + ' tickets',               color:'#ffcb52' },
                  { label:'Matka Wins',     value:matkaBets.filter((b:any)=>b.status==='WON').length + ' bets won', color:'#9B59B6' },
                ].map(s=>(
                  <div key={s.label} style={{ ...card, padding:'20px 22px', textAlign:'center' }}>
                    <div style={{ fontWeight:900, fontSize:28, color:s.color, marginBottom:4 }}>{s.value}</div>
                    <div style={{ fontSize:12, color:'var(--Secondary)', textTransform:'uppercase', fontWeight:700 }}>{s.label}</div>
                  </div>
                ))}
              </div>
              <div style={card}>
                <div style={{ padding:'14px 18px', borderBottom:'1px solid var(--Border)', background:'rgba(0,0,0,0.15)' }}>
                  <h4 style={{ fontWeight:700, fontSize:15 }}>Win Credits</h4>
                </div>
                {wins.length === 0 ? (
                  <div style={{ padding:'60px', textAlign:'center', color:'var(--Secondary)' }}>
                    <Trophy size={48} style={{ marginBottom:16, opacity:0.3 }}/>
                    <p>No winnings yet — keep playing!</p>
                  </div>
                ) : (
                  <>
                    {wins.slice((winsPage-1)*30, winsPage*30).map((t:any,i:number)=>(
                      <div key={i} style={{ padding:'14px 18px', borderBottom:'1px solid rgba(255,255,255,0.03)', display:'flex', justifyContent:'space-between', alignItems:'center' }}>
                        <div style={{ display:'flex', alignItems:'center', gap:12 }}>
                          <div style={{ width:36, height:36, borderRadius:10, background:'rgba(46,204,113,0.12)', display:'flex', alignItems:'center', justifyContent:'center' }}>
                            <Trophy size={18} color="#2ECC71"/>
                          </div>
                          <div>
                            <p style={{ fontWeight:700, fontSize:14 }}>Win Credit</p>
                            <p style={{ fontSize:11, color:'var(--Secondary)' }}>{new Date(t.createdAt).toLocaleString('en-IN',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})}</p>
                          </div>
                        </div>
                        <span style={{ fontWeight:900, fontSize:20, color:'#2ECC71' }}>+{(t.coins||0).toLocaleString()} Coins</span>
                      </div>
                    ))}
                    <DashPagination page={winsPage} setPage={setWinsPage} total={wins.length}/>
                  </>
                )}
              </div>
            </div>
          )}

          {/* WINNERS */}
          {tab==='winners' && (
            <div>
              <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:20,flexWrap:'wrap',gap:12}}>
                <div>
                  <h3 style={{fontWeight:900,fontSize:22}}>🏆 Lottery Winners</h3>
                  <p style={{color:'var(--Secondary)',fontSize:13,marginTop:4}}>See who won each lottery draw</p>
                </div>
                <button onClick={()=>{ setWinnersLoading(true); fetch('/api/lottery/winners').then(r=>r.json()).then(d=>{ if(d.series) setLotteryWinners(d.series); }).finally(()=>setWinnersLoading(false)); }} disabled={winnersLoading} style={{padding:'8px 18px',borderRadius:999,border:'1px solid var(--Border)',background:'var(--Bg-2)',color:'var(--Secondary)',fontSize:13,cursor:'pointer',fontWeight:600}}>
                  {winnersLoading?'Loading...':'↻ Load Winners'}
                </button>
              </div>
              {lotteryWinners.length===0 ? (
                <div style={{background:'var(--Bg-2)',borderRadius:16,border:'1px solid var(--Border)',padding:40,textAlign:'center',color:'var(--Secondary)'}}>
                  <div style={{fontSize:48,marginBottom:12}}>🎟️</div>
                  <p style={{fontSize:15,marginBottom:8,fontWeight:700}}>Click "Load Winners" to see results</p>
                  <p style={{fontSize:12}}>All drawn lotteries with 1st, 2nd and 3rd prize winners</p>
                </div>
              ) : lotteryWinners.map((s:any) => (
                <div key={s.id} style={{background:'var(--Bg-2)',borderRadius:16,border:'1px solid var(--Border)',overflow:'hidden',marginBottom:16}}>
                  <div style={{padding:'16px 20px',borderBottom:'1px solid var(--Border)',background:'rgba(0,0,0,0.08)',display:'flex',justifyContent:'space-between',alignItems:'center',flexWrap:'wrap',gap:10}}>
                    <div>
                      <h4 style={{fontWeight:900,fontSize:17}}>{s.name}</h4>
                      <p style={{fontSize:12,color:'var(--Secondary)',marginTop:3}}>{s.prefix}0001 – {s.prefix}{String(s.endNumber??9999).padStart(4,'0')} · Drawn: {s.drawnAt?new Date(s.drawnAt).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'}):'—'}</p>
                    </div>
                    <p style={{fontWeight:900,color:'#ffcb52',fontSize:15}}>₹{s.prizePool?.toLocaleString()}</p>
                  </div>
                  <div style={{padding:'16px 20px'}}>
                    {s.winners&&s.winners.length>0 ? (
                      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(200px,1fr))',gap:12}}>
                        {s.winners.map((w:any,i:number)=>(
                          <div key={i} style={{padding:'16px 18px',borderRadius:14,background:i===0?'rgba(255,203,82,0.08)':i===1?'rgba(52,152,219,0.08)':'rgba(155,89,182,0.08)',border:`2px solid ${i===0?'rgba(255,203,82,0.3)':i===1?'rgba(52,152,219,0.3)':'rgba(155,89,182,0.3)'}`}}>
                            <p style={{fontSize:10,fontWeight:700,color:i===0?'#ffcb52':i===1?'#3498DB':'#9B59B6',textTransform:'uppercase',marginBottom:8,letterSpacing:1}}>{w.tier} Prize</p>
                            <p style={{fontFamily:'monospace',fontWeight:900,fontSize:24,color:'#ffcb52',marginBottom:6}}>{w.ticket}</p>
                            <p style={{fontWeight:900,color:'#2ECC71',fontSize:20}}>₹{w.prize?.toLocaleString()}</p>
                            {w.isCurrentUser && <p style={{fontSize:12,color:'#2ECC71',fontWeight:700,marginTop:4}}>🎉 Your ticket!</p>}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p style={{color:'var(--Secondary)',fontSize:13}}>No winner data for this draw</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

        </div>
      </div>

      <footer id="footer">
        <div className="footer-bottom" style={{ paddingTop:24, paddingBottom:24 }}>
          <div className="tf-container">
            <div className="wrapper">
              <div className="center"><ul style={{ display:'flex', gap:24 }}>
                <li><Link href="/">Home</Link></li>
                <li><Link href="/games/lottery">Lottery</Link></li>
                <li><Link href="/games/matka">Matka</Link></li>
                <li><Link href="/dashboard/wallet">Wallet</Link></li>
              </ul></div>
              <div className="right"><span>© 2025 Supreme Gaming Engine</span></div>
            </div>
          </div>
        </div>
      </footer>
    </>
  );
}