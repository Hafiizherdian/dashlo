'use client';

import { useState, useEffect, useMemo } from 'react';
import React from 'react';
import { tk } from '@/lib/theme';

type Theme = 'light' | 'dark';

interface PriceRow {
  id: number;
  product_id: number;
  product_name: string;
  category: string;
  factory: string;
  area_id: number;
  area_slug: string;
  city_name: string;
  area_name: string;
  agent_type: string;
  regional: string;
  dbp: string;
  wbp: string;
  rbp: string;
  cbp: string;
  pita_cukai: string;
  hje: string;
  tarif: string;
  hpp: string;
  updated_at: string;
  scheduled_count: number;
  active_period_from: string | null;
}

interface Product {
  id: number;
  name: string;
  category: string;
  factory: string;
}

interface HargaApiData {
  prices: PriceRow[];
  areas: any[];
  products: Product[];
  regionals: string[];
  agentTypes: string[];
}

type PriceField = 'wbp' | 'rbp' | 'cbp' | 'dbp' | 'pita_cukai' | 'hje' | 'tarif' | 'hpp';

const ALL_PRICE_FIELDS: { key: PriceField; label: string }[] = [
  { key: 'wbp',        label: 'WBP'        },
  { key: 'rbp',        label: 'RBP'        },
  { key: 'cbp',        label: 'CBP'        },
  { key: 'dbp',        label: 'DBP'        },
  { key: 'pita_cukai', label: 'Pita Cukai' },
  { key: 'hje',        label: 'HJE'        },
  { key: 'tarif',      label: 'Tarif'      },
  { key: 'hpp',        label: 'HPP'        },
];

const FONT_MONO = '"IBM Plex Mono", monospace';
const FONT_SANS = '"IBM Plex Sans", sans-serif';

function fmt(v: string | number | null | undefined): string {
  const n = parseFloat(String(v ?? ''));
  if (!n || isNaN(n)) return '';
  return n.toLocaleString('id-ID');
}

function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
}

function useIsMobile(breakpoint = 768) {
  const [isMobile, setIsMobile] = useState<boolean | null>(null);
  useEffect(() => {
    const mq = window.matchMedia(`(max-width: ${breakpoint}px)`);
    setIsMobile(mq.matches);
    const handler = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [breakpoint]);
  return isMobile;
}

interface Props { theme: Theme; }

interface FilterDef {
  key: string;
  label: string;
  value: string;
  set: (v: string) => void;
  all: string;
  opts: { v: string; l: string }[];
}

export default function Actual({ theme }: Props) {
  const t = tk[theme];
  const isDark = theme === 'dark';
  const isMobile = useIsMobile();

  const [data,            setData]            = useState<HargaApiData | null>(null);
  const [loading,         setLoading]         = useState(true);
  const [refreshing,      setRefreshing]      = useState(false);
  const [error,           setError]           = useState<string | null>(null);
  const [search,          setSearch]          = useState('');
  const [filterFactory,   setFilterFactory]   = useState('');
  const [filterCategory,  setFilterCategory]  = useState('');
  const [filterProduct,   setFilterProduct]   = useState('');
  const [filterRegional,  setFilterRegional]  = useState('');
  const [filterAgentType, setFilterAgentType] = useState('');
  const [activeFields,    setActiveFields]    = useState<PriceField[]>([
    'wbp', 'rbp', 'cbp', 'dbp', 'pita_cukai', 'hje', 'tarif', 'hpp',
  ]);

  const [filterOpen,         setFilterOpen]         = useState(false);
  const [expandedIds,        setExpandedIds]        = useState<number[]>([]);
  const [collapsedRegionals, setCollapsedRegionals] = useState<string[]>([]);

  async function fetchData() {
    // Data lama tetap tampil saat refresh; skeleton hanya untuk muat pertama
    if (data) setRefreshing(true); else setLoading(true);
    setError(null);
    try {
      const res  = await fetch('/api/harga');
      const json = await res.json();
      if (!json.success) throw new Error(json.error || 'Gagal mengambil data');
      setData(json.data);
    } catch (e: any) {
      setError(e.message ?? 'Error tidak diketahui');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => { fetchData(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  // Kunci scroll body & tutup bottom sheet dengan Esc (mobile)
  useEffect(() => {
    if (!filterOpen || !isMobile) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setFilterOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [filterOpen, isMobile]);

  const factories = useMemo(() => {
    if (!data) return [];
    return [...new Set(data.products.map(p => p.factory))].sort();
  }, [data]);

  const categories = useMemo(() => {
    if (!data) return [];
    return [...new Set(data.products.map(p => p.category))].sort();
  }, [data]);

  const colProducts = useMemo(() => {
    if (!data) return [];
    return data.products
      .filter(p =>
        (!filterFactory  || p.factory  === filterFactory) &&
        (!filterCategory || p.category === filterCategory) &&
        (!filterProduct  || p.id === parseInt(filterProduct))
      )
      .sort((a, b) => a.factory.localeCompare(b.factory) || a.name.localeCompare(b.name));
  }, [data, filterFactory, filterCategory, filterProduct]);

  const priceMap = useMemo(() => {
    if (!data) return new Map<string, PriceRow>();
    const m = new Map<string, PriceRow>();
    data.prices.forEach(r => m.set(`${r.product_id}_${r.area_id}`, r));
    return m;
  }, [data]);

  // Area yang punya perubahan harga terjadwal + tanggal update terbaru
  const { scheduledAreas, lastUpdated } = useMemo(() => {
    const sch = new Map<number, string | null>();
    let latest = 0;
    (data?.prices ?? []).forEach(r => {
      if (r.scheduled_count > 0 && !sch.has(r.area_id)) sch.set(r.area_id, r.active_period_from);
      const ts = new Date(r.updated_at).getTime();
      if (!isNaN(ts) && ts > latest) latest = ts;
    });
    return { scheduledAreas: sch, lastUpdated: latest ? new Date(latest).toISOString() : '' };
  }, [data]);

  const regionalGroups = useMemo(() => {
    if (!data) return new Map<string, PriceRow[]>();
    const q = search.trim().toLowerCase();
    const productIds = new Set(colProducts.map(p => p.id));
    const filtered = data.prices.filter(r =>
      productIds.has(r.product_id) &&
      (!filterRegional  || r.regional   === filterRegional) &&
      (!filterAgentType || r.agent_type === filterAgentType) &&
      (!q || `${r.area_name} ${r.city_name}`.toLowerCase().includes(q))
    );
    const areaMap = new Map<number, PriceRow>();
    filtered.forEach(r => { if (!areaMap.has(r.area_id)) areaMap.set(r.area_id, r); });
    const groups = new Map<string, PriceRow[]>();
    areaMap.forEach(r => {
      const reg = r.regional || '–';
      if (!groups.has(reg)) groups.set(reg, []);
      groups.get(reg)!.push(r);
    });
    groups.forEach(arr => arr.sort((a, b) => a.city_name.localeCompare(b.city_name)));
    return new Map([...groups.entries()].sort((a, b) => a[0].localeCompare(b[0])));
  }, [data, colProducts, filterRegional, filterAgentType, search]);

  const factoryGroups = useMemo(() => {
    const seen = new Map<string, Product[]>();
    colProducts.forEach(p => {
      if (!seen.has(p.factory)) seen.set(p.factory, []);
      seen.get(p.factory)!.push(p);
    });
    return [...seen.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([factory, products]) => ({ factory, products }));
  }, [colProducts]);

  function toggleField(key: PriceField) {
    setActiveFields(prev =>
      prev.includes(key)
        ? prev.length > 1 ? prev.filter(k => k !== key) : prev
        : [...prev, key]
    );
  }

  function shortFactory(name: string) {
    return name.replace('PT. ', '').replace('PR. ', '');
  }

  function toggleArea(areaId: number) {
    setExpandedIds(prev =>
      prev.includes(areaId) ? prev.filter(id => id !== areaId) : [...prev, areaId]
    );
  }

  function toggleRegional(reg: string) {
    setCollapsedRegionals(prev =>
      prev.includes(reg) ? prev.filter(r => r !== reg) : [...prev, reg]
    );
  }

  function resetFilters() {
    setSearch('');
    setFilterFactory('');
    setFilterCategory('');
    setFilterProduct('');
    setFilterRegional('');
    setFilterAgentType('');
  }

  // ── Design tokens ──────────────────────────────────────────────────────────
  const C = {
    bg:           t.cardbg,
    bgSubtle:     t.tableHead,
    bgSunken:     isDark ? '#1a1a1a' : '#f5f5f5',
    border:       t.border,
    borderCard:   t.borderCard,
    borderInput:  t.borderInput,
    text:         t.text,
    textSub:      t.textSub,
    textMuted:    t.textMuted,
    textFaint:    t.textFaint,
    accentBg:     isDark ? 'rgba(34,197,94,0.10)' : 'rgba(28,151,6,0.07)',
    accentText:   isDark ? '#22c55e' : '#15803d',
    accentBorder: isDark ? 'rgba(34,197,94,0.30)' : 'rgba(28,151,6,0.25)',
    rowAlt:       isDark ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.018)',
    rowHover:     isDark ? 'rgba(34,197,94,0.09)' : 'rgba(28,151,6,0.07)',
    warnText:     isDark ? '#fbbf24' : '#b45309',
    warnBg:       isDark ? 'rgba(251,191,36,0.12)' : 'rgba(180,83,9,0.08)',
    warnBorder:   isDark ? 'rgba(251,191,36,0.35)' : 'rgba(180,83,9,0.30)',
    bgSubtle2:    t.tableAlt,

    // Teks & border di atas background kuning (tableHead / tableAlt)
    onYellow:     '#451a03',
    onYellowSub:  '#78350f',
    onYellowMute: '#92400e',
    yBorder:      'rgba(120,53,15,0.25)',
  };

  const css = `
    :root { color-scheme: ${isDark ? 'dark' : 'light'}; }
    .hg-select option { background: ${t.optionBg}; color: ${C.text}; }
    .hg-btn, .hg-select, .hg-input { transition: border-color .12s, background .12s, color .12s; }
    .hg-btn:focus-visible, .hg-select:focus-visible, .hg-input:focus-visible, .hg-tap:focus-visible {
      outline: 2px solid ${C.accentText}; outline-offset: 1px;
    }
    .hg-btn:hover:not(:disabled), .hg-select:hover { border-color: ${C.accentBorder} !important; }
    .hg-row:hover > td:not(:first-child) { background: ${C.rowHover} !important; }
    /* Kolom label sticky harus tetap solid: warna hover dilapis (gradient) di atas background-color asli */
    .hg-row:hover > td:first-child { background-image: linear-gradient(${C.rowHover}, ${C.rowHover}) !important; }
    .hg-tap:active { background: ${C.rowHover}; }
    .hg-scroll::-webkit-scrollbar { height: 0; width: 0; }
    .hg-scroll { scrollbar-width: none; }
    .hg-table-wrap::-webkit-scrollbar { height: 10px; width: 10px; }
    .hg-table-wrap::-webkit-scrollbar-thumb { background: ${C.borderInput}; border-radius: 6px; }
    .hg-table-wrap::-webkit-scrollbar-track { background: transparent; }
    @keyframes hg-shimmer { 0% { opacity: .45 } 50% { opacity: .9 } 100% { opacity: .45 } }
    @keyframes hg-spin { to { transform: rotate(360deg) } }
    @keyframes hg-sheet { from { transform: translateY(100%) } to { transform: translateY(0) } }
    @keyframes hg-fade { from { opacity: 0 } to { opacity: 1 } }
    @media (prefers-reduced-motion: reduce) {
      .hg-anim { animation: none !important; }
    }
  `;

  const selectStyle: React.CSSProperties = {
    background:   t.inputbg,
    border:       `1px solid ${C.borderInput}`,
    borderRadius: 6,
    color:        C.text,
    fontSize:     11,
    fontFamily:   FONT_MONO,
    padding:      '0 8px',
    height:       30,
    outline:      'none',
    cursor:       'pointer',
    minWidth:     96,
    colorScheme:  isDark ? 'dark' : 'light',
  };

  const searchInputStyle: React.CSSProperties = {
    background:   t.inputbg,
    border:       `1px solid ${C.borderInput}`,
    borderRadius: 6,
    color:        C.text,
    fontSize:     12,
    fontFamily:   FONT_SANS,
    padding:      '0 28px 0 30px',
    height:       30,
    outline:      'none',
    width:        '100%',
    boxSizing:    'border-box',
  };

  const fieldPillStyle = (active: boolean, big = false): React.CSSProperties => ({
    padding:       big ? '0 12px' : '0 9px',
    height:        big ? 34 : 24,
    border:        `1px solid ${active ? C.accentBorder : C.borderInput}`,
    borderRadius:  big ? 17 : 4,
    background:    active ? C.accentBg : 'transparent',
    color:         active ? C.accentText : C.textMuted,
    fontSize:      big ? 11 : 10,
    fontFamily:    FONT_MONO,
    fontWeight:    active ? 600 : 400,
    cursor:        'pointer',
    letterSpacing: '0.04em',
    whiteSpace:    'nowrap',
    flexShrink:    0,
  });

  const agentBadgeStyle: React.CSSProperties = {
    display:       'inline-block',
    fontSize:      9,
    fontFamily:    FONT_MONO,
    fontWeight:    600,
    padding:       '1px 5px',
    borderRadius:  3,
    letterSpacing: '0.06em',
    textTransform: 'uppercase',
    border:        `1px solid ${C.borderCard}`,
    color:         C.textMuted,
    background:    'transparent',
    verticalAlign: 'middle',
    whiteSpace:    'nowrap',
  };

  const scheduledBadgeStyle: React.CSSProperties = {
    ...agentBadgeStyle,
    color:      C.warnText,
    background: C.warnBg,
    border:     `1px solid ${C.warnBorder}`,
  };

  const iconBtn: React.CSSProperties = {
    display:        'inline-flex',
    alignItems:     'center',
    justifyContent: 'center',
    gap:            5,
    background:     'transparent',
    border:         `1px solid ${C.borderInput}`,
    borderRadius:   6,
    color:          C.textMuted,
    fontSize:       10,
    fontFamily:     FONT_MONO,
    fontWeight:     600,
    letterSpacing:  '0.04em',
    cursor:         'pointer',
    padding:        '0 10px',
    height:         30,
    whiteSpace:     'nowrap',
  };

  // Desktop table styles
  const thFactory: React.CSSProperties = {
    background:    C.bgSubtle,
    borderBottom:  `1px solid ${C.yBorder}`,
    borderRight:   `1px solid ${C.yBorder}`,
    padding:       '5px 10px',
    fontSize:      9,
    fontWeight:    700,
    fontFamily:    FONT_MONO,
    color:         C.onYellow,
    textAlign:     'center',
    letterSpacing: '0.08em',
    textTransform: 'uppercase',
    position:      'sticky',
    top:           0,
    zIndex:        3,
    whiteSpace:    'nowrap',
  };

  const thProduct: React.CSSProperties = {
    background:    C.bgSubtle,
    borderBottom:  `2px solid ${C.yBorder}`,
    borderRight:   `1px solid ${C.yBorder}`,
    padding:       '5px 8px',
    fontSize:      10,
    fontWeight:    500,
    color:         C.onYellow,
    textAlign:     'center',
    maxWidth:      104,
    minWidth:      84,
    lineHeight:    1.3,
    position:      'sticky',
    top:           29,
    zIndex:        3,
    whiteSpace:    'normal',
    verticalAlign: 'bottom',
  };

  const thCorner: React.CSSProperties = {
    minWidth:     220,
    position:     'sticky',
    left:         0,
    background:   C.bgSubtle,
    borderRight:  `2px solid ${C.yBorder}`,
    zIndex:       5,
    padding:      '6px 14px',
    textAlign:    'left',
    top:          0,
    borderBottom: `1px solid ${C.yBorder}`,
  };

  const thCorner2: React.CSSProperties = {
    ...thCorner,
    top:          29,
    borderBottom: `2px solid ${C.yBorder}`,
    zIndex:       6,
  };

  const trRegional: React.CSSProperties = {
    position:      'sticky',
    left:          0,
    zIndex:        2,
    background:    C.bgSubtle,
    borderBottom:  `1px solid ${C.yBorder}`,
    borderRight:   `2px solid ${C.yBorder}`,
    padding:       0,
    whiteSpace:    'nowrap',
  };

  const tdArea: React.CSSProperties = {
    position:     'sticky',
    left:         0,
    zIndex:       1,
    background:   C.bgSunken,
    borderRight:  `2px solid ${C.borderCard}`,
    borderBottom: `1px solid ${C.border}`,
    padding:      '6px 14px 6px 22px',
    whiteSpace:   'nowrap',
  };

  const tdFieldLabel = (isLast: boolean): React.CSSProperties => ({
    position:      'sticky',
    left:          0,
    zIndex:        1,
    background:    C.bg,
    borderRight:   `2px solid ${C.borderCard}`,
    borderBottom:  isLast ? `1px solid ${C.borderCard}` : `1px solid ${C.border}`,
    padding:       '3px 14px 3px 36px',
    fontSize:      10,
    fontFamily:    FONT_MONO,
    color:         C.textSub,
    letterSpacing: '0.04em',
    whiteSpace:    'nowrap',
  });

  const tdValue = (hasValue: boolean, isLast: boolean): React.CSSProperties => ({
    borderBottom: isLast ? `1px solid ${C.borderCard}` : `1px solid ${C.border}`,
    borderRight:  `1px solid ${C.border}`,
    padding:      '3px 12px 3px 8px',
    textAlign:    'right',
    color:        hasValue ? C.text : C.textFaint,
    fontFamily:   FONT_MONO,
    fontWeight:   hasValue ? 500 : 400,
    fontSize:     11,
    whiteSpace:   'nowrap',
    minWidth:     84,
    fontVariantNumeric: 'tabular-nums',
  });

  const tdBlank = (isRegionalRow: boolean, isAreaRow = false): React.CSSProperties => ({
    background:   isRegionalRow ? C.bgSubtle : isAreaRow ? C.bgSunken : C.bg,
    borderBottom: `1px solid ${isRegionalRow ? C.yBorder : C.border}`,
    borderRight:  `1px solid ${isRegionalRow ? C.yBorder : C.border}`,
  });

  // ── Early states ───────────────────────────────────────────────────────────
  if (isMobile === null) return null;

  if (loading && !data) {
    const bar = (w: string, h = 12): React.CSSProperties => ({
      width: w, height: h, borderRadius: 4, background: C.borderCard, opacity: 0.6,
    });
    return (
      <div style={{ width: '100%', background: C.bg }} aria-busy="true" aria-live="polite">
        <style>{css}</style>
        <div style={{ padding: '12px 14px', display: 'flex', gap: 8, borderBottom: `1px solid ${C.borderCard}` }}>
          <div className="hg-anim" style={{ ...bar('40%', 30), animation: 'hg-shimmer 1.4s infinite' }} />
          <div className="hg-anim" style={{ ...bar('18%', 30), animation: 'hg-shimmer 1.4s infinite' }} />
          <div className="hg-anim" style={{ ...bar('18%', 30), animation: 'hg-shimmer 1.4s infinite' }} />
        </div>
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} style={{ padding: '14px', display: 'flex', justifyContent: 'space-between', borderBottom: `1px solid ${C.border}` }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, width: '55%' }}>
              <div className="hg-anim" style={{ ...bar('70%'), animation: `hg-shimmer 1.4s ${i * 0.08}s infinite` }} />
              <div className="hg-anim" style={{ ...bar('40%', 9), animation: `hg-shimmer 1.4s ${i * 0.08}s infinite` }} />
            </div>
            <div className="hg-anim" style={{ ...bar('14%'), animation: `hg-shimmer 1.4s ${i * 0.08}s infinite` }} />
          </div>
        ))}
        <div style={{ padding: '1rem', textAlign: 'center', color: C.textFaint, fontFamily: FONT_MONO, fontSize: 10 }}>
          Memuat data harga…
        </div>
      </div>
    );
  }

  if (error && !data) return (
    <div role="alert" style={{
      padding:       '3rem 1.5rem',
      textAlign:     'center',
      color:         t.red?.text ?? '#ef4444',
      fontFamily:    FONT_MONO,
      fontSize:      11,
      display:       'flex',
      flexDirection: 'column',
      alignItems:    'center',
      gap:           12,
    }}>
      <style>{css}</style>
      <span>Gagal memuat: {error}</span>
      <button onClick={fetchData} className="hg-btn" style={{ ...iconBtn, height: 34, padding: '0 16px' }}>
        Coba lagi
      </button>
    </div>
  );

  if (!data) return null;

  const activeFieldDefs = ALL_PRICE_FIELDS.filter(f => activeFields.includes(f.key));
  const totalArea = [...regionalGroups.values()].flat().length;

  const filterDefs: FilterDef[] = [
    { key: 'factory',  label: 'Pabrik',    value: filterFactory,   set: setFilterFactory,   all: 'Semua pabrik',    opts: factories.map(f => ({ v: f, l: shortFactory(f) })) },
    { key: 'category', label: 'Kategori',  value: filterCategory,  set: setFilterCategory,  all: 'Semua kategori',  opts: categories.map(c => ({ v: c, l: c })) },
    { key: 'product',  label: 'Produk',    value: filterProduct,   set: setFilterProduct,   all: 'Semua produk',    opts: colProducts.map(p => ({ v: String(p.id), l: p.name })) },
    { key: 'regional', label: 'Regional',  value: filterRegional,  set: setFilterRegional,  all: 'Semua regional',  opts: data.regionals.map(r => ({ v: r, l: r })) },
    { key: 'agent',    label: 'Tipe Agen', value: filterAgentType, set: setFilterAgentType, all: 'Semua tipe',      opts: data.agentTypes.map(a => ({ v: a, l: a.charAt(0).toUpperCase() + a.slice(1) })) },
  ];

  const activeFilters = filterDefs
    .filter(f => f.value)
    .map(f => ({ ...f, display: f.opts.find(o => o.v === f.value)?.l ?? f.value }));
  const activeFilterCount = activeFilters.length + (search.trim() ? 1 : 0);

  const refreshIcon = (
    <svg
      width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden="true"
      className="hg-anim"
      style={refreshing ? { animation: 'hg-spin .8s linear infinite' } : undefined}
    >
      <path d="M12 7a5 5 0 1 1-1.6-3.7M12 2v3h-3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  );

  const searchIcon = (
    <svg width="13" height="13" viewBox="0 0 14 14" fill="none" aria-hidden="true"
      style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: C.textFaint, pointerEvents: 'none' }}>
      <circle cx="6" cy="6" r="4.2" stroke="currentColor" strokeWidth="1.5"/>
      <path d="M9.3 9.3L12.5 12.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
    </svg>
  );

  const clearSearchBtn = search ? (
    <button
      type="button"
      onClick={() => setSearch('')}
      aria-label="Hapus pencarian"
      className="hg-tap"
      style={{
        position: 'absolute', right: 4, top: '50%', transform: 'translateY(-50%)',
        width: 24, height: 24, border: 'none', background: 'transparent',
        color: C.textMuted, cursor: 'pointer', fontSize: 16, lineHeight: 1, borderRadius: 4,
      }}
    >
      ×
    </button>
  ) : null;

  const staleNotice = error ? (
    <div role="alert" style={{
      padding: '6px 14px', fontSize: 10, fontFamily: FONT_MONO,
      color: t.red?.text ?? '#ef4444', background: t.red?.bg ?? 'rgba(239,68,68,0.1)',
      borderBottom: `1px solid ${C.borderInput}`,
    }}>
      Gagal memperbarui: {error}. Menampilkan data terakhir.
    </div>
  ) : null;

  const emptyState = (
    <div style={{
      padding:       '3rem 1.5rem',
      textAlign:     'center',
      color:         C.textFaint,
      fontFamily:    FONT_MONO,
      fontSize:      11,
      display:       'flex',
      flexDirection: 'column',
      alignItems:    'center',
      gap:           12,
    }}>
      <span>Tidak ada data untuk filter yang dipilih.</span>
      {activeFilterCount > 0 && (
        <button onClick={resetFilters} className="hg-btn" style={{ ...iconBtn, height: 34, padding: '0 16px' }}>
          Reset filter
        </button>
      )}
    </div>
  );

  // ══════════════════════════════════════════════════════════════════════════
  // MOBILE LAYOUT
  // ══════════════════════════════════════════════════════════════════════════
  if (isMobile) {
    const allVisibleAreaIds = [...regionalGroups.values()].flat().map(a => a.area_id);
    const allOpen = allVisibleAreaIds.length > 0 && allVisibleAreaIds.every(id => expandedIds.includes(id));

    return (
      <div style={{ width: '100%', fontFamily: FONT_SANS, display: 'flex', flexDirection: 'column', background: C.bg }}>
        <style>{css}</style>

        {/* ── Top bar sticky ───────────────────────────────────────────── */}
        <div style={{
          position:     'sticky',
          top:          0,
          zIndex:       20,
          background:   C.bg,
          borderBottom: `1px solid ${C.borderCard}`,
        }}>
          {/* Search + filter */}
          <div style={{ display: 'flex', gap: 8, padding: '10px 12px 8px' }}>
            <div style={{ position: 'relative', flex: 1 }}>
              {searchIcon}
              <input
                type="search"
                inputMode="search"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Cari area atau kota…"
                aria-label="Cari area atau kota"
                className="hg-input"
                style={{ ...searchInputStyle, height: 40, fontSize: 14 }}
              />
              {clearSearchBtn}
            </div>
            <button
              onClick={() => setFilterOpen(true)}
              aria-haspopup="dialog"
              aria-label={`Buka filter${activeFilters.length ? `, ${activeFilters.length} aktif` : ''}`}
              className="hg-btn"
              style={{
                ...iconBtn,
                height:     40,
                minWidth:   44,
                padding:    '0 12px',
                background: activeFilters.length ? C.accentBg : 'transparent',
                border:     `1px solid ${activeFilters.length ? C.accentBorder : C.borderInput}`,
                color:      activeFilters.length ? C.accentText : C.text,
                position:   'relative',
              }}
            >
              <svg width="14" height="14" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                <path d="M1 2.5h10M2.5 6h7M4 9.5h4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
              </svg>
              Filter
              {activeFilters.length > 0 && (
                <span style={{
                  background: C.accentText, color: isDark ? '#052e16' : '#fff',
                  borderRadius: 9, fontSize: 9, fontWeight: 700, minWidth: 16, height: 16,
                  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: '0 4px',
                }}>
                  {activeFilters.length}
                </span>
              )}
            </button>
          </div>

          {/* Quick toggle kolom harga */}
          <div
            className="hg-scroll"
            role="group"
            aria-label="Pilih kolom harga"
            style={{ display: 'flex', gap: 6, overflowX: 'auto', padding: '0 12px 8px' }}
          >
            {ALL_PRICE_FIELDS.map(({ key, label }) => (
              <button
                key={key}
                onClick={() => toggleField(key)}
                aria-pressed={activeFields.includes(key)}
                className="hg-btn"
                style={fieldPillStyle(activeFields.includes(key), true)}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Meta line */}
          <div style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            padding: '6px 12px', borderTop: `1px solid ${C.border}`, gap: 8,
          }}>
            <span style={{ fontSize: 10, fontFamily: FONT_MONO, color: C.textFaint, letterSpacing: '0.04em' }}>
              {totalArea} area · {colProducts.length} produk
            </span>
            <div style={{ display: 'flex', gap: 4 }}>
              <button
                onClick={() => setExpandedIds(allOpen ? [] : allVisibleAreaIds)}
                disabled={allVisibleAreaIds.length === 0}
                className="hg-btn"
                style={{ ...iconBtn, height: 28, border: 'none', color: C.accentText }}
              >
                {allOpen ? 'Tutup semua' : 'Buka semua'}
              </button>
              <button
                onClick={fetchData}
                disabled={refreshing}
                aria-label="Muat ulang data"
                className="hg-btn"
                style={{ ...iconBtn, height: 28, width: 32, padding: 0, border: 'none' }}
              >
                {refreshIcon}
              </button>
            </div>
          </div>

          {/* Active filter chips */}
          {activeFilterCount > 0 && (
            <div className="hg-scroll" style={{ display: 'flex', gap: 6, overflowX: 'auto', padding: '0 12px 8px' }}>
              {activeFilters.map(f => (
                <button
                  key={f.key}
                  onClick={() => f.set('')}
                  aria-label={`Hapus filter ${f.label}: ${f.display}`}
                  className="hg-btn"
                  style={{
                    ...iconBtn, height: 26, borderRadius: 13, flexShrink: 0,
                    background: C.accentBg, border: `1px solid ${C.accentBorder}`, color: C.accentText,
                  }}
                >
                  {f.display} <span aria-hidden="true" style={{ fontSize: 13, lineHeight: 1 }}>×</span>
                </button>
              ))}
              <button onClick={resetFilters} className="hg-btn" style={{ ...iconBtn, height: 26, border: 'none', flexShrink: 0 }}>
                Reset
              </button>
            </div>
          )}
        </div>

        {staleNotice}

        {/* ── Area list ────────────────────────────────────────────────── */}
        <div style={{ opacity: refreshing ? 0.6 : 1, transition: 'opacity .15s' }}>
          {[...regionalGroups.entries()].map(([regional, areas]) => {
            const regCollapsed = collapsedRegionals.includes(regional);
            return (
              <section key={regional} aria-label={`Regional ${regional}`}>
                <button
                  onClick={() => toggleRegional(regional)}
                  aria-expanded={!regCollapsed}
                  className="hg-tap"
                  style={{
                    width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    padding: '9px 14px', minHeight: 36,
                    fontSize: 10, fontFamily: FONT_MONO, fontWeight: 700, letterSpacing: '0.10em',
                    textTransform: 'uppercase', color: C.onYellowSub, background: C.bgSubtle,
                    border: 'none', borderTop: `1px solid ${C.yBorder}`, borderBottom: `1px solid ${C.yBorder}`,
                    cursor: 'pointer', textAlign: 'left',
                  }}
                >
                  <span>{regional} <span style={{ opacity: 0.65, fontWeight: 500 }}>· {areas.length}</span></span>
                  <svg width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden="true"
                    style={{ transform: regCollapsed ? 'rotate(-90deg)' : 'none', transition: 'transform .15s' }}>
                    <path d="M3 5l4 4 4-4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                </button>

                {!regCollapsed && areas.map(area => {
                  const isOpen = expandedIds.includes(area.area_id);
                  const sched = scheduledAreas.has(area.area_id);
                  const withPrice = colProducts.filter(p => priceMap.has(`${p.id}_${area.area_id}`));
                  const panelId = `area-panel-${area.area_id}`;

                  return (
                    <div key={area.area_id} style={{ borderBottom: `1px solid ${C.border}` }}>
                      <button
                        onClick={() => toggleArea(area.area_id)}
                        aria-expanded={isOpen}
                        aria-controls={panelId}
                        className="hg-tap"
                        style={{
                          width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                          padding: '12px 14px', gap: 10, minHeight: 56, border: 'none',
                          background: isOpen ? C.bgSunken : 'transparent',
                          cursor: 'pointer', textAlign: 'left', color: C.text,
                          WebkitTapHighlightColor: 'transparent',
                        }}
                      >
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
                          <span style={{ fontSize: 13, fontWeight: 600, fontFamily: FONT_SANS, lineHeight: 1.3 }}>
                            {area.area_name}
                          </span>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            {area.area_name !== area.city_name && (
                              <span style={{ fontSize: 10, color: C.textMuted, fontFamily: FONT_MONO }}>
                                {area.city_name}
                              </span>
                            )}
                            <span style={agentBadgeStyle}>{area.agent_type}</span>
                            {sched && <span style={scheduledBadgeStyle}>Terjadwal</span>}
                          </div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                          <span style={{ fontSize: 10, fontFamily: FONT_MONO, color: C.text }}>
                            {withPrice.length} produk
                          </span>
                          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true"
                            style={{ transform: isOpen ? 'rotate(180deg)' : 'none', transition: 'transform .18s ease', color: C.textFaint }}>
                            <path d="M3 5l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                          </svg>
                        </div>
                      </button>

                      {/* Expanded: kartu per produk, tanpa scroll horizontal */}
                      {isOpen && (
                        <div id={panelId} style={{ background: C.bgSunken, borderTop: `1px solid ${C.accentBorder}`, padding: '4px 0 6px' }}>
                          {sched && (
                            <div style={{
                              margin: '8px 12px 2px', padding: '6px 10px', borderRadius: 6, fontSize: 10,
                              fontFamily: FONT_MONO, color: C.warnText, background: C.warnBg, border: `1px solid ${C.warnBorder}`,
                            }}>
                              Ada perubahan harga terjadwal
                              {scheduledAreas.get(area.area_id) ? ` mulai ${fmtDate(scheduledAreas.get(area.area_id))}` : ''}.
                            </div>
                          )}

                          {withPrice.length === 0 && (
                            <div style={{ padding: '16px 14px', fontSize: 11, fontFamily: FONT_MONO, color: C.textFaint, textAlign: 'center' }}>
                              Belum ada harga untuk produk terpilih.
                            </div>
                          )}

                          {factoryGroups.map(({ factory, products }) => {
                            const list = products.filter(p => priceMap.has(`${p.id}_${area.area_id}`));
                            if (list.length === 0) return null;
                            return (
                              <div key={factory}>
                                <div style={{
                                  padding: '10px 14px 4px', fontSize: 9, fontFamily: FONT_MONO, fontWeight: 700,
                                  letterSpacing: '0.1em', textTransform: 'uppercase', color: C.textSub,
                                }}>
                                  {shortFactory(factory)}
                                </div>
                                {list.map(p => {
                                  const row = priceMap.get(`${p.id}_${area.area_id}`)!;
                                  return (
                                    <div key={p.id} style={{
                                      margin: '0 10px 8px', padding: '10px 12px', borderRadius: 8,
                                      background: C.bg, border: `1px solid ${C.text}`,
                                    }}>
                                      <div style={{ fontSize: 12, fontWeight: 600, color: C.text, fontFamily: FONT_SANS, marginBottom: 8 }}>
                                        {p.name}
                                      </div>
                                      <div style={{
                                        display: 'grid',
                                        gridTemplateColumns: 'repeat(auto-fill, minmax(86px, 1fr))',
                                        gap: '8px 10px',
                                      }}>
                                        {activeFieldDefs.map(({ key, label }) => {
                                          const val = fmt(row[key]);
                                          return (
                                            <div key={key} style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                                              <span style={{
                                                fontSize: 9, fontFamily: FONT_MONO, color: C.warnText,
                                                letterSpacing: '0.06em', textTransform: 'uppercase',
                                              }}>
                                                {label}
                                              </span>
                                              <span style={{
                                                fontSize: 13, fontFamily: FONT_MONO, fontVariantNumeric: 'tabular-nums',
                                                fontWeight: val ? 600 : 400, color: val ? C.text : C.textFaint,
                                              }}>
                                                {val || '—'}
                                              </span>
                                            </div>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            );
                          })}

                          {withPrice.length > 0 && withPrice.length < colProducts.length && (
                            <div style={{ padding: '0 14px 8px', fontSize: 10, fontFamily: FONT_MONO, color: C.textFaint }}>
                              {colProducts.length - withPrice.length} produk belum ada harga di area ini.
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </section>
            );
          })}

          {regionalGroups.size === 0 && emptyState}

          {lastUpdated && regionalGroups.size > 0 && (
            <div style={{ padding: '14px', textAlign: 'center', fontSize: 10, fontFamily: FONT_MONO, color: C.textFaint }}>
              Pembaruan terakhir {fmtDate(lastUpdated)}
            </div>
          )}
        </div>

        {/* ── Bottom sheet filter ──────────────────────────────────────── */}
        {filterOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Filter harga"
            style={{ position: 'fixed', inset: 0, zIndex: 100, display: 'flex', alignItems: 'flex-end' }}
          >
            <div
              onClick={() => setFilterOpen(false)}
              className="hg-anim"
              style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.5)', animation: 'hg-fade .15s ease' }}
            />
            <div
              className="hg-anim"
              style={{
                position: 'relative', width: '100%', maxHeight: '85vh', overflowY: 'auto',
                background: C.bg, borderRadius: '16px 16px 0 0', borderTop: `1px solid ${C.borderCard}`,
                animation: 'hg-sheet .22s ease', paddingBottom: 'env(safe-area-inset-bottom)',
              }}
            >
              <div style={{
                position: 'sticky', top: 0, background: C.bg, zIndex: 1,
                padding: '10px 16px 10px', borderBottom: `1px solid ${C.border}`,
              }}>
                <div style={{ width: 36, height: 4, borderRadius: 2, background: C.borderInput, margin: '0 auto 10px' }} />
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: 14, fontWeight: 600, color: C.text }}>Filter</span>
                  <button
                    onClick={() => setFilterOpen(false)}
                    aria-label="Tutup filter"
                    className="hg-btn"
                    style={{ ...iconBtn, width: 36, height: 36, padding: 0, border: 'none', fontSize: 20 }}
                  >
                    ×
                  </button>
                </div>
              </div>

              <div style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 14 }}>
                {filterDefs.map(f => (
                  <label key={f.key} style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <span style={{
                      fontSize: 10, fontFamily: FONT_MONO, color: C.textSub,
                      letterSpacing: '0.06em', textTransform: 'uppercase',
                    }}>
                      {f.label}
                    </span>
                    <select
                      value={f.value}
                      onChange={e => f.set(e.target.value)}
                      className="hg-select"
                      style={{ ...selectStyle, width: '100%', height: 44, fontSize: 14, fontFamily: FONT_SANS }}
                    >
                      <option value="">{f.all}</option>
                      {f.opts.map(o => <option key={o.v} value={o.v}>{o.l}</option>)}
                    </select>
                  </label>
                ))}
              </div>

              <div style={{
                position: 'sticky', bottom: 0, background: C.bg, borderTop: `1px solid ${C.border}`,
                padding: '10px 16px', display: 'flex', gap: 8,
              }}>
                <button
                  onClick={resetFilters}
                  disabled={activeFilterCount === 0}
                  className="hg-btn"
                  style={{ ...iconBtn, height: 44, flex: '0 0 auto', padding: '0 18px', fontSize: 12, opacity: activeFilterCount ? 1 : 0.45 }}
                >
                  Reset
                </button>
                <button
                  onClick={() => setFilterOpen(false)}
                  className="hg-btn"
                  style={{
                    ...iconBtn, height: 44, flex: 1, fontSize: 12,
                    background: C.accentText, color: isDark ? '#052e16' : '#fff', border: `1px solid ${C.accentText}`,
                  }}
                >
                  Tampilkan {totalArea} area
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // DESKTOP LAYOUT
  // ══════════════════════════════════════════════════════════════════════════
  const colCount = colProducts.length + 1;

  return (
    <div style={{ width: '100%', fontFamily: FONT_SANS, display: 'flex', flexDirection: 'column' }}>
      <style>{css}</style>

      {/* ── Toolbar ────────────────────────────────────────────────────────── */}
      <div style={{
        display:       'flex',
        flexDirection: 'column',
        gap:           8,
        padding:       '10px 12px',
        background:    C.bg,
        borderBottom:  `1px solid ${C.borderCard}`,
        position:      'sticky',
        top:           0,
        zIndex:        20,
      }}>
        {/* Baris 1: pencarian + filter + meta */}
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', width: 220 }}>
            {searchIcon}
            <input
              type="search"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Cari area / kota…"
              aria-label="Cari area atau kota"
              className="hg-input"
              style={searchInputStyle}
            />
            {clearSearchBtn}
          </div>

          <div style={{ width: 1, height: 18, background: C.borderInput, margin: '0 4px' }} />

          {filterDefs.map(f => (
            <select
              key={f.key}
              value={f.value}
              onChange={e => f.set(e.target.value)}
              aria-label={f.label}
              title={f.label}
              className="hg-select"
              style={{
                ...selectStyle,
                borderColor: f.value ? C.accentBorder : C.borderInput,
                color:       f.value ? C.accentText : C.text,
                background:  f.value ? C.accentBg : t.inputbg,
                maxWidth:    180,
              }}
            >
              <option value="">{f.label}</option>
              {f.opts.map(o => <option key={o.v} value={o.v}>{o.l}</option>)}
            </select>
          ))}

          {activeFilterCount > 0 && (
            <button onClick={resetFilters} className="hg-btn" style={{ ...iconBtn, border: 'none', color: C.accentText }}>
              Reset filter ({activeFilterCount})
            </button>
          )}

          <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: 10, fontFamily: FONT_MONO, color: C.textFaint, letterSpacing: '0.04em' }}>
              {colProducts.length} produk · {totalArea} area
              {lastUpdated && <> · update {fmtDate(lastUpdated)}</>}
            </span>
            <button
              onClick={fetchData}
              disabled={refreshing}
              aria-label="Muat ulang data"
              className="hg-btn"
              style={iconBtn}
            >
              {refreshIcon}
              {refreshing ? 'Memuat…' : 'Muat ulang'}
            </button>
          </div>
        </div>

        {/* Baris 2: kolom harga */}
        <div role="group" aria-label="Pilih kolom harga" style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
          <span style={{
            fontSize: 9, fontFamily: FONT_MONO, color: C.textFaint, letterSpacing: '0.08em',
            textTransform: 'uppercase', marginRight: 4,
          }}>
            Kolom
          </span>
          {ALL_PRICE_FIELDS.map(({ key, label }) => (
            <button
              key={key}
              onClick={() => toggleField(key)}
              aria-pressed={activeFields.includes(key)}
              className="hg-btn"
              style={fieldPillStyle(activeFields.includes(key))}
            >
              {label}
            </button>
          ))}
          {scheduledAreas.size > 0 && (
            <span style={{ ...scheduledBadgeStyle, marginLeft: 'auto' }}>
              {scheduledAreas.size} area terjadwal
            </span>
          )}
        </div>
      </div>

      {staleNotice}

      {/* ── Tabel ──────────────────────────────────────────────────────────── */}
      <div
        className="hg-table-wrap"
        style={{
          overflowX:  'auto',
          overflowY:  'auto',
          maxHeight:  'calc(100vh - 150px)',
          background: C.bg,
          opacity:    refreshing ? 0.6 : 1,
          transition: 'opacity .15s',
        }}
      >
        <table style={{
          borderCollapse: 'collapse',
          width:          'max-content',
          minWidth:       '100%',
          fontSize:       11,
          fontFamily:     FONT_SANS,
        }}>
          <thead>
            <tr>
              <th style={thCorner}>
                <span style={{ fontSize: 9, fontFamily: FONT_MONO, color: C.onYellowSub, letterSpacing: '0.1em', textTransform: 'uppercase' }}>
                  Area &amp; Agen
                </span>
              </th>
              {factoryGroups.map(({ factory, products }, gi) => (
                <th
                  key={factory}
                  colSpan={products.length}
                  style={{
                    ...thFactory,
                    borderLeft: `2px solid ${C.yBorder}`,
                    background: gi % 2 === 0 ? C.bgSubtle : C.bgSubtle2,
                  }}
                >
                  {shortFactory(factory)}
                </th>
              ))}
            </tr>
            <tr>
              <th style={thCorner2} />
              {colProducts.map((p, i) => {
                const isFirstInGroup = i === 0 || colProducts[i - 1].factory !== p.factory;
                return (
                  <th key={p.id} title={p.name} style={{
                    ...thProduct,
                    borderLeft: isFirstInGroup ? `2px solid ${C.yBorder}` : undefined,
                  }}>
                    {p.name}
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody>
            {[...regionalGroups.entries()].map(([regional, areas]) => {
              const regCollapsed = collapsedRegionals.includes(regional);
              return (
                <React.Fragment key={`reg_${regional}`}>
                  <tr>
                    <td style={trRegional}>
                      <button
                        onClick={() => toggleRegional(regional)}
                        aria-expanded={!regCollapsed}
                        className="hg-tap"
                        style={{
                          display: 'flex', alignItems: 'center', gap: 8, width: '100%',
                          padding: '7px 14px', border: 'none', background: 'transparent', cursor: 'pointer',
                          fontSize: 10, fontWeight: 700, fontFamily: FONT_MONO, color: C.onYellow,
                          letterSpacing: '0.08em', textTransform: 'uppercase', textAlign: 'left',
                        }}
                      >
                        <svg width="10" height="10" viewBox="0 0 14 14" fill="none" aria-hidden="true"
                          style={{ transform: regCollapsed ? 'rotate(-90deg)' : 'none', transition: 'transform .15s', flexShrink: 0 }}>
                          <path d="M3 5l4 4 4-4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                        </svg>
                        {regional}
                        <span style={{ opacity: 0.6, fontWeight: 500 }}>· {areas.length} area</span>
                      </button>
                    </td>
                    {colProducts.map(p => <td key={p.id} style={tdBlank(true)} />)}
                  </tr>

                  {!regCollapsed && areas.map((area, aIdx) => {
                    const isLastArea = aIdx === areas.length - 1;
                    const sched = scheduledAreas.has(area.area_id);
                    return (
                      <React.Fragment key={`area_${area.area_id}`}>
                        <tr>
                          <td style={tdArea}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <span style={{ fontSize: 12, fontWeight: 600, color: C.text, fontFamily: FONT_SANS }}>
                                {area.area_name}
                              </span>
                              {area.area_name && area.area_name !== area.city_name && (
                                <span style={{ fontSize: 10, color: C.textMuted, fontFamily: FONT_MONO }}>
                                  {area.city_name}
                                </span>
                              )}
                              <span style={agentBadgeStyle}>{area.agent_type}</span>
                              {sched && (
                                <span
                                  style={scheduledBadgeStyle}
                                  title={`Ada perubahan harga terjadwal${scheduledAreas.get(area.area_id) ? ` mulai ${fmtDate(scheduledAreas.get(area.area_id))}` : ''}`}
                                >
                                  Terjadwal
                                </span>
                              )}
                            </div>
                          </td>
                          {colProducts.map(p => <td key={p.id} style={tdBlank(false, true)} />)}
                        </tr>

                        {activeFieldDefs.map(({ key, label }, fIdx) => {
                          const isLastField = fIdx === activeFieldDefs.length - 1;
                          return (
                            <tr
                              key={`${area.area_id}_${key}`}
                              className="hg-row"
                              style={{ background: fIdx % 2 === 0 ? 'transparent' : C.rowAlt }}
                            >
                              <td style={tdFieldLabel(isLastField && isLastArea)}>{label}</td>
                              {colProducts.map(p => {
                                const row = priceMap.get(`${p.id}_${area.area_id}`);
                                const val = row ? fmt(row[key]) : '';
                                return (
                                  <td key={p.id} style={tdValue(!!val, isLastField && isLastArea)}>
                                    {val || <span style={{ opacity: 0.25 }}>—</span>}
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        })}
                      </React.Fragment>
                    );
                  })}
                </React.Fragment>
              );
            })}

            {regionalGroups.size === 0 && (
              <tr>
                <td colSpan={colCount} style={{ padding: 0 }}>
                  {emptyState}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}