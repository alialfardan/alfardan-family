/**
 * خريطة المقابر: صور الأقمار الصناعية (Esri، مجانية بلا مفتاح) وعليها قبور الراحلين.
 * - تقرأ المواقع من graveMapUrl الموجود (إحداثيات «lat, lng» أو رابط Google Maps).
 * - «أنت هنا» والقبور القريبة بإذن الزائر للموقع.
 * - زر لإظهار/إخفاء قبور النساء، للجميع.
 * - للمشرف: تسجيل موقع قبر من موقعه الحالي أو بالضغط على الخريطة (يحفظ graveMapUrl فقط).
 * تُحمَّل هذه الصفحة عند فتحها فقط (React.lazy) حتى لا تُبطئ بقية الموقع.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { X, Search, LocateFixed, MapPin, Navigation, Eye, EyeOff } from 'lucide-react';
import type { ProcessedPerson } from '../types/family';
import { BRANCH_COLORS } from '../data/treeManager';
import { formatGregorianAr, formatHijriAr } from '../utils/hijri';

type GravePerson = ProcessedPerson & { spouseOwnerKey?: string };

interface GravesMapViewProps {
  people: GravePerson[];
  lineageOf: (p: GravePerson) => string;
  isAuthorized: boolean;
  onOpenCard: (key: string) => void;
  onSaveLocation: (key: string, value: string) => void;
  onClose: () => void;
}

const KARZAKAN: [number, number] = [26.1147, 50.4844];
const TILES = {
  satellite: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  streets: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}'
};

/** يستخرج الإحداثيات من «26.11, 50.48» أو من رابط Google Maps (@lat,lng أو q=lat,lng). */
export function parseGraveCoords(value?: string | null): [number, number] | null {
  if (!value || typeof value !== 'string') return null;
  const v = value.trim();
  const pick = (a: string, b: string): [number, number] | null => {
    const lat = parseFloat(a);
    const lng = parseFloat(b);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
    return [lat, lng];
  };
  let m = v.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
  if (m) return pick(m[1], m[2]);
  m = v.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/) || v.match(/[?&](?:q|query|ll|destination)=(-?\d+\.\d+)(?:,|%2C)(-?\d+\.\d+)/i);
  if (m) return pick(m[1], m[2]);
  return null;
}

function distanceMeters(a: [number, number], b: [number, number]): number {
  const R = 6371000;
  const t = (x: number) => (x * Math.PI) / 180;
  const dLat = t(b[0] - a[0]);
  const dLng = t(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(t(a[0])) * Math.cos(t(b[0])) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

const honorific = (p: GravePerson) => (p.gender === 'f' ? 'المرحومة' : 'المرحوم');
const deathLine = (p: GravePerson) => formatGregorianAr(p.deathDate) || (p.deathYear ? `${p.deathYear}م` : null);
const normalize = (s: string) =>
  s.replace(/[إأآا]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim();

const GravesMapView: React.FC<GravesMapViewProps> = ({ people, lineageOf, isAuthorized, onOpenCard, onSaveLocation, onClose }) => {
  const mapEl = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileRef = useRef<L.TileLayer | null>(null);
  const markersRef = useRef<L.LayerGroup | null>(null);
  const meRef = useRef<L.LayerGroup | null>(null);

  const [layer, setLayer] = useState<'satellite' | 'streets'>('satellite');
  const [showWomen, setShowWomen] = useState(true);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [me, setMe] = useState<{ pos: [number, number]; accuracy: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);

  // للمشرف
  const [adminKey, setAdminKey] = useState<string | null>(null);
  const [adminQuery, setAdminQuery] = useState('');
  const [placing, setPlacing] = useState(false);
  const placingRef = useRef<{ key: string | null; on: boolean }>({ key: null, on: false });
  // أحدث القيم لمعالج الضغط على الخريطة (يُنشأ مرة واحدة)
  const latestRef = useRef({ people, onSaveLocation });
  latestRef.current = { people, onSaveLocation };

  const located = useMemo(
    () =>
      people
        .map((p) => ({ p, pos: parseGraveCoords(p.graveMapUrl) }))
        .filter((x): x is { p: GravePerson; pos: [number, number] } => !!x.pos),
    [people]
  );
  const visible = useMemo(() => located.filter((x) => showWomen || x.p.gender !== 'f'), [located, showWomen]);
  // الأحدث وفاةً أولاً (من يُزار قبره غالباً)، ومن بلا تاريخ في الآخر
  const missing = useMemo(() => {
    const sortKey = (p: GravePerson) =>
      p.deathDate ? Date.parse(p.deathDate) || 0 : p.deathYear ? Date.UTC(p.deathYear, 0, 1) : -Infinity;
    return people.filter((p) => !parseGraveCoords(p.graveMapUrl)).sort((a, b) => sortKey(b) - sortKey(a));
  }, [people]);
  const selected = located.find((x) => x.p.key === selectedKey) || null;

  // إنشاء الخريطة مرة واحدة
  useEffect(() => {
    if (!mapEl.current || mapRef.current) return;
    const map = L.map(mapEl.current, { zoomControl: false, attributionControl: true, maxZoom: 20 });
    map.attributionControl.setPrefix(false);
    map.setView(KARZAKAN, 18);
    markersRef.current = L.layerGroup().addTo(map);
    meRef.current = L.layerGroup().addTo(map);
    map.on('click', (e: L.LeafletMouseEvent) => {
      const st = placingRef.current;
      if (st.on && st.key) {
        const value = `${e.latlng.lat.toFixed(6)}, ${e.latlng.lng.toFixed(6)}`;
        const person = latestRef.current.people.find((p) => p.key === st.key);
        if (person && window.confirm(`تسجيل هذا المكان موقعاً لقبر ${honorific(person)} ${person.name}؟`)) {
          latestRef.current.onSaveLocation(st.key, value);
          setPlacing(false);
          setAdminKey(null);
          setSelectedKey(st.key);
        }
        return;
      }
      setSelectedKey(null);
    });
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    placingRef.current = { key: adminKey, on: placing };
    if (mapEl.current) mapEl.current.style.cursor = placing ? 'crosshair' : '';
  }, [adminKey, placing]);

  // طبقة الصور
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    tileRef.current?.remove();
    tileRef.current = L.tileLayer(TILES[layer], {
      maxZoom: 20,
      maxNativeZoom: 19,
      attribution: 'Tiles © Esri'
    }).addTo(map);
  }, [layer]);

  // الدبابيس
  useEffect(() => {
    const group = markersRef.current;
    const map = mapRef.current;
    if (!group || !map) return;
    group.clearLayers();
    for (const { p, pos } of visible) {
      const accent = (BRANCH_COLORS[p.branch] || BRANCH_COLORS.b0).accent;
      const isSel = p.key === selectedKey;
      const size = isSel ? 34 : 26;
      const icon = L.divIcon({
        className: '',
        html: `<div style="width:${size}px;height:${size}px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:${
          isSel ? '#fcd34d' : '#f59e0b'
        };border:3px solid ${accent};box-shadow:0 3px 8px rgba(0,0,0,.45)"></div>`,
        iconSize: [size, size],
        iconAnchor: [size / 2, size]
      });
      const marker = L.marker(pos, { icon, title: `${honorific(p)} ${p.name}`, keyboard: true, zIndexOffset: isSel ? 1000 : 0 })
        .on('click', () => setSelectedKey(p.key))
        .addTo(group);
      // بعض الهواتف لا تحوّل لمسة الإصبع على الدبوس إلى «click»: نلتقط اللمس مباشرة
      marker.getElement()?.addEventListener('pointerup', (ev) => {
        if ((ev as PointerEvent).pointerType !== 'mouse') setSelectedKey(p.key);
      });
    }
  }, [visible, selectedKey]);

  // أول عرض: احتواء كل القبور
  const fittedRef = useRef(false);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || fittedRef.current || located.length === 0) return;
    fittedRef.current = true;
    map.fitBounds(L.latLngBounds(located.map((x) => x.pos)), { padding: [40, 40], maxZoom: 19 });
  }, [located]);

  const flyTo = (key: string) => {
    const x = located.find((l) => l.p.key === key);
    if (!x || !mapRef.current) return;
    if (x.p.gender === 'f' && !showWomen) setShowWomen(true);
    setSelectedKey(key);
    mapRef.current.flyTo(x.pos, 19, { duration: 0.6 });
  };

  const locate = (thenSaveFor?: string) => {
    if (!navigator.geolocation) {
      setGeoError('جهازك لا يدعم تحديد الموقع.');
      return;
    }
    setLocating(true);
    setGeoError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const here: [number, number] = [pos.coords.latitude, pos.coords.longitude];
        const accuracy = Math.round(pos.coords.accuracy);
        setMe({ pos: here, accuracy });
        const layerMe = meRef.current;
        if (layerMe) {
          layerMe.clearLayers();
          L.circle(here, { radius: accuracy, color: '#2563eb', weight: 1, fillOpacity: 0.12 }).addTo(layerMe);
          L.circleMarker(here, { radius: 8, color: '#ffffff', weight: 3, fillColor: '#2563eb', fillOpacity: 1 }).addTo(layerMe);
        }
        mapRef.current?.flyTo(here, 19, { duration: 0.6 });
        if (thenSaveFor) {
          const person = people.find((p) => p.key === thenSaveFor);
          if (!person) return;
          const warn = accuracy > 25 ? `\n\nتنبيه: دقة الموقع الآن ${accuracy} متراً فقط. يُفضّل الانتظار قليلاً في مكان مكشوف ثم المحاولة.` : '';
          if (window.confirm(`تسجيل موقعك الحالي (دقة ${accuracy} م) موقعاً لقبر ${honorific(person)} ${person.name}؟${warn}`)) {
            onSaveLocation(thenSaveFor, `${here[0].toFixed(6)}, ${here[1].toFixed(6)}`);
            setAdminKey(null);
            setSelectedKey(thenSaveFor);
          }
        }
      },
      (err) => {
        setLocating(false);
        setGeoError(
          err.code === err.PERMISSION_DENIED
            ? 'لم يُسمح بتحديد الموقع. فعّل إذن الموقع للموقع من إعدادات المتصفح.'
            : 'تعذّر تحديد موقعك الآن، حاول مرة أخرى في مكان مكشوف.'
        );
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }
    );
  };

  const nearby = useMemo(() => {
    if (!me) return [];
    return visible
      .map((x) => ({ ...x, d: distanceMeters(me.pos, x.pos) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, 5);
  }, [me, visible]);

  const searchResults = useMemo(() => {
    const q = normalize(query);
    if (!q) return [];
    return located
      .filter((x) => normalize(`${x.p.name} ${lineageOf(x.p)}`).includes(q))
      .slice(0, 8);
  }, [query, located, lineageOf]);

  const adminResults = useMemo(() => {
    const q = normalize(adminQuery);
    const list = q ? missing.filter((p) => normalize(`${p.name} ${lineageOf(p)}`).includes(q)) : missing;
    return list.slice(0, 8);
  }, [adminQuery, missing, lineageOf]);
  const adminPerson = adminKey ? people.find((p) => p.key === adminKey) || null : null;

  const chip = (on: boolean) =>
    `min-h-[40px] px-3 rounded-full inline-flex items-center gap-1.5 text-xs font-bold border transition-colors cursor-pointer ${
      on ? 'bg-amber-300 text-amber-950 border-amber-300' : 'bg-white/10 text-white border-white/25 hover:bg-white/20'
    }`;

  return (
    <div className="space-y-3">
      {/* الرأس */}
      <div className="relative overflow-hidden rounded-3xl p-4 sm:p-5 text-white bg-gradient-to-br from-emerald-900 via-emerald-800 to-slate-900">
        <div
          className="absolute inset-0 opacity-10 pointer-events-none"
          style={{ backgroundImage: 'radial-gradient(circle, #ffffff 1px, transparent 1px)', backgroundSize: '18px 18px' }}
          aria-hidden="true"
        />
        <div className="relative">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-2xl font-extrabold font-['Alexandria']">خريطة المقابر</h2>
              <p className="text-xs text-emerald-100 mt-1">
                {located.length} قبراً محدد الموقع من {people.length} راحلاً
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق الخريطة"
              className="w-11 h-11 flex-shrink-0 rounded-2xl bg-white/10 hover:bg-white/20 border border-white/20 flex items-center justify-center cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5 mt-3">
            <button type="button" className={chip(layer === 'satellite')} onClick={() => setLayer('satellite')}>
              🛰️ قمر صناعي
            </button>
            <button type="button" className={chip(layer === 'streets')} onClick={() => setLayer('streets')}>
              🗺️ شوارع
            </button>
            <button type="button" className={chip(!showWomen)} onClick={() => setShowWomen((v) => !v)} aria-pressed={!showWomen}>
              {showWomen ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              {showWomen ? 'إخفاء قبور النساء' : 'إظهار قبور النساء'}
            </button>
            <button type="button" className={chip(searchOpen)} onClick={() => setSearchOpen((v) => !v)}>
              <Search className="w-4 h-4" /> ابحث عن راحل
            </button>
          </div>
          {searchOpen && (
            <div className="mt-3 relative">
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="اكتب اسم الراحل..."
                autoFocus
                className="w-full min-h-[44px] px-4 rounded-2xl bg-white text-slate-900 text-sm placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-amber-300"
              />
              {query && (
                <div className="absolute z-[1000] mt-1 w-full bg-white text-slate-900 rounded-2xl shadow-xl border border-slate-200 overflow-hidden">
                  {searchResults.length === 0 ? (
                    <p className="p-3 text-xs text-slate-500">لا يوجد قبر محدد الموقع بهذا الاسم.</p>
                  ) : (
                    searchResults.map(({ p }) => (
                      <button
                        key={`s-${p.key}`}
                        type="button"
                        onClick={() => {
                          flyTo(p.key);
                          setQuery('');
                          setSearchOpen(false);
                        }}
                        className="w-full min-h-[48px] px-4 py-2 text-right hover:bg-emerald-50 border-b border-slate-100 last:border-0 cursor-pointer"
                      >
                        <span className="block text-sm font-bold">
                          {honorific(p)} {p.name}
                        </span>
                        <span className="block text-[11px] text-slate-500 truncate">{lineageOf(p)}</span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* الخريطة */}
      <div className="relative rounded-3xl overflow-hidden border border-slate-200 shadow-sm">
        <div ref={mapEl} className="h-[58vh] min-h-[360px] w-full bg-slate-200" />

        {placing && adminPerson && (
          <div className="absolute z-[500] top-3 inset-x-3 p-3 rounded-2xl bg-amber-50 border border-amber-300 text-amber-950 text-xs font-bold shadow-md flex items-center justify-between gap-2">
            <span>اضغط على مكان قبر {honorific(adminPerson)} {adminPerson.name} في الخريطة</span>
            <button type="button" onClick={() => setPlacing(false)} className="min-h-[36px] px-3 rounded-xl bg-white border border-amber-300 cursor-pointer">
              إلغاء
            </button>
          </div>
        )}

        {selected && !placing && (
          <div className="absolute z-[500] top-3 inset-x-3 p-3.5 rounded-2xl bg-white border border-slate-200 shadow-xl">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-sm font-bold font-['Alexandria'] text-slate-900">
                  {honorific(selected.p)} {selected.p.name}
                </h3>
                <p className="text-[11px] font-semibold text-emerald-800 truncate">{lineageOf(selected.p)}</p>
                {deathLine(selected.p) && (
                  <p className="text-[11px] text-slate-600 mt-1">
                    {deathLine(selected.p)}
                    {formatHijriAr(selected.p.deathDate) && (
                      <span className="block font-semibold text-emerald-700">{formatHijriAr(selected.p.deathDate)}</span>
                    )}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedKey(null)}
                aria-label="إغلاق البطاقة"
                className="w-9 h-9 flex-shrink-0 rounded-xl text-slate-400 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex gap-2 mt-3">
              <a
                href={`https://www.google.com/maps/dir/?api=1&destination=${selected.pos[0]},${selected.pos[1]}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 min-h-[44px] rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <Navigation className="w-4 h-4" /> الاتجاهات
              </a>
              <button
                type="button"
                onClick={() => onOpenCard(selected.p.key)}
                className="flex-1 min-h-[44px] rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 text-xs font-bold cursor-pointer"
              >
                {selected.p.gender === 'f' ? 'بطاقتها' : 'بطاقته'}
              </button>
            </div>
          </div>
        )}

        <div className="absolute z-[500] bottom-3 right-3 px-2.5 py-1.5 rounded-xl bg-white/90 text-[10px] font-bold text-slate-700 space-y-0.5 shadow">
          {(['b1', 'b2', 'b3'] as const).map((b) => (
            <span key={b} className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: BRANCH_COLORS[b].accent }} />
              {BRANCH_COLORS[b].label}
            </span>
          ))}
        </div>

        <button
          type="button"
          onClick={() => locate()}
          aria-label="موقعي"
          title="موقعي"
          className="absolute z-[500] bottom-3 left-3 w-12 h-12 rounded-2xl bg-white hover:bg-slate-50 border border-slate-200 shadow-md flex items-center justify-center cursor-pointer"
        >
          <LocateFixed className={`w-5 h-5 ${locating ? 'animate-pulse text-blue-600' : 'text-slate-700'}`} />
        </button>
      </div>

      {geoError && (
        <p className="px-4 py-2.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold">{geoError}</p>
      )}

      {/* القبور القريبة */}
      <div className="bg-white border border-slate-200 rounded-3xl px-4 py-3 shadow-sm">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-base font-bold font-['Alexandria'] text-slate-900">القبور القريبة منك</h3>
          {me && <span className="text-[11px] text-slate-400">دقة موقعك {me.accuracy} م</span>}
        </div>
        {!me ? (
          <button
            type="button"
            onClick={() => locate()}
            className="w-full min-h-[48px] mt-2 rounded-2xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-900 text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
          >
            <LocateFixed className="w-4 h-4" /> اعرض القبور القريبة من موقعي
          </button>
        ) : nearby.length === 0 ? (
          <p className="text-xs text-slate-500 py-3">لا توجد قبور محددة الموقع على الخريطة.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {nearby.map(({ p, d }) => (
              <li key={`n-${p.key}`}>
                <button
                  type="button"
                  onClick={() => flyTo(p.key)}
                  className="w-full min-h-[52px] py-2 flex items-center justify-between gap-3 text-right cursor-pointer"
                >
                  <span className="min-w-0">
                    <span className="block text-sm font-bold text-slate-900">
                      {honorific(p)} {p.name}
                    </span>
                    <span className="block text-[11px] text-slate-500 truncate">{lineageOf(p)}</span>
                  </span>
                  <span className="text-sm font-bold font-['Alexandria'] text-emerald-700 whitespace-nowrap">
                    {d < 1000 ? `${d} م` : `${(d / 1000).toFixed(1)} كم`}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* للمشرف: تسجيل موقع قبر */}
      {isAuthorized && (
        <div className="p-3.5 rounded-3xl bg-emerald-50 border border-dashed border-emerald-300 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-emerald-950">تسجيل موقع قبر (للمشرف)</span>
            <span className="text-[11px] font-semibold text-emerald-800">{missing.length} بلا موقع</span>
          </div>
          {!adminPerson ? (
            <>
              <input
                type="search"
                value={adminQuery}
                onChange={(e) => setAdminQuery(e.target.value)}
                placeholder="اختر الراحل: اكتب اسمه..."
                className="w-full min-h-[44px] px-4 rounded-2xl bg-white border border-emerald-200 text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <div className="bg-white rounded-2xl border border-emerald-100 divide-y divide-slate-100 max-h-64 overflow-y-auto">
                {adminResults.map((p) => (
                  <button
                    key={`a-${p.key}`}
                    type="button"
                    onClick={() => setAdminKey(p.key)}
                    className="w-full min-h-[48px] px-3 py-2 text-right hover:bg-emerald-50 cursor-pointer"
                  >
                    <span className="block text-sm font-bold text-slate-900">
                      {honorific(p)} {p.name}
                    </span>
                    <span className="block text-[11px] text-slate-500 truncate">{lineageOf(p)}</span>
                  </button>
                ))}
                {adminResults.length === 0 && <p className="p-3 text-xs text-slate-500">لا نتائج.</p>}
              </div>
            </>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 bg-white rounded-2xl border border-emerald-200 px-3 py-2">
                <span className="min-w-0">
                  <span className="block text-sm font-bold text-slate-900">
                    {honorific(adminPerson)} {adminPerson.name}
                  </span>
                  <span className="block text-[11px] text-slate-500 truncate">{lineageOf(adminPerson)}</span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setAdminKey(null);
                    setPlacing(false);
                  }}
                  className="min-h-[36px] px-3 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  تغيير
                </button>
              </div>
              <button
                type="button"
                onClick={() => locate(adminPerson.key)}
                className="w-full min-h-[48px] rounded-2xl bg-emerald-800 hover:bg-emerald-900 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <MapPin className="w-4 h-4" /> سجّل موقعي الحالي كموقع القبر
              </button>
              <button
                type="button"
                onClick={() => setPlacing(true)}
                className="w-full min-h-[44px] rounded-2xl bg-white hover:bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold cursor-pointer"
              >
                أو حدّد المكان بالضغط على الخريطة
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default GravesMapView;
