'use client';
import React from 'react';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import Header from '@/components/layout/Header';
import Loader from '@/components/Loader';
import { authFetch, getToken } from '@/lib/auth-client';
import {
  LayoutDashboard, Ticket, Dices, RotateCcw, Wallet, Users, CreditCard,
  RefreshCw, Plus, Trash2, CheckCircle, XCircle, ChevronRight, AlertTriangle,
  TrendingUp, Activity, Settings, Eye, Bell, Calendar, Star, Gift, Send, Pin, Trophy, ArrowDownUp
} from 'lucide-react';

type Tab = 'overview'|'lottery'|'matka'|'upi'|'users'|'payments'|'notifications'|'results'|'transactions'|'festivals'|'withdrawals'|'retailers';

const TABS: { key: Tab; icon: string; label: string }[] = [
  { key: 'overview', icon: '', label: 'Overview'   },
  { key: 'lottery',  icon: '', label: 'Lucky Winner'    },
  { key: 'matka',    icon: '', label: 'Money Bank' },
  { key: 'upi',      icon: '', label: 'UPI Pool'   },
  { key: 'users',    icon: '', label: 'Users'      },
  { key: 'withdrawals',    icon: '', label: '💸 Withdrawals' },
  { key: 'payments',      icon: '', label: 'Payments'      },
  { key: 'notifications', icon: '', label: 'Notifications' },
  { key: 'results',      icon: '', label: 'Results'      },
  { key: 'transactions', icon: '', label: 'Transactions' },
  { key: 'festivals',    icon: '', label: 'Festivals'    },
  { key: 'retailers',   icon: '', label: '🏪 Retailers'  },
];

// ─── Styles ──────────────────────────────────────────────────────────────────
const card  = { background:'var(--Bg-2)', borderRadius:16, border:'1px solid var(--Border)', overflow:'hidden' as const };
const inp   = { width:'100%', padding:'11px 14px', borderRadius:10, background:'var(--Bg-3)', border:'1px solid var(--Border-2)', color:'var(--White)', fontSize:14, outline:'none' };
const label = { fontSize:12, fontWeight:700, color:'var(--Secondary)', display:'block', marginBottom:6, textTransform:'uppercase' as const, letterSpacing:0.5 };

export default function AdminPage() {
  const [tab,         setTab]         = useState<Tab>('overview');
  const [status,      setStatus]      = useState<'loading'|'denied'|'setup'|'ok'>('loading');
  const [setupLoading,setSetupLoading]= useState(false);
  const [data,        setData]        = useState<any>({ upis:[], markets:[], series:[], users:[], spinConfig:null });

  // ── Lottery form ────────────────────────────────────────────────────────────
  const [lForm, setLForm] = useState({ name:'', prefix:'', ticketPrice:'25', firstPrize:'100000', secondPrize:'50000', thirdPrize:'25000', totalTickets:'100', profitPct:'30', saleStartAt:'', drawAt:'' });
  const [lLoading,   setLLoading]   = useState(false);
  const [drawSeries, setDrawSeries] = useState<any>(null);  // series being drawn
  const [drawInfo,   setDrawInfo]   = useState<any>(null);  // eligibility info from API
  const [profitEdit, setProfitEdit] = useState('');          // editable required-profit % in draw panel
  const [drawLoading,setDrawLoading]= useState(false);
  const [drawResult, setDrawResult] = useState<any>(null);  // result after draw
  const [manualTicket,setManualTicket]=useState('');
  const [manualTicket2,setManualTicket2]=useState('');
  const [manualTicket3,setManualTicket3]=useState('');
  const [declareStage,setDeclareStage]=useState<'OPEN'|'CLOSE'>('OPEN');

  // ── Matka form ──────────────────────────────────────────────────────────────
  const [mResult,  setMResult]  = useState({ marketId:'', openPatti:'', closePatti:'' });
  const [settlementResult, setSettlementResult] = useState<any>(null); // after declare_close
  const todayDate = new Date(Date.now() + 5.5*60*60*1000).toISOString().slice(0, 10); // IST "YYYY-MM-DD" // "YYYY-MM-DD"
  const [mForm,    setMForm]    = useState({ name:'', saleTime:`${todayDate}T09:00`, openTime:`${todayDate}T13:00`, closeTime:`${todayDate}T18:45`, profitPct:'30' });
  const [mCreate,  setMCreate]  = useState(false); // show create form
  const [mLoading, setMLoading] = useState(false);

  // ── Spin form ───────────────────────────────────────────────────────────────
  const [sForm,    setSForm]    = useState({ costPerSpin:'10', freeSpinInterval:'6' });
  const [sLoading, setSLoading] = useState(false);
  const [segments, setSegments] = useState<any[]>([]);
  const [segTotal, setSegTotal] = useState(0);
  const [newSeg,   setNewSeg]   = useState({ label:'', coins:'100', probability:'5', color:'#3498DB' });
  const [editSeg,  setEditSeg]  = useState<any>(null); // segment being inline-edited
  const [pendingTxns, setPendingTxns] = useState<any[]>([]);

  // ── UPI form ────────────────────────────────────────────────────────────────
  const [uForm, setUForm] = useState({ upiId:'', label:'', limit:'100', priority:'0' });
  const [uLoading, setULoading] = useState(false);
  const [editUpi,  setEditUpi]  = useState<any>(null);
  const [editRates, setEditRates] = useState<any>(null);  // market being rate-edited
  const [liveCheck, setLiveCheck] = useState<any>(null);
  const [suggest, setSuggest]     = useState<any>(null);
  const [suggestLoading, setSuggestLoading] = useState(false);
  const [payoutPreview, setPayoutPreview] = useState<any>(null);

  // Auto-switch declare stage based on market's current result
  const [checkLoading, setCheckLoading] = useState(false);

  useEffect(() => {
    if (!mResult.marketId) return;
    const mkt = data.markets.find((m:any) => m.id === mResult.marketId);
    const result = mkt?.results?.[0];
    if (result?.openPatti && !result?.closePatti) {
      setDeclareStage('CLOSE');
    } else if (!result?.openPatti) {
      setDeclareStage('OPEN');
    }
  }, [mResult.marketId, data.markets]);

  // Auto-check payout whenever pattis change
  useEffect(() => {
    if (mResult.openPatti?.length===3 && mResult.marketId) {
      const cp = mResult.closePatti?.length===3 ? mResult.closePatti : '000';
      const full = mResult.closePatti?.length===3;
      // Fetch both: payout check + market all-time summary
      Promise.all([
        authFetch(`/api/admin/markets?check=1&marketId=${mResult.marketId}&openPatti=${mResult.openPatti}&closePatti=${cp}`).then(r=>r.json()).catch(()=>null),
        authFetch(`/api/admin/markets?summary=1&marketId=${mResult.marketId}`).then(r=>r.json()).catch(()=>null),
      ]).then(([checkData, summaryData]) => {
        if (checkData && !checkData.error) {
          const payout = checkData.totalPayout ?? 0;
          const todayCollected = checkData.totalBets ?? 0;
          const profit = todayCollected - payout;
          setPayoutPreview({
            payout,
            collected: todayCollected,
            profit,
            winners: checkData.winnerCount ?? 0,
            safe: profit >= 0,
            full,
            winnersList: checkData.winners ?? [],
            // All-time stats from summary
            allTimeCollected: summaryData?.totalCollected ?? 0,
            allTimePaid: summaryData?.totalPaid ?? 0,
            allTimeProfit: summaryData?.allTimeProfit ?? 0,
          });
        }
      }).catch(()=>{});
    } else {
      setPayoutPreview(null);
    }
  }, [mResult.openPatti, mResult.closePatti, mResult.marketId]);
  // Notifications state
  const [notifs,       setNotifs]       = useState<any[]>([]);
  const [festivals,    setFestivals]    = useState<any[]>([]);
  const [nForm,        setNForm]        = useState({ title:'', message:'', type:'GENERAL', icon:'🔔', color:'#fe8c45', isPinned:false, expiresAt:'' });
  const [fForm,        setFForm]        = useState({ name:'', emoji:'🎉', date:'', gameType:'ALL', description:'', bonusMultiplier:'1.0' });
  const [flForm,       setFlForm]       = useState({ name:'', prefix:'', ticketPrice:'10', prizePool:'100000', totalTickets:'1000', drawAt:'' });
  const [showFLottery, setShowFLottery] = useState<string|null>(null); // festivalId for lottery creation
  const [nLoading,     setNLoading]     = useState(false);
  const [festLoading,  setFestLoading]  = useState(false);
  const [wdSettings,   setWdSettings]   = useState({ minWithdraw:'500', maxWithdraw:'50000', withdrawPerDay:'1' });
  const [wdSaving,     setWdSaving]     = useState(false);
  const [dailyStats,   setDailyStats]   = useState<any>(null);
  const [historyStats, setHistoryStats] = useState<any[]>([]);
  const [statsPeriod,  setStatsPeriod]  = useState<'daily'|'weekly'|'monthly'>('daily');
  const [msgTo,        setMsgTo]        = useState('');
  const [msgTitle,     setMsgTitle]     = useState('');
  const [msgBody,      setMsgBody]      = useState('');
  const [msgSending,   setMsgSending]   = useState(false);
  const [editingNotif, setEditingNotif] = useState<any|null>(null);
  const [results,        setResults]        = useState<any>({ lottery:[], matka:[], spin:[], spinStats:{} });
  const [resultsTab,     setResultsTab]     = useState<'lottery'|'matka'>('lottery');
  const [resultsLoading, setResultsLoading] = useState(false);
  const [allTxns,        setAllTxns]        = useState<any[]>([]);
  const [txnTotal,       setTxnTotal]       = useState(0);
  const [txnType,        setTxnType]        = useState('ALL');
  const [upiStats,       setUpiStats]       = useState<any[]>([]);
  const [txnLoading,     setTxnLoading]     = useState(false);
  // Withdrawals tab state
  const [withdrawals,    setWithdrawals]    = useState<any[]>([]);
  const [wdLoaded,       setWdLoaded]       = useState(false);
  const [wdStats,        setWdStats]        = useState<any[]>([]);
  const [adminAuthForm,  setAdminAuthForm]  = useState({ currentPassword:'', newEmail:'41vd786456369@gmail.com', newPassword:'' });
  const [adminAuthLoading, setAdminAuthLoading] = useState(false);
  const [wdPage,         setWdPage]         = useState(1);
  const WD_PAGE_SIZE = 20;
  const [wdTotal,        setWdTotal]        = useState(0);
  const [wdFilter,       setWdFilter]       = useState<'ALL'|'PENDING'|'SUCCESS'>('PENDING');
  const [wdLoading,      setWdLoading]      = useState(false);
  const [wdMarkingId,    setWdMarkingId]    = useState<string|null>(null);
  const [allUsers,       setAllUsers]       = useState<any[]>([]);
  const [userTotal,      setUserTotal]      = useState(0);
  const [userSearch,     setUserSearch]     = useState('');
  const [userLoading,    setUserLoading]    = useState(false);
  const [selectedUser,   setSelectedUser]   = useState<any>(null);
  const [userActivity,   setUserActivity]   = useState<any>(null);
  const [adjustAmt,      setAdjustAmt]      = useState('');
  const [isMobile,       setIsMobile]       = useState(false);
  // ── Retailers state ─────────────────────────────────────────────────────────
  const [retailers,      setRetailers]      = useState<any[]>([]);
  const [retailersLoaded,setRetailersLoaded]= useState(false);
  const [rForm,          setRForm]          = useState({ name:'', phone:'', commissionPct:'10' });
  const [rLoading,       setRLoading]       = useState(false);
  const [rCreated,       setRCreated]       = useState<string | null>(null);
  useEffect(() => {
    const c = () => setIsMobile(window.innerWidth < 768);
    c();
    window.addEventListener('resize', c);
    return () => window.removeEventListener('resize', c);
  }, []);

  // ── Load ────────────────────────────────────────────────────────────────────
  useEffect(() => { load(); }, []);

  async function load() {
    setStatus('loading');
    if (!getToken()) { setStatus('denied'); return; }

    try {
      const r = await authFetch('/api/admin/upi');

      if (r.status === 401) { setStatus('denied'); return; }

      // 403 = logged in but not admin — check if zero admins exist (first-time setup)
      if (r.status === 403) {
        const setupCheck = await authFetch('/api/admin/setup', { method: 'POST' }).catch(() => null);
        // If setup endpoint says "no admins exist" we allow self-setup
        if (setupCheck?.status === 401) {
          // User is logged in but server returned 401 on setup — means there ARE admins, just not this user
          setStatus('denied');
        } else {
          // Offer first-time setup
          setStatus('setup');
        }
        return;
      }

      const [upiD, mkD, lD, sD] = await Promise.all([
        r.json(),
        authFetch('/api/admin/markets').then(x => x.json()).catch(() => ({})),
        authFetch('/api/admin/lottery').then(x => x.json()).catch(() => ({})),
        authFetch('/api/admin/spin-config').then(x => x.json()).catch(() => ({})),
      ]);

      setData({ upis: upiD.upis ?? [], markets: mkD.markets ?? [], series: lD.series ?? [], spinConfig: sD.config, users: [] });
      // Trigger auto-draw check on admin load
      fetch('/api/cron/lottery-autodraw', { cache:'no-store' }).catch(()=>{});
      // Load daily stats
      authFetch('/api/admin/daily-stats').then(r=>r.json()).then(d=>{ if(!d.error) setDailyStats(d); }).catch(()=>{});
      // Load withdrawal settings
      Promise.all([
        authFetch('/api/admin/settings?key=minWithdraw').then(r=>r.json()),
        authFetch('/api/admin/settings?key=maxWithdraw').then(r=>r.json()),
        authFetch('/api/admin/settings?key=withdrawPerDay').then(r=>r.json()),
      ]).then(([min,max,perDay])=>{
        setWdSettings({
          minWithdraw: min.value??'500',
          maxWithdraw: max.value??'50000',
          withdrawPerDay: perDay.value??'1',
        });
      }).catch(()=>{});
      authFetch('/api/admin/history-stats').then(r=>r.json()).then(d=>{ if(d.days) setHistoryStats(d.days); }).catch(()=>{});
      if (sD.config) setSForm({ costPerSpin: String(sD.config.costPerSpin ?? 10), freeSpinInterval: String(sD.config.freeSpinInterval ?? 6) });

      // Auto-seed markets if none exist
      try {
        if ((mkD?.markets ?? []).length === 0) {
          authFetch('/api/admin/seed-markets', { method:'POST' }).then(() => {
            authFetch('/api/admin/markets').then(r=>r.json()).then(d2=>{
              setData(s=>({...s, markets: d2.markets??[]}));
            }).catch(()=>{});
          }).catch(()=>{});
        }
      } catch(e) { console.warn('auto-seed failed:', e); }

      // Load notifications + festivals
      authFetch('/api/admin/notifications').then(r=>r.json()).then(d=>{
        if (d.notifications) setNotifs(d.notifications);
        if (d.festivals)     setFestivals(d.festivals);
      }).catch(()=>{});

      // Load spin segments
      authFetch('/api/admin/spin-segments').then(r=>r.json()).then(d=>{
        if(d.rewards){ setSegments(d.rewards); setSegTotal(d.totalProbability??0); }
      }).catch(()=>{});

      // Load pending payments
      authFetch('/api/payment/verify').then(r=>r.json()).then(d=>{
        if(d.pending) setPendingTxns(d.pending);
      }).catch(()=>{});

      setStatus('ok');
    } catch (e) {
      console.error(e);
      setStatus('denied');
    }
  }

  // First-time setup — promotes current logged-in user to ADMIN
  async function runSetup() {
    setSetupLoading(true);
    const r = await authFetch('/api/admin/setup', { method: 'POST' });
    const d = await r.json();
    if (r.ok) {
      toast.success(' You are now ADMIN! Logging out...');
      setTimeout(() => { localStorage.removeItem('sge_token'); localStorage.removeItem('sge_user'); window.location.href = '/'; }, 1500);
    } else {
      toast.error(d.error);
    }
    setSetupLoading(false);
  }

  // ── Lottery actions ──────────────────────────────────────────────────────────
  async function createSeries() {
    if (!lForm.name || !lForm.prefix || !lForm.drawAt) return toast.error('Fill all fields');
    setLLoading(true);
    const r = await authFetch('/api/admin/lottery', { method:'POST', body: JSON.stringify({ action:'create_series', ...lForm, prizePool: Number(lForm.firstPrize||0)+Number(lForm.secondPrize||0)+Number(lForm.thirdPrize||0), saleStartAt: lForm.saleStartAt||new Date().toISOString() }) });
    const d = await r.json();
    if (r.ok) { toast.success(`✓ ${d.series.name} created with ${d.ticketsGenerated} tickets!`); load(); setLForm({ name:'', prefix:'', ticketPrice:'25', firstPrize:'100000', secondPrize:'50000', thirdPrize:'25000', totalTickets:'9999', profitPct:'30', saleStartAt:'', drawAt:'' }); }
    else toast.error(d.error);
    setLLoading(false);
  }

  async function updateSeriesStatus(id: string, status: string) {
    await authFetch('/api/admin/lottery', { method:'POST', body: JSON.stringify({ action:'update_status', seriesId:id, status }) });
    toast.success('Series updated'); load();
  }

  async function deleteSeries(id: string, name: string) {
    if (!confirm(`Delete "${name}" and ALL its tickets? This cannot be undone.`)) return;
    const r = await authFetch('/api/admin/lottery', { method:'POST', body: JSON.stringify({ action:'delete_series', seriesId:id }) });
    if (r.ok) { toast.success('Series deleted'); load(); } else toast.error('Failed');
  }

  // ── Lottery Draw (Profit Guard) ──────────────────────────────────────────────

  async function openDrawPanel(series: any) {
    setDrawSeries(series);
    setDrawResult(null);
    setManualTicket('');
    setManualTicket2('');
    setManualTicket3('');
    setDrawLoading(true);
    try {
      const r = await authFetch(`/api/admin/lottery-draw?seriesId=${series.id}`);
      const d = await r.json();
      if (r.ok) { setDrawInfo(d); setProfitEdit(String(d.commissionPercent ?? 30)); }
      else toast.error(d.error);
    } catch { toast.error('Failed to load draw info'); }
    setDrawLoading(false);
  }

  async function saveProfitPct() {
    if (!drawSeries) return;
    const r = await authFetch('/api/admin/lottery', { method:'POST', body: JSON.stringify({ action:'set_profit_pct', seriesId: drawSeries.id, profitPct: profitEdit }) });
    const d = await r.json();
    if (!r.ok) return toast.error(d.error ?? 'Failed');
    toast.success(`Required profit set to ${d.profitPct}%`);
    openDrawPanel(drawSeries);
  }

  async function executeDraw(action: 'real_draw'|'force_dummy') {
    if (!drawSeries) return;
    setDrawLoading(true);
    try {
      const r = await authFetch('/api/admin/lottery-draw', {
        method: 'POST',
        body: JSON.stringify({ seriesId: drawSeries.id, action, forcedTickets: {
          ...(manualTicket  ? { first:  manualTicket  } : {}),
          ...(manualTicket2 ? { second: manualTicket2 } : {}),
          ...(manualTicket3 ? { third:  manualTicket3 } : {}),
        }}),
      });
      const d = await r.json();
      if (r.ok) {
        setDrawResult(d);
        if (d.type === 'REAL') {
          const ws = d.winners ?? [];
          toast.success(`🏆 Draw complete! Winners: ${ws.map((w:any)=>`${w.tier}: ${w.ticketCode} (${w.winnerName})`).join(' · ')}`);
        } else {
          toast.success(`🏠 Dummy draw complete! House wins all prizes.`);
        }
        load(); // refresh series list
      } else { toast.error(d.error); }
    } catch { toast.error('Draw failed'); }
    setDrawLoading(false);
  }

  // ── Matka actions ────────────────────────────────────────────────────────────
  async function declareResult() {
    if (!mResult.marketId || mResult.openPatti.length !== 3 || mResult.closePatti.length !== 3)
      return toast.error('Select market and enter 3-digit patties');
    setMLoading(true);
    const r = await authFetch('/api/admin/markets', { method:'POST', body: JSON.stringify({ action:'declare_result', ...mResult }) });
    const d = await r.json();
    if (r.ok) {
          toast.success(`✓ Result declared! Jodi:${d.jodi} · Paid:₹${d.totalPayout?.toLocaleString()} · ${d.settled} bets settled`);
          setSettlementResult(d);
          load(); setMResult({ marketId:'', openPatti:'', closePatti:'' });
        }
    else toast.error(d.error);
    setMLoading(false);
  }

  async function toggleMarket(id: string) {
    await authFetch('/api/admin/markets', { method:'POST', body: JSON.stringify({ action:'toggle_market', marketId:id }) });
    toast.success('Market updated'); load();
  }

  async function createMarket() {
    if (!mForm.name) return toast.error('Market name required');
    setMLoading(true);
    // Extract HH:MM from datetime-local "YYYY-MM-DDThh:mm"
    const toTime = (v: string) => v.includes('T') ? v.slice(11, 16) : v;
    // Convert datetime-local (browser local time = IST) to UTC ISO string
    // new Date("2026-09-15T23:30") parses as LOCAL time, .toISOString() converts to UTC
    const toUTC = (v: string) => v ? new Date(v).toISOString() : null;
    const r = await authFetch('/api/admin/markets', { method:'POST', body: JSON.stringify({
      action: 'create_market',
      name:          mForm.name,
      saleTime:      toTime(mForm.saleTime),
      openTime:      toTime(mForm.openTime),
      closeTime:     toTime(mForm.closeTime),
      // Pass as proper UTC ISO strings — browser converts local (IST) to UTC correctly
      saleDatetime:  toUTC(mForm.saleTime),
      openDatetime:  toUTC(mForm.openTime),
      closeDatetime: toUTC(mForm.closeTime),
      profitPct:     Number(mForm.profitPct || 0),
    }) });
    const d = await r.json();
    const td = new Date(Date.now() + 5.5*60*60*1000).toISOString().slice(0, 10); // IST date
    if (r.ok) { toast.success(`✓ Market "${mForm.name}" created! Will auto-open at ${toTime(mForm.saleTime)} and auto-declare at ${toTime(mForm.openTime)} / ${toTime(mForm.closeTime)}`); load(); setMForm({ name:'', saleTime:`${td}T09:00`, openTime:`${td}T13:00`, closeTime:`${td}T18:45`, profitPct:'30' }); setMCreate(false); }
    else toast.error(d.error ?? 'Failed');
    setMLoading(false);
  }

  async function deleteMarket(id: string, name: string) {
    if (!confirm(`Delete "${name}"? All its bets and results will also be deleted.`)) return;
    const r = await authFetch('/api/admin/markets', { method:'POST', body: JSON.stringify({ action:'delete_market', marketId:id }) });
    if (r.ok) { toast.success('Market deleted'); load(); } else toast.error('Failed');
  }

  // ── Seed default markets ─────────────────────────────────────────────────────
  async function seedMarkets() {
    try {
      const r = await authFetch('/api/admin/seed-markets', { method:'POST' });
      let d: any = {};
      try { d = await r.json(); } catch { toast.error('Seed failed: invalid server response'); return; }
      if (r.ok) {
        const created = (d.results ?? []).filter((x:any)=>x.status==='created').length;
        const errors  = (d.results ?? []).filter((x:any)=>x.status==='error');
        if (errors.length) toast.error(`Error: ${errors[0].error}`);
        else toast.success(created > 0 ? `✓ ${created} markets created!` : 'Markets already exist — refreshing...');
        load();
      } else {
        toast.error(d.error ?? `Server error ${r.status}`);
      }
    } catch (e: any) {
      toast.error(`Seed failed: ${e.message}`);
    }
  }

  // ── Spin segment CRUD ─────────────────────────────────────────────────────────
  async function addSegment() {
    if (!newSeg.label) return toast.error('Label required');
    const r = await authFetch('/api/admin/spin-segments', { method:'POST', body: JSON.stringify({ action:'add', ...newSeg }) });
    const d = await r.json();
    if (r.ok) {
      toast.success(`✓ "${newSeg.label}" added`);
      setNewSeg({ label:'', coins:'100', probability:'5', color:'#3498DB' });
      authFetch('/api/admin/spin-segments').then(r=>r.json()).then(d=>{ setSegments(d.rewards??[]); setSegTotal(d.totalProbability??0); });
    } else toast.error(d.error);
  }

  async function saveSegment() {
    if (!editSeg) return;
    const r = await authFetch('/api/admin/spin-segments', {
      method: 'POST',
      body: JSON.stringify({ action:'update', id:editSeg.id, label:editSeg.label, coins:editSeg.coins, probability:editSeg.probability, color:editSeg.color }),
    });
    const d = await r.json();
    if (r.ok) {
      toast.success('Segment updated');
      setEditSeg(null);
      authFetch('/api/admin/spin-segments').then(r=>r.json()).then(d=>{ setSegments(d.rewards??[]); setSegTotal(d.totalProbability??0); });
    } else toast.error(d.error ?? 'Failed');
  }

  async function deleteSegment(id:string, label:string) {
    if (!confirm(`Delete "${label}"?`)) return;
    const r = await authFetch('/api/admin/spin-segments', { method:'POST', body: JSON.stringify({ action:'delete', id }) });
    if (r.ok) {
      toast.success('Deleted'); setSegments(p=>p.filter(s=>s.id!==id));
      setSegTotal(p=>p - (segments.find(s=>s.id===id)?.probability??0));
    }
  }

  async function resetSegments() {
    if (!confirm('Reset to default 8 segments?')) return;
    const r = await authFetch('/api/admin/spin-segments', { method:'POST', body: JSON.stringify({ action:'reset_defaults' }) });
    if (r.ok) {
      toast.success('Reset to defaults');
      authFetch('/api/admin/spin-segments').then(r=>r.json()).then(d=>{ setSegments(d.rewards??[]); setSegTotal(d.totalProbability??0); });
    }
  }

  async function saveRates() {
    if (!editRates) return;
    setULoading(true);
    const r = await authFetch('/api/admin/markets', {
      method: 'POST',
      body: JSON.stringify({
        action: 'update_rates',
        marketId: editRates.id,
        payoutSingle:      Number(editRates.payoutSingle),
        payoutJodi:        Number(editRates.payoutJodi),
        payoutSP:          Number(editRates.payoutSP),
        payoutDP:          Number(editRates.payoutDP),
        payoutTP:          Number(editRates.payoutTP),
        payoutHalfSangam:  Number(editRates.payoutHalfSangam),
        payoutFullSangam:  Number(editRates.payoutFullSangam),
        profitPct:         Number(editRates.profitPct ?? 30),
      }),
    });
    const d = await r.json();
    if (r.ok) { toast.success('Game rates updated!'); setEditRates(null); load(); }
    else toast.error(d.error ?? 'Failed');
    setULoading(false);
  }

  async function checkLiveResult(marketId: string, openPatti: string, closePatti: string) {
    if (!openPatti || openPatti.length < 3 || !closePatti || closePatti.length < 3) {
      setLiveCheck(null); return;
    }
    setCheckLoading(true);
    try {
      const r = await authFetch(`/api/admin/markets?check=1&marketId=${marketId}&openPatti=${openPatti}&closePatti=${closePatti}`);
      const d = await r.json();
      setLiveCheck(d);
    } catch { setLiveCheck(null); }
    setCheckLoading(false);
  }

  async function saveEditUpi() {
    if (!editUpi) return;
    setULoading(true);
    const r = await authFetch('/api/admin/upi', {
      method: 'PUT',
      body: JSON.stringify({ id:editUpi.id, upiId:editUpi.upiId, label:editUpi.label, transactionLimit:Number(editUpi.transactionLimit), priority:Number(editUpi.priority) }),
    });
    const d = await r.json();
    if (r.ok) { toast.success('UPI updated'); setEditUpi(null); load(); }
    else toast.error(d.error ?? 'Failed');
    setULoading(false);
  }

  // ── Payment verification ───────────────────────────────────────────────────────
  async function verifyPayment(txnId:string, action:'approve'|'reject') {
    const r = await authFetch('/api/payment/verify', { method:'PATCH', body: JSON.stringify({ txnId, action }) });
    const d = await r.json();
    if (r.ok) {
      toast.success(d.message);
      setPendingTxns(p=>p.filter(t=>t.id!==txnId));
    } else toast.error(d.error);
  }

  // ── Spin actions ─────────────────────────────────────────────────────────────
  async function saveSpinConfig() {
    setSLoading(true);
    const r = await authFetch('/api/admin/spin-config', { method:'POST', body: JSON.stringify(sForm) });
    const d = await r.json();
    if (r.ok) toast.success('✓ Spin config saved!'); else toast.error(d.error);
    setSLoading(false);
  }

  // ── UPI actions ──────────────────────────────────────────────────────────────
  async function addUpi() {
    if (!uForm.upiId || !uForm.label) return toast.error('UPI ID and label required');
    setULoading(true);
    const r = await authFetch('/api/admin/upi', { method:'POST', body: JSON.stringify({ upiId:uForm.upiId, label:uForm.label, transactionLimit:Number(uForm.limit), priority:Number(uForm.priority) }) });
    const d = await r.json();
    if (r.ok) { toast.success('✓ UPI added'); load(); setUForm({ upiId:'', label:'', limit:'100', priority:'0' }); }
    else toast.error(d.error);
    setULoading(false);
  }

  async function toggleUpi(id: string, isActive: boolean) {
    await authFetch('/api/admin/upi', { method:'PATCH', body: JSON.stringify({ id, isActive: !isActive }) });
    toast.success(isActive ? 'UPI paused' : 'UPI activated'); load();
  }

  async function deleteUpi(id: string) {
    if (!confirm('Remove this UPI?')) return;
    await authFetch(`/api/admin/upi?id=${id}`, { method:'DELETE' });
    toast.success('UPI removed'); load();
  }

  // ── Patti Ank preview ────────────────────────────────────────────────────────
  const ank = (patti: string) => patti.length === 3 ? patti.split('').reduce((s,d) => s+parseInt(d), 0) % 10 : '?';

  // ── Render ───────────────────────────────────────────────────────────────────

  if (status === 'loading') return (
    <>
      <Header />
      <Loader text="Loading Admin Panel..." />
    </>
  );

  // First-time setup screen
  if (status === 'setup') return (
    <>
      <Header />
      <div style={{ paddingTop:120, display:'flex', alignItems:'center', justifyContent:'center', minHeight:'80vh' }}>
        <div style={{ ...card, maxWidth:480, width:'100%', padding:40, textAlign:'center' }}>
          <div style={{ fontSize:56, marginBottom:16 }}></div>
          <h2 style={{ fontWeight:900, fontSize:26, marginBottom:12 }}>First-Time Admin Setup</h2>
          <p style={{ color:'var(--Secondary)', fontSize:14, marginBottom:24, lineHeight:1.7 }}>
            No admin exists yet. Click below to make your current account the <strong style={{ color:'#ffcb52' }}>Super Admin</strong>. This button disappears forever once an admin exists.
          </p>
          <button onClick={runSetup} disabled={setupLoading} style={{
            width:'100%', height:52, borderRadius:14, border:'none', cursor:'pointer',
            background:'linear-gradient(270deg,#fe8c45,#ca2826)',
            color:'#fff', fontWeight:900, fontSize:17, opacity:setupLoading?0.6:1
          }}>
            {setupLoading ? 'Setting up...' : 'Make Me Admin'}
          </button>
          <p style={{ fontSize:12, color:'var(--Secondary)', marginTop:16 }}>
            You will be logged out automatically and redirected to login.
          </p>
        </div>
      </div>
    </>
  );

  // Access denied
  if (status === 'denied') return (
    <>
      <Header />
      <div style={{ paddingTop:120, display:'flex', alignItems:'center', justifyContent:'center', minHeight:'80vh' }}>
        <div style={{ ...card, maxWidth:440, width:'100%', padding:40, textAlign:'center' }}>
          <div style={{ fontSize:56, marginBottom:16 }}></div>
          <h2 style={{ fontWeight:900, fontSize:24, marginBottom:8, color:'#ef4444' }}>Access Denied</h2>
          <p style={{ color:'var(--Secondary)', fontSize:14, marginBottom:24 }}>
            {!getToken() ? 'You are not logged in.' : 'Your account does not have admin permissions.'}
          </p>
          {!getToken()
            ? <Link href="/" className="tf-btn" style={{ height:46, fontSize:14, padding:'0 32px' }}>Go to Login</Link>
            : <button onClick={load} style={{ padding:'12px 32px', borderRadius:999, border:'none', background:'linear-gradient(270deg,#fe8c45,#ca2826)', color:'#fff', fontWeight:700, fontSize:14, cursor:'pointer' }}>Retry</button>
          }
        </div>
      </div>
    </>
  );

  // ── Full Admin Panel ──────────────────────────────────────────────────────────
  // ── Notification helpers ──────────────────────────────────────────────────
  async function createNotification() {
    if (!nForm.title || !nForm.message) return toast.error('Title and message required');
    setNLoading(true);
    const r = await authFetch('/api/admin/notifications', { method:'POST', body: JSON.stringify({ action:'create', ...nForm }) });
    const d = await r.json();
    if (r.ok) { toast.success('Notification created'); setNForm({ title:'', message:'', type:'GENERAL', icon:'🔔', color:'#fe8c45', isPinned:false, expiresAt:'' }); load(); }
    else toast.error(d.error);
    setNLoading(false);
  }

  async function createFestival() {
    if (!fForm.name || !fForm.date) return toast.error('Name and date required');
    setNLoading(true);
    const r = await authFetch('/api/admin/notifications', { method:'POST', body: JSON.stringify({ action:'create_festival', ...fForm }) });
    const d = await r.json();
    if (r.ok) { toast.success(`Festival "${fForm.name}" created with notification!`); setFForm({ name:'', emoji:'🎉', date:'', gameType:'ALL', description:'', bonusMultiplier:'1.0' }); load(); }
    else toast.error(d.error);
    setNLoading(false);
  }

  async function createFestivalLottery(festivalId: string) {
    if (!flForm.name || !flForm.prefix || !flForm.drawAt) return toast.error('All fields required');
    setNLoading(true);
    const r = await authFetch('/api/admin/notifications', { method:'POST', body: JSON.stringify({ action:'create_festival_lottery', festivalId, ...flForm }) });
    const d = await r.json();
    if (r.ok) { toast.success(`Festival lottery created with ${d.ticketsGenerated} tickets!`); setShowFLottery(null); setFlForm({ name:'', prefix:'', ticketPrice:'10', prizePool:'100000', totalTickets:'1000', drawAt:'' }); load(); }
    else toast.error(d.error);
    setNLoading(false);
  }

  async function toggleNotif(id: string, action: string) {
    await authFetch('/api/admin/notifications', { method:'POST', body: JSON.stringify({ action, id }) });
    load();
  }

  // ── Upcoming Indian festivals (static calendar) ────────────────────────────
  // ── Upcoming Indian festivals (2026-2027 calendar) ───────────────────────
  const ALL_FESTIVALS = [
    { name:'Navratri',           emoji:'💃', date:'2026-10-02', gameType:'SPIN' },
    { name:'Dussehra',           emoji:'🏹', date:'2026-10-12', gameType:'ALL' },
    { name:'Karva Chauth',       emoji:'🌕', date:'2026-10-28', gameType:'LOTTERY' },
    { name:'Dhanteras',          emoji:'💰', date:'2026-11-07', gameType:'ALL' },
    { name:'Diwali',             emoji:'🪔', date:'2026-11-08', gameType:'ALL' },
    { name:'Bhai Dooj',          emoji:'🤝', date:'2026-11-10', gameType:'SPIN' },
    { name:'Guru Nanak Jayanti', emoji:'🙏', date:'2026-11-23', gameType:'LOTTERY' },
    { name:'Christmas',          emoji:'🎄', date:'2026-12-25', gameType:'ALL' },
    { name:'New Year',           emoji:'🎆', date:'2027-01-01', gameType:'ALL' },
    { name:'Makar Sankranti',    emoji:'🪁', date:'2027-01-14', gameType:'SPIN' },
    { name:'Republic Day',       emoji:'🇮🇳', date:'2027-01-26', gameType:'LOTTERY' },
    { name:'Maha Shivratri',     emoji:'🔱', date:'2027-02-17', gameType:'ALL' },
    { name:'Holi',               emoji:'🎨', date:'2027-03-09', gameType:'ALL' },
    { name:'Eid ul-Fitr',        emoji:'🌙', date:'2027-03-10', gameType:'ALL' },
    { name:'Ram Navami',         emoji:'🪷', date:'2027-03-27', gameType:'ALL' },
    { name:'Eid ul-Adha',        emoji:'🌙', date:'2027-05-27', gameType:'ALL' },
    { name:'Independence Day',   emoji:'🇮🇳', date:'2027-08-15', gameType:'LOTTERY' },
  ].map(f => ({
    ...f,
    daysLeft: Math.ceil((new Date(f.date).getTime() - Date.now()) / (1000 * 60 * 60 * 24)),
  })).filter(f => f.daysLeft >= -1) // include today + past 1 day
    .slice(0, 12);

  return (
    <>
      <Header />
      <div style={{ paddingTop:80, minHeight:'100vh' }}>
        <div className="tf-container" style={{ paddingTop:16, paddingBottom:60 }}>

          {/* Title */}
          <div style={{ marginBottom:24, display:'flex', justifyContent:'space-between', alignItems:'center', flexWrap:'wrap', gap:12 }}>
            <div>
              <h1 style={{ fontWeight:900, fontSize:30, marginBottom:2 }}>Admin Panel</h1>
              <p style={{ color:'var(--Secondary)', fontSize:13 }}>Supreme Gaming Engine </p>
            </div>
            <button onClick={load} style={{ padding:'8px 20px', borderRadius:999, border:'none', background:'linear-gradient(270deg,#fe8c45,#ca2826)', color:'#fff', fontWeight:700, fontSize:14, cursor:'pointer' }}>↻ Refresh</button>
          </div>

          {/* Tab Nav */}
          <div style={{ display:'flex', gap:5, background:'var(--Bg-2)', borderRadius:14, padding:4, marginBottom:24, flexWrap:'wrap', border:'1px solid var(--Border)' }}>
            {TABS.map(t => {
              const TAB_ICONS: Record<string,any> = {
                overview:LayoutDashboard, lottery:Ticket, matka:Dices,
                spin:RotateCcw, upi:Wallet, users:Users, payments:CreditCard, notifications:Bell
              };
              const TIcon = TAB_ICONS[t.key];
              return (
                <button key={t.key} onClick={() => setTab(t.key)} style={{
                  display:'flex', alignItems:'center', gap:6,
                  padding:'10px 18px', borderRadius:11, border:'none', cursor:'pointer', fontWeight:700, fontSize:13,
                  background: tab===t.key ? 'linear-gradient(270deg,#fe8c45,#ca2826)' : 'transparent',
                  color: tab===t.key ? '#fff' : 'var(--Secondary)', transition:'all 0.15s'
                }}>
                  {TIcon && <TIcon size={14}/>} {t.label}
                </button>
              );
            })}
          </div>

          {/* ── OVERVIEW ── */}
          {tab==='overview' && (
            <div>
              <div style={{ display:'grid', gridTemplateColumns:isMobile?'1fr':'repeat(2,1fr)', gap:12, marginBottom:20 }} className='stat-grid'>
                {[
                  { label:'Lottery Series', value: data.series.length,                            Icon:Ticket,         color:'#3498DB', sub: data.series.filter((s:any)=>s.status==='OPEN').length+' open' },
                  { label:'Matka Markets',  value: data.markets.length,                           Icon:Dices,          color:'#9B59B6', sub: data.markets.filter((m:any)=>m.isOpen).length+' open' },
                  { label:'Active UPIs',    value: data.upis.filter((u:any)=>u.isActive).length,  Icon:Wallet,         color:'#2ECC71', sub: data.upis.length+' total' },

                ].map(s=>(
                  <div key={s.label} style={{ ...card, padding:'18px 20px' }}>
                    <div style={{ width:40, height:40, borderRadius:10, background:`${s.color}18`, border:`1px solid ${s.color}40`, display:'flex', alignItems:'center', justifyContent:'center', marginBottom:12 }}>
                      <s.Icon size={20} color={s.color}/>
                    </div>
                    <div style={{ fontWeight:900, fontSize:22, color:s.color, marginBottom:2 }}>{s.value}</div>
                    <div style={{ fontSize:11, color:'var(--Secondary)', textTransform:'uppercase', fontWeight:700, marginBottom:4 }}>{s.label}</div>
                    <div style={{ fontSize:11, color:'rgba(255,255,255,0.4)' }}>{s.sub}</div>
                  </div>
                ))}
              </div>

              {/* Quick status */}
              <div style={{ display:'grid', gridTemplateColumns:isMobile?'1fr':'1fr 1fr', gap:16 }}>
                <div style={{ ...card, padding:20 }}>
                  <h4 style={{ fontWeight:700, fontSize:15, marginBottom:14 }}>Lottery Series</h4>
                  {data.series.length===0 ? <p style={{ color:'var(--Secondary)', fontSize:13 }}>No series yet — go to Lottery tab</p> :
                    data.series.slice(0,5).map((s:any) => (
                      <div key={s.id} style={{ display:'flex', justifyContent:'space-between', padding:'8px 0', borderBottom:'1px solid rgba(255,255,255,0.04)', fontSize:13 }}>
                        <div><span style={{ fontWeight:700 }}>{s.name}</span> <span style={{ color:'var(--Secondary)', fontSize:11 }}>({s.prefix})</span></div>
                        <span style={{ padding:'1px 10px', borderRadius:999, fontSize:10, fontWeight:700,
                          background:s.status==='OPEN'?'rgba(46,204,113,0.15)':'rgba(100,100,100,0.2)',
                          color:s.status==='OPEN'?'#2ECC71':'var(--Secondary)'}}>{s.status}</span>
                      </div>
                    ))
                  }
                </div>
                <div style={{ ...card, padding:20 }}>
                  <h4 style={{ fontWeight:700, fontSize:15, marginBottom:14 }}>Matka Markets</h4>
                  {data.markets.length===0 ? <p style={{ color:'var(--Secondary)', fontSize:13 }}>No markets — go to Matka tab</p> :
                    data.markets.map((m:any) => (
                      <div key={m.id} style={{ display:'flex', justifyContent:'space-between', padding:'8px 0', borderBottom:'1px solid rgba(255,255,255,0.04)', fontSize:13 }}>
                        <div><span style={{ fontWeight:700 }}>{m.name}</span> <span style={{ color:'var(--Secondary)', fontSize:11 }}>{m._count?.bets??0} bets</span></div>
                        <span style={{ padding:'1px 10px', borderRadius:999, fontSize:10, fontWeight:700,
                          background:m.isOpen?'rgba(254,140,69,0.15)':'rgba(100,100,100,0.2)',
                          color:m.isOpen?'#fe8c45':'var(--Secondary)'}}>{m.isOpen?'OPEN':'CLOSED'}</span>
                      </div>
                    ))
                  }
                </div>
              </div>
            </div>
          )}

          {/* ── LOTTERY ── */}

          {tab==='overview' && dailyStats && (
            <div style={{marginBottom:24}}>
              <h4 style={{fontWeight:800,fontSize:16,marginBottom:14}}>📊 Today's Stats — {dailyStats.date}</h4>
              <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(160px,1fr))',gap:12}}>
                {[
                  {label:'Lottery Tickets Sold',value:dailyStats.lotteryTicketsSoldToday,color:'#ffcb52',icon:'🎟'},
                  {label:'Matka Bets Today',value:dailyStats.matkaBetsToday,color:'#9B59B6',icon:'🎲'},
                  {label:'Active Users Today',value:dailyStats.activeUsersToday,color:'#2ECC71',icon:'👥'},
                  {label:'Total Deposit Today',value:`₹${(dailyStats.depositToday??0).toLocaleString()}`,color:'#3498DB',icon:'💰'},
                  {label:'Total Withdraw Today',value:`₹${(dailyStats.withdrawToday??0).toLocaleString()}`,color:'#ef4444',icon:'💸'},
                  {label:'Matka Collected Today',value:`₹${(dailyStats.matkaCollectedToday??0).toLocaleString()}`,color:'#9B59B6',icon:'🎲'},
                  {label:'Matka Paid Today',value:`₹${(dailyStats.matkaPaidToday??0).toLocaleString()}`,color:'#2ECC71',icon:'🏆'},
                  {label:'Total Users',value:dailyStats.totalUsers,color:'var(--Secondary)',icon:'🏦'},
                ].map(s=>(
                  <div key={s.label} style={{...card,padding:'16px 18px'}}>
                    <p style={{fontSize:20,marginBottom:6}}>{s.icon}</p>
                    <p style={{fontSize:11,color:'var(--Secondary)',fontWeight:700,textTransform:'uppercase',marginBottom:4}}>{s.label}</p>
                    <p style={{fontWeight:900,fontSize:20,color:s.color}}>{s.value}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
          {/* 10-Day History Charts */}
          {tab==='overview' && historyStats.length > 0 && (
            <div style={{display:'flex',gap:6,background:'var(--Bg-2)',borderRadius:10,padding:4,marginBottom:16,border:'1px solid var(--Border)',width:'fit-content'}}>
              {(['daily','weekly','monthly'] as const).map(p=>(
                <button key={p} onClick={()=>{
                  setStatsPeriod(p);
                  authFetch(`/api/admin/history-stats?period=${p}`).then(r=>r.json()).then(d=>{ if(d.days) setHistoryStats(d.days); }).catch(()=>{});
                }} style={{padding:'6px 16px',borderRadius:7,border:'none',cursor:'pointer',fontWeight:700,fontSize:12,background:statsPeriod===p?'linear-gradient(270deg,#fe8c45,#ca2826)':'transparent',color:statsPeriod===p?'#fff':'var(--Secondary)',textTransform:'capitalize'}}>
                  {p==='daily'?'Last 10 Days':p==='weekly'?'Last 1 Week':'Last 1 Month'}
                </button>
              ))}
            </div>
          )}
          {tab==='overview' && historyStats.length > 0 && (
            <div style={{marginBottom:24}}>
              <div style={{background:'var(--Bg-2)',borderRadius:16,border:'1px solid var(--Border)',padding:24,overflowX:'auto'}}>
                <h4 style={{fontWeight:900,fontSize:16,marginBottom:16}}>📊 Daily Report</h4>
                <table style={{width:'100%',borderCollapse:'collapse',fontSize:12,minWidth:700}}>
                  <thead>
                    <tr style={{borderBottom:'2px solid var(--Border)'}}>
                      <th style={{textAlign:'left',padding:'8px 10px',color:'var(--Secondary)',fontWeight:700}}>Date</th>
                      <th style={{textAlign:'right',padding:'8px 10px',color:'#3498DB',fontWeight:700}}>Deposit</th>
                      <th style={{textAlign:'right',padding:'8px 10px',color:'#ffcb52',fontWeight:700}}>Tickets (Lottery)</th>
                      <th style={{textAlign:'right',padding:'8px 10px',color:'#9B59B6',fontWeight:700}}>Tickets (Money Bank)</th>
                      <th style={{textAlign:'right',padding:'8px 10px',color:'#ffcb52',fontWeight:700}}>Winner (Lottery)</th>
                      <th style={{textAlign:'right',padding:'8px 10px',color:'#9B59B6',fontWeight:700}}>Winner (Money Bank)</th>
                      <th style={{textAlign:'right',padding:'8px 10px',color:'#ef4444',fontWeight:700}}>Withdraw</th>
                      <th style={{textAlign:'right',padding:'8px 10px',color:'#2ECC71',fontWeight:700}}>Profit</th>
                    </tr>
                  </thead>
                  <tbody>
                    {historyStats.map((d:any,i:number)=>{
                      const isToday = i === historyStats.length-1;
                      const profit = (d.profit ?? (d.deposit - d.withdraw - (d.matkaPaid ?? 0)));
                      return (
                        <tr key={i} style={{borderBottom:'1px solid var(--Border)',background:isToday?'rgba(255,203,82,0.08)':'transparent'}}>
                          <td style={{padding:'8px 10px',fontWeight:isToday?700:400,color:isToday?'#ffcb52':'var(--Text)'}}>{isToday?'★ ':''}{d.date}</td>
                          <td style={{textAlign:'right',padding:'8px 10px',color:'#3498DB',fontWeight:600}}>₹{(d.deposit??0).toLocaleString()}</td>
                          <td style={{textAlign:'right',padding:'8px 10px',color:'#ffcb52'}}>{(d.lotteryTickets??0).toLocaleString()}</td>
                          <td style={{textAlign:'right',padding:'8px 10px',color:'#9B59B6'}}>{(d.matkaBets??0).toLocaleString()}</td>
                          <td style={{textAlign:'right',padding:'8px 10px',color:'#ffcb52'}}>₹{(d.lotteryWinners??0).toLocaleString()}</td>
                          <td style={{textAlign:'right',padding:'8px 10px',color:'#9B59B6'}}>₹{(d.matkaWinners??0).toLocaleString()}</td>
                          <td style={{textAlign:'right',padding:'8px 10px',color:'#ef4444'}}>₹{(d.withdraw??0).toLocaleString()}</td>
                          <td style={{textAlign:'right',padding:'8px 10px',fontWeight:700,color:profit>=0?'#2ECC71':'#ef4444'}}>₹{profit.toLocaleString()}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr style={{borderTop:'2px solid var(--Border)',background:'var(--Bg-2)'}}>
                      <td style={{padding:'8px 10px',fontWeight:900,color:'var(--Text)'}}>TOTAL</td>
                      <td style={{textAlign:'right',padding:'8px 10px',fontWeight:700,color:'#3498DB'}}>₹{historyStats.reduce((s:number,d:any)=>s+(d.deposit??0),0).toLocaleString()}</td>
                      <td style={{textAlign:'right',padding:'8px 10px',fontWeight:700,color:'#ffcb52'}}>{historyStats.reduce((s:number,d:any)=>s+(d.lotteryTickets??0),0).toLocaleString()}</td>
                      <td style={{textAlign:'right',padding:'8px 10px',fontWeight:700,color:'#9B59B6'}}>{historyStats.reduce((s:number,d:any)=>s+(d.matkaBets??0),0).toLocaleString()}</td>
                      <td style={{textAlign:'right',padding:'8px 10px',fontWeight:700,color:'#ffcb52'}}>{historyStats.reduce((s:number,d:any)=>s+(d.lotteryWinners??0),0).toLocaleString()}</td>
                      <td style={{textAlign:'right',padding:'8px 10px',fontWeight:700,color:'#9B59B6'}}>{historyStats.reduce((s:number,d:any)=>s+(d.matkaWinners??0),0).toLocaleString()}</td>
                      <td style={{textAlign:'right',padding:'8px 10px',fontWeight:700,color:'#ef4444'}}>₹{historyStats.reduce((s:number,d:any)=>s+(d.withdraw??0),0).toLocaleString()}</td>
                      <td style={{textAlign:'right',padding:'8px 10px',fontWeight:900,color:(()=>{const t=historyStats.reduce((s:number,d:any)=>s+(d.profit??(d.deposit-d.withdraw-(d.matkaPaid??0))),0);return t>=0?'#2ECC71':'#ef4444';})()}}>₹{historyStats.reduce((s:number,d:any)=>s+(d.profit??(d.deposit-d.withdraw-(d.matkaPaid??0))),0).toLocaleString()}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )}

          {/* Withdrawal Settings */}
          {tab==='overview' && (
            <div style={{marginTop:24}}>
              <div style={{background:'var(--Bg-2)',borderRadius:16,border:'1px solid var(--Border)',padding:24,marginTop:16}}>
                <h4 style={{fontWeight:900,fontSize:16,marginBottom:4}}>💸 Withdrawal Settings</h4>
                <p style={{color:'var(--Secondary)',fontSize:12,marginBottom:20}}>Control minimum/maximum withdrawal and daily limit</p>
              {/* ── Admin Account Settings ── */}
              <div style={{marginTop:32, padding:'24px', background:'var(--Bg-2)', borderRadius:16, border:'1px solid var(--Border)'}}>
                <h3 style={{fontWeight:700,fontSize:15,marginBottom:4}}>🔐 Admin Account</h3>
                <p style={{color:'var(--Secondary)',fontSize:12,marginBottom:20}}>Change admin email or password</p>

                <div style={{display:'grid',gap:16}}>
                  <div>
                    <label style={{...label}}>Current Password (required for any change)</label>
                    <input type="password" placeholder="Enter current password" value={adminAuthForm.currentPassword}
                      onChange={e=>setAdminAuthForm(p=>({...p,currentPassword:e.target.value}))} style={{...inp}} />
                  </div>
                  <div>
                    <label style={{...label}}>New Email</label>
                    <input type="email" placeholder="41vd786456369@gmail.com" value={adminAuthForm.newEmail}
                      onChange={e=>setAdminAuthForm(p=>({...p,newEmail:e.target.value}))} style={{...inp}} />
                    <button onClick={async()=>{
                      if(!adminAuthForm.currentPassword||!adminAuthForm.newEmail){toast.error('Fill current password and new email');return;}
                      setAdminAuthLoading(true);
                      const r=await authFetch('/api/admin/auth',{method:'POST',body:JSON.stringify({action:'changeEmail',newEmail:adminAuthForm.newEmail,currentPassword:adminAuthForm.currentPassword})});
                      const d=await r.json();
                      if(d.ok)toast.success('Email updated!');else toast.error(d.error||'Failed');
                      setAdminAuthLoading(false);
                    }} disabled={adminAuthLoading} style={{marginTop:8,padding:'8px 20px',borderRadius:10,border:'none',background:'linear-gradient(270deg,#fe8c45,#ca2826)',color:'#fff',fontWeight:700,fontSize:13,cursor:'pointer'}}>
                      Update Email
                    </button>
                  </div>
                  <div>
                    <label style={{...label}}>New Password</label>
                    <input type="password" placeholder="Min 6 characters" value={adminAuthForm.newPassword}
                      onChange={e=>setAdminAuthForm(p=>({...p,newPassword:e.target.value}))} style={{...inp}} />
                    <button onClick={async()=>{
                      if(!adminAuthForm.currentPassword||!adminAuthForm.newPassword){toast.error('Fill current password and new password');return;}
                      setAdminAuthLoading(true);
                      const r=await authFetch('/api/admin/auth',{method:'POST',body:JSON.stringify({action:'changePassword',newPassword:adminAuthForm.newPassword,currentPassword:adminAuthForm.currentPassword})});
                      const d=await r.json();
                      if(d.ok){toast.success('Password updated!');setAdminAuthForm(p=>({...p,currentPassword:'',newPassword:''}))}else toast.error(d.error||'Failed');
                      setAdminAuthLoading(false);
                    }} disabled={adminAuthLoading} style={{marginTop:8,padding:'8px 20px',borderRadius:10,border:'none',background:'var(--Bg-3)',color:'var(--White)',fontWeight:700,fontSize:13,cursor:'pointer',border:'1px solid var(--Border)'}}>
                      Update Password
                    </button>
                  </div>
                </div>
              </div>

                <div style={{display:'grid',gridTemplateColumns:isMobile?'1fr':'1fr 1fr 1fr',gap:14,marginBottom:16}}>
                  <div>
                    <label style={{fontSize:11,fontWeight:700,color:'var(--Secondary)',display:'block',marginBottom:6,textTransform:'uppercase'}}>Min Withdrawal (₹)</label>
                    <input type="number" min={1} value={wdSettings.minWithdraw} onChange={e=>setWdSettings(p=>({...p,minWithdraw:e.target.value}))} style={{width:'100%',padding:'10px 14px',borderRadius:10,border:'1px solid var(--Border-2)',background:'var(--Bg-3)',color:'var(--White)',fontSize:15,fontWeight:700,outline:'none'}}/>
                  </div>
                  <div>
                    <label style={{fontSize:11,fontWeight:700,color:'var(--Secondary)',display:'block',marginBottom:6,textTransform:'uppercase'}}>Max Withdrawal (₹)</label>
                    <input type="number" min={1} value={wdSettings.maxWithdraw} onChange={e=>setWdSettings(p=>({...p,maxWithdraw:e.target.value}))} style={{width:'100%',padding:'10px 14px',borderRadius:10,border:'1px solid var(--Border-2)',background:'var(--Bg-3)',color:'var(--White)',fontSize:15,fontWeight:700,outline:'none'}}/>
                  </div>
                  <div>
                    <label style={{fontSize:11,fontWeight:700,color:'var(--Secondary)',display:'block',marginBottom:6,textTransform:'uppercase'}}>Max Per Day</label>
                    <input type="number" min={1} value={wdSettings.withdrawPerDay} onChange={e=>setWdSettings(p=>({...p,withdrawPerDay:e.target.value}))} style={{width:'100%',padding:'10px 14px',borderRadius:10,border:'1px solid var(--Border-2)',background:'var(--Bg-3)',color:'var(--White)',fontSize:15,fontWeight:700,outline:'none'}}/>
                  </div>
                </div>
                <button onClick={async()=>{
                  setWdSaving(true);
                  try {
                    await Promise.all([
                      authFetch('/api/admin/settings',{method:'POST',body:JSON.stringify({key:'minWithdraw',value:wdSettings.minWithdraw})}),
                      authFetch('/api/admin/settings',{method:'POST',body:JSON.stringify({key:'maxWithdraw',value:wdSettings.maxWithdraw})}),
                      authFetch('/api/admin/settings',{method:'POST',body:JSON.stringify({key:'withdrawPerDay',value:wdSettings.withdrawPerDay})}),
                    ]);
                    toast.success('Withdrawal settings saved!');
                  } catch { toast.error('Failed to save'); }
                  setWdSaving(false);
                }} disabled={wdSaving} style={{padding:'10px 24px',borderRadius:10,border:'none',background:'linear-gradient(270deg,#fe8c45,#ca2826)',color:'#fff',fontWeight:700,cursor:'pointer',opacity:wdSaving?0.6:1}}>
                  {wdSaving?'Saving...':'💾 Save Settings'}
                </button>
              </div>
            </div>
          )}

          {tab==='lottery' && (
            <div style={{ display:'grid', gridTemplateColumns:isMobile?'1fr':'1fr 380px', gap:20, alignItems:'start' }}>
              {/* Existing series */}
              <div style={card}>
                <div style={{ padding:'16px 20px', borderBottom:'1px solid var(--Border)', background:'rgba(0,0,0,0.15)' }}>
                  <h3 style={{ fontWeight:900, fontSize:19 }}>Lottery Series</h3>
                  <p style={{ color:'var(--Secondary)', fontSize:12, marginTop:4 }}>All lottery series and ticket pools</p>
                </div>
                {data.series.length===0 ? (
                  <div style={{ padding:'60px 20px', textAlign:'center', color:'var(--Secondary)' }}>
                    <div style={{ fontSize:40, marginBottom:12 }}></div>
                    No series yet. Create one →
                  </div>
                ) : (
                  <table style={{ width:'100%', borderCollapse:'collapse' }}>
                    <thead><tr style={{ background:'rgba(0,0,0,0.2)' }}>
                      {['Name','Prefix','Price','Prize Pool','Tickets','Sale Start','Draw Date','Status','Actions'].map(h=>(
                        <th key={h} style={{ padding:'10px 14px', textAlign:'left', fontSize:10, fontWeight:700, color:'var(--Secondary)', textTransform:'uppercase' }}>{h}</th>
                      ))}
                    </tr></thead>
                    <tbody>
                      {data.series.map((s:any)=>(
                        <tr key={s.id} style={{ borderBottom:'1px solid rgba(255,255,255,0.03)' }}>
                          <td style={{ padding:'12px 14px', fontWeight:700, fontSize:13 }}>{s.name}</td>
                          <td style={{ padding:'12px 14px', fontFamily:'monospace', fontWeight:700, color:'#ffcb52' }}>{s.prefix}</td>
                          <td style={{ padding:'12px 14px', fontSize:13 }}>₹{s.ticketPrice}</td>
                          <td style={{ padding:'12px 14px', fontSize:13 }}>₹{(s.prizePool/100000).toFixed(1)}L</td>
                          <td style={{ padding:'12px 14px', fontSize:13 }}>{s._count?.tickets??0}</td>
                          <td style={{ padding:'12px 14px', fontSize:12, color:'var(--Secondary)' }}>{s.saleStartAt ? new Date(s.saleStartAt).toLocaleString('en-IN',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Kolkata'}) : '—'}</td>
                          <td style={{ padding:'12px 14px', fontSize:12, color:'var(--Secondary)' }}>{new Date(s.drawAt).toLocaleString('en-IN',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Kolkata'})}</td>
                          <td style={{ padding:'12px 14px' }}>
                            <span style={{ padding:'2px 10px', borderRadius:999, fontSize:10, fontWeight:700,
                              background:s.status==='OPEN'?'rgba(46,204,113,0.15)':'rgba(100,100,100,0.2)',
                              color:s.status==='OPEN'?'#2ECC71':'var(--Secondary)'}}>{s.status}</span>
                          </td>
                          <td style={{ padding:'12px 14px' }}>
                            <div style={{ display:'flex', gap:6, flexWrap:'wrap' }}>
                              {s.status !== 'DRAWN' && (
                                <button onClick={()=>openDrawPanel(s)} style={{ padding:'4px 10px', borderRadius:6, border:'1px solid rgba(255,203,82,0.4)', background:'rgba(255,203,82,0.1)', color:'#ffcb52', fontSize:11, cursor:'pointer', fontWeight:700 }}>
                                   Draw
                                </button>
                              )}
                              {s.status === 'DRAWN' && (
                                <span style={{ padding:'2px 10px', borderRadius:999, fontSize:10, fontWeight:700, background:'rgba(46,204,113,0.15)', color:'#2ECC71' }}>
                                  ✓ {s.winnerTicket ?? 'Drawn'}
                                </span>
                              )}
                              <button onClick={()=>updateSeriesStatus(s.id, s.status==='OPEN'?'CLOSED':'OPEN')} style={{ padding:'4px 10px', borderRadius:6, border:'1px solid var(--Border)', background:'transparent', color:'var(--Secondary)', fontSize:11, cursor:'pointer' }}>
                                {s.status==='OPEN'?'Close':'Open'}
                              </button>
                              <button onClick={()=>deleteSeries(s.id, s.name)} style={{ padding:'4px 10px', borderRadius:6, border:'1px solid rgba(239,68,68,0.3)', background:'rgba(239,68,68,0.1)', color:'#ef4444', fontSize:11, cursor:'pointer' }}>Del</button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              {/* Create series form */}
              <div style={{ ...card, padding:22 }}>
                <h4 style={{ fontWeight:900, fontSize:17, marginBottom:18 }}>Create New Series</h4>
                <div style={{ display:'flex', flexDirection:'column', gap:14 }}>
                  <div><label style={label}>Series Name</label><input placeholder="e.g. Mega Jackpot III" value={lForm.name} onChange={e=>setLForm({...lForm,name:e.target.value})} style={inp}/></div>
                  <div><label style={label}>Prefix (2–3 letters)</label><input placeholder="e.g. MJ" maxLength={3} value={lForm.prefix} onChange={e=>setLForm({...lForm,prefix:e.target.value.toUpperCase()})} style={{...inp,fontFamily:'monospace',fontWeight:700,fontSize:18,textAlign:'center',letterSpacing:4}}/></div>
                  <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:10 }}>
                    <div><label style={label}>Ticket Price (₹)</label><input type="number" value={lForm.ticketPrice} onChange={e=>setLForm({...lForm,ticketPrice:e.target.value})} style={inp}/></div>
                    <div><label style={label}>Total Tickets</label><input type="number" value={lForm.totalTickets} onChange={e=>setLForm({...lForm,totalTickets:e.target.value})} style={inp}/></div>
                  </div>
                  <div style={{background:'rgba(255,203,82,0.06)',border:'1px solid rgba(255,203,82,0.2)',borderRadius:12,padding:'14px 16px'}}>
                    <label style={{...label,color:'#ffcb52',marginBottom:10}}>Prize Tiers (3 winners)</label>
                    <div style={{display:'grid',gridTemplateColumns:isMobile?'1fr':'1fr 1fr 1fr',gap:10}}>
                      <div><label style={{fontSize:10,fontWeight:700,color:'#ffcb52',display:'block',marginBottom:4}}>1ST PRIZE (₹)</label><input type="number" value={lForm.firstPrize} onChange={e=>setLForm({...lForm,firstPrize:e.target.value})} style={inp}/></div>
                      <div><label style={{fontSize:10,fontWeight:700,color:'#3498DB',display:'block',marginBottom:4}}>2ND PRIZE (₹)</label><input type="number" value={lForm.secondPrize} onChange={e=>setLForm({...lForm,secondPrize:e.target.value})} style={inp}/></div>
                      <div><label style={{fontSize:10,fontWeight:700,color:'#9B59B6',display:'block',marginBottom:4}}>3RD PRIZE (₹)</label><input type="number" value={lForm.thirdPrize} onChange={e=>setLForm({...lForm,thirdPrize:e.target.value})} style={inp}/></div>
                    </div>
                    {(() => {
                      const price    = Number(lForm.ticketPrice||0);
                      const tickets  = Number(lForm.totalTickets||0);
                      const fp       = Number(lForm.firstPrize||0);
                      const sp       = Number(lForm.secondPrize||0);
                      const tp       = Number(lForm.thirdPrize||0);
                      const totalPrize  = fp + sp + tp;
                      const totalRev    = price * tickets;
                      const pPct        = Math.max(0, Number(lForm.profitPct||0));
                      const needed      = Math.ceil(totalPrize * (1 + pPct/100));
                      const needTickets = price > 0 ? Math.ceil(needed / price) : 0;
                      const profit      = totalRev - totalPrize;
                      const isLoss      = profit < 0;
                      return (
                        <div style={{marginTop:12,display:'flex',flexDirection:'column',gap:6}}>
                          <div style={{display:'flex',justifyContent:'space-between',fontSize:12}}>
                            <span style={{color:'var(--Secondary)'}}>Total Prize Pool</span>
                            <strong style={{color:'#ffcb52'}}>₹{totalPrize.toLocaleString()}</strong>
                          </div>
                          <div style={{display:'flex',justifyContent:'space-between',fontSize:12}}>
                            <span style={{color:'var(--Secondary)'}}>Total Revenue ({tickets.toLocaleString()} × ₹{price})</span>
                            <strong style={{color:'#3498DB'}}>₹{totalRev.toLocaleString()}</strong>
                          </div>
                          <div style={{height:1,background:'rgba(255,255,255,0.08)',margin:'2px 0'}}/>
                          <div style={{display:'flex',justifyContent:'space-between',fontSize:14,padding:'8px 12px',borderRadius:8,background:isLoss?'rgba(239,68,68,0.1)':'rgba(46,204,113,0.1)',border:`1px solid ${isLoss?'rgba(239,68,68,0.3)':'rgba(46,204,113,0.3)'}`}}>
                            <strong style={{color:isLoss?'#ef4444':'#2ECC71'}}>{isLoss?'⚠️ Expected Loss':'✅ Expected Profit'}</strong>
                            <strong style={{color:isLoss?'#ef4444':'#2ECC71',fontSize:16}}>{isLoss?'-':'+'} ₹{Math.abs(profit).toLocaleString()}</strong>
                          </div>
                          <div style={{marginTop:6,padding:'10px 12px',borderRadius:8,background:'rgba(254,140,69,0.06)',border:'1px solid rgba(254,140,69,0.2)'}}>
                            <label style={{fontSize:10,fontWeight:700,color:'#fe8c45',display:'block',marginBottom:6,textTransform:'uppercase'}}>Your Profit % (required before real winners)</label>
                            <div style={{display:'flex',alignItems:'center',gap:10}}>
                              <input type="number" min={0} max={500} value={lForm.profitPct} onChange={e=>setLForm({...lForm,profitPct:e.target.value})} style={{...inp,width:100}}/>
                              <span style={{fontSize:12,color:'var(--Secondary)'}}>%</span>
                            </div>
                            <p style={{fontSize:11,color:'var(--Secondary)',margin:'8px 0 0',lineHeight:1.5}}>
                              Real winners are drawn only when collected revenue ≥ prizes + {pPct}% = <strong style={{color:'#fff'}}>₹{needed.toLocaleString()}</strong>
                              {needTickets > 0 && <> (about <strong style={{color:'#fff'}}>{needTickets.toLocaleString()}</strong> tickets{tickets>0 && needTickets>tickets ? <span style={{color:'#ef4444'}}> — more than the {tickets.toLocaleString()} tickets you are creating!</span> : ''})</>}.
                            </p>
                          </div>
                          {isLoss && <p style={{fontSize:11,color:'#ef4444',textAlign:'center'}}>You will lose ₹{Math.abs(profit).toLocaleString()} if all tickets are sold!</p>}
                          {!isLoss && tickets > 0 && price > 0 && <p style={{fontSize:11,color:'#2ECC71',textAlign:'center'}}>Break-even at {Math.ceil(totalPrize/price).toLocaleString()} tickets sold ({Math.round(totalPrize/totalRev*100)}% of total)</p>}
                        </div>
                      );
                    })()}
                  </div>
                  <div><label style={label}>🎟 Sale Start Date &amp; Time</label><input type="datetime-local" value={lForm.saleStartAt} onChange={e=>setLForm({...lForm,saleStartAt:e.target.value})} style={inp}/><p style={{fontSize:11,color:'var(--Secondary)',marginTop:4}}>Users can see & buy tickets from this time</p></div>
                  <div><label style={label}>🏁 Draw Date &amp; Time</label><input type="datetime-local" value={lForm.drawAt} onChange={e=>setLForm({...lForm,drawAt:e.target.value})} style={inp}/></div>

                  <div style={{ background:'rgba(255,203,82,0.08)', border:'1px solid rgba(255,203,82,0.2)', borderRadius:10, padding:'10px 14px', fontSize:12, color:'var(--Secondary)' }}>
                     Creating <strong style={{ color:'#fff' }}>{lForm.totalTickets||'?'}</strong> tickets ({lForm.prefix||'XX'}0001 → {lForm.prefix||'XX'}{String(parseInt(lForm.totalTickets)||9999).padStart(4,'0')}) at <strong style={{ color:'#fff' }}>₹{lForm.ticketPrice||'?'}</strong> each
                  </div>

                  <button onClick={createSeries} disabled={lLoading} style={{ width:'100%', height:48, borderRadius:12, border:'none', cursor:lLoading?'not-allowed':'pointer', background:'linear-gradient(270deg,#fe8c45,#ca2826)', color:'#fff', fontWeight:900, fontSize:15, opacity:lLoading?0.6:1 }}>
                    {lLoading ? ' Creating tickets...' : 'Create Series & Generate Tickets'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ── DRAW WINNER MODAL ── */}
          {drawSeries && (
            <div style={{position:'fixed',inset:0,zIndex:99999,background:'rgba(0,0,0,0.9)',backdropFilter:'blur(8px)',display:'flex',alignItems:'center',justifyContent:'center',padding:20}}
              onClick={()=>{if(!drawLoading){setDrawSeries(null);setDrawInfo(null);setDrawResult(null);}}}>
              <div style={{background:'var(--Bg-2)',borderRadius:20,width:'100%',maxWidth:560,border:'1px solid var(--Border)',overflow:'hidden'}}
                onClick={e=>e.stopPropagation()}>

                {/* Modal Header */}
                <div style={{padding:'20px 24px',borderBottom:'1px solid var(--Border)',background:'rgba(0,0,0,0.2)',display:'flex',justifyContent:'space-between',alignItems:'center'}}>
                  <div>
                    <h3 style={{fontWeight:900,fontSize:20}}>Draw Winner — {drawSeries.name}</h3>
                    <p style={{color:'var(--Secondary)',fontSize:13,marginTop:4}}>Prefix: {drawSeries.prefix} · Prize Pool: ₹{drawSeries.prizePool?.toLocaleString()}</p>
                  </div>
                  <button onClick={()=>{setDrawSeries(null);setDrawInfo(null);setDrawResult(null);}} style={{background:'none',border:'none',color:'var(--Secondary)',fontSize:22,cursor:'pointer',lineHeight:1}}>×</button>
                </div>

                <div style={{padding:24}}>
                  {drawLoading && !drawInfo ? (
                    <div style={{textAlign:'center',padding:'40px 0',color:'var(--Secondary)'}}> Loading draw info...</div>
                  ) : drawResult ? (
                    /* ── Result Screen ── */
                    <div style={{textAlign:'center'}}>
                      <div style={{fontSize:60,marginBottom:16}}>{drawResult.type==='REAL'?'':''}</div>
                      <h3 style={{fontWeight:900,fontSize:24,marginBottom:8,color:drawResult.type==='REAL'?'#ffcb52':'var(--Secondary)'}}>
                        {drawResult.type==='REAL'?'🏆 Real Draw Complete!':'🏠 House Win (Dummy)'}
                      </h3>
                      <div style={{background:'var(--Bg-3)',borderRadius:14,padding:'16px 20px',marginBottom:16,textAlign:'left'}}>
                        <div style={{display:'flex',justifyContent:'space-between',marginBottom:8,fontSize:14}}>
                          <span style={{color:'var(--Secondary)'}}>Winning Ticket</span>
                          {(drawResult.winners??[]).map((w:any,i:number)=>(
                            <div key={i} style={{display:'flex',justifyContent:'space-between',alignItems:'center',padding:'8px 14px',background:'var(--Bg-3)',borderRadius:10,marginBottom:6}}>
                              <span style={{fontSize:11,fontWeight:700,color:i===0?'#ffcb52':i===1?'#3498DB':'#9B59B6',textTransform:'uppercase'}}>{w.tier} Prize</span>
                              <span style={{fontFamily:'monospace',fontWeight:900,fontSize:16,color:'#ffcb52'}}>{w.ticketCode}</span>
                              <span style={{fontWeight:700,fontSize:13}}>{w.winnerName}</span>
                              <span style={{fontWeight:900,color:'#2ECC71'}}>₹{w.prize?.toLocaleString()}</span>
                            </div>
                          ))}
                        </div>
                        {drawResult.type==='REAL' && drawResult.winners?.length>0 && <>
                          <div style={{display:'flex',justifyContent:'space-between',marginBottom:8,fontSize:14}}>
                            <span style={{color:'var(--Secondary)'}}>Winner Name</span>
                            <span style={{fontWeight:700}}>{drawResult.winners?.[0]?.winnerName}</span>
                          </div>
                          <div style={{display:'flex',justifyContent:'space-between',marginBottom:8,fontSize:14}}>
                            <span style={{color:'var(--Secondary)'}}>Winner Email</span>
                            <span style={{fontWeight:600,fontSize:13}}>{drawResult.winners?.[0]?.ticketCode}</span>
                          </div>
                          <div style={{display:'flex',justifyContent:'space-between',marginBottom:8,fontSize:14}}>
                            <span style={{color:'var(--Secondary)'}}>Prize Awarded</span>
                            <span style={{fontWeight:900,color:'#2ECC71'}}>₹{drawResult.prizeAwarded?.toLocaleString()} Coins</span>
                          </div>
                          <div style={{display:'flex',justifyContent:'space-between',fontSize:14}}>
                            <span style={{color:'var(--Secondary)'}}>Your Profit</span>
                            <span style={{fontWeight:900,color:'#ffcb52'}}>₹{drawResult.adminProfit?.toLocaleString()} Coins </span>
                          </div>
                        </>}
                        {drawResult.type==='DUMMY' && drawResult.winners?.length>0 && <>
                          <div style={{display:'flex',justifyContent:'space-between',marginBottom:8,fontSize:14}}>
                            <span style={{color:'var(--Secondary)'}}>Reason</span>
                            <span style={{fontWeight:600,fontSize:12,maxWidth:200,textAlign:'right'}}>{drawResult.reason}</span>
                          </div>
                          <div style={{display:'flex',justifyContent:'space-between',fontSize:14}}>
                            <span style={{color:'var(--Secondary)'}}>Revenue collected</span>
                            <span style={{fontWeight:700}}>₹{drawResult.totalRevenue?.toLocaleString()}</span>
                          </div>
                        </>}
                      </div>
                      <button onClick={()=>{setDrawSeries(null);setDrawInfo(null);setDrawResult(null);}} className="tf-btn" style={{width:'100%',justifyContent:'center',height:46,fontSize:14}}>
                        Close
                      </button>
                    </div>
                  ) : drawInfo ? (
                    /* ── Eligibility Panel ── */
                    <div>
                      {/* Revenue vs Required */}
                      <div style={{background:drawInfo.isSafe?'rgba(46,204,113,0.08)':'rgba(239,68,68,0.08)',border:`1px solid ${drawInfo.isSafe?'rgba(46,204,113,0.3)':'rgba(239,68,68,0.3)'}`,borderRadius:14,padding:'16px 20px',marginBottom:20}}>
                        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:12}}>
                          <span style={{fontWeight:900,fontSize:16}}>{drawInfo.isSafe?'✓ Safe to Draw':'! Revenue Insufficient'}</span>
                          <span style={{fontSize:12,fontWeight:700,padding:'3px 12px',borderRadius:999,background:drawInfo.isSafe?'rgba(46,204,113,0.2)':'rgba(239,68,68,0.2)',color:drawInfo.isSafe?'#2ECC71':'#ef4444'}}>
                            {drawInfo.isSafe?'PROFIT':'LOSS RISK'}
                          </span>
                        </div>
                        {[
                          ['Tickets Sold', `${drawInfo.soldCount} / ${drawInfo.totalTickets}`,'#fff'],
                          ['Revenue Collected', `₹${drawInfo.totalRevenue?.toLocaleString()}`,'#ffcb52'],
                          ['Prize Pool', `₹${drawInfo.prizePool?.toLocaleString()}`,'#ef4444'],
                          [`Required (Prize + ${drawInfo.commissionPercent}% profit)`, `₹${drawInfo.commissionNeeded?.toLocaleString()}`,'var(--Secondary)'],
                          drawInfo.isSafe
                            ? ['Your Profit', `₹${drawInfo.adminProfit?.toLocaleString()} `,'#2ECC71']
                            : ['Shortfall', `₹${drawInfo.shortfall?.toLocaleString()} short`,'#ef4444'],
                        ].map(([label,value,color])=>(
                          <div key={String(label)} style={{display:'flex',justifyContent:'space-between',marginBottom:6,fontSize:13}}>
                            <span style={{color:'var(--Secondary)'}}>{label}</span>
                            <span style={{fontWeight:700,color:String(color)}}>{value}</span>
                          </div>
                        ))}
                      </div>

                      {/* Required profit % — editable until drawn */}
                      <div style={{display:'flex',alignItems:'center',gap:10,marginBottom:20,padding:'12px 16px',borderRadius:12,background:'var(--Bg-3)',border:'1px solid var(--Border)'}}>
                        <span style={{fontSize:13,color:'var(--Secondary)',flex:1}}>Required profit %</span>
                        <input type="number" min={0} max={500} value={profitEdit} onChange={e=>setProfitEdit(e.target.value)} style={{width:80,padding:'7px 10px',borderRadius:8,background:'var(--Bg-2, #111)',border:'1px solid var(--Border-2, rgba(255,255,255,0.15))',color:'var(--White)',fontSize:14,fontWeight:700,outline:'none'}}/>
                        <button onClick={saveProfitPct} disabled={drawLoading || String(drawInfo.commissionPercent)===profitEdit} style={{padding:'7px 14px',borderRadius:8,border:'none',cursor:'pointer',background:'linear-gradient(270deg,#fe8c45,#ca2826)',color:'#fff',fontWeight:700,fontSize:12,opacity:(drawLoading || String(drawInfo.commissionPercent)===profitEdit)?0.5:1}}>Update</button>
                      </div>

                      {/* Manual ticket override (only for real draw) */}
                      {drawInfo.isSafe && (
                        <div style={{marginBottom:16}}>
                          <label style={{fontSize:12,fontWeight:700,color:'var(--Secondary)',display:'block',marginBottom:10,textTransform:'uppercase'}}>Manual Winner Tickets (optional)</label>
                          {([['1st Prize',manualTicket,setManualTicket,'#ffcb52'],['2nd Prize',manualTicket2,setManualTicket2,'#3498DB'],['3rd Prize',manualTicket3,setManualTicket3,'#9B59B6']] as any[]).map(([lbl,val,setter,color]:any,i:number)=>(
                            <div key={i} style={{marginBottom:10}}>
                              <label style={{fontSize:10,fontWeight:700,color,display:'block',marginBottom:4,textTransform:'uppercase'}}>{lbl} Ticket</label>
                              <input placeholder={`Leave blank for random · e.g. ${drawInfo.series?.prefix}0001`} value={val} onChange={(e:any)=>setter(e.target.value.toUpperCase())} style={{width:'100%',padding:'9px 12px',borderRadius:9,background:'var(--Bg-3)',border:`1px solid ${color}40`,color:'var(--White)',fontFamily:'monospace',fontWeight:700,fontSize:14,outline:'none'}}/>
                            </div>
                          ))}
                          <p style={{fontSize:11,color:'var(--Secondary)',marginTop:2}}>Leave all blank = system picks 3 random sold tickets</p>
                        </div>
                      )}

                      {/* Action buttons */}
                      <div style={{display:'flex',flexDirection:'column',gap:10}}>

                        {/* Real Draw — only when safe */}
                        {drawInfo.isSafe && (
                          <button onClick={()=>executeDraw('real_draw')} disabled={drawLoading} style={{width:'100%',height:52,borderRadius:13,border:'none',cursor:'pointer',fontWeight:900,fontSize:16,background:'linear-gradient(270deg,#2ECC71,#16a34a)',color:'#fff',opacity:drawLoading?0.6:1}}>
                            {drawLoading?' Drawing...':'Real Draw — Pick Random Winner'}
                          </button>
                        )}

                        {/* Force Dummy — always available */}
                        <button onClick={()=>executeDraw('force_dummy')} disabled={drawLoading} style={{width:'100%',height:52,borderRadius:13,border:`2px solid rgba(148,163,184,0.3)`,cursor:'pointer',fontWeight:900,fontSize:15,background:'rgba(148,163,184,0.08)',color:'var(--Secondary)',opacity:drawLoading?0.6:1}}>
                          {drawLoading?' Processing...':'🏠 Force House Win — House Gets Prize (Dummy Draw)'}
                        </button>

                        {/* Auto info when not safe */}
                        {!drawInfo.isSafe && (
                          <div style={{background:'rgba(239,68,68,0.08)',border:'1px solid rgba(239,68,68,0.2)',borderRadius:10,padding:'12px 16px',fontSize:12,color:'#ef4444',textAlign:'center'}}>
                            ! Real Draw is disabled. Revenue is ₹{drawInfo.shortfall?.toLocaleString()} short of the required amount.<br/>
                            <span style={{color:'var(--Secondary)',marginTop:4,display:'block'}}>Only Dummy Draw is available to protect from loss.</span>
                          </div>
                        )}
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          )}

          {/* ── MATKA ── */}
          {tab==='matka' && (
            <div style={{ display:'grid', gridTemplateColumns:isMobile?'1fr':'1fr 360px', gap:20, alignItems:'start' }}>

              {/* Markets list */}
              <div style={card}>
                <div style={{ padding:'16px 20px', borderBottom:'1px solid var(--Border)', background:'rgba(0,0,0,0.15)', display:'flex', justifyContent:'space-between', alignItems:'center' }}>
                  <div>
                    <h3 style={{ fontWeight:900, fontSize:19 }}>Matka Markets</h3>
                    <p style={{ color:'var(--Secondary)', fontSize:12, marginTop:4 }}>Manage markets · Toggle open/closed · View bets</p>
                  </div>
                  <button onClick={()=>setMCreate(v=>!v)} style={{ padding:'8px 16px', borderRadius:999, border:'none', cursor:'pointer', background:'linear-gradient(270deg,#fe8c45,#ca2826)', color:'#fff', fontWeight:700, fontSize:13 }}>
                    {mCreate ? '× Cancel' : '+ Add Market'}
                  </button>
                </div>

                {/* Create market inline form */}
                {mCreate && (
                  <div style={{ padding:'20px', borderBottom:'1px solid var(--Border)', background:'rgba(254,140,69,0.04)' }}>
                    <h4 style={{ fontWeight:700, fontSize:15, marginBottom:14 }}>+ Create New Market</h4>
                    <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12, marginBottom:12 }}>
                      <div style={{ gridColumn:'1/-1' }}>
                        <label style={label}>Market Name</label>
                        <input placeholder="e.g. Milan Day" value={mForm.name} onChange={e=>setMForm({...mForm,name:e.target.value})} style={inp}/>
                      </div>
                      <div><label style={label}>🎟 Ticket Sale Date &amp; Time</label><input type="datetime-local" value={mForm.saleTime} onChange={e=>setMForm({...mForm,saleTime:e.target.value})} style={inp}/></div>
                      <div><label style={label}>🟢 Open Date &amp; Time (Declare Open)</label><input type="datetime-local" value={mForm.openTime} onChange={e=>setMForm({...mForm,openTime:e.target.value})} style={inp}/></div>
                      <div style={{gridColumn:'1/-1'}}><label style={label}>🔴 Close Date &amp; Time (Declare Close)</label><input type="datetime-local" value={mForm.closeTime} onChange={e=>setMForm({...mForm,closeTime:e.target.value})} style={inp}/></div>
                      <div style={{gridColumn:'1/-1'}}>
                        <label style={label}>💰 Commission / Required profit %</label>
                        <input type="number" min={0} max={500} value={mForm.profitPct} onChange={e=>setMForm({...mForm,profitPct:e.target.value})} style={inp}/>
                        <p style={{fontSize:11,color:'var(--Secondary)',marginTop:6,lineHeight:1.5}}>
                          Winners are paid only when the money collected (after retailer commission) covers the winnings <strong style={{color:'var(--White)'}}>plus {Number(mForm.profitPct||0)}%</strong>.
                          Example: ₹10,000 collected → winnings up to ₹{Math.floor(10000/(1+Number(mForm.profitPct||0)/100)).toLocaleString('en-IN')} can be given. If no number fits, a no-winner result is declared.
                        </p>
                      </div>
                    </div>
                    <button onClick={createMarket} disabled={mLoading} style={{ width:'100%', height:44, borderRadius:10, border:'none', cursor:'pointer', background:'linear-gradient(270deg,#fe8c45,#ca2826)', color:'#fff', fontWeight:700, fontSize:14, opacity:mLoading?0.6:1 }}>
                      {mLoading?'Creating...':'✓ Create Market'}
                    </button>
                  </div>
                )}

                {data.markets.length===0 ? (
                  <div style={{ padding:'60px 20px', textAlign:'center', color:'var(--Secondary)' }}>
                    <div style={{ fontSize:40, marginBottom:12 }}></div>
                    <p style={{ marginBottom:12 }}>No markets yet.</p>
                    <div style={{display:'flex',gap:10,justifyContent:'center',flexWrap:'wrap'}}>
                    <button onClick={seedMarkets} style={{ padding:'10px 24px', borderRadius:999, border:'none', cursor:'pointer', background:'linear-gradient(270deg,#2ECC71,#16a34a)', color:'#fff', fontWeight:700, fontSize:14 }}>
                      Seed Default Markets
                    </button>
                    <button onClick={()=>setMCreate(true)} style={{ padding:'10px 24px', borderRadius:999, border:'none', cursor:'pointer', background:'linear-gradient(270deg,#fe8c45,#ca2826)', color:'#fff', fontWeight:700, fontSize:14 }}>
                      + Custom Market
                    </button>
                  </div>
                  </div>
                ) : data.markets.map((m:any) => (
                  <div key={m.id} style={{ padding:'16px 20px', borderBottom:'1px solid rgba(255,255,255,0.04)' }}>
                    <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:6 }}>
                      <div>
                        <h4 style={{ fontWeight:700, fontSize:16 }}>{m.name}</h4>
                        <p style={{ fontSize:11, color:'var(--Secondary)', marginTop:2 }}>🎟 Sale {m.saleTime??m.resultTime}  🟢 Open {m.openTime}  🔴 Close {m.closeTime}</p>
                      </div>
                      <div style={{ display:'flex', gap:8, alignItems:'center' }}>
                        <span style={{ fontSize:11, fontWeight:700, padding:'2px 10px', borderRadius:999,
                          background:m.isOpen?'rgba(254,140,69,0.15)':'rgba(100,100,100,0.2)',
                          color:m.isOpen?'#fe8c45':'var(--Secondary)'}}>{m.isOpen?'OPEN':'CLOSED'}</span>
                        <button onClick={()=>toggleMarket(m.id)} disabled={m.isResultDeclared && !m.isOpen} style={{ padding:'5px 12px', borderRadius:8, border:'1px solid var(--Border)', background: m.isResultDeclared&&!m.isOpen?'rgba(100,100,100,0.1)':'var(--Bg-3)', color: m.isResultDeclared&&!m.isOpen?'rgba(100,100,100,0.4)':'var(--Secondary)', fontSize:12, cursor:m.isResultDeclared&&!m.isOpen?'not-allowed':'pointer', fontWeight:600 }} title={m.isResultDeclared&&!m.isOpen?'Result declared - cannot reopen until tomorrow':''}>
                          {m.isOpen?'Close':m.isResultDeclared?'Declared':'Open'}
                        </button>
                        <button onClick={()=>setEditRates({...m})} style={{ padding:'5px 12px', borderRadius:8, border:'1px solid rgba(255,203,82,0.3)', background:'rgba(255,203,82,0.1)', color:'#ffcb52', fontSize:12, cursor:'pointer', fontWeight:600 }}>⚙️ Rates</button>
                        <button onClick={()=>deleteMarket(m.id,m.name)} style={{ padding:'5px 10px', borderRadius:8, border:'1px solid rgba(239,68,68,0.3)', background:'rgba(239,68,68,0.1)', color:'#ef4444', fontSize:12, cursor:'pointer' }}>Del</button>
                      </div>
                    </div>
                    <div style={{ display:'flex', gap:16, fontSize:12, color:'var(--Secondary)', flexWrap:'wrap', marginTop:6 }}>
                      <span>📊 {m._count?.bets??0} bets</span>
                      <span>💰 Profit <strong style={{color:'#ffcb52'}}>{m.profitPct??30}%</strong></span>
                      {m.results?.[0]?.openPatti && (
                        <span>🟢 Open: <strong style={{color:'#2ECC71',fontFamily:'monospace'}}>{m.results[0].openPatti} ({m.results[0].openAnk})</strong></span>
                      )}
                      {m.results?.[0]?.closePatti && (
                        <span>🔴 Close: <strong style={{color:'#ef4444',fontFamily:'monospace'}}>{m.results[0].closePatti} ({m.results[0].closeAnk})</strong></span>
                      )}
                      {m.results?.[0]?.jodi && (
                        <span>🎯 Jodi: <strong style={{color:'#ffcb52',fontFamily:'monospace',fontSize:15}}>{m.results[0].jodi}</strong></span>
                      )}
                      {!m.results?.[0] && <span style={{color:'var(--Secondary)',fontSize:11}}>No result today</span>}
                    </div>
                  </div>
                ))}
              </div>

              {/* Settlement Result Panel */}
              {settlementResult && (
                <div style={{...card,padding:22,border:'1px solid rgba(46,204,113,0.3)',background:'rgba(46,204,113,0.04)'}}>
                  <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:16}}>
                    <h4 style={{fontWeight:900,fontSize:17,color:'#2ECC71'}}>✓ Settlement Complete</h4>
                    <button onClick={()=>setSettlementResult(null)} style={{background:'none',border:'none',color:'var(--Secondary)',cursor:'pointer',fontSize:18}}>×</button>
                  </div>
                  {/* Main stats */}
                  <div style={{display:'grid',gridTemplateColumns:isMobile?'1fr':'repeat(3,1fr)',gap:10,marginBottom:16}}>
                    {[
                      {label:'Jodi',value:settlementResult.jodi,color:'#ffcb52'},
                      {label:'Total Paid',value:'₹'+(settlementResult.totalPayout??0).toLocaleString(),color:'#2ECC71'},
                      {label:'Bets Settled',value:settlementResult.settled,color:'#3498DB'},
                    ].map((s:any)=>(
                      <div key={s.label} style={{background:'var(--Bg-3)',borderRadius:10,padding:'12px 14px',textAlign:'center'}}>
                        <p style={{fontSize:10,color:'var(--Secondary)',fontWeight:700,textTransform:'uppercase',marginBottom:4}}>{s.label}</p>
                        <p style={{fontFamily:'monospace',fontWeight:900,fontSize:20,color:s.color}}>{s.value}</p>
                      </div>
                    ))}
                  </div>
                  {/* Bet type breakdown */}
                  {settlementResult.breakdown && Object.keys(settlementResult.breakdown).length > 0 && (
                    <div>
                      <p style={{fontSize:11,color:'var(--Secondary)',fontWeight:700,textTransform:'uppercase',marginBottom:8}}>Bet Type Breakdown</p>
                      <div style={{display:'flex',flexDirection:'column',gap:4}}>
                        {Object.entries(settlementResult.breakdown).map(([type,data]:any)=>(
                          <div key={type} style={{display:'flex',justifyContent:'space-between',alignItems:'center',padding:'6px 10px',background:'var(--Bg-3)',borderRadius:8}}>
                            <span style={{fontSize:12,fontWeight:700,color:'var(--White)'}}>{type}</span>
                            <div style={{display:'flex',gap:12,fontSize:11}}>
                              <span style={{color:'var(--Secondary)'}}>{data.count} bets</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {/* Open 3-Card Winners */}
                  {settlementResult.openWinners?.length > 0 && (
                    <div style={{marginTop:12,borderTop:'1px solid rgba(46,204,113,0.2)',paddingTop:12}}>
                      <p style={{fontSize:11,fontWeight:700,color:'#2ECC71',textTransform:'uppercase',marginBottom:8}}>🟢 Open 3-Card Winners ({settlementResult.openWinners.length})</p>
                      <div style={{display:'flex',flexDirection:'column',gap:4,maxHeight:180,overflowY:'auto'}}>
                        {settlementResult.openWinners.map((w:any,i:number)=>(
                          <div key={i} style={{display:'grid',gridTemplateColumns:'1fr auto auto',gap:8,alignItems:'center',padding:'6px 10px',background:'rgba(46,204,113,0.06)',border:'1px solid rgba(46,204,113,0.15)',borderRadius:8,fontSize:11}}>
                            <div>
                              <span style={{fontWeight:700,color:'var(--White)'}}>{w.name}</span>
                              <span style={{color:'var(--Secondary)',marginLeft:6,fontSize:10}}>{w.email}</span>
                            </div>
                            <span style={{color:'var(--Secondary)',fontFamily:'monospace'}}>{w.betType} · {w.betValue}</span>
                            <span style={{color:'#2ECC71',fontWeight:700}}>+₹{(w.wonAmount??0).toLocaleString()}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {/* Close 3-Card Winners */}
                  {settlementResult.closeWinners?.length > 0 && (
                    <div style={{marginTop:12,borderTop:'1px solid rgba(52,152,219,0.2)',paddingTop:12}}>
                      <p style={{fontSize:11,fontWeight:700,color:'#3498DB',textTransform:'uppercase',marginBottom:8}}>🔴 Close 3-Card Winners ({settlementResult.closeWinners.length})</p>
                      <div style={{display:'flex',flexDirection:'column',gap:4,maxHeight:180,overflowY:'auto'}}>
                        {settlementResult.closeWinners.map((w:any,i:number)=>(
                          <div key={i} style={{display:'grid',gridTemplateColumns:'1fr auto auto',gap:8,alignItems:'center',padding:'6px 10px',background:'rgba(52,152,219,0.06)',border:'1px solid rgba(52,152,219,0.15)',borderRadius:8,fontSize:11}}>
                            <div>
                              <span style={{fontWeight:700,color:'var(--White)'}}>{w.name}</span>
                              <span style={{color:'var(--Secondary)',marginLeft:6,fontSize:10}}>{w.email}</span>
                            </div>
                            <span style={{color:'var(--Secondary)',fontFamily:'monospace'}}>{w.betType} · {w.betValue}</span>
                            <span style={{color:'#3498DB',fontWeight:700}}>+₹{(w.wonAmount??0).toLocaleString()}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {/* No 3-card winners message */}
                  {!settlementResult.openWinners?.length && !settlementResult.closeWinners?.length && (
                    <p style={{fontSize:12,color:'var(--Secondary)',marginTop:10,textAlign:'center'}}>No 3-card patti winners this round</p>
                  )}
                  {/* Open 3-Card Winners */}
                  {settlementResult.openWinners?.length > 0 && (
                    <div style={{marginTop:12,borderTop:'1px solid rgba(46,204,113,0.2)',paddingTop:12}}>
                      <p style={{fontSize:11,fontWeight:700,color:'#2ECC71',textTransform:'uppercase',marginBottom:8}}>🟢 Open 3-Card Winners ({settlementResult.openWinners.length})</p>
                      <div style={{display:'flex',flexDirection:'column',gap:4,maxHeight:180,overflowY:'auto'}}>
                        {settlementResult.openWinners.map((w:any,i:number)=>(
                          <div key={i} style={{display:'grid',gridTemplateColumns:'1fr auto auto',gap:8,alignItems:'center',padding:'6px 10px',background:'rgba(46,204,113,0.06)',border:'1px solid rgba(46,204,113,0.15)',borderRadius:8,fontSize:11}}>
                            <div>
                              <span style={{fontWeight:700,color:'var(--White)'}}>{w.name}</span>
                              <span style={{color:'var(--Secondary)',marginLeft:6,fontSize:10}}>{w.email}</span>
                            </div>
                            <span style={{color:'var(--Secondary)',fontFamily:'monospace'}}>{w.betType} · {w.betValue}</span>
                            <span style={{color:'#2ECC71',fontWeight:700}}>+₹{(w.wonAmount??0).toLocaleString()}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {/* Close 3-Card Winners */}
                  {settlementResult.closeWinners?.length > 0 && (
                    <div style={{marginTop:12,borderTop:'1px solid rgba(52,152,219,0.2)',paddingTop:12}}>
                      <p style={{fontSize:11,fontWeight:700,color:'#3498DB',textTransform:'uppercase',marginBottom:8}}>🔴 Close 3-Card Winners ({settlementResult.closeWinners.length})</p>
                      <div style={{display:'flex',flexDirection:'column',gap:4,maxHeight:180,overflowY:'auto'}}>
                        {settlementResult.closeWinners.map((w:any,i:number)=>(
                          <div key={i} style={{display:'grid',gridTemplateColumns:'1fr auto auto',gap:8,alignItems:'center',padding:'6px 10px',background:'rgba(52,152,219,0.06)',border:'1px solid rgba(52,152,219,0.15)',borderRadius:8,fontSize:11}}>
                            <div>
                              <span style={{fontWeight:700,color:'var(--White)'}}>{w.name}</span>
                              <span style={{color:'var(--Secondary)',marginLeft:6,fontSize:10}}>{w.email}</span>
                            </div>
                            <span style={{color:'var(--Secondary)',fontFamily:'monospace'}}>{w.betType} · {w.betValue}</span>
                            <span style={{color:'#3498DB',fontWeight:700}}>+₹{(w.wonAmount??0).toLocaleString()}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {/* No 3-card winners message */}
                  {!settlementResult.openWinners?.length && !settlementResult.closeWinners?.length && (
                    <p style={{fontSize:12,color:'var(--Secondary)',marginTop:10,textAlign:'center'}}>No 3-card patti winners this round</p>
                  )}
                </div>
              )}

              {/* Declare Result */}
              <div style={{ ...card, padding:22 }}>
                <h4 style={{ fontWeight:900, fontSize:17, marginBottom:6 }}>Declare Result</h4>
                <p style={{ color:'var(--Secondary)', fontSize:12, marginBottom:18 }}>All pending bets are settled instantly</p>
                <div style={{ display:'flex', flexDirection:'column', gap:14 }}>
                  <div>
                    <label style={label}>Select Market</label>
                    <select value={mResult.marketId} style={{width:'100%',padding:'11px 14px',borderRadius:10,background:'var(--Bg-3)',border:'1px solid var(--Border-2)',color:'var(--White)',fontSize:14,outline:'none',appearance:'auto'}} onChange={e=>{
                      const mid = e.target.value;
                      // Find market's today result and auto-fill open patti if declared
                      const mkt = data.markets.find((m:any)=>m.id===mid);
                      const todayResult = mkt?.results?.[0];
                      setMResult({
                        marketId: mid,
                        openPatti: todayResult?.openPatti ?? '',
                        closePatti: todayResult?.closePatti ?? '',
                      });
                      setSuggest(null);
                      setPayoutPreview(null);
                    }} style={{...inp,appearance:'none',color:'var(--White)',background:'var(--Bg-3)'}}>
                      <option value="">— Select market —</option>
                      {data.markets.map((m:any)=><option key={m.id} value={m.id}>{m.name}</option>)}
                    </select>
                  </div>
                  <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:10 }}>
                    <div>
                      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:4}}>
                        <label style={label}>Open Patti</label>
                        <div style={{display:'flex',gap:4}}>
                          <button type="button" onClick={async()=>{
                            if(!mResult.marketId){toast.error('Select market first');return;}
                            setSuggestLoading(true); setSuggest(null);
                            const d=await authFetch(`/api/admin/markets-suggest?marketId=${mResult.marketId}&step=open`).then(r=>r.json());
                            setSuggest(d); setSuggestLoading(false);
                          }} style={{padding:'2px 8px',borderRadius:6,border:'1px solid rgba(46,204,113,0.3)',background:'rgba(46,204,113,0.08)',color:'#2ECC71',fontSize:10,cursor:'pointer',fontWeight:700}}>
                            {suggestLoading?'...':'🔍 Safest'}
                          </button>
                          <button type="button" onClick={()=>{const r=()=>Math.floor(Math.random()*10);setMResult(p=>({...p,openPatti:`${r()}${r()}${r()}`}));}} style={{padding:'2px 8px',borderRadius:6,border:'1px solid rgba(255,203,82,0.3)',background:'rgba(255,203,82,0.08)',color:'#ffcb52',fontSize:10,cursor:'pointer',fontWeight:700}}>🎲</button>
                        </div>
                      </div>
                      <input placeholder="e.g. 123" maxLength={3} value={mResult.openPatti} 
                        readOnly={!!(data.markets.find((m:any)=>m.id===mResult.marketId)?.results?.[0]?.openPatti)}
                        onChange={async e=>{
                        try {
                          const v=e.target.value.replace(/\D/g,'');
                          setMResult(p=>({...p,openPatti:v}));
                          if(v.length===3 && mResult.marketId){
                            const cp=mResult.closePatti?.length===3?mResult.closePatti:'000';
                            const d=await authFetch(`/api/admin/markets?check=1&marketId=${mResult.marketId}&openPatti=${v}&closePatti=${cp}`).then(r=>r.json()).catch(()=>null);
                            if(d && !d.error) setPayoutPreview({payout:d.totalPayout,collected:d.totalBets,winners:d.winnerCount,safe:d.isSafe,winnersList:d.winners??[]});
                          } else setPayoutPreview(null);
                        } catch(e) { console.error(e); }
                      }} style={{...inp,fontFamily:'monospace',fontSize:22,textAlign:'center',fontWeight:900}}/>
                    </div>
                    <div>
                      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:4}}>
                        <label style={label}>Close Patti</label>
                        <div style={{display:'flex',gap:4}}>
                          <button type="button" onClick={async()=>{
                            if(!mResult.marketId){toast.error('Select market first');return;}
                            if(!mResult.openPatti||mResult.openPatti.length!==3){toast.error('Enter Open Patti first');return;}
                            setSuggestLoading(true); setSuggest(null);
                            const d=await authFetch(`/api/admin/markets-suggest?marketId=${mResult.marketId}&step=close&openPatti=${mResult.openPatti}`).then(r=>r.json());
                            setSuggest({...d, forClose:true}); setSuggestLoading(false);
                          }} style={{padding:'2px 8px',borderRadius:6,border:'1px solid rgba(46,204,113,0.3)',background:'rgba(46,204,113,0.08)',color:'#2ECC71',fontSize:10,cursor:'pointer',fontWeight:700}}>
                            {suggestLoading?'...':'🔍 Safest'}
                          </button>
                          <button type="button" onClick={()=>{const r=()=>Math.floor(Math.random()*10);setMResult(p=>({...p,closePatti:`${r()}${r()}${r()}`}));}} style={{padding:'2px 8px',borderRadius:6,border:'1px solid rgba(255,203,82,0.3)',background:'rgba(255,203,82,0.08)',color:'#ffcb52',fontSize:10,cursor:'pointer',fontWeight:700}}>🎲</button>
                        </div>
                      </div>
                      <input placeholder="e.g. 456" maxLength={3} value={mResult.closePatti} onChange={e=>setMResult({...mResult,closePatti:e.target.value.replace(/\D/g,'')})} style={{...inp,fontFamily:'monospace',fontSize:22,textAlign:'center',fontWeight:900}}/>
                    </div>
                  </div>

                  {/* Suggest results */}
                  {suggest && suggest.suggestions && (
                    <div style={{background:'rgba(46,204,113,0.06)',border:'1px solid rgba(46,204,113,0.3)',borderRadius:10,padding:14,marginBottom:10}}>
                      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:8}}>
                        <p style={{fontWeight:700,fontSize:13,color:'#2ECC71'}}>🔍 Top 5 Safest {suggest.forClose?'Close':'Open'} Pattis</p>
                        <button onClick={()=>setSuggest(null)} style={{background:'none',border:'none',color:'var(--Secondary)',cursor:'pointer',fontSize:16}}>×</button>
                      </div>
                      <p style={{fontSize:11,color:'var(--Secondary)',marginBottom:8}}>Collected: <strong style={{color:'#ffcb52'}}>₹{suggest.totalCollected?.toLocaleString()}</strong> · {suggest.totalBets} bets · Click to auto-fill</p>
                      {(suggest.suggestions??[]).slice(0,5).map((s:any,i:number)=>(
                        <div key={i} onClick={()=>{
                          if(suggest.forClose) setMResult(p=>({...p,closePatti:s.patti}));
                          else setMResult(p=>({...p,openPatti:s.patti}));
                          setSuggest(null);
                        }} style={{display:'flex',justifyContent:'space-between',alignItems:'center',padding:'6px 10px',background:'var(--Bg-3)',borderRadius:8,cursor:'pointer',marginBottom:4,border:'1px solid transparent'}}
                          onMouseEnter={e=>(e.currentTarget.style.borderColor='#2ECC71')}
                          onMouseLeave={e=>(e.currentTarget.style.borderColor='transparent')}>
                          <div style={{display:'flex',gap:10,alignItems:'center'}}>
                            <span style={{fontSize:10,color:'var(--Secondary)',fontWeight:700}}>#{i+1}</span>
                            <span style={{fontFamily:'monospace',fontWeight:900,fontSize:17}}>{s.patti}</span>
                            <span style={{fontSize:11,color:'var(--Secondary)'}}>Ank:{s.ank}</span>
                          </div>
                          <div style={{textAlign:'right'}}>
                            <span style={{fontSize:11,color:'#ef4444',fontWeight:700}}>Pay:₹{s.payout?.toLocaleString()}</span>
                            <span style={{fontSize:11,color:'#2ECC71',fontWeight:700,marginLeft:8}}>Profit:₹{s.profit?.toLocaleString()}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  {/* Real-time payout preview */}
                  {payoutPreview && mResult.openPatti.length===3 && (
                    <div style={{background:payoutPreview.safe?'rgba(46,204,113,0.08)':'rgba(239,68,68,0.08)',border:`1px solid ${payoutPreview.safe?'rgba(46,204,113,0.3)':'rgba(239,68,68,0.3)'}`,borderRadius:10,padding:'10px 14px',marginBottom:10}}>
                      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:10}}>
                        <span style={{fontSize:13,fontWeight:700,color:(payoutPreview.profit??0)>=0?'#2ECC71':'#ef4444'}}>
                          {(payoutPreview.profit??0)>=0?'✅ Safe to declare':'⚠️ High payout risk!'}
                          {payoutPreview.full?' (Full result)':' (Open side only)'}
                        </span>
                        <span style={{fontSize:11,color:'var(--Secondary)'}}>{payoutPreview.winners} winners</span>
                      </div>
                      {/* Financial summary */}
                      <div style={{display:'grid',gridTemplateColumns:isMobile?'1fr':'1fr 1fr 1fr',gap:8,marginBottom:8}}>
                        <div style={{background:'rgba(0,0,0,0.2)',borderRadius:8,padding:'8px 10px',textAlign:'center'}}>
                          <p style={{fontSize:10,color:'var(--Secondary)',fontWeight:700,textTransform:'uppercase',marginBottom:3}}>Collected</p>
                          <p style={{fontSize:14,fontWeight:900,color:'#3498DB'}}>₹{payoutPreview.collected?.toLocaleString()}</p>
                        </div>
                        <div style={{background:'rgba(0,0,0,0.2)',borderRadius:8,padding:'8px 10px',textAlign:'center'}}>
                          <p style={{fontSize:10,color:'var(--Secondary)',fontWeight:700,textTransform:'uppercase',marginBottom:3}}>Payout</p>
                          <p style={{fontSize:14,fontWeight:900,color:'#ef4444'}}>₹{payoutPreview.payout?.toLocaleString()}</p>
                        </div>
                        <div style={{background:(payoutPreview.profit??0)>=0?'rgba(46,204,113,0.15)':'rgba(239,68,68,0.15)',borderRadius:8,padding:'8px 10px',textAlign:'center',border:`1px solid ${(payoutPreview.profit??0)>=0?'rgba(46,204,113,0.3)':'rgba(239,68,68,0.3)'}`}}>
                          <p style={{fontSize:10,color:'var(--Secondary)',fontWeight:700,textTransform:'uppercase',marginBottom:3}}>{(payoutPreview.profit??0)>=0?'Profit':'Loss'}</p>
                          <p style={{fontSize:14,fontWeight:900,color:(payoutPreview.profit??0)>=0?'#2ECC71':'#ef4444'}}>
                            {(payoutPreview.profit??0)>=0?'+':'-'}₹{Math.abs(payoutPreview.profit??0).toLocaleString()}
                          </p>
                        </div>
                      </div>
                      <div style={{fontSize:11,color:'var(--Secondary)',marginTop:4}}>
                        {(payoutPreview.profit??0)>=0
                          ? `✅ Today profit: ₹${(payoutPreview.profit??0).toLocaleString()} after paying ${payoutPreview.winners} winner${payoutPreview.winners===1?'':'s'}`
                          : `⚠️ Today loss: ₹${Math.abs(payoutPreview.profit??0).toLocaleString()} — payout exceeds today's collection!`
                        }
                      </div>
                      {/* All-time market stats */}
                      {(payoutPreview.allTimeCollected??0) > 0 && (
                        <div style={{marginTop:10,borderTop:'1px solid rgba(255,255,255,0.08)',paddingTop:10}}>
                          <p style={{fontSize:10,color:'var(--Secondary)',fontWeight:700,textTransform:'uppercase',marginBottom:8}}>All-Time Market Stats</p>
                          <div style={{display:'grid',gridTemplateColumns:'1fr 1fr 1fr',gap:6}}>
                            <div style={{background:'rgba(0,0,0,0.2)',borderRadius:6,padding:'6px 8px',textAlign:'center'}}>
                              <p style={{fontSize:9,color:'var(--Secondary)',fontWeight:700,textTransform:'uppercase',marginBottom:2}}>Total Collected</p>
                              <p style={{fontSize:13,fontWeight:900,color:'#3498DB'}}>₹{(payoutPreview.allTimeCollected??0).toLocaleString()}</p>
                            </div>
                            <div style={{background:'rgba(0,0,0,0.2)',borderRadius:6,padding:'6px 8px',textAlign:'center'}}>
                              <p style={{fontSize:9,color:'var(--Secondary)',fontWeight:700,textTransform:'uppercase',marginBottom:2}}>Total Paid</p>
                              <p style={{fontSize:13,fontWeight:900,color:'#ef4444'}}>₹{(payoutPreview.allTimePaid??0).toLocaleString()}</p>
                            </div>
                            <div style={{background:(payoutPreview.allTimeProfit??0)>=0?'rgba(46,204,113,0.12)':'rgba(239,68,68,0.12)',borderRadius:6,padding:'6px 8px',textAlign:'center',border:`1px solid ${(payoutPreview.allTimeProfit??0)>=0?'rgba(46,204,113,0.3)':'rgba(239,68,68,0.3)'}`}}>
                              <p style={{fontSize:9,color:'var(--Secondary)',fontWeight:700,textTransform:'uppercase',marginBottom:2}}>Net Profit</p>
                              <p style={{fontSize:13,fontWeight:900,color:(payoutPreview.allTimeProfit??0)>=0?'#2ECC71':'#ef4444'}}>
                                {(payoutPreview.allTimeProfit??0)>=0?'+':'-'}₹{Math.abs(payoutPreview.allTimeProfit??0).toLocaleString()}
                              </p>
                            </div>
                          </div>
                        </div>
                      )}
                      {payoutPreview.winnersList?.length > 0 && (
                        <div style={{marginTop:10,borderTop:'1px solid rgba(255,255,255,0.08)',paddingTop:10}}>
                          <p style={{fontSize:11,fontWeight:700,color:'var(--Secondary)',marginBottom:6}}>Winners if you declare this:</p>
                          <div style={{maxHeight:150,overflowY:'auto',display:'flex',flexDirection:'column',gap:4}}>
                            {payoutPreview.winnersList.map((w:any,i:number)=>(
                              <div key={i} style={{display:'flex',justifyContent:'space-between',fontSize:11,padding:'4px 8px',background:'var(--Bg-3)',borderRadius:6}}>
                                <span style={{color:'var(--White)',fontWeight:600}}>{w.name}</span>
                                <span style={{color:'var(--Secondary)'}}>{w.betType} {w.betValue} ({w.session})</span>
                                <span style={{color:'#ef4444',fontWeight:700}}>-₹{w.winAmount?.toLocaleString()}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                  {/* Live preview */}
                  {mResult.openPatti.length===3 && mResult.closePatti.length===3 && (
                    <div style={{ background:'rgba(255,203,82,0.08)', border:'1px solid rgba(255,203,82,0.25)', borderRadius:10, padding:'12px 16px' }}>
                      {[['Open',mResult.openPatti],['Close',mResult.closePatti]].map(([s,p])=>(
                        <div key={s} style={{ display:'flex', justifyContent:'space-between', marginBottom:4, fontSize:13 }}>
                          <span style={{ color:'var(--Secondary)' }}>{s} Ank</span>
                          <span style={{ fontFamily:'monospace', fontWeight:700, color:'#ffcb52' }}>{p} → {ank(p as string)}</span>
                        </div>
                      ))}
                      <div style={{ display:'flex', justifyContent:'space-between', paddingTop:8, borderTop:'1px solid rgba(255,255,255,0.08)', marginTop:4 }}>
                        <span style={{ color:'var(--Secondary)', fontSize:13 }}>Jodi</span>
                        <span style={{ fontFamily:'monospace', fontWeight:900, fontSize:24, color:'#ffcb52' }}>{ank(mResult.openPatti)}{ank(mResult.closePatti)}</span>
                      </div>
                    </div>
                  )}

                  <div style={{display:'flex',gap:6,background:'var(--Bg-3)',borderRadius:10,padding:4,border:'1px solid var(--Border)',marginBottom:4}}>
                    {(['OPEN','CLOSE'] as const).map(s=>(
                      <button key={s} onClick={()=>setDeclareStage(s)} style={{flex:1,padding:'8px 12px',borderRadius:7,border:'none',cursor:'pointer',background:declareStage===s?'linear-gradient(270deg,#fe8c45,#ca2826)':'transparent',color:declareStage===s?'#fff':'var(--Secondary)',fontWeight:700,fontSize:12}}>
                        {s==='OPEN'?'Step 1: Declare Open':'Step 2: Declare Close'}
                      </button>
                    ))}
                  </div>
                  {declareStage==='OPEN' && (
                    <button onClick={()=>{
                      if(!mResult.marketId||mResult.openPatti.length!==3){toast.error('Select market and enter 3-digit Open Patti');return;}
                      setMLoading(true);
                      authFetch('/api/admin/markets',{method:'POST',body:JSON.stringify({action:'declare_open',marketId:mResult.marketId,openPatti:mResult.openPatti})})
                        .then(r=>r.json()).then(d=>{if(d.ok){toast.success(`✓ Open declared! Ank: ${d.openAnk}`);setDeclareStage('CLOSE');load();}else toast.error(d.error??'Failed');})
                        .finally(()=>setMLoading(false));
                    }} disabled={mLoading} style={{width:'100%',height:50,borderRadius:12,border:'none',cursor:'pointer',background:'linear-gradient(270deg,#fe8c45,#ca2826)',color:'#fff',fontWeight:900,fontSize:15,opacity:mLoading?0.6:1}}>
                      {mLoading?'Declaring Open...':'Declare Open Patti → Settle Open-side Bets'}
                    </button>
                  )}
                  {declareStage==='CLOSE' && (
                    <button onClick={()=>{
                      if(!mResult.marketId||mResult.closePatti.length!==3){toast.error('Select market and enter 3-digit Close Patti');return;}
                      setMLoading(true);
                      authFetch('/api/admin/markets',{method:'POST',body:JSON.stringify({action:'declare_close',marketId:mResult.marketId,closePatti:mResult.closePatti})})
                        .then(r=>r.json()).then(d=>{if(d.ok){toast.success(`✓ Close declared! Jodi: ${d.jodi}`);setMResult({marketId:'',openPatti:'',closePatti:''});setDeclareStage('OPEN');load();}else toast.error(d.error??'Failed');})
                        .finally(()=>setMLoading(false));
                    }} disabled={mLoading} style={{width:'100%',height:50,borderRadius:12,border:'none',cursor:'pointer',background:'linear-gradient(270deg,#3498DB,#1a5276)',color:'#fff',fontWeight:900,fontSize:15,opacity:mLoading?0.6:1}}>
                      {mLoading?'Declaring Close...':'Declare Close Patti → Settle Jodi + Close + Sangam'}
                    </button>
                  )}
                  <p style={{fontSize:11,color:'var(--Secondary)',textAlign:'center',marginTop:4}}>Step 1 at open time · Step 2 at close time</p>
                </div>
              </div>
            </div>
          )}

          {/* ── SPIN WHEEL ── */}
          {tab==='spin' && (
            <div style={{ display:'grid', gridTemplateColumns:isMobile?'1fr':'380px 1fr', gap:20, alignItems:'start' }}>

              {/* Config */}
              <div style={{ ...card, padding:22 }}>
                <h3 style={{ fontWeight:900, fontSize:18, marginBottom:6 }}>Spin Config</h3>
                <p style={{ color:'var(--Secondary)', fontSize:12, marginBottom:18 }}>Cost per spin and free spin interval</p>
                <div style={{ display:'flex', flexDirection:'column', gap:12 }}>
                  <div>
                    <label style={label}>Cost Per Spin (Coins)</label>
                    <input type="number" min={1} value={sForm.costPerSpin} onChange={e=>setSForm({...sForm,costPerSpin:e.target.value})} style={inp}/>
                    <p style={{ fontSize:11, color:'var(--Secondary)', marginTop:4 }}>1 Coin = ₹1 INR</p>
                  </div>
                  <div>
                    <label style={label}>Free Spin Every N Spins</label>
                    <input type="number" min={2} value={sForm.freeSpinInterval} onChange={e=>setSForm({...sForm,freeSpinInterval:e.target.value})} style={inp}/>
                  </div>
                  <div style={{ background:'rgba(255,203,82,0.08)', border:'1px solid rgba(255,203,82,0.2)', borderRadius:10, padding:'12px 14px', fontSize:13 }}>
                    <div style={{ display:'flex', justifyContent:'space-between', marginBottom:4 }}><span style={{ color:'var(--Secondary)' }}>Cost per spin</span><span style={{ fontWeight:700 }}>₹{sForm.costPerSpin}</span></div>
                    <div style={{ display:'flex', justifyContent:'space-between' }}><span style={{ color:'var(--Secondary)' }}>Free spin</span><span style={{ fontWeight:700, color:'#2ECC71' }}>Every {sForm.freeSpinInterval}th</span></div>
                  </div>
                  <button onClick={saveSpinConfig} disabled={sLoading} style={{ width:'100%', height:46, borderRadius:12, border:'none', cursor:'pointer', background:'linear-gradient(270deg,#fe8c45,#ca2826)', color:'#fff', fontWeight:900, fontSize:14, opacity:sLoading?0.6:1 }}>
                    {sLoading?' Saving...':'Save Config'}
                  </button>
                </div>

                {/* Add new segment */}
                <div style={{ marginTop:20, paddingTop:20, borderTop:'1px solid var(--Border)' }}>
                  <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:12 }}>
                    <h4 style={{ fontWeight:700, fontSize:15 }}>+ Add Segment</h4>
                    <div style={{ fontSize:12, fontWeight:700, padding:'2px 10px', borderRadius:999,
                      background: segTotal===100?'rgba(46,204,113,0.15)': segTotal>100?'rgba(239,68,68,0.15)':'rgba(255,203,82,0.15)',
                      color: segTotal===100?'#2ECC71': segTotal>100?'#ef4444':'#ffcb52'
                    }}>Total: {segTotal}%</div>
                  </div>
                  <div style={{ display:'flex', flexDirection:'column', gap:10 }}>
                    <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:8 }}>
                      <div><label style={label}>Label</label><input placeholder="₹500" value={newSeg.label} onChange={e=>setNewSeg({...newSeg,label:e.target.value})} style={inp}/></div>
                      <div><label style={label}>Coins Won</label><input type="number" placeholder="500" value={newSeg.coins} onChange={e=>setNewSeg({...newSeg,coins:e.target.value})} style={inp}/></div>
                      <div><label style={label}>Probability %</label><input type="number" placeholder="10" value={newSeg.probability} onChange={e=>setNewSeg({...newSeg,probability:e.target.value})} style={inp}/></div>
                      <div><label style={label}>Color</label>
                        <div style={{ display:'flex', gap:6, alignItems:'center' }}>
                          <input type="color" value={newSeg.color} onChange={e=>setNewSeg({...newSeg,color:e.target.value})} style={{ width:46, height:36, borderRadius:8, border:'1px solid var(--Border)', cursor:'pointer', padding:2, background:'var(--Bg-3)' }}/>
                          <input value={newSeg.color} onChange={e=>setNewSeg({...newSeg,color:e.target.value})} style={{...inp, fontFamily:'monospace', fontSize:12}}/>
                        </div>
                      </div>
                    </div>
                    <button onClick={addSegment} disabled={segTotal>=100} style={{ width:'100%', height:40, borderRadius:10, border:'none', cursor:segTotal>=100?'not-allowed':'pointer', background:segTotal>=100?'var(--Bg-3)':'linear-gradient(270deg,#fe8c45,#ca2826)', color:'#fff', fontWeight:700, fontSize:13, opacity:segTotal>=100?0.5:1 }}>
                      {segTotal>=100?'Total is 100% — delete a segment first':'+ Add Segment'}
                    </button>
                    <button onClick={resetSegments} style={{ width:'100%', height:36, borderRadius:10, border:'1px solid rgba(239,68,68,0.3)', background:'rgba(239,68,68,0.06)', color:'#ef4444', fontSize:12, cursor:'pointer', fontWeight:600 }}>
                      Reset to Defaults
                    </button>
                  </div>
                </div>
              </div>

              {/* Editable segments list */}
              <div style={card}>
                <div style={{ padding:'16px 20px', borderBottom:'1px solid var(--Border)', background:'rgba(0,0,0,0.15)', display:'flex', justifyContent:'space-between', alignItems:'center' }}>
                  <div>
                    <h4 style={{ fontWeight:700, fontSize:16 }}>Wheel Segments</h4>
                    <p style={{ color:'var(--Secondary)', fontSize:12, marginTop:4 }}>Edit label, coins won, probability % and color</p>
                  </div>
                  <div style={{ fontSize:13, color:'var(--Secondary)' }}>{segments.length} segments · <span style={{ color: segTotal===100?'#2ECC71':'#ffcb52' }}>{segTotal}% total</span></div>
                </div>

                {segments.length===0 ? (
                  <div style={{ padding:'40px 20px', textAlign:'center', color:'var(--Secondary)' }}>
                    <div style={{ fontSize:36, marginBottom:8 }}></div>
                    No segments yet. Add one or reset to defaults.
                  </div>
                ) : (
                  <table style={{ width:'100%', borderCollapse:'collapse' }}>
                    <thead><tr style={{ background:'rgba(0,0,0,0.2)' }}>
                      {['Color','Label','Coins Won','Probability','Actions'].map(h=>(
                        <th key={h} style={{ padding:'10px 14px', textAlign:'left', fontSize:10, fontWeight:700, color:'var(--Secondary)', textTransform:'uppercase' }}>{h}</th>
                      ))}
                    </tr></thead>
                    <tbody>
                      {segments.map((s:any)=>(
                        <React.Fragment key={s.id}>
                        <tr style={{ borderBottom: editSeg?.id===s.id?'none':'1px solid rgba(255,255,255,0.03)' }}>
                          <td style={{ padding:'12px 14px' }}>
                            <div style={{ width:20, height:20, borderRadius:'50%', background:s.color, border:'2px solid rgba(255,255,255,0.2)', cursor:'pointer' }}
                              onClick={()=>setEditSeg(editSeg?.id===s.id?null:{...s})}/>
                          </td>
                          <td style={{ padding:'12px 14px', fontWeight:700, fontSize:14 }}>{s.label}</td>
                          <td style={{ padding:'12px 14px' }}>
                            <span style={{ color:'#2ECC71', fontWeight:700 }}>{s.coins > 0 ? `+${s.coins.toLocaleString()}` : '—'}</span>
                          </td>
                          <td style={{ padding:'12px 14px' }}>
                            <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                              <div style={{ height:6, width:80, background:'var(--Bg-3)', borderRadius:999, overflow:'hidden' }}>
                                <div style={{ height:'100%', width:`${Math.min(s.probability,100)}%`, background:s.color, borderRadius:999 }}/>
                              </div>
                              <span style={{ fontWeight:700, fontSize:13 }}>{s.probability}%</span>
                            </div>
                          </td>
                          <td style={{ padding:'12px 14px' }}>
                            <div style={{ display:'flex', gap:6 }}>
                              <button onClick={()=>setEditSeg(editSeg?.id===s.id?null:{...s})} style={{ padding:'4px 10px', borderRadius:6, border:`1px solid ${editSeg?.id===s.id?'#fe8c45':'var(--Border)'}`, background:editSeg?.id===s.id?'rgba(254,140,69,0.1)':'transparent', color:editSeg?.id===s.id?'#fe8c45':'var(--Secondary)', fontSize:11, cursor:'pointer' }}>
                                {editSeg?.id===s.id?'Cancel':'Edit'}
                              </button>
                              <button onClick={()=>deleteSegment(s.id,s.label)} style={{ padding:'4px 10px', borderRadius:6, border:'1px solid rgba(239,68,68,0.3)', background:'rgba(239,68,68,0.1)', color:'#ef4444', fontSize:11, cursor:'pointer' }}>Del</button>
                            </div>
                          </td>
                        </tr>
                        {editSeg?.id===s.id && (
                          <tr style={{ borderBottom:'1px solid rgba(255,255,255,0.03)' }}>
                            <td colSpan={5} style={{ padding:'12px 16px', background:'rgba(254,140,69,0.04)', borderTop:'1px dashed rgba(254,140,69,0.2)' }}>
                              <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr 1fr 1fr auto', gap:10, alignItems:'end' }}>
                                <div>
                                  <label style={{ fontSize:10, fontWeight:700, color:'var(--Secondary)', display:'block', marginBottom:4 }}>Label</label>
                                  <input value={editSeg.label} onChange={e=>setEditSeg({...editSeg,label:e.target.value})} style={{ width:'100%', padding:'8px 10px', borderRadius:8, background:'var(--Bg-3)', border:'1px solid var(--Border-2)', color:'#fff', fontSize:13, outline:'none' }}/>
                                </div>
                                <div>
                                  <label style={{ fontSize:10, fontWeight:700, color:'var(--Secondary)', display:'block', marginBottom:4 }}>Coins Won</label>
                                  <input type="number" value={editSeg.coins} onChange={e=>setEditSeg({...editSeg,coins:e.target.value})} style={{ width:'100%', padding:'8px 10px', borderRadius:8, background:'var(--Bg-3)', border:'1px solid var(--Border-2)', color:'#fff', fontSize:13, outline:'none' }}/>
                                </div>
                                <div>
                                  <label style={{ fontSize:10, fontWeight:700, color:'var(--Secondary)', display:'block', marginBottom:4 }}>Probability %</label>
                                  <input type="number" min={1} max={100} value={editSeg.probability} onChange={e=>setEditSeg({...editSeg,probability:Number(e.target.value)})} style={{ width:'100%', padding:'8px 10px', borderRadius:8, background:'var(--Bg-3)', border:'1px solid var(--Border-2)', color:'#fff', fontSize:13, outline:'none' }}/>
                                </div>
                                <div>
                                  <label style={{ fontSize:10, fontWeight:700, color:'var(--Secondary)', display:'block', marginBottom:4 }}>Color</label>
                                  <div style={{ display:'flex', gap:6 }}>
                                    <input type="color" value={editSeg.color} onChange={e=>setEditSeg({...editSeg,color:e.target.value})} style={{ width:36, height:34, borderRadius:6, border:'1px solid var(--Border)', cursor:'pointer', padding:2, background:'var(--Bg-3)' }}/>
                                    <input value={editSeg.color} onChange={e=>setEditSeg({...editSeg,color:e.target.value})} style={{ flex:1, padding:'8px 8px', borderRadius:8, background:'var(--Bg-3)', border:'1px solid var(--Border-2)', color:'#fff', fontSize:11, fontFamily:'monospace', outline:'none' }}/>
                                  </div>
                                </div>
                                <button onClick={saveSegment} style={{ height:36, padding:'0 18px', borderRadius:8, border:'none', background:'linear-gradient(270deg,#fe8c45,#ca2826)', color:'#fff', fontWeight:700, fontSize:12, cursor:'pointer' }}>
                                  Save
                                </button>
                              </div>
                            </td>
                          </tr>
                        )}
                        </React.Fragment>
                      ))}
                    </tbody>
                  </table>
                )}

                {segTotal!==100 && segments.length>0 && (
                  <div style={{ padding:'12px 20px', background:'rgba(255,203,82,0.06)', borderTop:'1px solid rgba(255,203,82,0.2)', fontSize:12, color:'#ffcb52' }}>
                    ! Probabilities total {segTotal}% — must equal exactly 100% for fair wheel
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ── UPI POOL ── */}
          {tab==='upi' && (
            <div style={{ display:'grid', gridTemplateColumns:isMobile?'1fr':'1fr 360px', gap:20, alignItems:'start' }}>
              <div style={card}>
                <div style={{ padding:'16px 20px', borderBottom:'1px solid var(--Border)', background:'rgba(0,0,0,0.15)' }}>
                  <h3 style={{ fontWeight:900, fontSize:19 }}>UPI Pool</h3>
                  <p style={{ color:'var(--Secondary)', fontSize:12, marginTop:4 }}>Auto-rotates when transaction limit is reached</p>
                </div>
                {data.upis.length===0 ? (
                  <div style={{ padding:'60px 20px', textAlign:'center', color:'var(--Secondary)' }}>
                    <div style={{ fontSize:40, marginBottom:12 }}></div>No UPIs yet — add one →
                  </div>
                ) : (
                  <table style={{ width:'100%', borderCollapse:'collapse', tableLayout:'fixed' }}>
                    <thead><tr style={{ background:'rgba(0,0,0,0.2)' }}>
                      {[['UPI ID','40%'],['Label','20%'],['Txns','10%'],['Priority','10%'],['Status','10%'],['Actions','10%']].map(([h,w])=>(
                        <th key={h} style={{ padding:'10px 14px', textAlign:'left', fontSize:10, fontWeight:700, color:'var(--Secondary)', textTransform:'uppercase', width:w, overflow:'hidden' }}>{h}</th>
                      ))}
                    </tr></thead>
                    <tbody>
                      {data.upis.map((u:any)=>(
                        <React.Fragment key={u.id}>
                        <tr style={{ borderBottom: editUpi?.id===u.id?'none':'1px solid rgba(255,255,255,0.03)' }}>
                          <td style={{ padding:'12px 14px', fontFamily:'monospace', fontWeight:700, fontSize:12, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap', maxWidth:0 }} title={u.upiId}>{u.upiId}</td>
                          <td style={{ padding:'12px 14px', color:'var(--Secondary)', fontSize:12, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap', maxWidth:0 }} title={u.label}>{u.label}</td>
                          <td style={{ padding:'12px 14px', fontSize:12 }}>
                            <span style={{ color:(u.currentTxnCount??0)>=u.transactionLimit?'#ef4444':'#fff' }}>{u.currentTxnCount??0}/{u.transactionLimit}</span>
                          </td>
                          <td style={{ padding:'12px 14px', fontSize:12 }}>{u.priority}</td>
                          <td style={{ padding:'12px 14px' }}>
                            <span style={{ padding:'2px 8px', borderRadius:999, fontSize:10, fontWeight:700,
                              background:u.isActive?'rgba(46,204,113,0.15)':'rgba(239,68,68,0.15)',
                              color:u.isActive?'#2ECC71':'#ef4444'}}>{u.isActive?'ACTIVE':'PAUSED'}</span>
                          </td>
                          <td style={{ padding:'8px 14px' }}>
                            <div style={{ display:'flex', gap:4, flexWrap:'wrap' }}>
                              <button onClick={()=>setEditUpi(editUpi?.id===u.id?null:{...u})} style={{ padding:'3px 8px', borderRadius:6, border:`1px solid ${editUpi?.id===u.id?'#fe8c45':'var(--Border)'}`, background:editUpi?.id===u.id?'rgba(254,140,69,0.1)':'transparent', color:editUpi?.id===u.id?'#fe8c45':'var(--Secondary)', fontSize:10, cursor:'pointer', whiteSpace:'nowrap' }}>
                                {editUpi?.id===u.id?'Cancel':'Edit'}
                              </button>
                              <button onClick={()=>toggleUpi(u.id,u.isActive)} style={{ padding:'3px 8px', borderRadius:6, border:'1px solid var(--Border)', background:'transparent', color:'var(--Secondary)', fontSize:10, cursor:'pointer', whiteSpace:'nowrap' }}>
                                {u.isActive?'Pause':'Resume'}
                              </button>
                              <button onClick={()=>deleteUpi(u.id)} style={{ padding:'3px 8px', borderRadius:6, border:'1px solid rgba(239,68,68,0.3)', background:'rgba(239,68,68,0.1)', color:'#ef4444', fontSize:10, cursor:'pointer' }}>Del</button>
                            </div>
                          </td>
                        </tr>
                        {editUpi?.id===u.id && (
                          <tr style={{ borderBottom:'1px solid rgba(255,255,255,0.03)' }}>
                            <td colSpan={6} style={{ padding:'12px 16px', background:'rgba(254,140,69,0.04)', borderTop:'1px dashed rgba(254,140,69,0.2)' }}>
                              <div style={{ display:'grid', gridTemplateColumns:'2fr 1fr 1fr 1fr auto', gap:10, alignItems:'end' }}>
                                <div>
                                  <label style={{ fontSize:10, fontWeight:700, color:'var(--Secondary)', display:'block', marginBottom:4 }}>UPI ID</label>
                                  <input value={editUpi.upiId} onChange={e=>setEditUpi({...editUpi,upiId:e.target.value})} style={{ width:'100%', padding:'8px 10px', borderRadius:8, background:'var(--Bg-3)', border:'1px solid var(--Border-2)', color:'#fff', fontSize:13, fontFamily:'monospace', outline:'none' }}/>
                                </div>
                                <div>
                                  <label style={{ fontSize:10, fontWeight:700, color:'var(--Secondary)', display:'block', marginBottom:4 }}>Label</label>
                                  <input value={editUpi.label} onChange={e=>setEditUpi({...editUpi,label:e.target.value})} style={{ width:'100%', padding:'8px 10px', borderRadius:8, background:'var(--Bg-3)', border:'1px solid var(--Border-2)', color:'#fff', fontSize:13, outline:'none' }}/>
                                </div>
                                <div>
                                  <label style={{ fontSize:10, fontWeight:700, color:'var(--Secondary)', display:'block', marginBottom:4 }}>Txn Limit</label>
                                  <input type="number" value={editUpi.transactionLimit} onChange={e=>setEditUpi({...editUpi,transactionLimit:e.target.value})} style={{ width:'100%', padding:'8px 10px', borderRadius:8, background:'var(--Bg-3)', border:'1px solid var(--Border-2)', color:'#fff', fontSize:13, outline:'none' }}/>
                                </div>
                                <div>
                                  <label style={{ fontSize:10, fontWeight:700, color:'var(--Secondary)', display:'block', marginBottom:4 }}>Priority</label>
                                  <input type="number" value={editUpi.priority} onChange={e=>setEditUpi({...editUpi,priority:e.target.value})} style={{ width:'100%', padding:'8px 10px', borderRadius:8, background:'var(--Bg-3)', border:'1px solid var(--Border-2)', color:'#fff', fontSize:13, outline:'none' }}/>
                                </div>
                                <button onClick={saveEditUpi} disabled={uLoading} style={{ height:36, padding:'0 20px', borderRadius:8, border:'none', background:'linear-gradient(270deg,#fe8c45,#ca2826)', color:'#fff', fontWeight:700, fontSize:12, cursor:'pointer' }}>
                                  {uLoading?'...':'Save'}
                                </button>
                              </div>
                            </td>
                          </tr>
                        )}
                        </React.Fragment>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              <div style={{ ...card, padding:22 }}>
                <h4 style={{ fontWeight:900, fontSize:17, marginBottom:18 }}>+ Add UPI</h4>
                <div style={{ display:'flex', flexDirection:'column', gap:12 }}>
                  <div><label style={label}>UPI ID</label><input placeholder="name@paytm" value={uForm.upiId} onChange={e=>setUForm({...uForm,upiId:e.target.value})} style={inp}/></div>
                  <div><label style={label}>Label</label><input placeholder="Primary / Backup 1" value={uForm.label} onChange={e=>setUForm({...uForm,label:e.target.value})} style={inp}/></div>
                  <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:10 }}>
                    <div><label style={label}>Txn Limit</label><input type="number" value={uForm.limit} onChange={e=>setUForm({...uForm,limit:e.target.value})} style={inp}/></div>
                    <div><label style={label}>Priority</label><input type="number" value={uForm.priority} onChange={e=>setUForm({...uForm,priority:e.target.value})} style={inp}/></div>
                  </div>
                  <button onClick={addUpi} disabled={uLoading} style={{ width:'100%', height:46, borderRadius:12, border:'none', cursor:'pointer', background:'linear-gradient(270deg,#fe8c45,#ca2826)', color:'#fff', fontWeight:900, fontSize:14, opacity:uLoading?0.6:1 }}>
                    {uLoading ? ' Adding...' : '+ Add UPI to Pool'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ── USERS ── */}
          {tab==='users' && (
            <div>
              <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:20,flexWrap:'wrap',gap:12}}>
                <div><h3 style={{fontWeight:900,fontSize:22}}>All Users</h3><p style={{color:'var(--Secondary)',fontSize:13,marginTop:4}}>Total: {userTotal.toLocaleString()}</p></div>
              </div>
              <div style={{display:'flex',gap:10,marginBottom:16}}>
                <input placeholder="Search by name, email or phone..." value={userSearch} onChange={e=>setUserSearch(e.target.value)} style={{...inp,flex:1}}
                  onKeyDown={e=>{if(e.key==='Enter'){setUserLoading(true);authFetch(`/api/admin/users?search=${userSearch}&limit=50`).then(r=>r.json()).then(d=>{if(d.users){setAllUsers(d.users);setUserTotal(d.total??0);}}).finally(()=>setUserLoading(false));}}}/>
                <button onClick={()=>{setUserLoading(true);authFetch(`/api/admin/users?search=${userSearch}&limit=50`).then(r=>r.json()).then(d=>{if(d.users){setAllUsers(d.users);setUserTotal(d.total??0);}else toast.error(d.error??'Failed');}).finally(()=>setUserLoading(false));}} disabled={userLoading} style={{padding:'11px 20px',borderRadius:10,border:'none',background:'linear-gradient(270deg,#fe8c45,#ca2826)',color:'#fff',fontWeight:700,cursor:'pointer'}}>{userLoading?'...':'Search'}</button>
                <button onClick={()=>{setUserLoading(true);authFetch('/api/admin/users?limit=50').then(r=>r.json()).then(d=>{if(d.users){setAllUsers(d.users);setUserTotal(d.total??0);}}).finally(()=>setUserLoading(false));}} style={{padding:'11px 20px',borderRadius:10,border:'1px solid var(--Border)',background:'var(--Bg-2)',color:'var(--Secondary)',fontWeight:700,cursor:'pointer'}}>Load All</button>
              </div>

              {selectedUser && userActivity && (
                <div style={{position:'fixed',inset:0,zIndex:9999,background:'rgba(0,0,0,0.85)',display:'flex',alignItems:'center',justifyContent:'center',padding:20}} onClick={()=>{setSelectedUser(null);setUserActivity(null);}}>
                  <div style={{background:'var(--Bg-2)',borderRadius:20,width:'100%',maxWidth:700,maxHeight:'85vh',overflow:'auto',border:'1px solid var(--Border)'}} onClick={e=>e.stopPropagation()}>
                    <div style={{padding:'20px 24px',borderBottom:'1px solid var(--Border)',display:'flex',justifyContent:'space-between',alignItems:'center'}}>
                      <div><h3 style={{fontWeight:900,fontSize:20}}>{selectedUser.name}</h3><p style={{color:'var(--Secondary)',fontSize:13}}>{selectedUser.email}</p></div>
                      <button onClick={()=>{setSelectedUser(null);setUserActivity(null);}} style={{background:'none',border:'none',color:'var(--Secondary)',fontSize:22,cursor:'pointer'}}>×</button>
                    </div>
                    <div style={{padding:24}}>
                      <div style={{display:'grid',gridTemplateColumns:'repeat(4,1fr)',gap:12,marginBottom:20}}>
                        {[{l:'Balance',v:`₹${userActivity.user?.wallet?.balance?.toLocaleString()??0}`,c:'#ffcb52'},{l:'Won',v:`₹${userActivity.user?.wallet?.totalWon?.toLocaleString()??0}`,c:'#2ECC71'},{l:'Deposited',v:`₹${userActivity.user?.wallet?.totalDeposit?.toLocaleString()??0}`,c:'#3498DB'},{l:'Withdrawn',v:`₹${userActivity.user?.wallet?.totalWithdraw?.toLocaleString()??0}`,c:'#ef4444'}].map(s=>(
                          <div key={s.l} style={{background:'var(--Bg-3)',borderRadius:12,padding:'12px 14px'}}><p style={{fontSize:10,color:'var(--Secondary)',fontWeight:700,textTransform:'uppercase',marginBottom:4}}>{s.l}</p><p style={{fontWeight:900,fontSize:16,color:s.c}}>{s.v}</p></div>
                        ))}
                      </div>
                      <div style={{display:'flex',gap:10,alignItems:'center',marginBottom:16,flexWrap:'wrap'}}>
                        <input type="number" placeholder="Adjust balance (+/-)" value={adjustAmt} onChange={e=>setAdjustAmt(e.target.value)} style={{...inp,width:200}}/>
                        <button onClick={()=>{if(!adjustAmt)return;authFetch('/api/admin/users',{method:'PATCH',body:JSON.stringify({userId:selectedUser.id,action:'adjust_balance',amount:parseInt(adjustAmt)})}).then(r=>r.json()).then(d=>{if(d.ok){toast.success('Balance adjusted!');setAdjustAmt('');}else toast.error(d.error??'Failed');});}} style={{padding:'11px 16px',borderRadius:10,border:'none',background:'linear-gradient(270deg,#fe8c45,#ca2826)',color:'#fff',fontWeight:700,cursor:'pointer'}}>Adjust</button>
                        <button onClick={()=>{authFetch('/api/admin/users',{method:'PATCH',body:JSON.stringify({userId:selectedUser.id,action:'toggle_block'})}).then(r=>r.json()).then(d=>{if(d.ok){toast.success(d.isActive?'Unblocked':'Blocked');setSelectedUser((p:any)=>({...p,isActive:d.isActive}));}else toast.error(d.error??'Failed');});}} style={{padding:'11px 16px',borderRadius:10,border:'none',background:selectedUser.isActive?'rgba(239,68,68,0.15)':'rgba(46,204,113,0.15)',color:selectedUser.isActive?'#ef4444':'#2ECC71',fontWeight:700,cursor:'pointer'}}>
                          {selectedUser.isActive?'Block User':'Unblock User'}
                        </button>
                      </div>
                      <h4 style={{fontWeight:700,fontSize:15,marginBottom:10}}>Recent Transactions</h4>
                      <div style={{display:'flex',flexDirection:'column',gap:6}}>
                        {userActivity.transactions?.slice(0,10).map((t:any)=>(
                          <div key={t.id} style={{display:'flex',justifyContent:'space-between',padding:'8px 12px',background:'var(--Bg-3)',borderRadius:8,fontSize:13}}>
                            <span style={{color:'var(--Secondary)'}}>{t.type}</span>
                            <span style={{fontWeight:700,color:(t.type==='WIN_CREDIT'||t.type==='DEPOSIT'||t.type==='BONUS'||t.type==='COMMISSION')?'#2ECC71':'#ef4444'}}>{(t.type==='WIN_CREDIT'||t.type==='DEPOSIT'||t.type==='BONUS'||t.type==='COMMISSION')?'+':'-'}₹{(t.coins||0).toLocaleString()}</span>
                            <span style={{color:'var(--Secondary)',fontSize:11}}>{new Date(t.createdAt).toLocaleDateString('en-IN')}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {allUsers.length===0
                ? <div style={{...card,padding:40,textAlign:'center',color:'var(--Secondary)'}}>Search users or click "Load All" to see all users</div>
                : <div style={card}><table style={{width:'100%',borderCollapse:'collapse'}}>
                    <thead><tr style={{background:'rgba(0,0,0,0.2)'}}>
                      {['User','Balance','Bets','Status','Joined','Actions'].map(h=><th key={h} style={{padding:'10px 14px',textAlign:'left',fontSize:10,fontWeight:700,color:'var(--Secondary)',textTransform:'uppercase'}}>{h}</th>)}
                    </tr></thead>
                    <tbody>{allUsers.map((u:any)=>(
                      <tr key={u.id} style={{borderBottom:'1px solid rgba(255,255,255,0.03)'}}>
                        <td style={{padding:'12px 14px'}}><p style={{fontWeight:700,fontSize:13}}>{u.name}</p><p style={{fontSize:11,color:'var(--Secondary)'}}>{u.email}</p></td>
                        <td style={{padding:'12px 14px',fontWeight:700,color:'#ffcb52'}}>₹{u.wallet?.balance?.toLocaleString()??0}</td>
                        <td style={{padding:'12px 14px',fontSize:13,color:'var(--Secondary)'}}>{u._count?.lotteryBets??0}L / {u._count?.matkaBets??0}M</td>
                        <td style={{padding:'12px 14px'}}><span style={{padding:'2px 10px',borderRadius:999,fontSize:10,fontWeight:700,background:u.isActive?'rgba(46,204,113,0.15)':'rgba(239,68,68,0.15)',color:u.isActive?'#2ECC71':'#ef4444'}}>{u.isActive?'ACTIVE':'BLOCKED'}</span></td>
                        <td style={{padding:'12px 14px',fontSize:12,color:'var(--Secondary)'}}>{new Date(u.createdAt).toLocaleDateString('en-IN')}</td>
                        <td style={{padding:'12px 14px'}}>
                          <div style={{display:'flex',gap:6}}>
                            <button onClick={()=>{setSelectedUser(u);authFetch('/api/admin/users',{method:'POST',body:JSON.stringify({userId:u.id})}).then(r=>r.json()).then(d=>setUserActivity(d));}} style={{padding:'4px 10px',borderRadius:6,border:'1px solid var(--Border)',background:'transparent',color:'var(--Secondary)',fontSize:11,cursor:'pointer'}}>View</button>
                            <button onClick={()=>{authFetch('/api/admin/users',{method:'PATCH',body:JSON.stringify({userId:u.id,action:'toggle_block'})}).then(r=>r.json()).then(d=>{if(d.ok){toast.success(d.isActive?'Unblocked':'Blocked');setAllUsers(p=>p.map((x:any)=>x.id===u.id?{...x,isActive:d.isActive}:x));}});}} style={{padding:'4px 10px',borderRadius:6,border:`1px solid ${u.isActive?'rgba(239,68,68,0.3)':'rgba(46,204,113,0.3)'}`,background:u.isActive?'rgba(239,68,68,0.1)':'rgba(46,204,113,0.1)',color:u.isActive?'#ef4444':'#2ECC71',fontSize:11,cursor:'pointer'}}>
                              {u.isActive?'Block':'Unblock'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              }
            </div>
          )}

          {/* ── RESULTS ── */}
          {tab==='results' && (
            <div>
              <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:20,flexWrap:'wrap',gap:12}}>
                <div><h3 style={{fontWeight:900,fontSize:22}}>Game Results</h3><p style={{color:'var(--Secondary)',fontSize:13}}>Winners across Lucky Winner and Money Bank</p></div>
                <button onClick={()=>{setResultsLoading(true);authFetch('/api/admin/results').then(r=>r.json()).then(d=>{if(d.lottery)setResults(d);else toast.error(d.error??'Failed');}).finally(()=>setResultsLoading(false));}} disabled={resultsLoading} style={{padding:'8px 18px',borderRadius:999,border:'1px solid var(--Border)',background:'var(--Bg-2)',color:'var(--Secondary)',fontSize:13,cursor:'pointer',fontWeight:600}}>{resultsLoading?'Loading...':'↻ Load Results'}</button>
              </div>
              <div style={{display:'flex',gap:5,background:'var(--Bg-2)',borderRadius:12,padding:4,marginBottom:20,border:'1px solid var(--Border)',width:'fit-content'}}>
                {(['lottery','matka'] as const).map(g=>(
                  <button key={g} onClick={()=>setResultsTab(g)} style={{padding:'8px 20px',borderRadius:9,border:'none',cursor:'pointer',fontWeight:700,fontSize:13,background:resultsTab===g?'linear-gradient(270deg,#fe8c45,#ca2826)':'transparent',color:resultsTab===g?'#fff':'var(--Secondary)'}}>
                    {g==='lottery'?'🎟 Lottery':'🎲 Money Bank'}
                  </button>
                ))}
              </div>
              {resultsTab==='lottery' && (results.lottery.length===0?<div style={{...card,padding:40,textAlign:'center',color:'var(--Secondary)'}}>Click Load Results</div>:results.lottery.map((s:any)=>(
                <div key={s.id} style={{...card,marginBottom:16}}>
                  <div style={{padding:'14px 20px',borderBottom:'1px solid var(--Border)',background:s.isDummy?'rgba(239,68,68,0.06)':'rgba(46,204,113,0.06)',display:'flex',justifyContent:'space-between',alignItems:'center',flexWrap:'wrap',gap:10}}>
                    <div><div style={{display:'flex',alignItems:'center',gap:10}}><h4 style={{fontWeight:900,fontSize:17}}>{s.name}</h4><span style={{padding:'2px 10px',borderRadius:999,fontSize:10,fontWeight:700,background:s.isDummy?'rgba(239,68,68,0.2)':'rgba(46,204,113,0.2)',color:s.isDummy?'#ef4444':'#2ECC71'}}>{s.isDummy?'🏠 DUMMY':'🏆 REAL'}</span></div><p style={{fontSize:12,color:'var(--Secondary)',marginTop:3}}>Prefix: {s.prefix} · {s.drawnAt?new Date(s.drawnAt).toLocaleString('en-IN'):'—'}</p></div>
                    <p style={{fontWeight:900,color:'#ffcb52'}}>₹{s.prizePool?.toLocaleString()}</p>
                  </div>
                  <div style={{padding:'16px 20px'}}>{s.winners&&s.winners.length>0?(<div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(200px,1fr))',gap:12}}>{s.winners.map((w:any,i:number)=>(<div key={i} style={{padding:'14px 16px',borderRadius:12,background:i===0?'rgba(255,203,82,0.07)':i===1?'rgba(52,152,219,0.07)':'rgba(155,89,182,0.07)',border:`1px solid ${i===0?'rgba(255,203,82,0.25)':i===1?'rgba(52,152,219,0.25)':'rgba(155,89,182,0.25)'}`}}><p style={{fontSize:10,fontWeight:700,color:i===0?'#ffcb52':i===1?'#3498DB':'#9B59B6',textTransform:'uppercase',marginBottom:6}}>{w.tier} Prize</p><p style={{fontFamily:'monospace',fontWeight:900,fontSize:18,color:'var(--White)',marginBottom:4}}>{w.ticket??'N/A'}</p><p style={{fontWeight:700,fontSize:13}}>{w.user?.name??'House'}</p><p style={{fontSize:11,color:'var(--Secondary)',marginBottom:4}}>{w.user?.email}</p><p style={{fontWeight:900,color:'#2ECC71'}}>₹{w.prize?.toLocaleString()}</p></div>))}</div>):<p style={{color:'var(--Secondary)',fontSize:13}}>No winner data.</p>}</div>
                </div>
              )))}
              {resultsTab==='matka' && (results.matka.length===0?<div style={{...card,padding:40,textAlign:'center',color:'var(--Secondary)'}}>Click Load Results</div>:results.matka.map((r:any)=>(
                <div key={r.id} style={{...card,marginBottom:12}}>
                  <div style={{padding:'14px 20px',display:'flex',justifyContent:'space-between',alignItems:'center',flexWrap:'wrap',gap:10,borderBottom:'1px solid var(--Border)',background:'rgba(0,0,0,0.1)'}}>
                    <div><h4 style={{fontWeight:800,fontSize:16}}>{r.market?.name}</h4><p style={{fontSize:12,color:'var(--Secondary)',marginTop:3}}>{r.declaredAt ? new Date(r.declaredAt).toLocaleString('en-IN',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Kolkata'}) : 'Pending'}</p></div>
                    <div style={{display:'flex',gap:12,alignItems:'center',flexWrap:'wrap'}}>
                      <div style={{textAlign:'center'}}><p style={{fontSize:10,color:'var(--Secondary)',fontWeight:700}}>OPEN</p><p style={{fontFamily:'monospace',fontWeight:900,fontSize:18,color:'#fe8c45'}}>{r.openPatti??'???'}</p><p style={{fontSize:11,color:'#fe8c45',fontWeight:700,marginTop:2}}>ANK {r.openAnk??'-'}</p></div>
                      <span style={{color:'var(--Secondary)'}}>—</span>
                      <div style={{textAlign:'center'}}><p style={{fontSize:10,color:'var(--Secondary)',fontWeight:700}}>CLOSE</p><p style={{fontFamily:'monospace',fontWeight:900,fontSize:18,color:'#2ECC71'}}>{r.closePatti??'???'}</p><p style={{fontSize:11,color:'#2ECC71',fontWeight:700,marginTop:2}}>ANK {r.closeAnk??'-'}</p></div>
                      <div style={{textAlign:'center',padding:'8px 16px',borderRadius:12,background:'rgba(255,203,82,0.1)',border:'1px solid rgba(255,203,82,0.3)'}}><p style={{fontSize:10,color:'var(--Secondary)',fontWeight:700,marginBottom:4}}>JODI</p><p style={{fontFamily:'monospace',fontWeight:900,fontSize:24,color:'#ffcb52'}}>{r.jodi??'??'}</p></div>
                      <div style={{textAlign:'right'}}><p style={{fontSize:10,color:'var(--Secondary)',fontWeight:700}}>PAYOUT</p><p style={{fontWeight:900,color:'#2ECC71'}}>₹{r.totalPayout?.toLocaleString()??0}</p><p style={{fontSize:10,color:'var(--Secondary)'}}>{r.bets?.length??0} winners</p></div>
                    </div>
                  </div>
                  {r.bets&&r.bets.length>0&&(<div style={{overflowX:'auto'}}><table style={{width:'100%',borderCollapse:'collapse'}}><thead><tr style={{background:'rgba(0,0,0,0.2)'}}>{['Player','Session','Bet Type','Number','Won'].map(h=>(<th key={h} style={{padding:'8px 14px',textAlign:'left',fontSize:10,fontWeight:700,color:'var(--Secondary)',textTransform:'uppercase',whiteSpace:'nowrap'}}>{h}</th>))}</tr></thead><tbody>{r.bets.map((b:any)=>(<tr key={b.id} style={{borderBottom:'1px solid rgba(255,255,255,0.03)'}}><td style={{padding:'10px 14px',fontWeight:700,fontSize:13}}>{b.user?.name}</td><td style={{padding:'10px 14px'}}><span style={{padding:'2px 8px',borderRadius:4,background:b.session==='OPEN'?'rgba(254,140,69,0.15)':'rgba(46,204,113,0.15)',color:b.session==='OPEN'?'#fe8c45':'#2ECC71',fontSize:10,fontWeight:700}}>{b.session}</span></td><td style={{padding:'10px 14px',fontSize:12,color:'var(--Secondary)'}}>{b.betType}</td><td style={{padding:'10px 14px',fontFamily:'monospace',fontWeight:700,fontSize:13}}>{b.betValue}</td><td style={{padding:'10px 14px',fontWeight:900,color:b.session==='OPEN'?'#fe8c45':'#2ECC71'}}>+₹{b.wonAmount?.toLocaleString()}</td></tr>))}</tbody></table></div>)}
                </div>
              )))}
              {resultsTab==='spin' && (<div>
                <div style={{display:'grid',gridTemplateColumns:isMobile?'1fr':'repeat(3,1fr)',gap:12,marginBottom:20}}>{[{l:'Total',v:results.spin?.length??0,c:'#3498DB'},{l:'Paid Out',v:`₹${(results.spinStats?.totalWon??0).toLocaleString()}`,c:'#2ECC71'},{l:'Free/Paid',v:`${results.spin?.filter((r:any)=>r.isFree).length??0}/${results.spin?.filter((r:any)=>!r.isFree).length??0}`,c:'#ffcb52'}].map(s=>(<div key={s.l} style={{...card,padding:'16px 20px'}}><p style={{fontSize:11,color:'var(--Secondary)',fontWeight:700,textTransform:'uppercase',marginBottom:6}}>{s.l}</p><p style={{fontWeight:900,fontSize:20,color:s.c}}>{s.v}</p></div>))}</div>
                {results.spin.length===0?<div style={{...card,padding:40,textAlign:'center',color:'var(--Secondary)'}}>Click Load Results</div>:<div style={card}><table style={{width:'100%',borderCollapse:'collapse'}}><thead><tr style={{background:'rgba(0,0,0,0.2)'}}>{['Player','Coins','Type','Date'].map(h=><th key={h} style={{padding:'10px 14px',textAlign:'left',fontSize:10,fontWeight:700,color:'var(--Secondary)',textTransform:'uppercase'}}>{h}</th>)}</tr></thead><tbody>{results.spin.map((r:any)=>(<tr key={r.id} style={{borderBottom:'1px solid rgba(255,255,255,0.03)'}}><td style={{padding:'12px 14px'}}><p style={{fontWeight:700,fontSize:13}}>{r.userName}</p><p style={{fontSize:11,color:'var(--Secondary)'}}>{r.userEmail}</p></td><td style={{padding:'12px 14px',fontWeight:900,color:'#2ECC71'}}>+₹{r.coinsWon?.toLocaleString()}</td><td style={{padding:'12px 14px'}}><span style={{padding:'2px 10px',borderRadius:999,fontSize:10,fontWeight:700,background:r.isFree?'rgba(46,204,113,0.15)':'rgba(100,100,100,0.15)',color:r.isFree?'#2ECC71':'var(--Secondary)'}}>{r.isFree?'FREE':'Paid'}</span></td><td style={{padding:'12px 14px',fontSize:12,color:'var(--Secondary)'}}>{new Date(r.spunAt).toLocaleString('en-IN',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'})}</td></tr>))}</tbody></table></div>}
              </div>)}
            </div>
          )}

          {/* ── TRANSACTIONS ── */}
          {tab==='transactions' && (
            <div>
              <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:20,flexWrap:'wrap',gap:12}}>
                <div><h3 style={{fontWeight:900,fontSize:22}}>All Transactions</h3><p style={{color:'var(--Secondary)',fontSize:13,marginTop:4}}>Total: {txnTotal.toLocaleString()}</p></div>
                <button onClick={()=>{setTxnLoading(true);authFetch(`/api/admin/transactions?type=${txnType}&limit=100`).then(r=>r.json()).then(d=>{if(d.transactions){setAllTxns(d.transactions);setTxnTotal(d.total??0);setUpiStats(d.upiStats??[]);}else toast.error(d.error??'Failed');}).finally(()=>setTxnLoading(false));}} disabled={txnLoading} style={{padding:'8px 18px',borderRadius:999,border:'1px solid var(--Border)',background:'var(--Bg-2)',color:'var(--Secondary)',fontSize:13,cursor:'pointer',fontWeight:600}}>{txnLoading?'Loading...':'↻ Load Transactions'}</button>
              </div>
              {upiStats.length>0&&(<div style={{...card,padding:20,marginBottom:20}}><h4 style={{fontWeight:700,fontSize:15,marginBottom:14}}>UPI-wise Deposit Summary</h4><div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(200px,1fr))',gap:12}}>{upiStats.map(u=>(<div key={u.upiId} style={{background:'var(--Bg-3)',borderRadius:12,padding:'16px 18px',border:`1px solid ${u.isActive?'rgba(46,204,113,0.2)':'rgba(100,100,100,0.2)'}`}}><div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:8}}><p style={{fontFamily:'monospace',fontWeight:700,fontSize:13,color:'#ffcb52'}}>{u.upiId}</p><span style={{padding:'2px 8px',borderRadius:999,fontSize:9,fontWeight:700,background:u.isActive?'rgba(46,204,113,0.15)':'rgba(100,100,100,0.15)',color:u.isActive?'#2ECC71':'var(--Secondary)'}}>{u.isActive?'ACTIVE':'PAUSED'}</span></div><p style={{fontSize:12,color:'var(--Secondary)',marginBottom:10}}>{u.label}</p><p style={{fontWeight:900,fontSize:22,color:'#2ECC71',marginBottom:4}}>₹{u.totalAmount?.toLocaleString()??0}</p><p style={{fontSize:12,color:'var(--Secondary)'}}>{u.count} deposits</p></div>))}</div></div>)}
              <div style={{display:'flex',gap:5,background:'var(--Bg-2)',borderRadius:12,padding:4,marginBottom:16,border:'1px solid var(--Border)',flexWrap:'wrap'}}>
                {['ALL','DEPOSIT','WITHDRAWAL','WIN_CREDIT','BET_DEBIT','SPIN_WIN','BONUS','COMMISSION'].map(t=>(
                  <button key={t} onClick={()=>{setTxnType(t);setTxnLoading(true);authFetch(`/api/admin/transactions?type=${t}&limit=100`).then(r=>r.json()).then(d=>{if(d.transactions){setAllTxns(d.transactions);setTxnTotal(d.total??0);}}).finally(()=>setTxnLoading(false));}} style={{padding:'6px 14px',borderRadius:8,border:'none',cursor:'pointer',fontWeight:700,fontSize:11,background:txnType===t?'linear-gradient(270deg,#fe8c45,#ca2826)':'transparent',color:txnType===t?'#fff':'var(--Secondary)'}}>
                    {t}
                  </button>
                ))}
              </div>
              {allTxns.length===0?<div style={{...card,padding:40,textAlign:'center',color:'var(--Secondary)'}}>Click "Load Transactions" above</div>:(
                <div style={card}><table style={{width:'100%',borderCollapse:'collapse'}}>
                  <thead><tr style={{background:'rgba(0,0,0,0.2)'}}>{['User','Type','Amount','Payment Details','Status','Date','Action'].map(h=><th key={h} style={{padding:'10px 14px',textAlign:'left',fontSize:10,fontWeight:700,color:'var(--Secondary)',textTransform:'uppercase'}}>{h}</th>)}</tr></thead>
                  <tbody>{allTxns.map((t:any)=>(<tr key={t.id} style={{borderBottom:'1px solid rgba(255,255,255,0.03)'}}>
                    <td style={{padding:'12px 14px'}}><p style={{fontWeight:700,fontSize:13}}>{t.user?.name}</p><p style={{fontSize:11,color:'var(--Secondary)'}}>{t.user?.email}</p></td>
                    <td style={{padding:'12px 14px'}}><span style={{padding:'2px 8px',borderRadius:6,fontSize:10,fontWeight:700,background:t.type==='WIN_CREDIT'?'rgba(46,204,113,0.15)':t.type==='DEPOSIT'?'rgba(52,152,219,0.15)':t.type==='WITHDRAWAL'?'rgba(239,68,68,0.15)':'rgba(100,100,100,0.15)',color:t.type==='WIN_CREDIT'?'#2ECC71':t.type==='DEPOSIT'?'#3498DB':t.type==='WITHDRAWAL'?'#ef4444':'var(--Secondary)'}}>{t.type}</span></td>
                    <td style={{padding:'12px 14px',fontWeight:700,color:(t.type==='WIN_CREDIT'||t.type==='DEPOSIT'||t.type==='BONUS'||t.type==='COMMISSION')?'#2ECC71':'#ef4444'}}>{(t.type==='WIN_CREDIT'||t.type==='DEPOSIT'||t.type==='BONUS'||t.type==='COMMISSION')?'+':'-'}₹{(t.coins||t.amount||0).toLocaleString()}</td>
                    <td style={{padding:'12px 14px'}}>
                        {t.type==='WITHDRAWAL' ? (() => {
                          const oid = t.orderId ?? '';
                          const upi = oid.match(/UPI:([^-]+@[^-]+)/)?.[1];
                          const ph  = oid.match(/PHONEPE:(d+)/)?.[1];
                          const bk  = oid.match(/BANK:([^:]+):([^-]+)/);
                          return upi ? <div><p style={{fontSize:11,fontWeight:700,color:'#ffcb52'}}>UPI</p><p style={{fontFamily:'monospace',fontSize:12,color:'var(--White)'}}>{upi}</p></div>
                               : ph  ? <div><p style={{fontSize:11,fontWeight:700,color:'#3498DB'}}>PhonePe</p><p style={{fontFamily:'monospace',fontSize:12,color:'var(--White)'}}>{ph}</p></div>
                               : bk  ? <div><p style={{fontSize:11,fontWeight:700,color:'#2ECC71'}}>Bank</p><p style={{fontSize:11,color:'var(--White)'}}>{bk[1]}</p><p style={{fontSize:10,color:'var(--Secondary)'}}>{bk[2]}</p></div>
                               : <span style={{color:'var(--Secondary)',fontSize:12}}>—</span>;
                        })() : t.upiPool ? <div><p style={{fontFamily:'monospace',fontWeight:700,fontSize:12,color:'#ffcb52'}}>{t.upiPool.upiId}</p><p style={{fontSize:11,color:'var(--Secondary)'}}>{t.upiPool.label}</p></div> : <span style={{color:'var(--Secondary)',fontSize:12}}>—</span>}
                      </td>
                    <td style={{padding:'12px 14px',fontSize:12,color:'var(--Secondary)'}}>{new Date(t.createdAt).toLocaleString('en-IN',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'})}</td>
                    <td style={{padding:'12px 14px'}}>
                      <span style={{padding:'3px 10px',borderRadius:999,fontSize:10,fontWeight:700,background:t.status==='SUCCESS'?'rgba(46,204,113,0.15)':t.status==='PENDING'?'rgba(245,158,11,0.15)':'rgba(239,68,68,0.15)',color:t.status==='SUCCESS'?'#2ECC71':t.status==='PENDING'?'#f59e0b':'#ef4444'}}>
                        {t.status}
                      </span>
                    </td>
                    <td style={{padding:'12px 14px'}}>
                      {t.type==='WITHDRAWAL' && t.status==='PENDING' && (
                        <button onClick={async()=>{
                          const r=await authFetch('/api/admin/transactions',{method:'PATCH',body:JSON.stringify({txnId:t.id,status:'SUCCESS'})});
                          const d=await r.json();
                          if(d.ok){toast.success('Marked paid!');setAllTxns(p=>p.map(x=>x.id===t.id?{...x,status:'SUCCESS'}:x));}else toast.error(d.error??'Failed');
                        }} style={{padding:'5px 12px',borderRadius:7,border:'none',cursor:'pointer',background:'linear-gradient(270deg,#2ECC71,#16a34a)',color:'#fff',fontWeight:700,fontSize:11}}>
                          ✓ Mark Paid
                        </button>
                      )}
                    </td>
                  </tr>))}</tbody>
                </table></div>
              )}
            </div>
          )}

          {/* ── WITHDRAWALS ── */}
          {tab==='withdrawals' && (() => {
            const loadWd = (filter: 'ALL'|'PENDING'|'SUCCESS' = wdFilter) => {
              setWdLoading(true);
              const url = filter === 'ALL'
                ? '/api/admin/transactions?type=WITHDRAWAL&limit=200'
                : `/api/admin/transactions?type=WITHDRAWAL&limit=200`;
              authFetch(url).then(r=>r.json()).then(d=>{
                const txns = (d.transactions ?? []).filter((t:any) =>
                  filter === 'ALL' ? true : t.status === filter
                );
                setWithdrawals(txns);
                setWdTotal(d.total ?? txns.length);
                setWdLoaded(true);
                setWdLoaded(true);
              }).catch(()=>toast.error('Failed to load')).finally(()=>setWdLoading(false));
            };
            if (!wdLoaded && !wdLoading) loadWd();

            const markPaid = async (txnId: string) => {
              setWdMarkingId(txnId);
              try {
                const r = await authFetch('/api/admin/transactions', {
                  method: 'PATCH',
                  body: JSON.stringify({ txnId, status: 'SUCCESS' }),
                });
                const d = await r.json();
                if (d.ok) {
                  toast.success('Withdrawal marked as paid!');
                  setWithdrawals(prev => prev.map(w => w.id === txnId ? { ...w, status: 'SUCCESS' } : w));
                } else toast.error(d.error ?? 'Failed');
              } finally { setWdMarkingId(null); }
            };

            const pending   = withdrawals.filter(w => w.status === 'PENDING');
            const paid      = withdrawals.filter(w => w.status === 'SUCCESS');
            const displayed = wdFilter === 'PENDING' ? pending : wdFilter === 'SUCCESS' ? paid : withdrawals;
            const totalAmt  = displayed.reduce((s:number, w:any) => s + (w.coins || 0), 0);

            return (
              <div>
                {/* Header */}
                <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:20,flexWrap:'wrap',gap:12}}>
                  <div>
                    <h3 style={{fontWeight:900,fontSize:22}}>💸 Withdrawal Requests</h3>
                    <p style={{color:'var(--Secondary)',fontSize:13,marginTop:4}}>Review and process user withdrawal requests</p>
                  </div>
                  <button onClick={()=>loadWd(wdFilter)} disabled={wdLoading} style={{padding:'8px 18px',borderRadius:999,border:'1px solid var(--Border)',background:'var(--Bg-2)',color:'var(--Secondary)',fontSize:13,cursor:'pointer',fontWeight:600}}>
                    {wdLoading ? 'Loading...' : '↻ Refresh'}
                  </button>
                </div>

                {/* Summary cards */}
                <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(160px,1fr))',gap:12,marginBottom:20}}>
                  {[
                    { label:'Pending',  value: pending.length,  amount: pending.reduce((s:number,w:any)=>s+(w.coins||0),0),  color:'#f59e0b', bg:'rgba(245,158,11,0.08)' },
                    { label:'Paid',     value: paid.length,     amount: paid.reduce((s:number,w:any)=>s+(w.coins||0),0),     color:'#2ECC71', bg:'rgba(46,204,113,0.08)' },
                    { label:'Total',    value: withdrawals.length, amount: withdrawals.reduce((s:number,w:any)=>s+(w.coins||0),0), color:'#3498DB', bg:'rgba(52,152,219,0.08)' },
                  ].map(s=>(
                    <div key={s.label} style={{background:s.bg,border:`1px solid ${s.color}30`,borderRadius:14,padding:'16px 20px'}}>
                      <p style={{fontSize:11,color:'var(--Secondary)',fontWeight:700,textTransform:'uppercase',marginBottom:6}}>{s.label}</p>
                      <p style={{fontWeight:900,fontSize:24,color:s.color}}>{s.value}</p>
                      <p style={{fontSize:12,color:'var(--Secondary)',marginTop:2}}>₹{s.amount.toLocaleString()}</p>
                    </div>
                  ))}
                </div>

                {/* Filter tabs */}
                <div style={{display:'flex',gap:6,background:'var(--Bg-2)',borderRadius:12,padding:4,marginBottom:16,border:'1px solid var(--Border)',width:'fit-content'}}>
                  {(['PENDING','ALL','SUCCESS'] as const).map(f=>(
                    <button key={f} onClick={()=>{ setWdFilter(f); setWdPage(1); loadWd(f); }} style={{padding:'7px 18px',borderRadius:8,border:'none',cursor:'pointer',fontWeight:700,fontSize:12,background:wdFilter===f?'linear-gradient(270deg,#fe8c45,#ca2826)':'transparent',color:wdFilter===f?'#fff':'var(--Secondary)'}}>
                      {f==='PENDING'?`⏳ Pending (${pending.length})`:f==='SUCCESS'?`✅ Paid (${paid.length})`:`All (${withdrawals.length})`}
                    </button>
                  ))}
                </div>

                {/* Table */}
                {displayed.length === 0 ? (
                  <div style={{...card,padding:60,textAlign:'center',color:'var(--Secondary)'}}>
                    <p style={{fontSize:40,marginBottom:12}}>{wdFilter==='PENDING'?'🎉':'📭'}</p>
                    <p style={{fontWeight:700,fontSize:16}}>{wdFilter==='PENDING'?'No pending withdrawals!':'No withdrawals found'}</p>
                    <p style={{fontSize:13,marginTop:6}}>Click Refresh if you just processed one</p>
                  </div>
                ) : (
                  <div style={card}>
                    <table style={{width:'100%',borderCollapse:'collapse'}}>
                      <thead>
                        <tr style={{background:'rgba(0,0,0,0.2)'}}>
                          {['User','Amount','Method & Details','Status','Requested','Action'].map(h=>(
                            <th key={h} style={{padding:'12px 16px',textAlign:'left',fontSize:10,fontWeight:700,color:'var(--Secondary)',textTransform:'uppercase'}}>{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {displayed.slice((Math.min(wdPage,Math.ceil(displayed.length/WD_PAGE_SIZE)||1)-1)*WD_PAGE_SIZE, Math.min(wdPage,Math.ceil(displayed.length/WD_PAGE_SIZE)||1)*WD_PAGE_SIZE).map((w:any) => {
                          const oid = w.orderId ?? '';
                          const upi = oid.match(/UPI:([^-]+@[^-]+)/)?.[1];
                          const ph  = oid.match(/PHONEPE:(\d+)/)?.[1];
                          const bk  = oid.match(/BANK:([^:]+):([^-]+)/);
                          const isPending = w.status === 'PENDING';
                          return (
                            <tr key={w.id} style={{borderBottom:'1px solid rgba(255,255,255,0.04)',background:isPending?'rgba(245,158,11,0.03)':'transparent'}}>
                              {/* User */}
                              <td style={{padding:'14px 16px'}}>
                                <p style={{fontWeight:700,fontSize:13}}>{w.user?.name ?? '—'}</p>
                                <p style={{fontSize:11,color:'var(--Secondary)',marginTop:2}}>{w.user?.email}</p>
                              </td>
                              {/* Amount */}
                              <td style={{padding:'14px 16px'}}>
                                <p style={{fontWeight:900,fontSize:18,color:'#ef4444'}}>₹{(w.coins||0).toLocaleString()}</p>
                              </td>
                              {/* Method & Details */}
                              <td style={{padding:'14px 16px'}}>
                                {upi && <div><span style={{fontSize:10,fontWeight:700,color:'#ffcb52',background:'rgba(255,203,82,0.1)',padding:'2px 8px',borderRadius:6}}>UPI</span><p style={{fontFamily:'monospace',fontSize:13,color:'var(--White)',marginTop:4}}>{upi}</p></div>}
                                {ph  && <div><span style={{fontSize:10,fontWeight:700,color:'#3498DB',background:'rgba(52,152,219,0.1)',padding:'2px 8px',borderRadius:6}}>PhonePe</span><p style={{fontFamily:'monospace',fontSize:13,color:'var(--White)',marginTop:4}}>{ph}</p></div>}
                                {bk  && <div><span style={{fontSize:10,fontWeight:700,color:'#2ECC71',background:'rgba(46,204,113,0.1)',padding:'2px 8px',borderRadius:6}}>Bank</span><p style={{fontSize:12,color:'var(--White)',marginTop:4}}>{bk[1]}</p><p style={{fontSize:11,color:'var(--Secondary)'}}>{bk[2]}</p></div>}
                                {!upi && !ph && !bk && <span style={{color:'var(--Secondary)',fontSize:12}}>—</span>}
                                {/* QR Image */}
                                {w.qrImage && (
                                  <div style={{marginTop:8}}>
                                    <p style={{fontSize:10,color:'#2ECC71',fontWeight:700,marginBottom:4}}>📷 QR Code:</p>
                                    <img src={w.qrImage} alt="QR" style={{width:90,height:90,borderRadius:8,objectFit:'contain',border:'1px solid rgba(46,204,113,0.3)',background:'white',cursor:'pointer'}}
                                      onClick={()=>window.open(w.qrImage,'_blank')}
                                      title="Click to enlarge" />
                                  </div>
                                )}
                              </td>
                              {/* Status */}
                              <td style={{padding:'14px 16px'}}>
                                <span style={{padding:'4px 12px',borderRadius:999,fontSize:11,fontWeight:700,background:isPending?'rgba(245,158,11,0.15)':'rgba(46,204,113,0.15)',color:isPending?'#f59e0b':'#2ECC71'}}>
                                  {isPending ? '⏳ Pending' : '✅ Paid'}
                                </span>
                              </td>
                              {/* Date */}
                              <td style={{padding:'14px 16px',fontSize:12,color:'var(--Secondary)'}}>
                                {new Date(w.createdAt).toLocaleString('en-IN',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})}
                              </td>
                              {/* Action */}
                              <td style={{padding:'14px 16px'}}>
                                {isPending ? (
                                  <button
                                    onClick={()=>markPaid(w.id)}
                                    disabled={wdMarkingId === w.id}
                                    style={{padding:'8px 16px',borderRadius:8,border:'none',cursor:wdMarkingId===w.id?'not-allowed':'pointer',background:'linear-gradient(270deg,#2ECC71,#16a34a)',color:'#fff',fontWeight:700,fontSize:12,opacity:wdMarkingId===w.id?0.6:1}}
                                  >
                                    {wdMarkingId===w.id ? 'Marking...' : '✓ Mark Paid'}
                                  </button>
                                ) : (
                                  <span style={{fontSize:12,color:'#2ECC71',fontWeight:600}}>✅ Done</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                    {(() => {
                      const totalPages = Math.ceil(displayed.length / WD_PAGE_SIZE);
                      const page = Math.min(wdPage, totalPages || 1);
                      return (
                        <div style={{padding:'12px 16px',borderTop:'1px solid var(--Border)',display:'flex',justifyContent:'space-between',alignItems:'center',flexWrap:'wrap',gap:8}}>
                          <p style={{fontSize:12,color:'var(--Secondary)'}}>
                            Showing {Math.min((page-1)*WD_PAGE_SIZE+1, displayed.length)}–{Math.min(page*WD_PAGE_SIZE, displayed.length)} of {displayed.length} · Total ₹{totalAmt.toLocaleString()}
                          </p>
                          <div style={{display:'flex',gap:4,alignItems:'center'}}>
                            <button onClick={()=>setWdPage(p=>Math.max(1,p-1))} disabled={page<=1} style={{padding:'5px 12px',borderRadius:7,border:'1px solid var(--Border)',background:'var(--Bg-2)',color:'var(--Secondary)',cursor:page<=1?'not-allowed':'pointer',fontWeight:700,fontSize:12,opacity:page<=1?0.4:1}}>‹ Prev</button>
                            {Array.from({length:totalPages},(_,i)=>i+1).filter(p=>Math.abs(p-page)<=2).map(p=>(
                              <button key={p} onClick={()=>setWdPage(p)} style={{padding:'5px 10px',borderRadius:7,border:'none',background:p===page?'linear-gradient(270deg,#fe8c45,#ca2826)':'var(--Bg-2)',color:p===page?'#fff':'var(--Secondary)',cursor:'pointer',fontWeight:700,fontSize:12,minWidth:32}}>{p}</button>
                            ))}
                            <button onClick={()=>setWdPage(p=>Math.min(totalPages,p+1))} disabled={page>=totalPages} style={{padding:'5px 12px',borderRadius:7,border:'1px solid var(--Border)',background:'var(--Bg-2)',color:'var(--Secondary)',cursor:page>=totalPages?'not-allowed':'pointer',fontWeight:700,fontSize:12,opacity:page>=totalPages?0.4:1}}>Next ›</button>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                )}
              </div>
            );
          })()}

          {/* ── PAYMENTS ── */}
          {tab==='payments' && (
            <div>
              <div style={{ ...card, marginBottom:20 }}>
                <div style={{ padding:'16px 20px', borderBottom:'1px solid var(--Border)', background:'rgba(0,0,0,0.15)', display:'flex', justifyContent:'space-between', alignItems:'center' }}>
                  <div>
                    <h3 style={{ fontWeight:900, fontSize:19 }}>Pending Deposits</h3>
                    <p style={{ color:'var(--Secondary)', fontSize:12, marginTop:4 }}>Review UTR numbers and approve/reject manually</p>
                  </div>
                  <button onClick={()=>authFetch('/api/payment/verify').then(r=>r.json()).then(d=>setPendingTxns(d.pending??[]))} style={{ padding:'8px 20px', borderRadius:999, border:'none', background:'linear-gradient(270deg,#fe8c45,#ca2826)', color:'#fff', fontWeight:700, fontSize:14, cursor:'pointer' }}>↻ Refresh</button>
                </div>

                {pendingTxns.length===0 ? (
                  <div style={{ padding:'60px 20px', textAlign:'center', color:'var(--Secondary)' }}>
                    <div style={{ fontSize:40, marginBottom:12 }}>✓</div>
                    No pending payments — all clear!
                  </div>
                ) : (
                  <table style={{ width:'100%', borderCollapse:'collapse' }}>
                    <thead><tr style={{ background:'rgba(0,0,0,0.2)' }}>
                      {['User','Amount','Order ID / UTR','Time','Actions'].map(h=>(
                        <th key={h} style={{ padding:'10px 14px', textAlign:'left', fontSize:10, fontWeight:700, color:'var(--Secondary)', textTransform:'uppercase' }}>{h}</th>
                      ))}
                    </tr></thead>
                    <tbody>
                      {pendingTxns.map((t:any)=>(
                        <tr key={t.id} style={{ borderBottom:'1px solid rgba(255,255,255,0.03)' }}>
                          <td style={{ padding:'12px 14px' }}>
                            <div style={{ fontWeight:700, fontSize:13 }}>{t.user?.name}</div>
                            <div style={{ color:'var(--Secondary)', fontSize:11 }}>{t.user?.email}</div>
                          </td>
                          <td style={{ padding:'12px 14px', fontWeight:900, fontSize:16, color:'#ffcb52' }}>₹{t.amount?.toLocaleString()}</td>
                          <td style={{ padding:'12px 14px', fontFamily:'monospace', fontSize:11, color:'var(--Secondary)', maxWidth:200 }}>
                            <div style={{ wordBreak:'break-all' }}>{t.orderId}</div>
                          </td>
                          <td style={{ padding:'12px 14px', fontSize:12, color:'var(--Secondary)' }}>
                            {new Date(t.createdAt).toLocaleString('en-IN',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}
                          </td>
                          <td style={{ padding:'12px 14px' }}>
                            <div style={{ display:'flex', gap:8 }}>
                              <button onClick={()=>verifyPayment(t.id,'approve')} style={{ padding:'6px 14px', borderRadius:8, border:'1px solid rgba(46,204,113,0.4)', background:'rgba(46,204,113,0.1)', color:'#2ECC71', fontSize:12, cursor:'pointer', fontWeight:700 }}>
                                Approve
                              </button>
                              <button onClick={()=>verifyPayment(t.id,'reject')} style={{ padding:'6px 14px', borderRadius:8, border:'1px solid rgba(239,68,68,0.3)', background:'rgba(239,68,68,0.1)', color:'#ef4444', fontSize:12, cursor:'pointer', fontWeight:700 }}>
                                Reject
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              {/* UPI Flow explanation */}
              <div style={{ ...card, padding:24 }}>
                <h4 style={{ fontWeight:700, fontSize:16, marginBottom:16 }}> How UPI Payment Works</h4>
                <div style={{ display:'grid', gridTemplateColumns:isMobile?'repeat(2,1fr)':'repeat(4,1fr)', gap:12 }}>
                  {[
                    { step:'1', Icon:Wallet,      title:'User deposits', desc:'User enters amount → system picks active UPI from pool → shows QR + UPI ID' },
                    { step:'2', Icon:CreditCard,  title:'User pays',     desc:'User scans QR or enters UPI ID in their PhonePe/GPay/Paytm app and pays' },
                    { step:'3', Icon:Activity,    title:'UTR submitted', desc:'User enters the 12-digit UTR/Reference number shown in their UPI app after payment' },
                    { step:'4', Icon:CheckCircle, title:'Auto-credited', desc:'SMS Gateway detects payment → coins credited automatically within seconds' },
                  ].map(item=>(
                    <div key={item.step} style={{ background:'var(--Bg-3)', borderRadius:12, padding:'16px 14px', textAlign:'center' }}>
                      <div style={{ width:44, height:44, borderRadius:10, background:'rgba(254,140,69,0.1)', border:'1px solid rgba(254,140,69,0.2)', display:'flex', alignItems:'center', justifyContent:'center', margin:'0 auto 12px' }}>
                        <item.Icon size={20} color="#fe8c45"/>
                      </div>
                      <div style={{ fontWeight:900, fontSize:13, marginBottom:6 }}>{item.title}</div>
                      <div style={{ color:'var(--Secondary)', fontSize:11, lineHeight:1.5 }}>{item.desc}</div>
                    </div>
                  ))}
                </div>
                <div style={{ marginTop:14, background:'rgba(255,203,82,0.06)', border:'1px solid rgba(255,203,82,0.2)', borderRadius:10, padding:'12px 16px', fontSize:12, color:'var(--Secondary)' }}>
                   <strong style={{ color:'#ffcb52' }}>Auto-verification tip:</strong> To fully automate payment verification (no manual approval), integrate a payment gateway like <strong style={{ color:'#fff' }}>Razorpay</strong> or <strong style={{ color:'#fff' }}>Cashfree</strong> — they send automatic webhooks when payment succeeds.
                </div>
              </div>
            </div>
          )}


          {/* FESTIVALS TAB */}
          {tab==='festivals' && (
            <div>
              <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:20,flexWrap:'wrap',gap:12}}>
                <div>
                  <h3 style={{fontWeight:900,fontSize:22}}>🎉 Upcoming Festivals</h3>
                  <p style={{color:'var(--Secondary)',fontSize:13}}>Create special lotteries &amp; promotions for upcoming Indian festivals</p>
                </div>
              </div>

              {ALL_FESTIVALS.length === 0
                ? <div style={{...card,padding:40,textAlign:'center',color:'var(--Secondary)'}}>
                    <p style={{fontSize:36,marginBottom:12}}>📅</p>
                    <p style={{fontWeight:700,fontSize:16}}>No upcoming festivals in the next 12 months</p>
                  </div>
                : <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(280px,1fr))',gap:16}}>
                    {ALL_FESTIVALS.map((f:any) => (
                      <div key={f.name} style={{...card,padding:20,display:'flex',flexDirection:'column',gap:14}}>
                        {/* Header */}
                        <div style={{display:'flex',alignItems:'center',gap:12}}>
                          <span style={{fontSize:36}}>{f.emoji}</span>
                          <div style={{flex:1,minWidth:0}}>
                            <p style={{fontWeight:900,fontSize:16,marginBottom:2}}>{f.name}</p>
                            <p style={{fontSize:12,color:'var(--Secondary)'}}>
                              {new Date(f.date).toLocaleDateString('en-IN',{day:'numeric',month:'long',year:'numeric'})}
                            </p>
                          </div>
                          {/* Days left badge */}
                          <div style={{
                            textAlign:'center',flexShrink:0,
                            background: f.daysLeft <= 7 ? 'rgba(239,68,68,0.1)' : f.daysLeft <= 30 ? 'rgba(245,158,11,0.1)' : 'rgba(255,203,82,0.08)',
                            border:`1px solid ${f.daysLeft<=7?'rgba(239,68,68,0.35)':f.daysLeft<=30?'rgba(245,158,11,0.35)':'rgba(255,203,82,0.25)'}`,
                            borderRadius:10,padding:'8px 12px',minWidth:60,
                          }}>
                            <p style={{fontWeight:900,fontSize:22,color:f.daysLeft<=7?'#ef4444':f.daysLeft<=30?'#f59e0b':'#ffcb52',lineHeight:1}}>
                              {f.daysLeft <= 0 ? 'TODAY' : f.daysLeft}
                            </p>
                            {f.daysLeft > 0 && <p style={{fontSize:10,color:'var(--Secondary)',marginTop:2}}>days left</p>}
                          </div>
                        </div>

                        {/* Game type badge */}
                        <div style={{display:'flex',gap:6,alignItems:'center'}}>
                          <span style={{fontSize:10,fontWeight:700,color:'var(--Secondary)',textTransform:'uppercase'}}>Best for:</span>
                          {(f.gameType==='ALL'?['Lottery','Money Bank','Spin']:f.gameType==='LOTTERY'?['Lottery']:f.gameType==='SPIN'?['Spin']:['Money Bank']).map((g:string)=>(
                            <span key={g} style={{fontSize:10,fontWeight:700,padding:'2px 8px',borderRadius:6,background:'rgba(254,140,69,0.12)',color:'var(--Main-color)',border:'1px solid rgba(254,140,69,0.25)'}}>
                              {g}
                            </span>
                          ))}
                        </div>

                        {/* Action buttons */}
                        <div style={{display:'flex',gap:8,marginTop:'auto'}}>
                          <button onClick={()=>{
                            setTab('lottery');
                            setTimeout(()=>{
                              setLForm((p:any)=>({...p,name:`${f.name} Special Lottery`,drawAt:`${f.date}T20:00`}));
                              toast.success(`Pre-filled lottery for ${f.name}!`);
                            }, 300);
                          }} style={{flex:1,padding:'9px 0',borderRadius:9,border:'none',background:'linear-gradient(270deg,#fe8c45,#ca2826)',color:'#fff',fontWeight:700,fontSize:12,cursor:'pointer'}}>
                            🎟 Create Lottery
                          </button>
                          <button onClick={()=>{
                            setTab('matka');
                            toast.info(`Switch to Money Bank tab and open your market for ${f.name}!`);
                          }} style={{flex:1,padding:'9px 0',borderRadius:9,border:'1px solid var(--Border)',background:'var(--Bg-3)',color:'var(--Secondary)',fontWeight:700,fontSize:12,cursor:'pointer'}}>
                            🎲 Money Bank
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
              }
            </div>
          )}


          {/* Edit Rates Modal */}
          {editRates && (
            <div style={{position:'fixed',inset:0,zIndex:9999,background:'rgba(0,0,0,0.85)',display:'flex',alignItems:'center',justifyContent:'center',padding:20}} onClick={()=>setEditRates(null)}>
              <div style={{background:'var(--Bg-2)',borderRadius:20,width:'100%',maxWidth:520,border:'1px solid var(--Border)',overflow:'auto',maxHeight:'90vh'}} onClick={e=>e.stopPropagation()}>
                <div style={{padding:'20px 24px',borderBottom:'1px solid var(--Border)',display:'flex',justifyContent:'space-between',alignItems:'center'}}>
                  <div><h3 style={{fontWeight:900,fontSize:19}}>⚙️ Edit Payout Rates</h3><p style={{color:'var(--Secondary)',fontSize:13}}>{editRates.name}</p></div>
                  <button onClick={()=>setEditRates(null)} style={{background:'none',border:'none',color:'var(--Secondary)',fontSize:24,cursor:'pointer'}}>×</button>
                </div>
                <div style={{padding:24,display:'flex',flexDirection:'column',gap:14}}>
                  {[
                    {key:'payoutSingle',label:'Single Ank',default:9,desc:'User bets on a single digit (0-9)'},
                    {key:'payoutJodi',  label:'Jodi',      default:90,desc:'User bets on 2-digit jodi (00-99)'},
                    {key:'payoutSP',    label:'Single Patti (SP)', default:140, desc:'3-digit sum patti'},
                    {key:'payoutDP',    label:'Double Patti (DP)', default:280, desc:'3-digit with 2 same digits'},
                    {key:'payoutTP',    label:'Triple Patti (TP)', default:450, desc:'3 same digits (111,222...)'},
                    {key:'payoutHalfSangam', label:'Half Sangam', default:1500, desc:'Open patti + close ank'},
                    {key:'payoutFullSangam', label:'Full Sangam', default:11000, desc:'Open patti + close patti'},
                  ].map(({key,label,default:def,desc})=>(
                    <div key={key}>
                      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:6}}>
                        <div>
                          <label style={{fontSize:13,fontWeight:700,color:'var(--White)'}}>{label}</label>
                          <p style={{fontSize:11,color:'var(--Secondary)'}}>{desc}</p>
                        </div>
                        <span style={{fontSize:11,color:'#ffcb52',fontWeight:700,background:'rgba(255,203,82,0.1)',padding:'2px 8px',borderRadius:6}}>Default: ×{def}</span>
                      </div>
                      <div style={{display:'flex',alignItems:'center',gap:10}}>
                        <input type="number" min={1} value={editRates[key]??def}
                          onChange={e=>setEditRates((p:any)=>({...p,[key]:e.target.value}))}
                          style={{flex:1,padding:'10px 14px',borderRadius:10,border:'1px solid var(--Border-2)',background:'var(--Bg-3)',color:'var(--White)',fontSize:16,fontFamily:'monospace',fontWeight:700,outline:'none'}}/>
                        <span style={{fontSize:14,color:'var(--Secondary)',minWidth:30}}>×{editRates[key]??def}</span>
                      </div>
                    </div>
                  ))}
                  <div style={{borderTop:'1px solid var(--Border)',paddingTop:14}}>
                    <label style={{fontSize:13,fontWeight:700,color:'var(--White)'}}>💰 Commission / Required profit %</label>
                    <p style={{fontSize:11,color:'var(--Secondary)',margin:'2px 0 6px'}}>Auto-declare pays winners only if collection ≥ winnings + this %. {editRates.isResultDeclared ? 'Result already declared — applies from the next round.' : ''}</p>
                    <input type="number" min={0} max={500} value={editRates.profitPct??30}
                      onChange={e=>setEditRates((p:any)=>({...p,profitPct:e.target.value}))}
                      style={{width:'100%',padding:'10px 14px',borderRadius:10,border:'1px solid var(--Border-2)',background:'var(--Bg-3)',color:'var(--White)',fontSize:16,fontFamily:'monospace',fontWeight:700,outline:'none',boxSizing:'border-box'}}/>
                  </div>
                  <div style={{display:'flex',gap:10,marginTop:8}}>
                    <button onClick={()=>setEditRates(null)} style={{flex:1,height:46,borderRadius:12,border:'1px solid var(--Border)',background:'transparent',color:'var(--Secondary)',fontWeight:700,cursor:'pointer'}}>Cancel</button>
                    <button onClick={saveRates} disabled={uLoading} style={{flex:2,height:46,borderRadius:12,border:'none',background:'linear-gradient(270deg,#fe8c45,#ca2826)',color:'#fff',fontWeight:900,fontSize:15,cursor:'pointer',opacity:uLoading?0.6:1}}>
                      {uLoading?'Saving...':'Save Payout Rates'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}


          {/* NOTIFICATIONS + MESSAGING */}
          {tab==='notifications' && (
            <div>
              {/* Send Notification Form */}
              <div style={{background:'var(--Bg-2)',borderRadius:16,border:'1px solid var(--Border)',padding:24,marginBottom:20}}>
                <h3 style={{fontWeight:900,fontSize:19,marginBottom:6}}>📣 Send Notification</h3>
                <p style={{color:'var(--Secondary)',fontSize:13,marginBottom:20}}>Broadcast to ALL users or send to a specific user by their ID</p>
                <div style={{display:'flex',flexDirection:'column',gap:14}}>
                  <div style={{display:'grid',gridTemplateColumns:isMobile?'1fr':'1fr 1fr',gap:14}}>
                    <div>
                      <label style={{fontSize:12,fontWeight:700,color:'var(--Secondary)',display:'block',marginBottom:6,textTransform:'uppercase'}}>User ID (blank = all users)</label>
                      <input placeholder="Leave blank to broadcast to ALL" value={msgTo} onChange={e=>setMsgTo(e.target.value)} style={{width:'100%',padding:'10px 14px',borderRadius:10,border:'1px solid var(--Border-2)',background:'var(--Bg-3)',color:'var(--White)',fontSize:14,outline:'none',boxSizing:'border-box'}}/>
                      {!msgTo && <p style={{fontSize:11,color:'#ffcb52',marginTop:4}}>⚠️ Will send to ALL users</p>}
                    </div>
                    <div>
                      <label style={{fontSize:12,fontWeight:700,color:'var(--Secondary)',display:'block',marginBottom:6,textTransform:'uppercase'}}>Icon (emoji)</label>
                      <input placeholder="🔔" value={nForm.icon} onChange={e=>setNForm(p=>({...p,icon:e.target.value}))} style={{width:'100%',padding:'10px 14px',borderRadius:10,border:'1px solid var(--Border-2)',background:'var(--Bg-3)',color:'var(--White)',fontSize:20,outline:'none',boxSizing:'border-box'}}/>
                    </div>
                  </div>
                  <div>
                    <label style={{fontSize:12,fontWeight:700,color:'var(--Secondary)',display:'block',marginBottom:6,textTransform:'uppercase'}}>Title *</label>
                    <input placeholder="e.g. 🎉 Special Diwali Offer!" value={nForm.title} onChange={e=>setNForm(p=>({...p,title:e.target.value}))} style={{width:'100%',padding:'10px 14px',borderRadius:10,border:'1px solid var(--Border-2)',background:'var(--Bg-3)',color:'var(--White)',fontSize:14,outline:'none',boxSizing:'border-box'}}/>
                  </div>
                  <div>
                    <label style={{fontSize:12,fontWeight:700,color:'var(--Secondary)',display:'block',marginBottom:6,textTransform:'uppercase'}}>Message *</label>
                    <textarea placeholder="Write your notification message..." value={nForm.message} onChange={e=>setNForm(p=>({...p,message:e.target.value}))} rows={3} style={{width:'100%',padding:'10px 14px',borderRadius:10,border:'1px solid var(--Border-2)',background:'var(--Bg-3)',color:'var(--White)',fontSize:14,outline:'none',resize:'vertical',boxSizing:'border-box'}}/>
                  </div>
                  <div style={{display:'grid',gridTemplateColumns:isMobile?'1fr':'1fr 1fr 1fr',gap:14}}>
                    <div>
                      <label style={{fontSize:12,fontWeight:700,color:'var(--Secondary)',display:'block',marginBottom:6,textTransform:'uppercase'}}>Type</label>
                      <select value={nForm.type} onChange={e=>setNForm(p=>({...p,type:e.target.value}))} style={{width:'100%',padding:'10px 14px',borderRadius:10,border:'1px solid var(--Border-2)',background:'var(--Bg-3)',color:'var(--White)',fontSize:14,outline:'none'}}>
                        <option value="GENERAL">General</option>
                        <option value="WIN">Win</option>
                        <option value="PROMO">Promo</option>
                        <option value="SYSTEM">System</option>
                        <option value="FESTIVAL">Festival</option>
                      </select>
                    </div>
                    <div>
                      <label style={{fontSize:12,fontWeight:700,color:'var(--Secondary)',display:'block',marginBottom:6,textTransform:'uppercase'}}>Expires At (optional)</label>
                      <input type="datetime-local" value={nForm.expiresAt} onChange={e=>setNForm(p=>({...p,expiresAt:e.target.value}))} style={{width:'100%',padding:'10px 14px',borderRadius:10,border:'1px solid var(--Border-2)',background:'var(--Bg-3)',color:'var(--White)',fontSize:13,outline:'none',boxSizing:'border-box'}}/>
                    </div>
                    <div style={{display:'flex',alignItems:'flex-end',paddingBottom:2}}>
                      <label style={{display:'flex',alignItems:'center',gap:8,cursor:'pointer',fontSize:14,fontWeight:600}}>
                        <input type="checkbox" checked={nForm.isPinned} onChange={e=>setNForm(p=>({...p,isPinned:e.target.checked}))} style={{width:18,height:18,accentColor:'#fe8c45'}}/>
                        📌 Pin to top
                      </label>
                    </div>
                  </div>
                  <button onClick={async()=>{
                    if(!nForm.title||!nForm.message){toast.error('Title and message required');return;}
                    setMsgSending(true);
                    const body={action:'create',...nForm,userId:msgTo||undefined};
                    const r=await authFetch('/api/admin/notifications',{method:'POST',body:JSON.stringify(body)});
                    const d=await r.json();
                    if(d.ok||d.id){
                      toast.success(msgTo?'Notification sent!':'Broadcast sent to all users!');
                      setNForm({title:'',message:'',type:'GENERAL',icon:'🔔',color:'#fe8c45',isPinned:false,expiresAt:''});
                      setMsgTo('');
                      authFetch('/api/admin/notifications').then(r=>r.json()).then(d=>{ if(d.notifications) setNotifs(d.notifications); });
                    } else toast.error(d.error??'Failed');
                    setMsgSending(false);
                  }} disabled={msgSending} style={{height:48,borderRadius:12,border:'none',background:'linear-gradient(270deg,#fe8c45,#ca2826)',color:'#fff',fontWeight:900,fontSize:15,cursor:'pointer',opacity:msgSending?0.6:1}}>
                    {msgSending?'Sending...':(msgTo?'📨 Send to User':'📢 Broadcast to All Users')}
                  </button>
                </div>
              </div>

              {/* Sent Notifications List */}
              <div style={{background:'var(--Bg-2)',borderRadius:16,border:'1px solid var(--Border)',padding:24}}>
                <h3 style={{fontWeight:900,fontSize:19,marginBottom:16}}>📋 Sent Notifications</h3>
                {notifs.length===0 ? (
                  <p style={{color:'var(--Secondary)',fontSize:14,textAlign:'center',padding:'24px 0'}}>No notifications sent yet</p>
                ) : (
                  <div style={{display:'flex',flexDirection:'column',gap:10}}>
                    {notifs.map((n:any)=>(
                      <div key={n.id}>
                        <div style={{background:'var(--Bg-3)',borderRadius:12,padding:'14px 16px',display:'flex',alignItems:'flex-start',gap:14,border:editingNotif?.id===n.id?'1px solid #fe8c45':'1px solid var(--Border-2)'}}>
                          <span style={{fontSize:24,flexShrink:0}}>{n.icon||'🔔'}</span>
                          <div style={{flex:1,minWidth:0}}>
                            <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:3}}>
                              <span style={{fontWeight:800,fontSize:14}}>{n.title}</span>
                              {n.isPinned && <span style={{fontSize:11,background:'#fe8c45',color:'#fff',borderRadius:6,padding:'1px 7px',fontWeight:700}}>PINNED</span>}
                              <span style={{fontSize:11,background:'rgba(255,255,255,0.08)',borderRadius:6,padding:'1px 7px',color:'var(--Secondary)'}}>{n.type}</span>
                              {n.userId ? <span style={{fontSize:11,color:'#3498db'}}>→ User</span> : <span style={{fontSize:11,color:'#2ecc71'}}>→ All</span>}
                            </div>
                            <div style={{fontSize:13,color:'var(--Secondary)',marginBottom:6}}>{n.message}</div>
                            <div style={{fontSize:11,color:'var(--Secondary)',display:'flex',gap:16}}>
                              <span>👁️ {n._count?.reads??0} read</span>
                              <span>{new Date(n.createdAt).toLocaleString('en-IN')}</span>
                            </div>
                          </div>
                          <div style={{display:'flex',gap:6,flexShrink:0}}>
                            <button onClick={()=>setEditingNotif(editingNotif?.id===n.id?null:{id:n.id,title:n.title,message:n.message,type:n.type,icon:n.icon||'🔔',isPinned:n.isPinned})}
                              style={{background:'rgba(52,152,219,0.15)',border:'1px solid rgba(52,152,219,0.3)',color:'#3498db',borderRadius:8,padding:'6px 12px',cursor:'pointer',fontSize:12,fontWeight:700}}>
                              {editingNotif?.id===n.id?'Cancel':'Edit'}
                            </button>
                            <button onClick={async()=>{
                              if(!confirm('Delete this notification permanently?')) return;
                              await authFetch('/api/admin/notifications',{method:'POST',body:JSON.stringify({action:'delete',id:n.id})});
                              setNotifs(p=>p.filter((x:any)=>x.id!==n.id));
                              if(editingNotif?.id===n.id) setEditingNotif(null);
                              toast.success('Deleted');
                            }} style={{background:'rgba(231,76,60,0.15)',border:'1px solid rgba(231,76,60,0.3)',color:'#e74c3c',borderRadius:8,padding:'6px 12px',cursor:'pointer',fontSize:12,fontWeight:700}}>
                              Delete
                            </button>
                          </div>
                        </div>
                        {editingNotif?.id===n.id && (
                          <div style={{background:'var(--Bg-3)',borderRadius:'0 0 12px 12px',padding:'16px',border:'1px solid #fe8c45',borderTop:'none',display:'flex',flexDirection:'column',gap:10}}>
                            <div style={{display:'grid',gridTemplateColumns:'80px 1fr',gap:10}}>
                              <div>
                                <label style={{fontSize:11,color:'var(--Secondary)',display:'block',marginBottom:4,textTransform:'uppercase',fontWeight:700}}>Icon</label>
                                <input value={editingNotif.icon} onChange={e=>setEditingNotif((p:any)=>({...p,icon:e.target.value}))} style={{width:'100%',padding:'8px 10px',borderRadius:8,border:'1px solid var(--Border-2)',background:'var(--Bg-2)',color:'var(--White)',fontSize:18,outline:'none',textAlign:'center'}}/>
                              </div>
                              <div>
                                <label style={{fontSize:11,color:'var(--Secondary)',display:'block',marginBottom:4,textTransform:'uppercase',fontWeight:700}}>Title</label>
                                <input value={editingNotif.title} onChange={e=>setEditingNotif((p:any)=>({...p,title:e.target.value}))} style={{width:'100%',padding:'8px 10px',borderRadius:8,border:'1px solid var(--Border-2)',background:'var(--Bg-2)',color:'var(--White)',fontSize:14,outline:'none'}}/>
                              </div>
                            </div>
                            <div>
                              <label style={{fontSize:11,color:'var(--Secondary)',display:'block',marginBottom:4,textTransform:'uppercase',fontWeight:700}}>Message</label>
                              <textarea value={editingNotif.message} onChange={e=>setEditingNotif((p:any)=>({...p,message:e.target.value}))} rows={2} style={{width:'100%',padding:'8px 10px',borderRadius:8,border:'1px solid var(--Border-2)',background:'var(--Bg-2)',color:'var(--White)',fontSize:13,outline:'none',resize:'vertical',boxSizing:'border-box'}}/>
                            </div>
                            <div style={{display:'flex',gap:10,alignItems:'center'}}>
                              <select value={editingNotif.type} onChange={e=>setEditingNotif((p:any)=>({...p,type:e.target.value}))} style={{padding:'8px 10px',borderRadius:8,border:'1px solid var(--Border-2)',background:'var(--Bg-2)',color:'var(--White)',fontSize:13,outline:'none'}}>
                                <option value="GENERAL">General</option>
                                <option value="WIN">Win</option>
                                <option value="PROMO">Promo</option>
                                <option value="SYSTEM">System</option>
                                <option value="FESTIVAL">Festival</option>
                              </select>
                              <label style={{display:'flex',alignItems:'center',gap:6,cursor:'pointer',fontSize:13,fontWeight:600}}>
                                <input type="checkbox" checked={editingNotif.isPinned} onChange={e=>setEditingNotif((p:any)=>({...p,isPinned:e.target.checked}))} style={{width:16,height:16,accentColor:'#fe8c45'}}/>
                                📌 Pinned
                              </label>
                              <button onClick={async()=>{
                                const r=await authFetch('/api/admin/notifications',{method:'POST',body:JSON.stringify({action:'update',...editingNotif})});
                                const d=await r.json();
                                if(d.ok){
                                  setNotifs(p=>p.map((x:any)=>x.id===editingNotif.id?{...x,...editingNotif}:x));
                                  setEditingNotif(null);
                                  toast.success('Updated');
                                } else toast.error(d.error??'Failed');
                              }} style={{marginLeft:'auto',background:'linear-gradient(270deg,#fe8c45,#ca2826)',border:'none',color:'#fff',borderRadius:8,padding:'8px 20px',cursor:'pointer',fontSize:13,fontWeight:700}}>
                                💾 Save Changes
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ── Retailers Tab ───────────────────────────────────────────────── */}
          {tab === 'retailers' && (() => {
            if (!retailersLoaded) {
              authFetch('/api/admin/retailers').then(r=>r.json()).then(d=>{
                if(d.retailers) setRetailers(d.retailers);
                setRetailersLoaded(true);
              }).catch(()=>setRetailersLoaded(true));
            }
            return (
              <div style={{ display:'flex', flexDirection:'column', gap:24 }}>
                {/* Create Retailer */}
                <div style={card}>
                  <div style={{ padding:'20px 24px', borderBottom:'1px solid var(--Border)' }}>
                    <h3 style={{ fontWeight:800, fontSize:17, margin:0 }}>➕ Create Retailer</h3>
                    <p style={{ color:'var(--Secondary)', fontSize:13, margin:'4px 0 0' }}>Link an existing user (by phone) or create a new RETAILER account</p>
                  </div>
                  <div style={{ padding:'20px 24px', display:'flex', gap:12, flexWrap:'wrap' }}>
                    <div style={{ flex:1, minWidth:160 }}>
                      <label style={label}>Retailer Name</label>
                      <input style={inp} placeholder="e.g. Raju Shop" value={rForm.name} onChange={e=>setRForm(p=>({...p,name:e.target.value}))} />
                    </div>
                    <div style={{ flex:1, minWidth:160 }}>
                      <label style={label}>Phone Number</label>
                      <input style={inp} placeholder="10-digit phone" value={rForm.phone} onChange={e=>setRForm(p=>({...p,phone:e.target.value}))} />
                    </div>
                    <div style={{ width:120 }}>
                      <label style={label}>Commission %</label>
                      <input style={inp} type="number" min="0" max="100" value={rForm.commissionPct} onChange={e=>setRForm(p=>({...p,commissionPct:e.target.value}))} />
                    </div>
                    <div style={{ display:'flex', alignItems:'flex-end' }}>
                      <button disabled={rLoading} onClick={async()=>{
                        if (!rForm.name || !rForm.phone) { toast.error('Name and phone required'); return; }
                        setRLoading(true);
                        const r = await authFetch('/api/admin/retailers', { method:'POST', body: JSON.stringify({ name:rForm.name, phone:rForm.phone, commissionPct:Number(rForm.commissionPct) }) });
                        const d = await r.json();
                        if (d.ok) {
                          toast.success('Retailer created');
                          setRCreated(d.message ?? `Login: ${d.loginCode}`);
                          setRetailers(p=>[d.retailer,...p]);
                          setRForm({ name:'', phone:'', commissionPct:'10' });
                        } else toast.error(d.error ?? 'Failed');
                        setRLoading(false);
                      }} style={{ padding:'11px 24px', borderRadius:10, background:'linear-gradient(270deg,#fe8c45,#ca2826)', border:'none', color:'#fff', fontWeight:700, cursor:'pointer', fontSize:14, opacity:rLoading?0.6:1 }}>
                        {rLoading ? '...' : 'Create'}
                      </button>
                    </div>
                  </div>
                  {rCreated && (
                    <div style={{ margin:'0 24px 20px', padding:'12px 16px', borderRadius:10, background:'rgba(34,197,94,0.08)', border:'1px solid rgba(34,197,94,0.3)', display:'flex', justifyContent:'space-between', gap:12, alignItems:'center' }}>
                      <span style={{ fontSize:13, color:'#22c55e', fontWeight:600 }}>{rCreated}</span>
                      <div style={{ display:'flex', gap:8 }}>
                        <button onClick={()=>{ navigator.clipboard.writeText(rCreated); toast.success('Copied'); }} style={{ padding:'5px 12px', borderRadius:8, background:'var(--Bg-3)', border:'1px solid var(--Border)', color:'var(--White)', cursor:'pointer', fontSize:12 }}>Copy</button>
                        <button onClick={()=>setRCreated(null)} style={{ padding:'5px 10px', borderRadius:8, background:'transparent', border:'1px solid var(--Border)', color:'var(--Secondary)', cursor:'pointer', fontSize:12 }}>✕</button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Retailers List */}
                <div style={card}>
                  <div style={{ padding:'20px 24px', borderBottom:'1px solid var(--Border)' }}>
                    <h3 style={{ fontWeight:800, fontSize:17, margin:0 }}>🏪 All Retailers ({retailers.length})</h3>
                  </div>
                  <div style={{ padding:'20px 24px' }}>
                    {!retailersLoaded ? (
                      <p style={{ color:'var(--Secondary)', fontSize:14 }}>Loading...</p>
                    ) : retailers.length === 0 ? (
                      <p style={{ color:'var(--Secondary)', fontSize:14 }}>No retailers yet. Create one above.</p>
                    ) : (
                      <div style={{ display:'flex', flexDirection:'column', gap:12 }}>
                        {retailers.map((ret:any) => (
                          <div key={ret.id} style={{ background:'var(--Bg-3)', borderRadius:12, padding:'16px 20px', border:'1px solid var(--Border-2)', display:'flex', flexWrap:'wrap', gap:16, alignItems:'center' }}>
                            <div style={{ flex:1, minWidth:200 }}>
                              <div style={{ fontWeight:800, fontSize:15 }}>{ret.name}</div>
                              <div style={{ color:'var(--Secondary)', fontSize:12, marginTop:2 }}>
                                Code: <b style={{ color:'#fe8c45' }}>{ret.code}</b> · Phone: {ret.phone}
                              </div>
                              <div style={{ color:'var(--Secondary)', fontSize:12, marginTop:2 }}>
                                User: {ret.user?.name ?? '—'} · Sales: {ret.totalSales} tickets · Commission earned: ₹{ret.totalCommission}
                              </div>
                            </div>
                            <div style={{ display:'flex', gap:10, alignItems:'center', flexWrap:'wrap' }}>
                              <div>
                                <label style={{ ...label, marginBottom:2 }}>Commission %</label>
                                <input type="number" min="0" max="100" defaultValue={ret.commissionPct} style={{ ...inp, width:80, padding:'6px 10px', fontSize:13 }}
                                  onBlur={async(e)=>{
                                    const val = Number(e.target.value);
                                    if (val === ret.commissionPct) return;
                                    const r = await authFetch('/api/admin/retailers', { method:'PATCH', body: JSON.stringify({ retailerId:ret.id, commissionPct:val }) });
                                    const d = await r.json();
                                    if(d.ok){ setRetailers(p=>p.map((x:any)=>x.id===ret.id?{...x,commissionPct:val}:x)); toast.success('Updated'); }
                                    else toast.error(d.error??'Failed');
                                  }}
                                />
                              </div>
                              <div style={{ display:'flex', flexDirection:'column', alignItems:'center', gap:4 }}>
                                <label style={{ ...label, marginBottom:0 }}>Active</label>
                                <input type="checkbox" checked={ret.isActive} style={{ width:18, height:18, accentColor:'#22c55e', cursor:'pointer' }}
                                  onChange={async(e)=>{
                                    const val = e.target.checked;
                                    const r = await authFetch('/api/admin/retailers', { method:'PATCH', body: JSON.stringify({ retailerId:ret.id, isActive:val }) });
                                    const d = await r.json();
                                    if(d.ok){ setRetailers(p=>p.map((x:any)=>x.id===ret.id?{...x,isActive:val}:x)); toast.success(val?'Activated':'Deactivated'); }
                                    else toast.error(d.error??'Failed');
                                  }}
                                />
                              </div>
                              <button onClick={async()=>{
                                if (!confirm(`Delete retailer ${ret.name}?`)) return;
                                const r = await authFetch('/api/admin/retailers', { method:'DELETE', body: JSON.stringify({ retailerId:ret.id }) });
                                const d = await r.json();
                                if(d.ok){ setRetailers(p=>p.filter((x:any)=>x.id!==ret.id)); toast.success('Deleted'); }
                                else toast.error(d.error??'Failed');
                              }} style={{ padding:'8px 14px', borderRadius:8, background:'rgba(239,68,68,0.15)', border:'1px solid rgba(239,68,68,0.3)', color:'#ef4444', cursor:'pointer', fontSize:12, fontWeight:700 }}>
                                🗑 Delete
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })()}

        </div>
      </div>

      <style>{`@media(max-width:767px){.admin-tabs{overflow-x:auto!important;flex-wrap:nowrap!important}.admin-tabs button{flex-shrink:0!important;white-space:nowrap!important}}`}</style>
      <footer id="footer">
        <div className="footer-bottom" style={{ paddingTop:24, paddingBottom:24 }}>
          <div className="tf-container">
            <div className="wrapper">
              <div className="center"><ul style={{ display:'flex', gap:24 }}>
                <li><Link href="/">Home</Link></li>
                <li><Link href="/games/lottery">Lottery</Link></li>
                <li><Link href="/games/matka">Money Bank</Link></li>
              </ul></div>
              <div className="right"><span>© 2026 Supreme Gaming Engine</span></div>
            </div>
          </div>
        </div>
      </footer>
    </>
  );
}