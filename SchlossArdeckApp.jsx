import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Calendar,
  Clock,
  Users,
  MapPin,
  Phone,
  Mail,
  CheckCircle2,
  XCircle,
  Search,
  Plus,
  Lock,
  Unlock,
  UtensilsCrossed,
  Sun,
  Home,
  Copy,
  Check,
  AlertCircle,
  RefreshCw,
  UserCheck,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  Delete,
  ShieldCheck,
  Database,
  Snowflake,
  Ban,
  Trash2,
  BarChart3,
  Download,
  FileText,
  Printer,
} from 'lucide-react';
import { supabase, isSupabaseConfigured } from './supabaseClient';

const DASHBOARD_PIN = '2001';

// Standard-Einstellung für die Terrasse (false = Winterpause / geschlossen, true = geöffnet)
const DEFAULT_TERRACE_OPEN = false;

// Belegungslogik:
// - Mo, Do, Fr, Sa: Eine aktive Reservierung blockiert den Tisch für den gesamten Abend
//   (bis sie storniert oder über „Tisch frei geben“ abgeschlossen wird).
// - Sonntag: Getrennte Schichten für Mittag (11:30–14:00) und Abend (17:00–22:00) –
//   eine Mittagsreservierung blockiert nicht den Abend und umgekehrt.

// Eure 18 Tische im Gastraum (13x 4er, 4x 6er, 1x 8er) + Terrassentische für den Sommer
const TABLES = [
  { id: 1, number: 1, name: 'Tisch 1', area: 'Gastraum', seats: 4 },
  { id: 2, number: 2, name: 'Tisch 2', area: 'Gastraum', seats: 4 },
  { id: 3, number: 3, name: 'Tisch 3', area: 'Gastraum', seats: 4 },
  { id: 4, number: 4, name: 'Tisch 4', area: 'Gastraum', seats: 4 },
  { id: 5, number: 5, name: 'Tisch 5', area: 'Gastraum', seats: 4 },
  { id: 6, number: 6, name: 'Tisch 6', area: 'Gastraum', seats: 4 },
  { id: 7, number: 7, name: 'Tisch 7', area: 'Gastraum', seats: 4 },
  { id: 8, number: 8, name: 'Tisch 8', area: 'Gastraum', seats: 4 },
  { id: 9, number: 9, name: 'Tisch 9', area: 'Gastraum', seats: 4 },
  { id: 10, number: 10, name: 'Tisch 10', area: 'Gastraum', seats: 4 },
  { id: 11, number: 11, name: 'Tisch 11', area: 'Gastraum', seats: 4 },
  { id: 12, number: 12, name: 'Tisch 12', area: 'Gastraum', seats: 4 },
  { id: 13, number: 13, name: 'Tisch 13', area: 'Gastraum', seats: 4 },
  { id: 14, number: 14, name: 'Tisch 14', area: 'Gastraum', seats: 6 },
  { id: 15, number: 15, name: 'Tisch 15', area: 'Gastraum', seats: 6 },
  { id: 16, number: 16, name: 'Tisch 16', area: 'Gastraum', seats: 6 },
  { id: 17, number: 17, name: 'Tisch 17', area: 'Gastraum', seats: 6 },
  { id: 18, number: 18, name: 'Tisch 18', area: 'Gastraum', seats: 8 },
  { id: 19, number: 19, name: 'Tisch 19 · Terrasse', area: 'Terrasse', seats: 4 },
  { id: 20, number: 20, name: 'Tisch 20 · Terrasse', area: 'Terrasse', seats: 4 },
  { id: 21, number: 21, name: 'Tisch 21 · Terrasse', area: 'Terrasse', seats: 6 },
];

function timeToMinutes(timeStr) {
  if (!timeStr) return 0;
  const [h, m] = timeStr.split(':').map(Number);
  return h * 60 + (m || 0);
}

// Prüft, ob eine bestehende Reservierung denselben Buchungszeitraum blockiert:
// - Sonntags: Mittag (< 15:30 Uhr) und Abend (>= 15:30 Uhr) sind getrennte Schichten.
// - Alle anderen Öffnungstage (Mo, Do, Fr, Sa): Ein gebuchter Tisch ist für den ganzen Tag
//   blockiert, solange die Reservierung aktiv ist (nicht storniert / nicht manuell freigegeben).
function doTimesOverlap(timeA, timeB, dateStr) {
  if (dateStr) {
    const [y, m, d] = dateStr.split('-').map(Number);
    const day = new Date(y, m - 1, d).getDay();
    if (day === 0) {
      const isLunchA = timeToMinutes(timeA) < 15 * 60 + 30;
      const isLunchB = timeToMinutes(timeB) < 15 * 60 + 30;
      return isLunchA === isLunchB;
    }
  }
  return true;
}

// Echte Öffnungszeiten Restaurant Schloss Ardeck:
// Di (2) & Mi (3) Ruhetag | Mo, Do, Fr, Sa: 17:00-23:00 | So: 11:30-14:00 & 17:00-22:00
function getTimeSlotsForDate(dateStr) {
  if (!dateStr) return [];
  const [y, m, d] = dateStr.split('-').map(Number);
  const day = new Date(y, m - 1, d).getDay();
  if (day === 2 || day === 3) return []; // Ruhetag
  if (day === 0) {
    return ['11:30', '12:00', '12:30', '13:00', '17:00', '17:30', '18:00', '18:30', '19:00', '19:30'];
  }
  return ['17:00', '17:30', '18:00', '18:30', '19:00', '19:30', '20:00', '20:30'];
}

// Prüft, ob ein Zeitslot am gewählten Datum bereits in der Vergangenheit liegt (inkl. kleinem Vorlauf von 15 Min.)
function isSlotInPast(dateStr, timeStr, bufferMinutes = 15) {
  if (!dateStr || !timeStr) return false;
  const now = new Date();
  const todayISO = formatDateISO(now);
  if (dateStr < todayISO) return true;
  if (dateStr > todayISO) return false;
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  return timeToMinutes(timeStr) <= nowMinutes + bufferMinutes;
}

function formatDateISO(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getMondayISO(dateStr) {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const day = dt.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  dt.setDate(dt.getDate() + diff);
  return formatDateISO(dt);
}

function addDaysISO(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return formatDateISO(dt);
}

function getMonthRangeISO(monthStr) {
  if (!monthStr) return { start: '', end: '' };
  const [y, m] = monthStr.split('-').map(Number);
  const start = `${y}-${String(m).padStart(2, '0')}-01`;
  const lastDay = new Date(y, m, 0).getDate();
  const end = `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
  return { start, end };
}

function escapeCsvCell(val) {
  const s = String(val ?? '');
  if (s.includes(';') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function getNextOpenDate() {
  const d = new Date();
  for (let i = 0; i < 7; i++) {
    const test = new Date(d);
    test.setDate(d.getDate() + i);
    const iso = formatDateISO(test);
    const slots = getTimeSlotsForDate(iso);
    if (slots.some((slot) => !isSlotInPast(iso, slot))) {
      return iso;
    }
  }
  return formatDateISO(d);
}

function generateBookingCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'SA-';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function mapFromDb(row) {
  return {
    id: row.id,
    bookingCode: row.booking_code,
    date: row.reservation_date,
    time: row.reservation_time,
    guests: row.guests,
    area: row.area,
    tableNumber: row.table_number,
    guestName: row.guest_name,
    guestPhone: row.guest_phone,
    guestEmail: row.guest_email || '',
    notes: row.notes || '',
    status: row.status,
  };
}

function formatDateGerman(dateStr) {
  if (!dateStr) return '';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}.${parts[1]}.${parts[0]}`;
}

function getClosedPeriodForDate(dateStr, periods) {
  if (!dateStr || !Array.isArray(periods)) return null;
  return (
    periods.find(
      (p) => p.startDate && p.endDate && dateStr >= p.startDate && dateStr <= p.endDate
    ) || null
  );
}

function getBannerClosedPeriod(selectedDate, periods, todayISO) {
  if (!Array.isArray(periods) || periods.length === 0) return null;
  const activeForSelected = getClosedPeriodForDate(selectedDate, periods);
  if (activeForSelected) return activeForSelected;
  const activeToday = getClosedPeriodForDate(todayISO, periods);
  if (activeToday) return activeToday;
  const upcoming = [...periods]
    .filter((p) => p.endDate && p.endDate >= todayISO)
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
  return upcoming[0] || null;
}

export default function SchlossArdeckApp() {
  const [activeTab, setActiveTab] = useState('guest'); // 'guest' | 'admin'
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [pinDigits, setPinDigits] = useState(['', '', '', '']);
  const [pinError, setPinError] = useState(false);
  const pinRefs = [useRef(null), useRef(null), useRef(null), useRef(null)];
  const dateChipsContainerRef = useRef(null);
  const adminDateChipsContainerRef = useRef(null);

  // Terrassen-Status (Standard: Winterpause / geschlossen)
  const [terraceOpen, setTerraceOpen] = useState(() => {
    try {
      const saved = localStorage.getItem('sa_terrace_open');
      return saved !== null ? saved === 'true' : DEFAULT_TERRACE_OPEN;
    } catch {
      return DEFAULT_TERRACE_OPEN;
    }
  });

  const toggleTerrace = () => {
    setTerraceOpen((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('sa_terrace_open', String(next));
      } catch {
        // ignore storage errors
      }
      if (!next && preferredArea === 'Terrasse') {
        setPreferredArea('Gastraum');
      }
      return next;
    });
  };

  const [reservations, setReservations] = useState([]);
  // Betriebsferien / Sperrzeiträume: Liste aus { id, startDate: 'YYYY-MM-DD', endDate: 'YYYY-MM-DD', label }
  const [closedPeriods, setClosedPeriods] = useState(() => {
    try {
      const saved = localStorage.getItem('sa_closed_periods');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [showVacationModal, setShowVacationModal] = useState(false);
  const [vacationStart, setVacationStart] = useState(() => getNextOpenDate());
  const [vacationEnd, setVacationEnd] = useState(() => addDaysISO(getNextOpenDate(), 6));
  const [vacationLabel, setVacationLabel] = useState('Betriebsferien');
  const [savingVacation, setSavingVacation] = useState(false);

  // Manuell gesperrte Tische: Liste aus { date: 'YYYY-MM-DD', tableNumber: 1..21 }
  const [blockedTables, setBlockedTables] = useState(() => {
    try {
      const saved = localStorage.getItem('sa_blocked_tables');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [togglingTable, setTogglingTable] = useState(null);
  const [loading, setLoading] = useState(true);
  const [dbError, setDbError] = useState('');

  // Guest booking form state
  const [selectedDate, setSelectedDate] = useState(getNextOpenDate);
  const [selectedTime, setSelectedTime] = useState('18:30');
  const [guests, setGuests] = useState(2);
  const [preferredArea, setPreferredArea] = useState('Gastraum');
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [guestEmail, setGuestEmail] = useState('');
  const [notes, setNotes] = useState('');
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmedBooking, setConfirmedBooking] = useState(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Admin dashboard state
  const [adminDate, setAdminDate] = useState(getNextOpenDate);
  const [adminSubView, setAdminSubView] = useState('daily'); // 'daily' | 'stats'
  const [statsPeriod, setStatsPeriod] = useState('week'); // 'week' | 'month'
  const [statsAnchorDate, setStatsAnchorDate] = useState(getNextOpenDate);
  const [statsMonth, setStatsMonth] = useState(() => getNextOpenDate().slice(0, 7));
  const [areaFilter, setAreaFilter] = useState('Alle');
  const [searchQuery, setSearchQuery] = useState('');
  const [showWalkInModal, setShowWalkInModal] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [pendingDeleteReservation, setPendingDeleteReservation] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  useEffect(() => {
    if (!terraceOpen && preferredArea === 'Terrasse') {
      setPreferredArea('Gastraum');
    }
  }, [terraceOpen, preferredArea]);

  // Maximaler Buchungsvorlauf für Gäste: 14 Tage (2 Wochen)
  const maxBookingDateISO = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    return formatDateISO(d);
  }, []);

  // Quick date chips (alle 15 Tage inkl. heute bis +14 Tage)
  const dateChips = useMemo(() => {
    const chips = [];
    const today = new Date();
    const weekdays = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
    for (let i = 0; i <= 14; i++) {
      const d = new Date(today);
      d.setDate(today.getDate() + i);
      const iso = formatDateISO(d);
      const dayIdx = d.getDay();
      const vacationPeriod = getClosedPeriodForDate(iso, closedPeriods);
      chips.push({
        iso,
        label: i === 0 ? 'Heute' : i === 1 ? 'Morgen' : `${weekdays[dayIdx]}, ${d.getDate()}.${d.getMonth() + 1}.`,
        isClosed: dayIdx === 2 || dayIdx === 3,
        isVacation: Boolean(vacationPeriod),
        vacationLabel: vacationPeriod?.label || 'Betriebsferien',
      });
    }
    return chips;
  }, [closedPeriods]);

  const scrollDateChips = (direction) => {
    const el = dateChipsContainerRef.current;
    if (!el) return;
    el.scrollBy({ left: direction * 260, behavior: 'smooth' });
  };

  const scrollAdminDateChips = (direction) => {
    const el = adminDateChipsContainerRef.current;
    if (!el) return;
    el.scrollBy({ left: direction * 260, behavior: 'smooth' });
  };

  // Alle offenen (pending) Reservierungen über alle Tage hinweg für das Reminder-Banner & Badges
  const allPendingReservations = useMemo(() => {
    return reservations
      .filter((r) => r.status === 'pending')
      .sort((a, b) => a.date.localeCompare(b.date) || timeToMinutes(a.time) - timeToMinutes(b.time));
  }, [reservations]);

  const pendingCountByDate = useMemo(() => {
    const map = {};
    for (const r of allPendingReservations) {
      map[r.date] = (map[r.date] || 0) + 1;
    }
    return map;
  }, [allPendingReservations]);

  const bookingCountByDate = useMemo(() => {
    const map = {};
    for (const r of reservations) {
      if (r.status !== 'cancelled') {
        map[r.date] = (map[r.date] || 0) + 1;
      }
    }
    return map;
  }, [reservations]);

  // Datums-Chips für die Restaurant-Übersicht (gestern bis +21 Tage)
  const adminDateChips = useMemo(() => {
    const chips = [];
    const today = new Date();
    const weekdays = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
    for (let i = -1; i <= 21; i++) {
      const d = new Date(today);
      d.setDate(today.getDate() + i);
      const iso = formatDateISO(d);
      const dayIdx = d.getDay();
      const vacationPeriod = getClosedPeriodForDate(iso, closedPeriods);
      chips.push({
        iso,
        label:
          i === -1
            ? 'Gestern'
            : i === 0
            ? 'Heute'
            : i === 1
            ? 'Morgen'
            : `${weekdays[dayIdx]}, ${d.getDate()}.${d.getMonth() + 1}.`,
        isClosed: dayIdx === 2 || dayIdx === 3,
        isVacation: Boolean(vacationPeriod),
        vacationLabel: vacationPeriod?.label || 'Betriebsferien',
        pendingCount: pendingCountByDate[iso] || 0,
        bookingCount: bookingCountByDate[iso] || 0,
      });
    }
    return chips;
  }, [closedPeriods, pendingCountByDate, bookingCountByDate]);

  // Load reservations & blocked tables from Supabase
  const fetchReservations = async () => {
    if (!isSupabaseConfigured || !supabase) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setDbError('');
    const [resResponse, blockResponse, vacationResponse] = await Promise.all([
      supabase
        .from('reservations')
        .select('*')
        .order('reservation_date', { ascending: true })
        .order('reservation_time', { ascending: true }),
      supabase.from('blocked_tables').select('*'),
      supabase.from('closed_periods').select('*').order('start_date', { ascending: true }),
    ]);

    if (resResponse.error) {
      console.error('Supabase Fehler:', resResponse.error);
      setDbError('Verbindung zur Datenbank fehlgeschlagen. Bitte prüfen Sie die Supabase-Einstellungen.');
    } else if (resResponse.data) {
      setReservations(resResponse.data.map(mapFromDb));
    }

    if (!blockResponse.error && blockResponse.data) {
      const mappedBlocks = blockResponse.data.map((b) => ({
        date: b.block_date,
        tableNumber: b.table_number,
      }));
      setBlockedTables(mappedBlocks);
      try {
        localStorage.setItem('sa_blocked_tables', JSON.stringify(mappedBlocks));
      } catch {
        // ignore storage errors
      }
    }

    if (!vacationResponse.error && vacationResponse.data) {
      const mappedPeriods = vacationResponse.data.map((p) => ({
        id: p.id,
        startDate: p.start_date,
        endDate: p.end_date,
        label: p.label || 'Betriebsferien',
      }));
      setClosedPeriods(mappedPeriods);
      try {
        localStorage.setItem('sa_closed_periods', JSON.stringify(mappedPeriods));
      } catch {
        // ignore storage errors
      }
    }

    setLoading(false);
  };

  useEffect(() => {
    fetchReservations();
    if (!isSupabaseConfigured || !supabase) return;

    const channel = supabase
      .channel('reservations-live')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'reservations' },
        () => {
          fetchReservations();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'blocked_tables' },
        () => {
          fetchReservations();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'closed_periods' },
        () => {
          fetchReservations();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  // Tisch im Dashboard sperren oder wieder freigeben
  const toggleTableBlock = async (dateStr, tableNumber) => {
    if (togglingTable === tableNumber) return;
    setTogglingTable(tableNumber);

    const isCurrentlyBlocked = blockedTables.some(
      (b) => b.date === dateStr && b.tableNumber === tableNumber
    );

    const updatedLocal = isCurrentlyBlocked
      ? blockedTables.filter((b) => !(b.date === dateStr && b.tableNumber === tableNumber))
      : [...blockedTables, { date: dateStr, tableNumber }];

    setBlockedTables(updatedLocal);
    try {
      localStorage.setItem('sa_blocked_tables', JSON.stringify(updatedLocal));
    } catch {
      // ignore
    }

    if (isSupabaseConfigured && supabase) {
      if (isCurrentlyBlocked) {
        const { error } = await supabase
          .from('blocked_tables')
          .delete()
          .eq('block_date', dateStr)
          .eq('table_number', tableNumber);
        if (error) {
          console.error('Fehler beim Entsperren:', error);
          setDbError('Hinweis: Bitte führen Sie das SQL-Skript für "blocked_tables" in Supabase aus, damit Sperren dauerhaft gespeichert werden.');
        }
      } else {
        const { error } = await supabase
          .from('blocked_tables')
          .insert([{ block_date: dateStr, table_number: tableNumber }]);
        if (error) {
          console.error('Fehler beim Sperren:', error);
          setDbError('Hinweis: Bitte führen Sie das SQL-Skript für "blocked_tables" in Supabase aus, damit Sperren dauerhaft gespeichert werden.');
        }
      }
    }

    setTogglingTable(null);
  };

  const handleAddClosedPeriod = async (e) => {
    e.preventDefault();
    if (!vacationStart || !vacationEnd) return;
    const start = vacationStart <= vacationEnd ? vacationStart : vacationEnd;
    const end = vacationStart <= vacationEnd ? vacationEnd : vacationStart;
    const cleanLabel = (vacationLabel || 'Betriebsferien').trim() || 'Betriebsferien';

    setSavingVacation(true);
    const tempId = crypto.randomUUID();
    const newPeriod = { id: tempId, startDate: start, endDate: end, label: cleanLabel };
    const updatedList = [...closedPeriods, newPeriod].sort((a, b) =>
      a.startDate.localeCompare(b.startDate)
    );
    setClosedPeriods(updatedList);
    try {
      localStorage.setItem('sa_closed_periods', JSON.stringify(updatedList));
    } catch {
      // ignore
    }

    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('closed_periods')
        .insert([{ start_date: start, end_date: end, label: cleanLabel }])
        .select()
        .single();
      if (!error && data) {
        setClosedPeriods((prev) =>
          prev
            .map((p) =>
              p.id === tempId
                ? { id: data.id, startDate: data.start_date, endDate: data.end_date, label: data.label || cleanLabel }
                : p
            )
            .sort((a, b) => a.startDate.localeCompare(b.startDate))
        );
      }
    }

    setSavingVacation(false);
  };

  const handleRemoveClosedPeriod = async (period) => {
    const filtered = closedPeriods.filter((p) => p.id !== period.id);
    setClosedPeriods(filtered);
    try {
      localStorage.setItem('sa_closed_periods', JSON.stringify(filtered));
    } catch {
      // ignore
    }

    if (isSupabaseConfigured && supabase && period.id) {
      await supabase.from('closed_periods').delete().eq('id', period.id);
    }
  };

  const todayISO = formatDateISO(new Date());
  const selectedDateClosedPeriod = useMemo(
    () => getClosedPeriodForDate(selectedDate, closedPeriods),
    [selectedDate, closedPeriods]
  );
  const bannerClosedPeriod = useMemo(
    () => getBannerClosedPeriod(selectedDate, closedPeriods, todayISO),
    [selectedDate, closedPeriods, todayISO]
  );

  // Update valid time slots when guest date changes (vergangene Uhrzeiten heute ausfiltern)
  const rawSlotsForDate = useMemo(() => getTimeSlotsForDate(selectedDate), [selectedDate]);
  const availableSlots = useMemo(
    () => rawSlotsForDate.filter((slot) => !isSlotInPast(selectedDate, slot)),
    [rawSlotsForDate, selectedDate]
  );
  useEffect(() => {
    if (availableSlots.length > 0 && !availableSlots.includes(selectedTime)) {
      setSelectedTime(availableSlots.includes('18:30') ? '18:30' : availableSlots[0]);
    }
  }, [availableSlots, selectedTime]);

  // Prüft für eine konkrete Uhrzeit, welche Tische noch frei sind (2,5 Std. Zeitfenster + nicht gesperrt)
  // Gibt Optionen zurück: entweder Einzel-Tisch ([table]) oder bei 8 Personen auch zwei 4er-Tische ([tableA, tableB])
  const getAllocationOptionsForSlot = (dateStr, timeStr, guestCount, areaName) => {
    if (getClosedPeriodForDate(dateStr, closedPeriods)) return [];
    if (isSlotInPast(dateStr, timeStr, 0)) return [];
    if (!terraceOpen && areaName === 'Terrasse') return [];
    const activeForDate = reservations.filter(
      (r) => r.date === dateStr && r.status !== 'cancelled' && r.status !== 'completed'
    );
    const blockedForDate = new Set(
      blockedTables.filter((b) => b.date === dateStr).map((b) => b.tableNumber)
    );

    const allFreeInArea = TABLES.filter((t) => {
      if (!terraceOpen && t.area === 'Terrasse') return false;
      if (t.area !== areaName) return false;
      if (blockedForDate.has(t.number)) return false;
      const isOccupiedAtTime = activeForDate.some(
        (r) => r.tableNumber === t.number && doTimesOverlap(r.time, timeStr, dateStr)
      );
      return !isOccupiedAtTime;
    }).sort((a, b) => a.seats - b.seats || a.number - b.number);

    const count = Number(guestCount);

    // 1. Bevorzugter passender Einzeltisch (1-4 -> 4er, 5-6 -> 6er, 7-8 -> 8er)
    const preferredSingle = allFreeInArea
      .filter((t) => t.seats >= count)
      .map((t) => [t]);

    // 2. Kombi-Regel für 5, 6, 7 und 8 Personen:
    // Wenn kein passender 6er- (bei 5-6 Pers.) bzw. 8er-Tisch (bei 7-8 Pers.) frei ist,
    // werden automatisch zwei freie 4er-Tische kombiniert.
    const pairOptions = [];
    if (count >= 5 && count <= 8) {
      const freeFourTops = allFreeInArea.filter((t) => t.seats === 4);
      for (let i = 0; i + 1 < freeFourTops.length; i += 2) {
        pairOptions.push([freeFourTops[i], freeFourTops[i + 1]]);
      }
    }

    // Bei 5-6 Personen: zuerst 6er-Tische, danach Kombi aus zwei 4er-Tischen, erst zuletzt 8er-Tisch
    if (count === 5 || count === 6) {
      const sixTops = preferredSingle.filter((opt) => opt[0].seats === 6);
      const eightTops = preferredSingle.filter((opt) => opt[0].seats === 8);
      return [...sixTops, ...pairOptions, ...eightTops];
    }

    return [...preferredSingle, ...pairOptions];
  };

  // Verfügbare Tisch-Optionen für die aktuell gewählte Uhrzeit
  const matchingAllocations = useMemo(() => {
    if (availableSlots.length === 0) return [];
    return getAllocationOptionsForSlot(selectedDate, selectedTime, guests, preferredArea);
  }, [reservations, blockedTables, selectedDate, selectedTime, preferredArea, guests, availableSlots, terraceOpen]);

  // Verfügbarkeit pro Uhrzeit-Button berechnen (damit ausgebuchte Uhrzeiten direkt erkennbar sind)
  const slotAvailabilityMap = useMemo(() => {
    const map = {};
    for (const slot of availableSlots) {
      map[slot] = getAllocationOptionsForSlot(selectedDate, slot, guests, preferredArea).length;
    }
    return map;
  }, [availableSlots, reservations, blockedTables, selectedDate, guests, preferredArea, terraceOpen]);

  // Submit new reservation (unterstützt Einzel-Tisch sowie 2x 4er-Tisch bei 8 Personen)
  const handleCreateReservation = async (e) => {
    e.preventDefault();
    if (!guestName.trim() || !guestPhone.trim() || !guestEmail.trim() || !privacyAccepted) return;
    if (getClosedPeriodForDate(selectedDate, closedPeriods)) {
      setDbError(
        `In diesem Zeitraum (${formatDateGerman(selectedDateClosedPeriod?.startDate)} bis ${formatDateGerman(selectedDateClosedPeriod?.endDate)}) haben wir Betriebsferien.`
      );
      return;
    }
    if (selectedDate > maxBookingDateISO) {
      setDbError('Online-Reservierungen sind maximal 14 Tage im Voraus möglich.');
      return;
    }
    if (matchingAllocations.length === 0) return;

    setSubmitting(true);
    setDbError('');
    const chosenTables = matchingAllocations[0];
    const bookingCode = generateBookingCode();
    const isCombined = chosenTables.length > 1;
    const combinedLabel = chosenTables.map((t) => `Tisch ${t.number}`).join(' + ');

    const rowsToInsert = chosenTables.map((tbl, idx) => {
      const splitGuests = isCombined
        ? idx === 0
          ? Math.ceil(Number(guests) / 2)
          : Math.floor(Number(guests) / 2)
        : Number(guests);
      const combinedNote = isCombined
        ? `Kombi-Tisch (${combinedLabel} für ${guests} Pers.)${notes.trim() ? ' · ' + notes.trim() : ''}`
        : notes.trim() || null;

      return {
        booking_code: bookingCode,
        reservation_date: selectedDate,
        reservation_time: selectedTime,
        guests: splitGuests,
        area: preferredArea,
        table_number: tbl.number,
        guest_name: guestName.trim(),
        guest_phone: guestPhone.trim(),
        guest_email: guestEmail.trim() || null,
        notes: combinedNote,
        status: 'pending',
      };
    });

    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('reservations')
        .insert(rowsToInsert)
        .select();

      if (error || !data || data.length === 0) {
        console.error('Insert Fehler:', error);
        setDbError('Reservierung konnte nicht gespeichert werden. Bitte rufen Sie uns kurz unter 0 67 25 - 42 44 an.');
        setSubmitting(false);
        return;
      }
      const mappedRows = data.map(mapFromDb);
      setReservations((prev) => [...prev, ...mappedRows]);
      const bookingPayload = {
        ...mappedRows[0],
        guests: Number(guests),
        tableDisplay: combinedLabel,
      };
      setConfirmedBooking(bookingPayload);
      fetch('/api/notify-reservation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'pending',
          bookingCode: bookingPayload.bookingCode,
          date: bookingPayload.date,
          time: bookingPayload.time,
          guests: bookingPayload.guests,
          area: bookingPayload.area,
          tableDisplay: bookingPayload.tableDisplay,
          guestName: bookingPayload.guestName,
          guestPhone: bookingPayload.guestPhone,
          guestEmail: bookingPayload.guestEmail,
          notes: bookingPayload.notes,
        }),
      }).catch((err) => console.error('E-Mail-Benachrichtigung fehlgeschlagen:', err));
    } else {
      const mappedRows = rowsToInsert.map((row) =>
        mapFromDb({ id: crypto.randomUUID(), ...row })
      );
      setReservations((prev) => [...prev, ...mappedRows]);
      setConfirmedBooking({
        ...mappedRows[0],
        guests: Number(guests),
        tableDisplay: combinedLabel,
      });
    }

    setGuestName('');
    setGuestPhone('');
    setGuestEmail('');
    setNotes('');
    setPrivacyAccepted(false);
    setSubmitting(false);
  };

  // Update status in Supabase (and send email on 'confirmed' or when declining a 'pending' request)
  const handleStatusChange = async (id, newStatus) => {
    const targetRes = reservations.find((r) => r.id === id);
    const wasPending = targetRes?.status === 'pending';
    setReservations((prev) =>
      prev.map((r) => (r.id === id ? { ...r, status: newStatus } : r))
    );
    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase
        .from('reservations')
        .update({ status: newStatus })
        .eq('id', id);
      if (error) {
        console.error('Status Update Fehler:', error);
        fetchReservations();
        return;
      }
    }

    const shouldSendConfirmed = newStatus === 'confirmed' && targetRes && targetRes.guestEmail;
    const shouldSendDeclined = newStatus === 'cancelled' && wasPending && targetRes && targetRes.guestEmail;

    if (shouldSendConfirmed || shouldSendDeclined) {
      const mailType = shouldSendConfirmed ? 'confirmed' : 'declined';
      fetch('/api/notify-reservation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: mailType,
          bookingCode: targetRes.bookingCode,
          date: targetRes.date,
          time: targetRes.time,
          guests: targetRes.guests,
          area: targetRes.area,
          tableDisplay: `Tisch ${targetRes.tableNumber}`,
          guestName: targetRes.guestName,
          guestPhone: targetRes.guestPhone,
          guestEmail: targetRes.guestEmail,
          notes: targetRes.notes,
        }),
      }).catch((err) => console.error('Benachrichtigungs-E-Mail fehlgeschlagen:', err));
    }
  };

  // Reservierung endgültig aus State und Supabase-Datenbank löschen
  const executeDeleteReservation = async (resItem) => {
    if (!resItem || deletingId === resItem.id) return;
    setDeletingId(resItem.id);
    setDbError('');

    const previousReservations = reservations;
    setReservations((prev) => prev.filter((r) => r.id !== resItem.id));

    if (isSupabaseConfigured && supabase) {
      let query = supabase.from('reservations').delete();
      if (resItem.id !== undefined && resItem.id !== null) {
        query = query.eq('id', resItem.id);
      } else if (resItem.bookingCode) {
        query = query.eq('booking_code', resItem.bookingCode);
      }

      const { data, error } = await query.select();
      if (error) {
        console.error('Löschen Fehler:', error);
        setReservations(previousReservations);
        setDbError(
          'Reservierung konnte in der Datenbank nicht gelöscht werden (prüfen Sie ggf. die DELETE-Berechtigung in Supabase).'
        );
      } else if (!data || data.length === 0) {
        // Falls RLS ein Löschen still blockiert, prüfen wir den aktuellen Stand in der DB
        const { data: checkRow } = await supabase
          .from('reservations')
          .select('id')
          .eq('id', resItem.id)
          .maybeSingle();
        if (checkRow) {
          setReservations(previousReservations);
          setDbError(
            'Hinweis: In Supabase fehlt eventuell noch eine DELETE-Policy für die Tabelle "reservations".'
          );
        }
      }
    }

    setDeletingId(null);
    setPendingDeleteReservation(null);
  };

  // PIN Pad Logic
  const handlePinInput = (digit) => {
    setPinError(false);
    const nextIdx = pinDigits.findIndex((d) => d === '');
    if (nextIdx === -1) return;
    const updated = [...pinDigits];
    updated[nextIdx] = digit;
    setPinDigits(updated);

    if (nextIdx === 3) {
      const entered = updated.join('');
      if (entered === DASHBOARD_PIN) {
        setTimeout(() => {
          setIsUnlocked(true);
          setPinDigits(['', '', '', '']);
        }, 120);
      } else {
        setPinError(true);
        setTimeout(() => {
          setPinDigits(['', '', '', '']);
          setPinError(false);
        }, 650);
      }
    }
  };

  const handlePinBackspace = () => {
    setPinError(false);
    const lastFilled = [...pinDigits].reverse().findIndex((d) => d !== '');
    if (lastFilled === -1) return;
    const idx = 3 - lastFilled;
    const updated = [...pinDigits];
    updated[idx] = '';
    setPinDigits(updated);
  };

  useEffect(() => {
    if (activeTab !== 'admin' || isUnlocked) return;
    const onKeyDown = (e) => {
      if (e.key >= '0' && e.key <= '9') {
        handlePinInput(e.key);
      } else if (e.key === 'Backspace') {
        handlePinBackspace();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  // Admin filtered reservations
  const dayReservations = useMemo(() => {
    return reservations
      .filter((r) => r.date === adminDate)
      .filter((r) => (areaFilter === 'Alle' ? true : r.area === areaFilter))
      .filter((r) => {
        if (!searchQuery.trim()) return true;
        const q = searchQuery.toLowerCase();
        return (
          r.guestName.toLowerCase().includes(q) ||
          r.bookingCode.toLowerCase().includes(q) ||
          r.guestPhone.toLowerCase().includes(q)
        );
      });
  }, [reservations, adminDate, areaFilter, searchQuery]);

  const activeTables = useMemo(
    () => (terraceOpen ? TABLES : TABLES.filter((t) => t.area === 'Gastraum')),
    [terraceOpen]
  );

  const blockedSetForAdminDate = useMemo(
    () => new Set(blockedTables.filter((b) => b.date === adminDate).map((b) => b.tableNumber)),
    [blockedTables, adminDate]
  );

  const stats = useMemo(() => {
    const active = reservations.filter(
      (r) => r.date === adminDate && r.status !== 'cancelled'
    );
    const totalGuests = active.reduce((sum, r) => sum + r.guests, 0);
    // Noch zu erwartende Gäste = offene (pending) & bestätigte Reservierungen, die noch nicht eingetroffen sind
    const upcomingGuests = active
      .filter((r) => r.status === 'pending' || r.status === 'confirmed')
      .reduce((sum, r) => sum + r.guests, 0);
    // Bereits im Restaurant = aktuell platzierte Gäste (Status 'seated')
    const seatedGuests = active
      .filter((r) => r.status === 'seated')
      .reduce((sum, r) => sum + r.guests, 0);
    const availableSeats = activeTables
      .filter((t) => !blockedSetForAdminDate.has(t.number))
      .reduce((sum, t) => sum + t.seats, 0);
    return {
      count: active.length,
      guests: totalGuests,
      upcomingGuests,
      seatedGuests,
      availableSeats,
      blockedCount: activeTables.filter((t) => blockedSetForAdminDate.has(t.number)).length,
    };
  }, [reservations, adminDate, activeTables, blockedSetForAdminDate]);

  const periodRange = useMemo(() => {
    if (statsPeriod === 'week') {
      const start = getMondayISO(statsAnchorDate || adminDate);
      const end = addDaysISO(start, 6);
      return {
        start,
        end,
        label: `Woche vom ${start.split('-').reverse().join('.')} bis ${end.split('-').reverse().join('.')}`,
      };
    }
    const { start, end } = getMonthRangeISO(statsMonth);
    const [y, m] = (statsMonth || '').split('-');
    const monthNames = [
      'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni',
      'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember',
    ];
    const mLabel = y && m ? `${monthNames[Number(m) - 1] || m} ${y}` : statsMonth;
    return { start, end, label: mLabel };
  }, [statsPeriod, statsAnchorDate, statsMonth, adminDate]);

  const periodReservations = useMemo(() => {
    if (!periodRange.start || !periodRange.end) return [];
    return reservations.filter(
      (r) => r.date >= periodRange.start && r.date <= periodRange.end
    );
  }, [reservations, periodRange]);

  const periodSummary = useMemo(() => {
    const valid = periodReservations.filter((r) => r.status !== 'cancelled');
    const cancelled = periodReservations.filter((r) => r.status === 'cancelled');
    const completedOrSeated = valid.filter(
      (r) => r.status === 'completed' || r.status === 'seated'
    );
    const totalGuests = valid.reduce((sum, r) => sum + Number(r.guests || 0), 0);
    const gastraumGuests = valid
      .filter((r) => r.area === 'Gastraum')
      .reduce((sum, r) => sum + Number(r.guests || 0), 0);
    const terrasseGuests = valid
      .filter((r) => r.area === 'Terrasse')
      .reduce((sum, r) => sum + Number(r.guests || 0), 0);
    const avgPartySize = valid.length > 0 ? (totalGuests / valid.length).toFixed(1) : '0.0';

    const byDateMap = new Map();
    for (const r of periodReservations) {
      if (!byDateMap.has(r.date)) {
        byDateMap.set(r.date, {
          date: r.date,
          bookings: 0,
          guests: 0,
          gastraumGuests: 0,
          terrasseGuests: 0,
          cancelledCount: 0,
        });
      }
      const entry = byDateMap.get(r.date);
      if (r.status === 'cancelled') {
        entry.cancelledCount += 1;
      } else {
        entry.bookings += 1;
        entry.guests += Number(r.guests || 0);
        if (r.area === 'Terrasse') {
          entry.terrasseGuests += Number(r.guests || 0);
        } else {
          entry.gastraumGuests += Number(r.guests || 0);
        }
      }
    }

    const dailyBreakdown = Array.from(byDateMap.values()).sort((a, b) =>
      a.date.localeCompare(b.date)
    );

    const timeMap = new Map();
    for (const r of valid) {
      const current = timeMap.get(r.time) || { time: r.time, bookings: 0, guests: 0 };
      current.bookings += 1;
      current.guests += Number(r.guests || 0);
      timeMap.set(r.time, current);
    }
    const topTimes = Array.from(timeMap.values())
      .sort((a, b) => b.guests - a.guests || a.time.localeCompare(b.time))
      .slice(0, 5);

    return {
      totalBookings: valid.length,
      totalGuests,
      gastraumGuests,
      terrasseGuests,
      cancelledCount: cancelled.length,
      completedOrSeatedCount: completedOrSeated.length,
      avgPartySize,
      dailyBreakdown,
      topTimes,
    };
  }, [periodReservations]);

  const handleExportStatsCsv = () => {
    const headers = [
      'Datum',
      'Uhrzeit',
      'Code',
      'Gast',
      'Telefon',
      'Personen',
      'Bereich',
      'Tisch',
      'Status',
      'Notiz',
    ];
    const rows = periodReservations.map((r) => [
      r.date,
      r.time,
      r.bookingCode,
      r.guestName,
      r.guestPhone,
      r.guests,
      r.area,
      `Tisch ${r.tableNumber}`,
      r.status,
      r.notes || '',
    ]);
    const csvContent =
      '\uFEFF' +
      [headers, ...rows]
        .map((row) => row.map(escapeCsvCell).join(';'))
        .join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const slug = statsPeriod === 'week' ? `woche-${periodRange.start}` : `monat-${statsMonth}`;
    link.href = url;
    link.setAttribute('download', `schloss-ardeck-statistik-${slug}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-[#F7F6F2] text-[#1C1E1D] pb-24 sm:pb-12">
      {/* Top Header */}
      <header
        style={{ paddingTop: 'max(0.875rem, env(safe-area-inset-top))' }}
        className="bg-[#1E2D24] text-white border-b-2 border-[#C5A059] sticky top-0 z-30 shadow-md"
      >
        <div className="max-w-6xl mx-auto px-4 pb-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#C5A059]/15 border border-[#C5A059] flex items-center justify-center font-serif font-bold text-[#C5A059] text-lg shrink-0">
              SA
            </div>
            <div>
              <h1 className="font-serif text-lg sm:text-xl font-bold tracking-wide leading-tight">
                Restaurant Schloss Ardeck
              </h1>
              <p className="text-xs text-[#D6D3C9] flex items-center gap-1.5">
                <MapPin className="w-3 h-3 text-[#C5A059]" />
                Schlossgasse 16 · Gau-Algesheim
              </p>
            </div>
          </div>

          {/* Desktop Navigation Tabs */}
          <nav className="hidden sm:flex items-center bg-[#152019] p-1 rounded-xl border border-white/10">
            <button
              onClick={() => setActiveTab('guest')}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-all flex items-center gap-2 ${
                activeTab === 'guest'
                  ? 'bg-[#C5A059] text-[#1E2D24] font-semibold shadow-sm'
                  : 'text-[#D6D3C9] hover:text-white'
              }`}
            >
              <UtensilsCrossed className="w-4 h-4" />
              Tisch reservieren
            </button>
            <button
              onClick={() => setActiveTab('admin')}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-all flex items-center gap-2 ${
                activeTab === 'admin'
                  ? 'bg-[#C5A059] text-[#1E2D24] font-semibold shadow-sm'
                  : 'text-[#D6D3C9] hover:text-white'
              }`}
            >
              {isUnlocked ? <Unlock className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
              Restaurant-Übersicht
              {isUnlocked && allPendingReservations.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-[#1E2D24] text-[11px] font-bold leading-none">
                  {allPendingReservations.length}
                </span>
              )}
            </button>
          </nav>
        </div>
      </header>

      {/* Supabase Setup Warning Banner (only shown if env vars are missing) */}
      {!isSupabaseConfigured && (
        <div className="max-w-6xl mx-auto px-4 pt-4">
          <div className="bg-amber-50 border border-amber-300 text-amber-900 rounded-xl p-3.5 text-xs sm:text-sm flex items-start gap-2.5">
            <Database className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <strong>Hinweis zur Datenbank:</strong> Es sind noch keine Supabase-Zugangsdaten hinterlegt (<code>VITE_SUPABASE_URL</code> & <code>VITE_SUPABASE_ANON_KEY</code>). Hinterlegen Sie diese in Vercel unter <em>Environment Variables</em>, damit Reservierungen dauerhaft gespeichert werden.
            </div>
          </div>
        </div>
      )}

      {dbError && (
        <div className="max-w-6xl mx-auto px-4 pt-4">
          <div className="bg-red-50 border border-red-200 text-red-800 rounded-xl p-3.5 text-sm flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5">
              <AlertCircle className="w-5 h-5 text-red-600 shrink-0" />
              <span>{dbError}</span>
            </div>
            <button
              onClick={() => setDbError('')}
              className="text-xs font-semibold underline shrink-0"
            >
              Ausblenden
            </button>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* VIEW 1: GUEST RESERVATION                                             */}
      {/* ===================================================================== */}
      {activeTab === 'guest' && (
        <main className="max-w-6xl mx-auto px-4 py-6 sm:py-8 space-y-5">
          {bannerClosedPeriod && (
            <div className="bg-amber-50 border-2 border-amber-300 text-amber-950 rounded-2xl p-4 sm:p-5 shadow-sm flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-amber-200/80 text-amber-900 flex items-center justify-center shrink-0 mt-0.5">
                <Calendar className="w-5 h-5" />
              </div>
              <div className="text-sm">
                <p className="font-serif text-base sm:text-lg font-bold text-[#1E2D24]">
                  {bannerClosedPeriod.label || 'Betriebsferien'}: vom{' '}
                  {formatDateGerman(bannerClosedPeriod.startDate)} bis{' '}
                  {formatDateGerman(bannerClosedPeriod.endDate)}
                </p>
                <p className="text-amber-900 mt-0.5">
                  In diesem Zeitraum bleibt unser Restaurant geschlossen und es sind keine Online-Reservierungen möglich. Wir freuen uns ab dem Tag danach wieder auf Ihren Besuch!
                </p>
              </div>
            </div>
          )}
          {confirmedBooking ? (
            <div className="max-w-lg mx-auto bg-white rounded-2xl shadow-lg border border-[#E2DFD7] overflow-hidden">
              <div className="bg-[#1E2D24] text-white p-6 text-center border-b-2 border-[#C5A059]">
                <div className="w-14 h-14 rounded-full bg-[#C5A059]/20 border border-[#C5A059] flex items-center justify-center mx-auto mb-3">
                  <CheckCircle2 className="w-8 h-8 text-[#C5A059]" />
                </div>
                <h2 className="font-serif text-2xl font-bold">Anfrage erfolgreich gesendet!</h2>
                <p className="text-sm text-[#D6D3C9] mt-1">
                  Vielen Dank, {confirmedBooking.guestName}. Ihre Reservierung ist zunächst offen (Pending) und wird von uns bestätigt.
                </p>
              </div>

              <div className="p-6 space-y-4">
                <div className="bg-[#F7F6F2] rounded-xl p-4 border border-[#E2DFD7] flex items-center justify-between">
                  <div>
                    <p className="text-xs uppercase tracking-wider text-[#646966] font-semibold">
                      Ihr Buchungscode
                    </p>
                    <p className="text-2xl font-mono font-bold text-[#1E2D24] tracking-wider">
                      {confirmedBooking.bookingCode}
                    </p>
                  </div>
                  <button
                    onClick={() => {
                      navigator.clipboard?.writeText(confirmedBooking.bookingCode);
                      setCopiedCode(true);
                      setTimeout(() => setCopiedCode(false), 2000);
                    }}
                    className="px-3.5 py-2.5 rounded-xl bg-white border border-[#E2DFD7] hover:border-[#C5A059] text-sm font-medium flex items-center gap-1.5 transition"
                  >
                    {copiedCode ? (
                      <>
                        <Check className="w-4 h-4 text-emerald-700" />
                        Kopiert
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4 text-[#646966]" />
                        Kopieren
                      </>
                    )}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div className="bg-[#FAF9F6] p-3.5 rounded-xl border border-[#EAE7DF]">
                    <span className="text-xs text-[#646966] block">Datum & Uhrzeit</span>
                    <strong className="text-[#1C1E1D]">
                      {confirmedBooking.date.split('-').reverse().join('.')} · {confirmedBooking.time} Uhr
                    </strong>
                  </div>
                  <div className="bg-[#FAF9F6] p-3.5 rounded-xl border border-[#EAE7DF]">
                    <span className="text-xs text-[#646966] block">Gäste & Bereich</span>
                    <strong className="text-[#1C1E1D]">
                      {confirmedBooking.guests} {confirmedBooking.guests === 1 ? 'Person' : 'Personen'} · {confirmedBooking.area}
                    </strong>
                  </div>
                </div>

                <p className="text-xs text-[#646966] text-center pt-1">
                  Bei Änderungswünschen erreichen Sie uns telefonisch unter{' '}
                  <a href="tel:067254244" className="font-semibold text-[#1E2D24] underline">
                    0 67 25 - 42 44
                  </a>
                  .
                </p>

                <button
                  onClick={() => setConfirmedBooking(null)}
                  className="w-full py-3.5 rounded-xl bg-[#1E2D24] text-white font-semibold hover:bg-[#273B2F] transition"
                >
                  Weitere Reservierung vornehmen
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left Booking Form */}
              <form
                onSubmit={handleCreateReservation}
                className="lg:col-span-7 bg-white rounded-2xl shadow-sm border border-[#E2DFD7] p-5 sm:p-7 space-y-6"
              >
                <div>
                  <span className="text-xs font-bold uppercase tracking-widest text-[#C5A059]">
                    Online-Reservierung
                  </span>
                  <h2 className="font-serif text-2xl font-bold text-[#1E2D24] mt-0.5">
                    Ihren Tisch im Schloss Ardeck sichern
                  </h2>
                </div>

                {/* 1. Datum */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-sm font-semibold text-[#1E2D24] flex items-center gap-2">
                      <Calendar className="w-4 h-4 text-[#C5A059]" />
                      1. Datum wählen
                    </label>
                    <div className="hidden sm:flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => scrollDateChips(-1)}
                        aria-label="Vorherige Tage anzeigen"
                        title="Nach links blättern"
                        className="w-8 h-8 rounded-lg border border-[#E2DFD7] bg-[#FAF9F6] hover:border-[#C5A059] hover:bg-white text-[#1E2D24] flex items-center justify-center transition"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => scrollDateChips(1)}
                        aria-label="Weitere Tage anzeigen"
                        title="Nach rechts blättern"
                        className="w-8 h-8 rounded-lg border border-[#E2DFD7] bg-[#FAF9F6] hover:border-[#C5A059] hover:bg-white text-[#1E2D24] flex items-center justify-center transition"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <div
                    ref={dateChipsContainerRef}
                    onWheel={(e) => {
                      if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && dateChipsContainerRef.current) {
                        e.preventDefault();
                        dateChipsContainerRef.current.scrollLeft += e.deltaY;
                      }
                    }}
                    className="flex gap-2 overflow-x-auto pb-1.5 -mx-1 px-1 scroll-smooth"
                  >
                    {dateChips.map((chip) => {
                      const isUnavailableDay = chip.isClosed || chip.isVacation;
                      return (
                        <button
                          type="button"
                          key={chip.iso}
                          onClick={() => setSelectedDate(chip.iso)}
                          className={`px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-medium whitespace-nowrap border transition shrink-0 ${
                            selectedDate === chip.iso
                              ? chip.isVacation
                                ? 'bg-amber-800 text-white border-amber-800 shadow-sm'
                                : 'bg-[#1E2D24] text-white border-[#1E2D24] shadow-sm'
                              : chip.isVacation
                              ? 'bg-amber-50/90 text-amber-900/75 border-amber-200'
                              : isUnavailableDay
                              ? 'bg-stone-100 text-stone-400 border-stone-200'
                              : 'bg-[#FAF9F6] text-[#1C1E1D] border-[#E2DFD7] hover:border-[#C5A059]'
                          }`}
                        >
                          {chip.label}
                          {chip.isVacation ? (
                            <span className="block text-[10px] font-semibold">
                              {chip.vacationLabel}
                            </span>
                          ) : (
                            chip.isClosed && <span className="block text-[10px]">Ruhetag</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <input
                      type="date"
                      value={selectedDate}
                      min={formatDateISO(new Date())}
                      max={maxBookingDateISO}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (!val) return;
                        const minIso = formatDateISO(new Date());
                        if (val < minIso) setSelectedDate(minIso);
                        else if (val > maxBookingDateISO) setSelectedDate(maxBookingDateISO);
                        else setSelectedDate(val);
                      }}
                      className="w-full sm:w-auto px-3.5 py-2.5 rounded-xl border border-[#E2DFD7] bg-[#FAF9F6] text-base focus:outline-none focus:border-[#C5A059]"
                    />
                    <span className="text-xs text-[#646966]">
                      Online-Reservierungen sind bis zu 14 Tage im Voraus möglich.
                    </span>
                  </div>
                </div>

                {/* 2. Personen & Bereich */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div className="space-y-2">
                    <label className="text-sm font-semibold text-[#1E2D24] flex items-center gap-2">
                      <Users className="w-4 h-4 text-[#C5A059]" />
                      2. Personenanzahl
                    </label>
                    <div className="grid grid-cols-4 gap-2">
                      {[1, 2, 3, 4, 5, 6, 7, 8].map((num) => (
                        <button
                          type="button"
                          key={num}
                          onClick={() => setGuests(num)}
                          className={`py-2.5 rounded-xl text-sm font-semibold border transition ${
                            guests === num
                              ? 'bg-[#1E2D24] text-white border-[#1E2D24]'
                              : 'bg-[#FAF9F6] text-[#1C1E1D] border-[#E2DFD7] hover:border-[#C5A059]'
                          }`}
                        >
                          {num}
                        </button>
                      ))}
                    </div>
                    <p className="text-xs text-[#646966] pt-0.5">
                      Ab 9 Personen ist eine Reservierung nur auf Anfrage / telefonisch unter{' '}
                      <a href="tel:067254244" className="font-semibold text-[#1E2D24] underline">
                        0 67 25 - 42 44
                      </a>{' '}
                      möglich.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <label className="text-sm font-semibold text-[#1E2D24] flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-[#C5A059]" />
                      3. Wunschbereich
                    </label>
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setPreferredArea('Gastraum')}
                        className={`p-3 rounded-xl border text-left transition flex flex-col gap-1 ${
                          preferredArea === 'Gastraum'
                            ? 'bg-[#1E2D24] text-white border-[#1E2D24]'
                            : 'bg-[#FAF9F6] text-[#1C1E1D] border-[#E2DFD7] hover:border-[#C5A059]'
                        }`}
                      >
                        <Home className="w-4 h-4 text-[#C5A059]" />
                        <span className="text-sm font-semibold">Gastraum</span>
                      </button>

                      {terraceOpen ? (
                        <button
                          type="button"
                          onClick={() => setPreferredArea('Terrasse')}
                          className={`p-3 rounded-xl border text-left transition flex flex-col gap-1 ${
                            preferredArea === 'Terrasse'
                              ? 'bg-[#1E2D24] text-white border-[#1E2D24]'
                              : 'bg-[#FAF9F6] text-[#1C1E1D] border-[#E2DFD7] hover:border-[#C5A059]'
                          }`}
                        >
                          <Sun className="w-4 h-4 text-[#C5A059]" />
                          <span className="text-sm font-semibold">Terrasse</span>
                        </button>
                      ) : (
                        <div
                          title="Unsere Terrasse befindet sich aktuell in der Winterpause"
                          className="p-3 rounded-xl border border-stone-200 bg-stone-100 text-stone-400 text-left flex flex-col gap-1 cursor-not-allowed select-none"
                        >
                          <div className="flex items-center justify-between">
                            <Snowflake className="w-4 h-4 text-stone-400" />
                            <span className="text-[10px] font-semibold uppercase tracking-wider bg-stone-200 text-stone-500 px-1.5 py-0.5 rounded">
                              Winterpause
                            </span>
                          </div>
                          <span className="text-sm font-semibold">Terrasse</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* 3. Uhrzeit */}
                <div className="space-y-2">
                  <label className="text-sm font-semibold text-[#1E2D24] flex items-center gap-2">
                    <Clock className="w-4 h-4 text-[#C5A059]" />
                    4. Uhrzeit wählen
                  </label>
                  {selectedDateClosedPeriod ? (
                    <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-sm">
                      <strong>{selectedDateClosedPeriod.label || 'Betriebsferien'}:</strong> Vom{' '}
                      <strong>{formatDateGerman(selectedDateClosedPeriod.startDate)}</strong> bis{' '}
                      <strong>{formatDateGerman(selectedDateClosedPeriod.endDate)}</strong> haben wir geschlossen. Bitte wählen Sie ein Datum außerhalb der Betriebsferien.
                    </div>
                  ) : availableSlots.length === 0 ? (
                    <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-sm">
                      {rawSlotsForDate.length === 0
                        ? 'Dienstag und Mittwoch sind unsere Ruhetage. Bitte wählen Sie einen anderen Tag.'
                        : 'Für heute sind online keine Uhrzeiten mehr verfügbar (letzte Online-Reservierung bis 20:30 Uhr). Bitte wählen Sie einen anderen Tag oder rufen Sie uns kurz an.'}
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                      {availableSlots.map((slot) => {
                        const freeCount = slotAvailabilityMap[slot] ?? 0;
                        const isFull = freeCount === 0;
                        return (
                          <button
                            type="button"
                            key={slot}
                            onClick={() => setSelectedTime(slot)}
                            className={`py-2.5 rounded-xl text-sm font-medium border transition ${
                              selectedTime === slot
                                ? isFull
                                  ? 'bg-rose-700 text-white font-bold border-rose-700'
                                  : 'bg-[#C5A059] text-[#1E2D24] font-bold border-[#C5A059]'
                                : isFull
                                ? 'bg-stone-100 text-stone-400 border-stone-200 line-through'
                                : 'bg-[#FAF9F6] text-[#1C1E1D] border-[#E2DFD7] hover:border-[#C5A059]'
                            }`}
                          >
                            {slot}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* 4. Kontaktdaten */}
                <div className="space-y-3 pt-2 border-t border-[#EAE7DF]">
                  <label className="text-sm font-semibold text-[#1E2D24] block">
                    5. Ihre Kontaktdaten
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      required
                      placeholder="Vor- und Nachname *"
                      value={guestName}
                      onChange={(e) => setGuestName(e.target.value)}
                      className="px-3.5 py-3 rounded-xl border border-[#E2DFD7] bg-[#FAF9F6] text-base focus:outline-none focus:border-[#C5A059]"
                    />
                    <input
                      type="tel"
                      required
                      placeholder="Telefonnummer für Rückfragen *"
                      value={guestPhone}
                      onChange={(e) => setGuestPhone(e.target.value)}
                      className="px-3.5 py-3 rounded-xl border border-[#E2DFD7] bg-[#FAF9F6] text-base focus:outline-none focus:border-[#C5A059]"
                    />
                  </div>
                  <input
                    type="email"
                    required
                    placeholder="E-Mail-Adresse für die Reservierungsbestätigung *"
                    value={guestEmail}
                    onChange={(e) => setGuestEmail(e.target.value)}
                    className="w-full px-3.5 py-3 rounded-xl border border-[#E2DFD7] bg-[#FAF9F6] text-base focus:outline-none focus:border-[#C5A059]"
                  />
                  <textarea
                    rows={2}
                    placeholder="Besondere Wünsche (z. B. Kinderstuhl, Geburtstag, Allergien)..."
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full px-3.5 py-3 rounded-xl border border-[#E2DFD7] bg-[#FAF9F6] text-base focus:outline-none focus:border-[#C5A059]"
                  />
                </div>

                {/* DSGVO Checkbox */}
                <label className="flex items-start gap-3 text-xs text-[#646966] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    required
                    checked={privacyAccepted}
                    onChange={(e) => setPrivacyAccepted(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-[#1E2D24] rounded"
                  />
                  <span>
                    Ich stimme zu, dass meine Angaben zur Bearbeitung der Tischreservierung im Restaurant Schloss Ardeck gespeichert und verarbeitet werden. Weitere Informationen finden Sie in unserer{' '}
                    <a
                      href="https://restaurant-schloss-ardeck.de/datenschutz"
                      target="_blank"
                      rel="noreferrer"
                      className="underline text-[#1E2D24] font-medium"
                    >
                      Datenschutzerklärung
                    </a>
                    .
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={
                    submitting ||
                    Boolean(selectedDateClosedPeriod) ||
                    availableSlots.length === 0 ||
                    matchingAllocations.length === 0
                  }
                  className="w-full py-4 rounded-xl bg-[#1E2D24] text-white font-semibold text-base hover:bg-[#293D31] disabled:opacity-50 disabled:cursor-not-allowed transition flex items-center justify-center gap-2 shadow-sm"
                >
                  {submitting
                    ? 'Reservierung wird gespeichert...'
                    : selectedDateClosedPeriod
                    ? `Betriebsferien (${formatDateGerman(selectedDateClosedPeriod.startDate)} – ${formatDateGerman(selectedDateClosedPeriod.endDate)})`
                    : matchingAllocations.length === 0 && availableSlots.length > 0
                    ? 'Zu dieser Uhrzeit leider ausgebucht'
                    : 'Verbindlich Tisch reservieren'}
                  <ChevronRight className="w-5 h-5 text-[#C5A059]" />
                </button>
              </form>

              {/* Right Live Availability & Restaurant Info Card */}
              <aside className="lg:col-span-5 space-y-5 lg:sticky lg:top-24">
                <div className="bg-white rounded-2xl shadow-sm border border-[#E2DFD7] p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#C5A059]">
                      Live-Verfügbarkeit
                    </span>
                    {loading && <RefreshCw className="w-4 h-4 animate-spin text-[#646966]" />}
                  </div>

                  {selectedDateClosedPeriod ? (
                    <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 flex items-start gap-3">
                      <Calendar className="w-5 h-5 text-amber-800 shrink-0 mt-0.5" />
                      <div className="text-sm">
                        <strong>{selectedDateClosedPeriod.label || 'Betriebsferien'}</strong>
                        <p className="text-amber-900 mt-0.5">
                          Vom {formatDateGerman(selectedDateClosedPeriod.startDate)} bis{' '}
                          {formatDateGerman(selectedDateClosedPeriod.endDate)} bleibt unser Restaurant geschlossen. In diesem Zeitraum sind keine Reservierungen möglich.
                        </p>
                      </div>
                    </div>
                  ) : availableSlots.length === 0 ? (
                    <div className="p-4 rounded-xl bg-stone-100 text-stone-700 text-sm">
                      {rawSlotsForDate.length === 0
                        ? 'Am gewählten Tag ist Ruhetag (Dienstag & Mittwoch geschlossen).'
                        : 'Für heute sind keine Online-Zeitfenster mehr buchbar. Bitte wählen Sie einen anderen Tag.'}
                    </div>
                  ) : matchingAllocations.length > 0 ? (
                    <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 flex items-start gap-3">
                      <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                      <div className="text-sm">
                        <strong>Tisch verfügbar!</strong>
                        <p className="text-emerald-800 mt-0.5">
                          Für {guests} {guests === 1 ? 'Person' : 'Personen'} im Bereich <strong>{preferredArea}</strong> am{' '}
                          {selectedDate.split('-').reverse().join('.')} um {selectedTime} Uhr sind noch{' '}
                          {matchingAllocations.length} {matchingAllocations.length === 1 ? 'Tisch' : 'Tische'} frei.
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-950 flex items-start gap-3">
                      <AlertCircle className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
                      <div className="text-sm">
                        <strong>Um {selectedTime} Uhr leider ausgebucht</strong>
                        <p className="text-rose-800 mt-0.5">
                          Für {guests} {guests === 1 ? 'Person' : 'Personen'} ist um {selectedTime} Uhr kein Tisch mehr frei. Bitte wählen Sie eine andere Uhrzeit oder rufen Sie uns direkt an:{' '}
                          <a href="tel:067254244" className="font-bold underline">
                            0 67 25 - 42 44
                          </a>
                          .
                        </p>
                      </div>
                    </div>
                  )}

                  <div className="border-t border-[#EAE7DF] pt-4 space-y-2.5 text-sm">
                    <h3 className="font-serif font-bold text-base text-[#1E2D24]">
                      Öffnungszeiten
                    </h3>
                    <div className="flex justify-between text-[#646966]">
                      <span>Mo, Do, Fr, Sa</span>
                      <span className="font-medium text-[#1C1E1D]">17:00 – 23:00 Uhr</span>
                    </div>
                    <div className="flex justify-between text-[#646966]">
                      <span>Sonntag</span>
                      <span className="font-medium text-[#1C1E1D]">11:30 – 14:00 & 17:00 – 22:00 Uhr</span>
                    </div>
                    <div className="flex justify-between text-[#646966]">
                      <span>Dienstag & Mittwoch</span>
                      <span className="font-medium text-rose-700">Ruhetag</span>
                    </div>
                  </div>
                </div>

                {/* Legal Footer Card */}
                <div className="bg-[#1E2D24] text-[#D6D3C9] rounded-2xl p-5 text-xs space-y-2">
                  <p className="font-serif text-sm font-bold text-white">
                    Restaurant Schloss Ardeck
                  </p>
                  <p>Inhaber: Roland & Petra Scholl · Schlossgasse 16 · 55435 Gau-Algesheim</p>
                  <div className="flex flex-wrap gap-4 pt-1 text-[#C5A059]">
                    <a href="tel:067254244" className="hover:underline flex items-center gap-1">
                      <Phone className="w-3.5 h-3.5" /> 0 67 25 - 42 44
                    </a>
                    <a href="mailto:rp.scholl@googlemail.com" className="hover:underline flex items-center gap-1">
                      <Mail className="w-3.5 h-3.5" /> E-Mail
                    </a>
                    <a href="https://restaurant-schloss-ardeck.de/impressum" target="_blank" rel="noreferrer" className="hover:underline">
                      Impressum
                    </a>
                    <a href="https://restaurant-schloss-ardeck.de/datenschutz" target="_blank" rel="noreferrer" className="hover:underline">
                      Datenschutz
                    </a>
                  </div>
                </div>
              </aside>
            </div>
          )}
        </main>
      )}

      {/* ===================================================================== */}
      {/* VIEW 2: PIN LOCK SCREEN                                               */}
      {/* ===================================================================== */}
      {activeTab === 'admin' && !isUnlocked && (
        <main className="max-w-md mx-auto px-4 py-10">
          <div
            className={`bg-white rounded-2xl shadow-lg border border-[#E2DFD7] p-6 sm:p-8 text-center ${
              pinError ? 'animate-shake border-rose-400' : ''
            }`}
          >
            <div className="w-14 h-14 rounded-2xl bg-[#1E2D24] text-[#C5A059] flex items-center justify-center mx-auto mb-4 shadow-sm">
              <ShieldCheck className="w-7 h-7" />
            </div>
            <h2 className="font-serif text-2xl font-bold text-[#1E2D24]">
              Restaurant-Bereich
            </h2>
            <p className="text-sm text-[#646966] mt-1">
              Bitte geben Sie den 4-stelligen Personal-PIN ein.
            </p>

            {/* 4 PIN Boxes */}
            <div className="grid grid-cols-4 gap-2.5 max-w-[270px] mx-auto my-6">
              {pinDigits.map((digit, idx) => (
                <div
                  key={idx}
                  ref={pinRefs[idx]}
                  aria-label={`PIN Ziffer ${idx + 1}`}
                  className={`h-14 sm:h-16 w-full flex items-center justify-center text-2xl font-bold rounded-xl border-2 bg-[#FAF9F6] select-none transition ${
                    pinError
                      ? 'border-rose-500 text-rose-600 bg-rose-50'
                      : digit
                      ? 'border-[#C5A059] text-[#1E2D24]'
                      : 'border-[#E2DFD7] text-[#646966]'
                  }`}
                >
                  {digit ? '•' : ''}
                </div>
              ))}
            </div>

            {pinError && (
              <p className="text-xs font-semibold text-rose-600 mb-4">
                Falscher PIN. Bitte erneut versuchen.
              </p>
            )}

            {/* Touch Numpad */}
            <div className="grid grid-cols-3 gap-2.5 max-w-[270px] mx-auto">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((num) => (
                <button
                  key={num}
                  type="button"
                  onClick={() => handlePinInput(num)}
                  className="h-14 rounded-xl bg-[#F7F6F2] hover:bg-[#EFECE4] active:scale-95 text-xl font-bold text-[#1E2D24] border border-[#E2DFD7] transition"
                >
                  {num}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setPinDigits(['', '', '', '']);
                  setPinError(false);
                }}
                className="h-14 rounded-xl bg-[#F7F6F2] hover:bg-[#EFECE4] text-xs font-semibold text-[#646966] border border-[#E2DFD7] transition"
              >
                Löschen
              </button>
              <button
                type="button"
                onClick={() => handlePinInput('0')}
                className="h-14 rounded-xl bg-[#F7F6F2] hover:bg-[#EFECE4] active:scale-95 text-xl font-bold text-[#1E2D24] border border-[#E2DFD7] transition"
              >
                0
              </button>
              <button
                type="button"
                onClick={handlePinBackspace}
                aria-label="Zurück"
                className="h-14 rounded-xl bg-[#F7F6F2] hover:bg-[#EFECE4] flex items-center justify-center text-[#1E2D24] border border-[#E2DFD7] transition"
              >
                <Delete className="w-5 h-5" />
              </button>
            </div>
          </div>
        </main>
      )}

      {/* ===================================================================== */}
      {/* VIEW 3: RESTAURANT ADMIN DASHBOARD                                    */}
      {/* ===================================================================== */}
      {activeTab === 'admin' && isUnlocked && (
        <main className="max-w-6xl mx-auto px-4 py-6 space-y-6">
          {/* Pending Reminder Banner über alle Tage */}
          {allPendingReservations.length > 0 && (
            <div className="bg-amber-50 border-2 border-amber-400 rounded-2xl p-4 sm:p-5 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="w-8 h-8 rounded-xl bg-amber-500 text-[#1E2D24] font-bold flex items-center justify-center shrink-0">
                    {allPendingReservations.length}
                  </span>
                  <div>
                    <h3 className="font-serif text-base sm:text-lg font-bold text-[#1E2D24]">
                      {allPendingReservations.length === 1
                        ? '1 offene Reservierungsanfrage wartet auf Bestätigung'
                        : `${allPendingReservations.length} offene Reservierungsanfragen warten auf Bestätigung`}
                    </h3>
                    <p className="text-xs text-amber-900">
                      Direkt hier bestätigen oder zum jeweiligen Tag springen:
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {allPendingReservations.map((pendingRes) => (
                  <div
                    key={pendingRes.id}
                    className="bg-white rounded-xl border border-amber-300 p-3 flex items-center justify-between gap-3 shadow-xs"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setAdminSubView('daily');
                        setAdminDate(pendingRes.date);
                      }}
                      className="text-left min-w-0 flex-1 group"
                    >
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-950 font-bold">
                          {formatDateGerman(pendingRes.date)} · {pendingRes.time} Uhr
                        </span>
                        <span className="text-[#646966] font-medium">
                          Tisch {pendingRes.tableNumber} ({pendingRes.area})
                        </span>
                      </div>
                      <p className="font-semibold text-sm text-[#1E2D24] truncate mt-1 group-hover:underline">
                        {pendingRes.guestName} · {pendingRes.guests}{' '}
                        {pendingRes.guests === 1 ? 'Pers.' : 'Pers.'}
                      </p>
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleStatusChange(pendingRes.id, 'confirmed')}
                        className="px-3 py-2 rounded-xl bg-[#C5A059] text-[#1E2D24] text-xs font-bold hover:bg-[#b58f48] flex items-center gap-1 transition"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Bestätigen
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStatusChange(pendingRes.id, 'cancelled')}
                        className="px-3 py-2 rounded-xl bg-white border border-rose-300 text-rose-700 text-xs font-bold hover:bg-rose-50 flex items-center gap-1 transition"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Absagen
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Top Bar */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-[#E2DFD7] shadow-sm">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="inline-flex rounded-xl bg-[#F7F6F2] p-1 border border-[#E2DFD7]">
                <button
                  type="button"
                  onClick={() => setAdminSubView('daily')}
                  className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition flex items-center gap-1.5 ${
                    adminSubView === 'daily'
                      ? 'bg-[#1E2D24] text-white shadow-sm'
                      : 'text-[#646966] hover:text-[#1E2D24]'
                  }`}
                >
                  <Calendar className="w-4 h-4 text-[#C5A059]" />
                  Tagesplan
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAdminSubView('stats');
                    setStatsAnchorDate(adminDate);
                    setStatsMonth(adminDate.slice(0, 7));
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition flex items-center gap-1.5 ${
                    adminSubView === 'stats'
                      ? 'bg-[#1E2D24] text-white shadow-sm'
                      : 'text-[#646966] hover:text-[#1E2D24]'
                  }`}
                >
                  <BarChart3 className="w-4 h-4 text-[#C5A059]" />
                  Statistiken
                </button>
              </div>

              {adminSubView === 'daily' && (
                <input
                  type="date"
                  value={adminDate}
                  onChange={(e) => setAdminDate(e.target.value)}
                  className="px-3.5 py-2 rounded-xl border border-[#E2DFD7] bg-[#FAF9F6] text-base font-semibold text-[#1E2D24]"
                />
              )}

              <button
                onClick={fetchReservations}
                className="px-3.5 py-2 rounded-xl bg-[#F7F6F2] hover:bg-[#EFECE4] border border-[#E2DFD7] text-sm font-medium flex items-center gap-1.5 transition"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                Aktualisieren
              </button>

              <button
                type="button"
                onClick={toggleTerrace}
                className={`px-3.5 py-2 rounded-xl border text-sm font-semibold flex items-center gap-2 transition ${
                  terraceOpen
                    ? 'bg-emerald-50 text-emerald-900 border-emerald-300 hover:bg-emerald-100'
                    : 'bg-sky-50 text-sky-900 border-sky-300 hover:bg-sky-100'
                }`}
              >
                {terraceOpen ? (
                  <>
                    <Sun className="w-4 h-4 text-amber-600" />
                    Terrasse: Geöffnet
                  </>
                ) : (
                  <>
                    <Snowflake className="w-4 h-4 text-sky-600" />
                    Terrasse: Winterpause
                  </>
                )}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setShowExportModal(true)}
                className="px-3.5 py-2.5 rounded-xl bg-[#FAF9F6] text-[#1E2D24] border border-[#C5A059] text-sm font-semibold hover:bg-[#F3EFE6] flex items-center gap-1.5 transition"
              >
                <FileText className="w-4 h-4 text-[#C5A059]" />
                Übersicht ziehen
              </button>
              <button
                type="button"
                onClick={() => {
                  setVacationStart(adminDate);
                  setVacationEnd(addDaysISO(adminDate, 6));
                  setShowVacationModal(true);
                }}
                className="px-3.5 py-2.5 rounded-xl bg-amber-50 text-amber-950 border border-amber-300 text-sm font-semibold hover:bg-amber-100 flex items-center gap-1.5 transition"
              >
                <Calendar className="w-4 h-4 text-amber-700" />
                Betriebsferien {closedPeriods.length > 0 ? `(${closedPeriods.length})` : ''}
              </button>
              <button
                onClick={() => setShowWalkInModal(true)}
                className="px-4 py-2.5 rounded-xl bg-[#1E2D24] text-white text-sm font-semibold hover:bg-[#293D31] flex items-center gap-1.5 transition"
              >
                <Plus className="w-4 h-4 text-[#C5A059]" />
                Telefon / Walk-in
              </button>
              <button
                onClick={() => setIsUnlocked(false)}
                className="px-3.5 py-2.5 rounded-xl bg-rose-50 text-rose-800 border border-rose-200 text-sm font-medium hover:bg-rose-100 flex items-center gap-1.5 transition"
              >
                <Lock className="w-4 h-4" />
                Sperren
              </button>
            </div>
          </div>

          {adminSubView === 'stats' ? (
            <section className="space-y-6">
              <div className="bg-white rounded-2xl border border-[#E2DFD7] p-5 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="inline-flex rounded-xl bg-[#F7F6F2] p-1 border border-[#E2DFD7]">
                    <button
                      type="button"
                      onClick={() => setStatsPeriod('week')}
                      className={`px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition ${
                        statsPeriod === 'week'
                          ? 'bg-[#C5A059] text-[#1E2D24]'
                          : 'text-[#646966] hover:text-[#1E2D24]'
                      }`}
                    >
                      Wochenstatistik
                    </button>
                    <button
                      type="button"
                      onClick={() => setStatsPeriod('month')}
                      className={`px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition ${
                        statsPeriod === 'month'
                          ? 'bg-[#C5A059] text-[#1E2D24]'
                          : 'text-[#646966] hover:text-[#1E2D24]'
                      }`}
                    >
                      Monatsstatistik
                    </button>
                  </div>

                  {statsPeriod === 'week' ? (
                    <div className="flex items-center gap-2">
                      <label className="text-xs font-semibold text-[#646966]">Tag in der Woche:</label>
                      <input
                        type="date"
                        value={statsAnchorDate}
                        onChange={(e) => setStatsAnchorDate(e.target.value)}
                        className="px-3 py-2 rounded-xl border border-[#E2DFD7] bg-[#FAF9F6] text-sm font-semibold text-[#1E2D24]"
                      />
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <label className="text-xs font-semibold text-[#646966]">Monat:</label>
                      <input
                        type="month"
                        value={statsMonth}
                        onChange={(e) => setStatsMonth(e.target.value)}
                        className="px-3 py-2 rounded-xl border border-[#E2DFD7] bg-[#FAF9F6] text-sm font-semibold text-[#1E2D24]"
                      />
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between md:justify-end gap-3">
                  <span className="text-xs sm:text-sm font-semibold text-[#1E2D24] bg-[#FAF9F6] px-3 py-1.5 rounded-lg border border-[#E2DFD7]">
                    {periodRange.label}
                  </span>
                  <button
                    type="button"
                    onClick={handleExportStatsCsv}
                    className="px-4 py-2 rounded-xl bg-[#1E2D24] text-white text-xs sm:text-sm font-semibold hover:bg-[#293D31] flex items-center gap-1.5 transition shrink-0"
                  >
                    <Download className="w-4 h-4 text-[#C5A059]" />
                    CSV exportieren
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <div className="bg-white p-4 rounded-2xl border border-[#E2DFD7] shadow-sm">
                  <span className="text-xs text-[#646966] font-medium">Gäste gesamt</span>
                  <p className="text-2xl sm:text-3xl font-bold text-[#1E2D24] mt-1">
                    {periodSummary.totalGuests}
                  </p>
                  <span className="text-[11px] text-[#646966] block mt-0.5">
                    Ø {periodSummary.avgPartySize} Gäste pro Buchung
                  </span>
                </div>
                <div className="bg-white p-4 rounded-2xl border border-[#E2DFD7] shadow-sm">
                  <span className="text-xs text-[#646966] font-medium">Aktive Reservierungen</span>
                  <p className="text-2xl sm:text-3xl font-bold text-[#1E2D24] mt-1">
                    {periodSummary.totalBookings}
                  </p>
                  <span className="text-[11px] text-[#646966] block mt-0.5">
                    Davon platziert/abgeschl.: {periodSummary.completedOrSeatedCount}
                  </span>
                </div>
                <div className="bg-white p-4 rounded-2xl border border-[#E2DFD7] shadow-sm">
                  <span className="text-xs text-[#646966] font-medium">Gastraum vs. Terrasse</span>
                  <p className="text-lg sm:text-xl font-bold text-[#1E2D24] mt-1.5">
                    {periodSummary.gastraumGuests} / {periodSummary.terrasseGuests} P.
                  </p>
                  <span className="text-[11px] text-[#646966] block mt-0.5">
                    Gastraum · Terrasse
                  </span>
                </div>
                <div className="bg-white p-4 rounded-2xl border border-[#E2DFD7] shadow-sm">
                  <span className="text-xs text-[#646966] font-medium">Stornierungen</span>
                  <p className="text-2xl sm:text-3xl font-bold text-rose-700 mt-1">
                    {periodSummary.cancelledCount}
                  </p>
                  <span className="text-[11px] text-[#646966] block mt-0.5">
                    Im ausgewählten Zeitraum
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div className="lg:col-span-8 bg-white rounded-2xl border border-[#E2DFD7] p-5 shadow-sm space-y-4">
                  <h3 className="font-serif text-lg font-bold text-[#1E2D24]">
                    Tagesübersicht ({periodRange.label})
                  </h3>

                  {periodSummary.dailyBreakdown.length === 0 ? (
                    <div className="text-center py-8 text-sm text-[#646966]">
                      Für diesen Zeitraum liegen noch keine Reservierungen vor.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm text-left border-collapse">
                        <thead>
                          <tr className="border-b border-[#E2DFD7] text-xs uppercase text-[#646966]">
                            <th className="py-2.5 pr-3">Datum</th>
                            <th className="py-2.5 px-3">Buchungen</th>
                            <th className="py-2.5 px-3">Gäste</th>
                            <th className="py-2.5 px-3">Gastraum</th>
                            <th className="py-2.5 px-3">Terrasse</th>
                            <th className="py-2.5 pl-3">Storno</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#EAE7DF]">
                          {periodSummary.dailyBreakdown.map((day) => (
                            <tr key={day.date} className="hover:bg-[#FAF9F6]">
                              <td className="py-3 pr-3 font-semibold text-[#1E2D24] whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setAdminDate(day.date);
                                    setAdminSubView('daily');
                                  }}
                                  className="hover:underline text-left"
                                >
                                  {day.date.split('-').reverse().join('.')}
                                </button>
                              </td>
                              <td className="py-3 px-3">{day.bookings}</td>
                              <td className="py-3 px-3 font-bold text-[#1E2D24]">{day.guests}</td>
                              <td className="py-3 px-3 text-[#646966]">{day.gastraumGuests}</td>
                              <td className="py-3 px-3 text-[#646966]">{day.terrasseGuests}</td>
                              <td className="py-3 pl-3 text-rose-700 font-medium">
                                {day.cancelledCount}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                <div className="lg:col-span-4 bg-white rounded-2xl border border-[#E2DFD7] p-5 shadow-sm space-y-4">
                  <h3 className="font-serif text-lg font-bold text-[#1E2D24]">
                    Stärkste Uhrzeiten
                  </h3>
                  {periodSummary.topTimes.length === 0 ? (
                    <p className="text-sm text-[#646966]">Keine Daten vorhanden.</p>
                  ) : (
                    <div className="space-y-3">
                      {periodSummary.topTimes.map((item) => (
                        <div
                          key={item.time}
                          className="p-3 rounded-xl bg-[#FAF9F6] border border-[#E2DFD7] flex items-center justify-between"
                        >
                          <div>
                            <p className="font-bold text-[#1E2D24]">{item.time} Uhr</p>
                            <p className="text-xs text-[#646966]">
                              {item.bookings} {item.bookings === 1 ? 'Reservierung' : 'Reservierungen'}
                            </p>
                          </div>
                          <span className="px-2.5 py-1 rounded-lg bg-[#1E2D24] text-[#C5A059] text-xs font-bold">
                            {item.guests} Gäste
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </section>
          ) : (
            <div className="space-y-6">
              {/* Mehrere Tage Schnellauswahl (wie in der Kundenmaske + Pending-Badge) */}
              <div className="bg-white rounded-2xl border border-[#E2DFD7] p-4 shadow-sm space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs sm:text-sm font-semibold text-[#1E2D24] flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-[#C5A059]" />
                    Tag auswählen (Schnellübersicht)
                  </span>
                  <div className="hidden sm:flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => scrollAdminDateChips(-1)}
                      aria-label="Vorherige Tage anzeigen"
                      title="Nach links blättern"
                      className="w-8 h-8 rounded-lg border border-[#E2DFD7] bg-[#FAF9F6] hover:border-[#C5A059] hover:bg-white text-[#1E2D24] flex items-center justify-center transition"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => scrollAdminDateChips(1)}
                      aria-label="Weitere Tage anzeigen"
                      title="Nach rechts blättern"
                      className="w-8 h-8 rounded-lg border border-[#E2DFD7] bg-[#FAF9F6] hover:border-[#C5A059] hover:bg-white text-[#1E2D24] flex items-center justify-center transition"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div
                  ref={adminDateChipsContainerRef}
                  onWheel={(e) => {
                    if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && adminDateChipsContainerRef.current) {
                      e.preventDefault();
                      adminDateChipsContainerRef.current.scrollLeft += e.deltaY;
                    }
                  }}
                  className="flex gap-2 overflow-x-auto pb-1.5 -mx-1 px-1 scroll-smooth"
                >
                  {adminDateChips.map((chip) => {
                    const isSelected = adminDate === chip.iso;
                    const hasPending = chip.pendingCount > 0;
                    return (
                      <button
                        type="button"
                        key={chip.iso}
                        onClick={() => setAdminDate(chip.iso)}
                        className={`relative px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-medium whitespace-nowrap border transition shrink-0 text-left ${
                          isSelected
                            ? 'bg-[#1E2D24] text-white border-[#1E2D24] shadow-sm'
                            : hasPending
                            ? 'bg-amber-50 text-amber-950 border-amber-400 hover:border-amber-500'
                            : chip.isVacation
                            ? 'bg-amber-50/60 text-amber-900/75 border-amber-200'
                            : chip.isClosed
                            ? 'bg-stone-100 text-stone-400 border-stone-200'
                            : 'bg-[#FAF9F6] text-[#1C1E1D] border-[#E2DFD7] hover:border-[#C5A059]'
                        }`}
                      >
                        <div className="flex items-center gap-1.5">
                          <span>{chip.label}</span>
                          {hasPending && (
                            <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-[#1E2D24] text-[10px] font-bold leading-none">
                              {chip.pendingCount} offen
                            </span>
                          )}
                        </div>
                        <span
                          className={`block text-[10px] mt-0.5 ${
                            isSelected ? 'text-[#D6D3C9]' : 'text-[#646966]'
                          }`}
                        >
                          {chip.isVacation
                            ? chip.vacationLabel
                            : chip.isClosed
                            ? 'Ruhetag'
                            : chip.bookingCount > 0
                            ? `${chip.bookingCount} ${chip.bookingCount === 1 ? 'Buchung' : 'Buchungen'}`
                            : 'Keine Buchung'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

          {/* KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="bg-white p-4 rounded-2xl border border-[#E2DFD7] shadow-sm">
              <span className="text-xs text-[#646966] font-medium">Reservierungen</span>
              <p className="text-2xl sm:text-3xl font-bold text-[#1E2D24] mt-1">{stats.count}</p>
              <span className="text-[11px] text-[#646966] block mt-0.5">
                Gesamt Gäste: {stats.guests}
              </span>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-[#E2DFD7] shadow-sm">
              <span className="text-xs text-[#646966] font-medium">Noch erwartete Gäste</span>
              <p className="text-2xl sm:text-3xl font-bold text-[#1E2D24] mt-1">
                {stats.upcomingGuests}
              </p>
              <span className="text-[11px] text-[#646966] block mt-0.5">
                Noch nicht eingetroffen
              </span>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-[#E2DFD7] shadow-sm">
              <span className="text-xs text-[#646966] font-medium">Bereits im Restaurant</span>
              <p className="text-2xl sm:text-3xl font-bold text-emerald-700 mt-1">
                {stats.seatedGuests}
              </p>
              <span className="text-[11px] text-[#646966] block mt-0.5">
                Aktuell an den Tischen
              </span>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-[#E2DFD7] shadow-sm">
              <span className="text-xs text-[#646966] font-medium">
                Freie Kapazität {stats.blockedCount > 0 ? `(${stats.blockedCount} gesperrt)` : ''}
              </span>
              <p className="text-2xl sm:text-3xl font-bold text-[#C5A059] mt-1">
                {stats.availableSeats} Pl.
              </p>
              <span className="text-[11px] text-[#646966] block mt-0.5">
                Sitzplätze gesamt
              </span>
            </div>
          </div>

          {/* Split Layout: Floor Plan + Reservation List */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Table Floor Plan */}
            <section className="lg:col-span-5 bg-white rounded-2xl border border-[#E2DFD7] p-5 shadow-sm space-y-4">
              <div className="flex flex-col gap-1">
                <h2 className="font-serif text-lg font-bold text-[#1E2D24]">
                  Tischübersicht ({adminDate.split('-').reverse().join('.')})
                </h2>
                <p className="text-xs text-[#646966]">
                  Tippen Sie auf einen Tisch, um ihn für diesen Tag zu sperren oder wieder freizugeben.
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-2.5">
                {TABLES.filter((t) => terraceOpen || t.area === 'Gastraum').map((table) => {
                  const tableBookings = reservations
                    .filter(
                      (r) =>
                        r.date === adminDate &&
                        r.tableNumber === table.number &&
                        r.status !== 'cancelled' &&
                        r.status !== 'completed'
                    )
                    .sort((a, b) => timeToMinutes(a.time) - timeToMinutes(b.time));

                  const isManuallyBlocked = blockedSetForAdminDate.has(table.number);
                  const primaryBooking = tableBookings[0];

                  return (
                    <button
                      type="button"
                      key={table.id}
                      onClick={() => toggleTableBlock(adminDate, table.number)}
                      title={
                        isManuallyBlocked
                          ? 'Klicken, um Tisch wieder freizugeben'
                          : 'Klicken, um Tisch für diesen Tag zu sperren'
                      }
                      className={`p-3 rounded-xl border text-left transition active:scale-[0.98] ${
                        isManuallyBlocked
                          ? 'bg-rose-50 border-rose-300 text-rose-950'
                          : primaryBooking
                          ? primaryBooking.status === 'seated'
                            ? 'bg-amber-50 border-amber-300'
                            : 'bg-[#1E2D24] text-white border-[#1E2D24]'
                          : 'bg-[#FAF9F6] border-[#E2DFD7] hover:border-[#C5A059]'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold flex items-center gap-1">
                          {isManuallyBlocked && <Ban className="w-3.5 h-3.5 text-rose-600" />}
                          Tisch {table.number}
                        </span>
                        <span className={primaryBooking && !isManuallyBlocked ? 'opacity-80' : 'text-[#646966]'}>
                          {table.seats} Pers.
                        </span>
                      </div>

                      {isManuallyBlocked ? (
                        <div className="mt-2 flex items-center justify-between">
                          <span className="text-xs font-semibold text-rose-700">Gesperrt</span>
                          <span className="text-[10px] underline text-rose-600">Freigeben</span>
                        </div>
                      ) : tableBookings.length > 0 ? (
                        <div className="mt-2 space-y-1">
                          {tableBookings.map((b) => (
                            <div key={b.id} className="text-xs leading-tight">
                              <p className="font-semibold truncate">{b.guestName}</p>
                              <p className="text-[11px] opacity-80">
                                {b.time} Uhr · {b.guests} P.
                              </p>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="mt-2 flex items-center justify-between">
                          <span className="text-xs text-emerald-700 font-medium">Frei</span>
                          <span className="text-[10px] text-[#646966]">Sperren</span>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Reservations List */}
            <section className="lg:col-span-7 bg-white rounded-2xl border border-[#E2DFD7] p-5 shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row gap-2.5 justify-between">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-[#646966] absolute left-3.5 top-3.5" />
                  <input
                    type="text"
                    placeholder="Gast, Telefon oder Code suchen..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[#E2DFD7] bg-[#FAF9F6] text-base focus:outline-none focus:border-[#C5A059]"
                  />
                </div>
                <div className="flex gap-1.5">
                  {['Alle', 'Gastraum', 'Terrasse'].map((area) => (
                    <button
                      key={area}
                      onClick={() => setAreaFilter(area)}
                      className={`px-3 py-2 rounded-xl text-xs font-semibold border transition ${
                        areaFilter === area
                          ? 'bg-[#1E2D24] text-white border-[#1E2D24]'
                          : 'bg-[#FAF9F6] text-[#646966] border-[#E2DFD7]'
                      }`}
                    >
                      {area}
                    </button>
                  ))}
                </div>
              </div>

              {dayReservations.length === 0 ? (
                <div className="text-center py-10 text-sm text-[#646966]">
                  Keine Reservierungen für diesen Tag vorhanden.
                </div>
              ) : (
                <div className="space-y-3">
                  {dayReservations.map((res) => {
                    const isCancelled = res.status === 'cancelled';
                    const isCompleted = res.status === 'completed';
                    return (
                      <div
                        key={res.id}
                        className={`p-4 rounded-xl border transition ${
                          isCancelled
                            ? 'bg-rose-50/70 border-rose-300'
                            : isCompleted
                            ? 'bg-emerald-50/60 border-emerald-300'
                            : 'bg-[#FAF9F6] border-[#E2DFD7]'
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`font-bold text-base ${
                                  isCancelled
                                    ? 'text-rose-900 line-through'
                                    : isCompleted
                                    ? 'text-emerald-950'
                                    : 'text-[#1E2D24]'
                                }`}
                              >
                                {res.time} Uhr
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-md bg-white border text-xs font-mono font-semibold ${
                                  isCancelled
                                    ? 'border-rose-200 text-rose-800'
                                    : isCompleted
                                    ? 'border-emerald-200 text-emerald-900'
                                    : 'border-[#E2DFD7]'
                                }`}
                              >
                                {res.bookingCode}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-md text-xs font-semibold ${
                                  isCancelled
                                    ? 'bg-rose-100/80 text-rose-800 line-through'
                                    : isCompleted
                                    ? 'bg-emerald-100/80 text-emerald-900'
                                    : 'bg-[#EFECE4] text-[#1E2D24]'
                                }`}
                              >
                                Tisch {res.tableNumber} ({res.area})
                              </span>
                              {res.status === 'pending' && (
                                <span className="px-2.5 py-0.5 rounded-md bg-amber-500 text-[#1E2D24] text-xs font-bold uppercase tracking-wide">
                                  Pending · Offen
                                </span>
                              )}
                              {isCancelled && (
                                <span className="px-2.5 py-0.5 rounded-md bg-rose-600 text-white text-xs font-bold uppercase tracking-wide flex items-center gap-1">
                                  <Ban className="w-3 h-3" />
                                  Storniert
                                </span>
                              )}
                              {isCompleted && (
                                <span className="px-2.5 py-0.5 rounded-md bg-emerald-700 text-white text-xs font-bold uppercase tracking-wide flex items-center gap-1">
                                  <CheckCircle2 className="w-3 h-3" />
                                  Abgeschlossen
                                </span>
                              )}
                            </div>
                            <p
                              className={`font-semibold mt-1 ${
                                isCancelled
                                  ? 'text-rose-950 line-through'
                                  : isCompleted
                                  ? 'text-emerald-950'
                                  : 'text-[#1C1E1D]'
                              }`}
                            >
                              {res.guestName} · {res.guests} {res.guests === 1 ? 'Person' : 'Personen'}
                            </p>
                            <div className="flex flex-wrap items-center gap-3 text-xs text-[#646966] mt-1">
                              <a href={`tel:${res.guestPhone}`} className="flex items-center gap-1 hover:text-[#1E2D24] font-medium">
                                <Phone className="w-3.5 h-3.5 text-[#C5A059]" />
                                {res.guestPhone}
                              </a>
                              {res.notes && (
                                <span className="italic text-amber-900 bg-amber-50 px-2 py-0.5 rounded">
                                  „{res.notes}“
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            {res.status === 'pending' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleStatusChange(res.id, 'confirmed')}
                                  className="px-3 py-2 rounded-xl bg-[#C5A059] text-[#1E2D24] text-xs font-bold hover:bg-[#b58f48] flex items-center gap-1"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Bestätigen
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleStatusChange(res.id, 'cancelled')}
                                  className="px-3 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 flex items-center gap-1"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                  Absagen
                                </button>
                              </>
                            )}
                            {res.status === 'confirmed' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleStatusChange(res.id, 'seated')}
                                  className="px-3 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 flex items-center gap-1"
                                >
                                  <UserCheck className="w-3.5 h-3.5" />
                                  Eingetroffen
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleStatusChange(res.id, 'cancelled')}
                                  className="px-3 py-2 rounded-xl bg-white border border-rose-300 text-rose-700 text-xs font-semibold hover:bg-rose-50 flex items-center gap-1"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                  Stornieren
                                </button>
                              </>
                            )}
                            {res.status === 'seated' && (
                              <button
                                type="button"
                                onClick={() => handleStatusChange(res.id, 'completed')}
                                className="px-3 py-2 rounded-xl bg-[#1E2D24] text-white text-xs font-semibold"
                              >
                                Tisch frei geben
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setPendingDeleteReservation(res)}
                              title="Endgültig aus Liste löschen"
                              className={`px-2.5 py-2 rounded-xl bg-white border text-xs font-semibold flex items-center gap-1 cursor-pointer ${
                                isCancelled
                                  ? 'border-rose-300 text-rose-700 hover:bg-rose-100'
                                  : isCompleted
                                  ? 'border-emerald-300 text-emerald-800 hover:bg-emerald-100'
                                  : 'border-[#E2DFD7] text-[#646966] hover:border-rose-300 hover:text-rose-700 hover:bg-rose-50'
                              }`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Löschen
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
                    </div>
          )}
        </main>
      )}

      {/* Sicherheitsabfrage vor dem endgültigen Löschen */}
      {pendingDeleteReservation && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl border border-[#E2DFD7]">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                <AlertCircle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-serif text-lg font-bold text-[#1E2D24]">
                  Reservierung wirklich löschen?
                </h3>
                <p className="text-sm text-[#646966] mt-1">
                  Sind Sie sicher, dass Sie die Reservierung von{' '}
                  <strong className="text-[#1C1E1D]">{pendingDeleteReservation.guestName}</strong>{' '}
                  ({pendingDeleteReservation.time} Uhr · Code{' '}
                  <span className="font-mono">{pendingDeleteReservation.bookingCode}</span>) endgültig
                  löschen möchten? Dieser Vorgang kann nicht rückgängig gemacht werden.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={deletingId === pendingDeleteReservation.id}
                onClick={() => setPendingDeleteReservation(null)}
                className="px-4 py-2.5 rounded-xl bg-[#F7F6F2] hover:bg-[#EFECE4] border border-[#E2DFD7] text-sm font-semibold text-[#1C1E1D]"
              >
                Abbrechen
              </button>
              <button
                type="button"
                disabled={deletingId === pendingDeleteReservation.id}
                onClick={() => executeDeleteReservation(pendingDeleteReservation)}
                className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-sm font-semibold flex items-center gap-1.5"
              >
                <Trash2 className="w-4 h-4" />
                {deletingId === pendingDeleteReservation.id ? 'Löscht...' : 'Ja, endgültig löschen'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Betriebsferien / Sperrzeitraum Modal */}
      {showVacationModal && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-5 shadow-xl border border-[#E2DFD7]">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-serif text-xl font-bold text-[#1E2D24]">
                  Betriebsferien sperren
                </h3>
                <p className="text-xs text-[#646966] mt-0.5">
                  Für den gewählten Zeitraum werden Online-Reservierungen gesperrt und Gästen auf der Startseite angezeigt.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowVacationModal(false)}
                className="text-[#646966] hover:text-black"
              >
                <XCircle className="w-6 h-6" />
              </button>
            </div>

            <form onSubmit={handleAddClosedPeriod} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-[#646966] block mb-1">
                    Von (erster Ferientag)
                  </label>
                  <input
                    type="date"
                    required
                    value={vacationStart}
                    onChange={(e) => setVacationStart(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E2DFD7] bg-[#FAF9F6] text-base"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-[#646966] block mb-1">
                    Bis (letzter Ferientag)
                  </label>
                  <input
                    type="date"
                    required
                    value={vacationEnd}
                    onChange={(e) => setVacationEnd(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E2DFD7] bg-[#FAF9F6] text-base"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-[#646966] block mb-1">
                  Bezeichnung / Hinweis
                </label>
                <input
                  type="text"
                  value={vacationLabel}
                  onChange={(e) => setVacationLabel(e.target.value)}
                  placeholder="z. B. Betriebsferien"
                  className="w-full px-3.5 py-2 rounded-xl border border-[#E2DFD7] bg-[#FAF9F6] text-base"
                />
              </div>

              <button
                type="submit"
                disabled={savingVacation}
                className="w-full py-2.5 rounded-xl bg-[#1E2D24] text-white font-semibold hover:bg-[#293D31] transition"
              >
                {savingVacation ? 'Wird gespeichert...' : 'Zeitraum als Betriebsferien sperren'}
              </button>
            </form>

            <div className="border-t border-[#EAE7DF] pt-4 space-y-2.5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#646966]">
                Eingetragene Betriebsferien ({closedPeriods.length})
              </h4>
              {closedPeriods.length === 0 ? (
                <p className="text-xs text-[#646966]">Aktuell sind keine Betriebsferien hinterlegt.</p>
              ) : (
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {closedPeriods.map((period) => (
                    <div
                      key={period.id}
                      className="p-3 rounded-xl bg-[#FAF9F6] border border-[#E2DFD7] flex items-center justify-between gap-2"
                    >
                      <div className="text-sm">
                        <strong className="text-[#1E2D24]">{period.label || 'Betriebsferien'}</strong>
                        <p className="text-xs text-[#646966]">
                          {formatDateGerman(period.startDate)} – {formatDateGerman(period.endDate)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveClosedPeriod(period)}
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-semibold flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Entfernen
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Reservierungsübersicht / Export Modal */}
      {showExportModal && (
        <ReservationOverviewExportModal
          selectedDate={adminDate}
          reservations={reservations}
          onClose={() => setShowExportModal(false)}
        />
      )}

      {/* Walk-In / Phone Reservation Modal */}
      {showWalkInModal && (
        <WalkInModal
          defaultDate={adminDate}
          terraceOpen={terraceOpen}
          blockedTables={blockedTables}
          reservations={reservations}
          onClose={() => setShowWalkInModal(false)}
          onSave={async (rowsToInsert) => {
            const list = Array.isArray(rowsToInsert) ? rowsToInsert : [rowsToInsert];
            if (list.length === 0) return;
            if (isSupabaseConfigured && supabase) {
              const { data, error } = await supabase
                .from('reservations')
                .insert(list)
                .select();
              if (!error && data && data.length > 0) {
                setReservations((prev) => [...prev, ...data.map(mapFromDb)]);
              }
            } else {
              const mapped = list.map((row) =>
                mapFromDb({ id: crypto.randomUUID(), ...row })
              );
              setReservations((prev) => [...prev, ...mapped]);
            }
            setShowWalkInModal(false);
          }}
        />
      )}

      {/* Mobile Bottom Navigation */}
      <nav
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        className="sm:hidden fixed bottom-0 inset-x-0 bg-[#1E2D24] text-white border-t border-[#C5A059]/50 z-40 grid grid-cols-2"
      >
        <button
          onClick={() => setActiveTab('guest')}
          className={`py-3 flex flex-col items-center justify-center gap-1 text-xs font-medium ${
            activeTab === 'guest' ? 'text-[#C5A059] font-bold' : 'text-[#D6D3C9]'
          }`}
        >
          <UtensilsCrossed className="w-5 h-5" />
          Tisch reservieren
        </button>
        <button
          onClick={() => setActiveTab('admin')}
          className={`py-3 flex flex-col items-center justify-center gap-1 text-xs font-medium ${
            activeTab === 'admin' ? 'text-[#C5A059] font-bold' : 'text-[#D6D3C9]'
          }`}
        >
          {isUnlocked ? <Unlock className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
          Restaurant-Übersicht
        </button>
      </nav>
    </div>
  );
}

function buildWalkInTableOptions(freeTables, guestCount) {
  const count = Math.max(1, Number(guestCount) || 1);
  if (!freeTables || freeTables.length === 0) return [];

  const options = [];

  // 1. Passende Einzeltische (kleinster passender Tisch zuerst)
  const singles = freeTables
    .filter((t) => t.seats >= count)
    .sort((a, b) => a.seats - b.seats || a.number - b.number);
  for (const t of singles) {
    options.push({
      key: `single-${t.number}`,
      tables: [t],
      label: `Tisch ${t.number} (${t.seats} Pers.)`,
    });
  }

  // 2. Kombi-Regel für 5-8 Personen: zwei freie 4er-Tische kombinieren
  if (count >= 5 && count <= 8) {
    const fourTops = freeTables
      .filter((t) => t.seats === 4)
      .sort((a, b) => a.number - b.number);
    for (let i = 0; i + 1 < fourTops.length; i += 2) {
      const a = fourTops[i];
      const b = fourTops[i + 1];
      options.push({
        key: `pair-${a.number}-${b.number}`,
        tables: [a, b],
        label: `Kombi: Tisch ${a.number} + Tisch ${b.number} (${a.seats + b.seats} Pl.)`,
      });
    }
  }

  // 3. Ab 9 Personen (z. B. 10 Personen): automatisch kleinste Kombination aus freien Tischen finden,
  // die zusammen genug Sitzplätze bietet (z. B. 6er + 4er = 10 Plätze oder 4er + 4er + 4er)
  if (count >= 9) {
    const sorted = [...freeTables].sort((a, b) => b.seats - a.seats || a.number - b.number);
    let bestCombo = null;

    const search = (idx, chosen, sumSeats) => {
      if (sumSeats >= count) {
        if (
          !bestCombo ||
          chosen.length < bestCombo.length ||
          (chosen.length === bestCombo.length &&
            sumSeats < bestCombo.reduce((s, x) => s + x.seats, 0))
        ) {
          bestCombo = [...chosen];
        }
        return;
      }
      if (idx >= sorted.length) return;
      if (bestCombo && chosen.length >= bestCombo.length) return;

      // Mit aktuellem Tisch versuchen
      chosen.push(sorted[idx]);
      search(idx + 1, chosen, sumSeats + sorted[idx].seats);
      chosen.pop();

      // Ohne aktuellem Tisch versuchen
      search(idx + 1, chosen, sumSeats);
    };

    search(0, [], 0);
    if (bestCombo && bestCombo.length > 0) {
      const ordered = [...bestCombo].sort((a, b) => a.number - b.number);
      const totalSeats = ordered.reduce((s, x) => s + x.seats, 0);
      options.push({
        key: `group-${ordered.map((x) => x.number).join('-')}`,
        tables: ordered,
        label: `Kombi (${ordered.length} Tische): ${ordered
          .map((x) => `Tisch ${x.number}`)
          .join(' + ')} (${totalSeats} Pl.)`,
      });
    }
  }

  // Falls kein passender Tisch oder keine Kombi für die Gästezahl gefunden wurde,
  // trotzdem freie Einzeltische zur manuellen Auswahl anbieten (nie belegte oder gesperrte!)
  if (options.length === 0) {
    for (const t of freeTables) {
      options.push({
        key: `fallback-${t.number}`,
        tables: [t],
        label: `Tisch ${t.number} (${t.seats} Pers.)`,
      });
    }
  }

  return options;
}

function WalkInModal({
  defaultDate,
  terraceOpen,
  blockedTables,
  reservations,
  onClose,
  onSave,
}) {
  const [date, setDate] = useState(defaultDate);
  const [time, setTime] = useState('18:30');
  const [guests, setGuests] = useState(2);
  const [area, setArea] = useState('Gastraum');
  const [selectedOptionKey, setSelectedOptionKey] = useState('');
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!terraceOpen && area === 'Terrasse') {
      setArea('Gastraum');
    }
  }, [terraceOpen, area]);

  // Nur wirklich freie Tische (nicht in diesem Bereich/Tag belegt und nicht gesperrt)
  const freeTables = useMemo(() => {
    const blockedSet = new Set(
      blockedTables.filter((b) => b.date === date).map((b) => b.tableNumber)
    );
    const activeForDate = reservations.filter(
      (r) =>
        r.date === date &&
        r.status !== 'cancelled' &&
        r.status !== 'completed' &&
        doTimesOverlap(r.time, time, date)
    );
    const occupiedNumbers = new Set(activeForDate.map((r) => r.tableNumber));

    return TABLES.filter((t) => {
      if (!terraceOpen && t.area === 'Terrasse') return false;
      if (t.area !== area) return false;
      if (blockedSet.has(t.number)) return false;
      if (occupiedNumbers.has(t.number)) return false;
      return true;
    }).sort((a, b) => a.number - b.number);
  }, [blockedTables, reservations, date, time, area, terraceOpen]);

  const tableOptions = useMemo(
    () => buildWalkInTableOptions(freeTables, guests),
    [freeTables, guests]
  );

  useEffect(() => {
    if (tableOptions.length === 0) {
      setSelectedOptionKey('');
    } else if (!tableOptions.some((opt) => opt.key === selectedOptionKey)) {
      setSelectedOptionKey(tableOptions[0].key);
    }
  }, [tableOptions, selectedOptionKey]);

  const activeOption = useMemo(
    () => tableOptions.find((opt) => opt.key === selectedOptionKey) || tableOptions[0] || null,
    [tableOptions, selectedOptionKey]
  );

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!guestName.trim() || !activeOption || activeOption.tables.length === 0) return;

    const bookingCode = generateBookingCode();
    const chosen = activeOption.tables;
    const isCombined = chosen.length > 1;
    const combinedLabel = chosen.map((t) => `Tisch ${t.number}`).join(' + ');
    const totalGuests = Math.max(1, Number(guests) || 1);

    const rowsToInsert = chosen.map((tbl, idx) => {
      const splitGuests = isCombined
        ? idx === 0
          ? Math.ceil(totalGuests / chosen.length)
          : Math.floor(totalGuests / chosen.length)
        : totalGuests;

      const combinedNote = isCombined
        ? `Kombi-Tisch (${combinedLabel} für ${totalGuests} Pers.)${
            notes.trim() ? ' · ' + notes.trim() : ''
          }`
        : notes.trim() || null;

      return {
        booking_code: bookingCode,
        reservation_date: date,
        reservation_time: time,
        guests: splitGuests,
        area,
        table_number: tbl.number,
        guest_name: guestName.trim(),
        guest_phone: guestPhone.trim() || 'Telefonisch / Vor Ort',
        guest_email: null,
        notes: combinedNote,
        status: 'confirmed',
      };
    });

    onSave(rowsToInsert);
  };

  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl border border-[#E2DFD7]">
        <div className="flex items-center justify-between">
          <h3 className="font-serif text-xl font-bold text-[#1E2D24]">
            Telefonische Reservierung / Walk-in
          </h3>
          <button onClick={onClose} className="text-[#646966] hover:text-black">
            <XCircle className="w-6 h-6" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-[#646966]">Datum</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E2DFD7] text-base"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-[#646966]">Uhrzeit</label>
              <input
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E2DFD7] text-base"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="text-xs font-semibold text-[#646966]">Personen</label>
              <input
                type="number"
                min={1}
                max={20}
                value={guests}
                onChange={(e) => setGuests(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E2DFD7] text-base"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-[#646966]">Bereich</label>
              <select
                value={area}
                onChange={(e) => setArea(e.target.value)}
                className="w-full px-2 py-2 rounded-xl border border-[#E2DFD7] text-base bg-white"
              >
                <option value="Gastraum">Gastraum</option>
                {terraceOpen && <option value="Terrasse">Terrasse</option>}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-[#646966]">Freier Tisch / Kombi</label>
              <select
                value={activeOption ? activeOption.key : ''}
                onChange={(e) => setSelectedOptionKey(e.target.value)}
                disabled={tableOptions.length === 0}
                className="w-full px-2 py-2 rounded-xl border border-[#E2DFD7] text-sm bg-white disabled:bg-stone-100"
              >
                {tableOptions.length === 0 ? (
                  <option value="">Kein Tisch frei</option>
                ) : (
                  tableOptions.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      {opt.label}
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

          {activeOption && activeOption.tables.length > 1 && (
            <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950">
              Automatische Tischkombination für {guests} Personen:{' '}
              <strong>{activeOption.tables.map((t) => `Tisch ${t.number}`).join(' + ')}</strong>
            </div>
          )}

          {tableOptions.length === 0 && (
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900">
              Für {date.split('-').reverse().join('.')} um {time} Uhr sind im Bereich {area} keine freien Tische mehr verfügbar.
            </div>
          )}

          <input
            type="text"
            required
            placeholder="Name des Gastes *"
            value={guestName}
            onChange={(e) => setGuestName(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2DFD7] text-base"
          />
          <input
            type="tel"
            placeholder="Telefonnummer"
            value={guestPhone}
            onChange={(e) => setGuestPhone(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2DFD7] text-base"
          />
          <input
            type="text"
            placeholder="Notiz (optional)"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2DFD7] text-base"
          />

          <button
            type="submit"
            disabled={!activeOption || activeOption.tables.length === 0}
            className="w-full py-3 rounded-xl bg-[#1E2D24] text-white font-semibold hover:bg-[#293D31] disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Eintragen
          </button>
        </form>
      </div>
    </div>
  );
}


function ReservationOverviewExportModal({ selectedDate, reservations, onClose }) {
  const [scope, setScope] = useState('day'); // 'day' | 'all' | 'upcoming'
  const [targetDate, setTargetDate] = useState(selectedDate);
  const [includeCancelled, setIncludeCancelled] = useState(false);

  const todayIso = useMemo(() => formatDateISO(new Date()), []);

  const statusLabels = {
    pending: 'Offen (Pending)',
    confirmed: 'Bestätigt',
    seated: 'Eingetroffen',
    completed: 'Abgeschlossen',
    cancelled: 'Storniert',
  };

  const filteredReservations = useMemo(() => {
    return reservations
      .filter((r) => {
        if (!includeCancelled && r.status === 'cancelled') return false;
        if (scope === 'day') return r.date === targetDate;
        if (scope === 'upcoming') return r.date >= todayIso;
        return true;
      })
      .sort(
        (a, b) =>
          a.date.localeCompare(b.date) ||
          timeToMinutes(a.time) - timeToMinutes(b.time) ||
          a.tableNumber - b.tableNumber
      );
  }, [reservations, scope, targetDate, includeCancelled, todayIso]);

  const groupedByDate = useMemo(() => {
    const map = new Map();
    for (const r of filteredReservations) {
      if (!map.has(r.date)) {
        map.set(r.date, []);
      }
      map.get(r.date).push(r);
    }
    return Array.from(map.entries()).map(([date, items]) => {
      const activeItems = items.filter((i) => i.status !== 'cancelled');
      return {
        date,
        items,
        activeCount: activeItems.length,
        activeGuests: activeItems.reduce((sum, i) => sum + Number(i.guests || 0), 0),
      };
    });
  }, [filteredReservations]);

  const totals = useMemo(() => {
    const active = filteredReservations.filter((r) => r.status !== 'cancelled');
    return {
      totalBookings: active.length,
      totalGuests: active.reduce((sum, r) => sum + Number(r.guests || 0), 0),
      daysCount: groupedByDate.length,
    };
  }, [filteredReservations, groupedByDate]);

  const scopeTitle = useMemo(() => {
    if (scope === 'day') {
      return `Tagesübersicht für den ${formatDateGerman(targetDate)}`;
    }
    if (scope === 'upcoming') {
      return `Zusammenfassung aller kommenden Tage (ab ${formatDateGerman(todayIso)})`;
    }
    return 'Gesamtzusammenfassung aller Tage';
  }, [scope, targetDate, todayIso]);

  const handleDownloadCsv = () => {
    const headers = [
      'Datum',
      'Uhrzeit',
      'Tisch',
      'Bereich',
      'Gast',
      'Personen',
      'Telefon',
      'E-Mail',
      'Code',
      'Status',
      'Notiz',
    ];
    const rows = filteredReservations.map((r) => [
      formatDateGerman(r.date),
      r.time,
      `Tisch ${r.tableNumber}`,
      r.area,
      r.guestName,
      r.guests,
      r.guestPhone,
      r.guestEmail || '',
      r.bookingCode,
      statusLabels[r.status] || r.status,
      r.notes || '',
    ]);

    const summaryFooter = [
      [],
      ['Zusammenfassung', scopeTitle],
      ['Tage', totals.daysCount],
      ['Aktive Reservierungen', totals.totalBookings],
      ['Gäste gesamt', totals.totalGuests],
    ];

    const csvContent =
      '\uFEFF' +
      [headers, ...rows, ...summaryFooter]
        .map((row) => row.map(escapeCsvCell).join(';'))
        .join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const fileSlug =
      scope === 'day'
        ? `tag-${targetDate}`
        : scope === 'upcoming'
        ? `kommende-tage-ab-${todayIso}`
        : 'alle-tage';
    link.href = url;
    link.setAttribute('download', `schloss-ardeck-reservierungen-${fileSlug}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handlePrintPdf = () => {
    const printWin = window.open('', '_blank', 'width=1024,height=768');
    if (!printWin) return;

    const escapeHtml = (str) =>
      String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    const sectionsHtml =
      groupedByDate.length === 0
        ? '<p style="padding:20px;color:#666;">Keine Reservierungen für die gewählte Auswahl vorhanden.</p>'
        : groupedByDate
            .map(
              (group) => `
              <div class="day-block">
                <div class="day-header">
                  <span><strong>${escapeHtml(formatDateGerman(group.date))}</strong></span>
                  <span>${group.activeCount} ${
                group.activeCount === 1 ? 'Reservierung' : 'Reservierungen'
              } · <strong>${group.activeGuests} Gäste</strong></span>
                </div>
                <table>
                  <thead>
                    <tr>
                      <th style="width:28px;">✓</th>
                      <th style="width:65px;">Uhrzeit</th>
                      <th style="width:115px;">Tisch</th>
                      <th>Gast</th>
                      <th style="width:55px;">Pers.</th>
                      <th style="width:130px;">Telefon</th>
                      <th style="width:105px;">Status</th>
                      <th>Notiz</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${group.items
                      .map(
                        (r) => `
                      <tr class="${r.status === 'cancelled' ? 'cancelled' : ''}">
                        <td style="text-align:center;">☐</td>
                        <td><strong>${escapeHtml(r.time)}</strong></td>
                        <td>Tisch ${escapeHtml(r.tableNumber)} (${escapeHtml(r.area)})</td>
                        <td><strong>${escapeHtml(r.guestName)}</strong> <span class="code">${escapeHtml(
                          r.bookingCode
                        )}</span></td>
                        <td><strong>${escapeHtml(r.guests)}</strong></td>
                        <td>${escapeHtml(r.guestPhone)}</td>
                        <td>${escapeHtml(statusLabels[r.status] || r.status)}</td>
                        <td>${escapeHtml(r.notes || '–')}</td>
                      </tr>`
                      )
                      .join('')}
                  </tbody>
                </table>
              </div>`
            )
            .join('');

    printWin.document.write(`<!doctype html>
<html lang="de">
<head>
  <meta charset="utf-8" />
  <title>Restaurant Schloss Ardeck – ${escapeHtml(scopeTitle)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #1C1E1D; margin: 24px; font-size: 12px; }
    .top { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #1E2D24; padding-bottom: 10px; margin-bottom: 16px; }
    .brand { font-family: Georgia, serif; font-size: 20px; font-weight: bold; color: #1E2D24; }
    .subtitle { font-size: 13px; color: #555; margin-top: 2px; }
    .summary { background: #F7F6F2; border: 1px solid #D8D4C8; border-radius: 8px; padding: 10px 14px; margin-bottom: 18px; display: flex; gap: 24px; font-size: 13px; }
    .day-block { margin-bottom: 20px; break-inside: avoid; }
    .day-header { background: #1E2D24; color: #fff; padding: 7px 12px; border-radius: 6px 6px 0 0; display: flex; justify-content: space-between; font-size: 13px; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #DCD8CE; padding: 6px 8px; text-align: left; vertical-align: top; }
    th { background: #EFECE4; font-size: 11px; text-transform: uppercase; letter-spacing: 0.03em; }
    tr.cancelled td { text-decoration: line-through; color: #888; background: #FFF5F5; }
    .code { font-family: monospace; font-size: 10px; color: #666; }
    @media print { body { margin: 12mm; } }
  </style>
</head>
<body>
  <div class="top">
    <div>
      <div class="brand">Restaurant Schloss Ardeck</div>
      <div class="subtitle">${escapeHtml(scopeTitle)}</div>
    </div>
    <div style="text-align:right;font-size:11px;color:#666;">
      Erstellt am ${escapeHtml(formatDateGerman(todayIso))}
    </div>
  </div>
  <div class="summary">
    <div><strong>Tage:</strong> ${totals.daysCount}</div>
    <div><strong>Aktive Reservierungen:</strong> ${totals.totalBookings}</div>
    <div><strong>Gäste gesamt:</strong> ${totals.totalGuests}</div>
  </div>
  ${sectionsHtml}
  <script>window.onload = function() { window.print(); };</script>
</body>
</html>`);
    printWin.document.close();
  };

  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-2xl w-full p-6 space-y-5 shadow-xl border border-[#E2DFD7] max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between shrink-0">
          <div>
            <h3 className="font-serif text-xl font-bold text-[#1E2D24]">
              Reservierungsübersicht ziehen
            </h3>
            <p className="text-xs text-[#646966] mt-0.5">
              Wählen Sie einen einzelnen Tag oder eine Zusammenfassung über mehrere / alle Tage.
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-[#646966] hover:text-black">
            <XCircle className="w-6 h-6" />
          </button>
        </div>

        {/* Auswahl Zeitraum */}
        <div className="space-y-3 shrink-0">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => setScope('day')}
              className={`p-3 rounded-xl border text-left transition ${
                scope === 'day'
                  ? 'bg-[#1E2D24] text-white border-[#1E2D24]'
                  : 'bg-[#FAF9F6] text-[#1C1E1D] border-[#E2DFD7] hover:border-[#C5A059]'
              }`}
            >
              <span className="text-sm font-bold block">Bestimmter Tag</span>
              <span className={`text-[11px] ${scope === 'day' ? 'text-[#D6D3C9]' : 'text-[#646966]'}`}>
                Service-Liste für 1 Datum
              </span>
            </button>

            <button
              type="button"
              onClick={() => setScope('upcoming')}
              className={`p-3 rounded-xl border text-left transition ${
                scope === 'upcoming'
                  ? 'bg-[#1E2D24] text-white border-[#1E2D24]'
                  : 'bg-[#FAF9F6] text-[#1C1E1D] border-[#E2DFD7] hover:border-[#C5A059]'
              }`}
            >
              <span className="text-sm font-bold block">Ab heute (Kommende)</span>
              <span className={`text-[11px] ${scope === 'upcoming' ? 'text-[#D6D3C9]' : 'text-[#646966]'}`}>
                Alle anstehenden Tage
              </span>
            </button>

            <button
              type="button"
              onClick={() => setScope('all')}
              className={`p-3 rounded-xl border text-left transition ${
                scope === 'all'
                  ? 'bg-[#1E2D24] text-white border-[#1E2D24]'
                  : 'bg-[#FAF9F6] text-[#1C1E1D] border-[#E2DFD7] hover:border-[#C5A059]'
              }`}
            >
              <span className="text-sm font-bold block">Alle Tage gesamt</span>
              <span className={`text-[11px] ${scope === 'all' ? 'text-[#D6D3C9]' : 'text-[#646966]'}`}>
                Komplette Zusammenfassung
              </span>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 bg-[#FAF9F6] p-3 rounded-xl border border-[#E2DFD7]">
            {scope === 'day' ? (
              <div className="flex items-center gap-2">
                <label className="text-xs font-semibold text-[#646966]">Datum:</label>
                <input
                  type="date"
                  value={targetDate}
                  onChange={(e) => setTargetDate(e.target.value)}
                  className="px-3 py-1.5 rounded-lg border border-[#E2DFD7] bg-white text-sm font-semibold text-[#1E2D24]"
                />
              </div>
            ) : (
              <span className="text-xs font-semibold text-[#1E2D24]">{scopeTitle}</span>
            )}

            <label className="flex items-center gap-2 text-xs text-[#646966] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeCancelled}
                onChange={(e) => setIncludeCancelled(e.target.checked)}
                className="accent-[#1E2D24] rounded"
              />
              Stornierte mit anzeigen
            </label>
          </div>
        </div>

        {/* Kompakte Live-Vorschau */}
        <div className="bg-[#F7F6F2] rounded-xl border border-[#E2DFD7] p-4 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div>
            <p className="text-xs uppercase tracking-wider text-[#646966] font-semibold">
              Vorschau-Ergebnis
            </p>
            <p className="text-sm font-bold text-[#1E2D24] mt-0.5">
              {totals.totalBookings} {totals.totalBookings === 1 ? 'Reservierung' : 'Reservierungen'} ·{' '}
              {totals.totalGuests} {totals.totalGuests === 1 ? 'Gast' : 'Gäste'} ({totals.daysCount}{' '}
              {totals.daysCount === 1 ? 'Tag' : 'Tage'})
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePrintPdf}
              disabled={filteredReservations.length === 0}
              className="px-4 py-2.5 rounded-xl bg-[#1E2D24] text-white text-xs sm:text-sm font-semibold hover:bg-[#293D31] disabled:opacity-50 flex items-center gap-1.5 transition"
            >
              <Printer className="w-4 h-4 text-[#C5A059]" />
              Drucken / PDF
            </button>
            <button
              type="button"
              onClick={handleDownloadCsv}
              disabled={filteredReservations.length === 0}
              className="px-4 py-2.5 rounded-xl bg-[#C5A059] text-[#1E2D24] text-xs sm:text-sm font-bold hover:bg-[#b58f48] disabled:opacity-50 flex items-center gap-1.5 transition"
            >
              <Download className="w-4 h-4" />
              CSV / Excel
            </button>
          </div>
        </div>

        {/* Tagesweise Zusammenfassung in der Vorschau */}
        <div className="overflow-y-auto flex-1 space-y-3 pr-1">
          {groupedByDate.length === 0 ? (
            <div className="text-center py-8 text-sm text-[#646966]">
              Für diese Auswahl sind keine Reservierungen vorhanden.
            </div>
          ) : (
            groupedByDate.map((group) => (
              <div
                key={group.date}
                className="rounded-xl border border-[#E2DFD7] overflow-hidden bg-white"
              >
                <div className="bg-[#1E2D24] text-white px-3.5 py-2 text-xs flex items-center justify-between">
                  <span className="font-bold">{formatDateGerman(group.date)}</span>
                  <span className="text-[#C5A059] font-semibold">
                    {group.activeCount} {group.activeCount === 1 ? 'Buchung' : 'Buchungen'} ·{' '}
                    {group.activeGuests} Gäste
                  </span>
                </div>
                <div className="divide-y divide-[#EAE7DF]">
                  {group.items.map((r) => (
                    <div
                      key={r.id}
                      className={`px-3.5 py-2 text-xs flex flex-wrap items-center justify-between gap-2 ${
                        r.status === 'cancelled' ? 'line-through text-stone-400 bg-rose-50/40' : ''
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-bold text-[#1E2D24]">{r.time}</span>
                        <span className="px-1.5 py-0.5 rounded bg-[#EFECE4] text-[#1E2D24] font-semibold">
                          Tisch {r.tableNumber}
                        </span>
                        <span className="font-medium truncate">{r.guestName}</span>
                      </div>
                      <div className="flex items-center gap-2 text-[#646966]">
                        <span className="font-semibold text-[#1C1E1D]">{r.guests} Pers.</span>
                        <span>· {statusLabels[r.status] || r.status}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
