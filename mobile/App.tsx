import AsyncStorage from '@react-native-async-storage/async-storage';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImagePicker from 'expo-image-picker';
import { printToFileAsync } from 'expo-print';
import * as Sharing from 'expo-sharing';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';

type EntryType = 'income' | 'expense';
type Tab = 'home' | 'entries' | 'reports' | 'settings';
type EntryFilter = 'today' | 'week' | 'month' | 'date' | 'all';

type Entry = {
  id: string;
  type: EntryType;
  amount: number;
  source: string;
  note: string;
  createdAt: string;
};

type WorkLog = {
  id: string;
  date: string;
  hours: number;
  kilometers: number;
};

type ChartPoint = {
  key: string;
  label: string;
  detailLabel: string;
  income: number;
  expenses: number;
  hours: number;
  kilometers: number;
};

const ENTRIES_KEY = '@rendix/entries';
const GOAL_KEY = '@rendix/daily-goal';
const WORK_LOGS_KEY = '@rendix/work-logs';
const PROFILE_KEY = '@rendix/driver-profile';
const INCOME_SOURCES_KEY = '@rendix/income-sources';
const EXPENSE_SOURCES_KEY = '@rendix/expense-sources';
const YELLOW = '#D7F06A';
const INCOME_SOURCES = ['Uber', '99', 'inDrive', 'Particular', 'Vai de Boa', 'Gorjetas'];
const EXPENSE_SOURCES = ['Combustível', 'Alimentação', 'Pedágio', 'Estacionamento', 'Manutenção', 'Outros'];
const FUEL_TYPES = ['Flex', 'Gasolina', 'Etanol', 'Diesel', 'GNV', 'Elétrico'];
const VEHICLE_TYPES = ['Carro', 'Moto', 'Van', 'Outro'];

const showAlert = (title: string, message: string) => {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined') window.alert(`${title}\n\n${message}`);
    return;
  }
  Alert.alert(title, message);
};

const confirmAction = (title: string, message: string, actionLabel: string, onConfirm: () => void) => {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.confirm(`${title}\n\n${message}`)) onConfirm();
    return;
  }
  Alert.alert(title, message, [
    { text: 'Cancelar', style: 'cancel' },
    { text: actionLabel, style: 'destructive', onPress: onConfirm },
  ]);
};

const currency = (amount: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(amount);

const parseLocalizedNumber = (input: string) => {
  const value = input.trim().replace(/\s/g, '');
  const normalized = value.includes(',')
    ? value.replace(/\./g, '').replace(',', '.')
    : /^\d{1,3}(\.\d{3})+$/.test(value)
      ? value.replace(/\./g, '')
      : value;
  return Number(normalized);
};

const formatDateInput = (date: Date) =>
  `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}/${date.getFullYear()}`;

const parseDateInput = (input: string, time = new Date()): Date | null => {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(input.trim());
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  const date = new Date(year, month - 1, day, time.getHours(), time.getMinutes(), time.getSeconds(), time.getMilliseconds());
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
    ? date
    : null;
};

const isSameLocalDay = (first: Date, second: Date) =>
  first.getFullYear() === second.getFullYear()
  && first.getMonth() === second.getMonth()
  && first.getDate() === second.getDate();

const createRecordId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const getWeekStart = (date: Date) => {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return start;
};

function Icon({
  name,
  size = 20,
  color = '#173B30',
}: {
  name: React.ComponentProps<typeof MaterialCommunityIcons>['name'];
  size?: number;
  color?: string;
}) {
  return <MaterialCommunityIcons name={name} size={size} color={color} />;
}

function CalendarPicker({
  visible,
  initialDate,
  onClose,
  onSelect,
}: {
  visible: boolean;
  initialDate: Date;
  onClose: () => void;
  onSelect: (date: Date) => void;
}) {
  const [visibleMonth, setVisibleMonth] = useState(
    () => new Date(initialDate.getFullYear(), initialDate.getMonth(), 1),
  );
  const year = visibleMonth.getFullYear();
  const month = visibleMonth.getMonth();
  const firstWeekday = (new Date(year, month, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cellCount = Math.ceil((firstWeekday + daysInMonth) / 7) * 7;
  const today = new Date();
  const calendarDays = Array.from({ length: cellCount }, (_, index) => {
    const day = index - firstWeekday + 1;
    return day > 0 && day <= daysInMonth ? day : null;
  });

  const changeMonth = (offset: number) => {
    setVisibleMonth((current) => new Date(current.getFullYear(), current.getMonth() + offset, 1));
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.calendarBackdrop}>
        <Pressable style={styles.calendarDismissArea} onPress={onClose} accessibilityLabel="Fechar calendário" />
        <View style={styles.calendarSheet}>
          <View style={styles.calendarHeader}>
            <Text style={styles.calendarTitle}>Escolher data</Text>
            <Pressable style={styles.closeButton} onPress={onClose} accessibilityRole="button" accessibilityLabel="Fechar calendário">
              <Icon name="close" size={20} color="#65786F" />
            </Pressable>
          </View>
          <View style={styles.calendarMonthRow}>
            <Pressable
              style={styles.calendarMonthButton}
              onPress={() => changeMonth(-1)}
              accessibilityRole="button"
              accessibilityLabel="Mês anterior"
            >
              <Icon name="chevron-left" size={22} color="#315B41" />
            </Pressable>
            <Text style={styles.calendarMonthTitle}>
              {visibleMonth.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}
            </Text>
            <Pressable
              style={styles.calendarMonthButton}
              onPress={() => changeMonth(1)}
              accessibilityRole="button"
              accessibilityLabel="Próximo mês"
            >
              <Icon name="chevron-right" size={22} color="#315B41" />
            </Pressable>
          </View>
          <View style={styles.calendarWeekRow}>
            {['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].map((day) => (
              <View key={day} style={styles.calendarDayCell}>
                <Text style={styles.calendarWeekdayText}>{day}</Text>
              </View>
            ))}
          </View>
          <View style={styles.calendarDayGrid}>
            {calendarDays.map((day, index) => {
              if (!day) return <View key={`empty-${index}`} style={styles.calendarDayCell} />;
              const date = new Date(year, month, day);
              const selected = isSameLocalDay(date, initialDate);
              const isToday = isSameLocalDay(date, today);
              return (
                <View key={day} style={styles.calendarDayCell}>
                  <Pressable
                    style={[
                      styles.calendarDayButton,
                      isToday && styles.calendarTodayButton,
                      selected && styles.calendarSelectedButton,
                    ]}
                    onPress={() => onSelect(date)}
                    accessibilityRole="button"
                    accessibilityLabel={date.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' })}
                    accessibilityState={{ selected }}
                  >
                    <Text style={[styles.calendarDayText, selected && styles.calendarSelectedText]}>{day}</Text>
                  </Pressable>
                </View>
              );
            })}
          </View>
          <Pressable style={styles.calendarTodayAction} onPress={() => onSelect(new Date())}>
            <Text style={styles.calendarTodayActionText}>Selecionar hoje</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function StatCard({
  label,
  value,
  icon,
  accent = false,
}: {
  label: string;
  value: string;
  icon: React.ComponentProps<typeof MaterialCommunityIcons>['name'];
  accent?: boolean;
}) {
  return (
    <View style={styles.statCard}>
      <View style={styles.statTop}>
        <Text style={styles.statLabel}>{label}</Text>
        <View style={[styles.statIcon, accent && styles.statIconAccent]}>
          <Icon name={icon} size={17} color={accent ? '#173B30' : '#71837A'} />
        </View>
      </View>
      <Text style={[styles.statValue, accent && styles.statValueAccent]}>{value}</Text>
    </View>
  );
}

function SectionTitle({ title, action }: { title: string; action?: () => void }) {
  return (
    <View style={styles.sectionTitleRow}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {action ? (
        <Pressable onPress={action} hitSlop={8}>
          <Text style={styles.textAction}>Ver todos</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function ActivityChart({ data, hint }: { data: ChartPoint[]; hint: string }) {
  const [selectedPointKey, setSelectedPointKey] = useState<string | null>(null);
  const selectedPoint = data.find((point) => point.key === selectedPointKey) ?? null;
  const maxValue = Math.max(1, ...data.flatMap((point) => [point.income, point.expenses]));

  return (
    <View style={styles.chartCard}>
      <View style={styles.chartLegend}>
        <View style={styles.chartLegendItem}>
          <View style={[styles.chartLegendDot, styles.incomeChartDot]} />
          <Text style={styles.chartLegendText}>Ganhos</Text>
        </View>
        <View style={styles.chartLegendItem}>
          <View style={[styles.chartLegendDot, styles.expenseChartDot]} />
          <Text style={styles.chartLegendText}>Despesas</Text>
        </View>
      </View>
      {selectedPoint ? (
        <View style={styles.chartDetails}>
          <View style={styles.chartDetailsHeading}>
            <Text style={styles.chartDetailsTitle}>{selectedPoint.detailLabel}</Text>
            <Text style={styles.chartDetailsProfit}>
              Lucro {currency(selectedPoint.income - selectedPoint.expenses)}
            </Text>
          </View>
          <View style={styles.chartDetailsValues}>
            <Text style={[styles.chartDetailValue, styles.incomeText]}>Ganhos {currency(selectedPoint.income)}</Text>
            <Text style={[styles.chartDetailValue, styles.expenseText]}>Despesas {currency(selectedPoint.expenses)}</Text>
            <Text style={styles.chartDetailValue}>Horas {selectedPoint.hours.toLocaleString('pt-BR')} h</Text>
            <Text style={styles.chartDetailValue}>Quilômetros {selectedPoint.kilometers.toLocaleString('pt-BR')} km</Text>
          </View>
        </View>
      ) : (
        <Text style={styles.chartTapHint}>{hint}</Text>
      )}
      <View style={styles.chartPlot}>
        {data.map((point) => (
          <Pressable
            key={point.key}
            style={[styles.chartColumn, selectedPoint?.key === point.key && styles.chartColumnSelected]}
            onPress={() => setSelectedPointKey(point.key)}
            accessibilityRole="button"
            accessibilityLabel={`Ver valores de ${point.detailLabel}`}
            accessibilityState={{ selected: selectedPoint?.key === point.key }}
          >
            <View style={styles.chartBars}>
              <View
                style={[
                  styles.chartBar,
                  styles.incomeChartBar,
                  selectedPoint && selectedPoint.key !== point.key && styles.chartBarUnselected,
                  { height: `${Math.max((point.income / maxValue) * 100, point.income > 0 ? 6 : 2)}%` },
                ]}
              />
              <View
                style={[
                  styles.chartBar,
                  styles.expenseChartBar,
                  selectedPoint && selectedPoint.key !== point.key && styles.chartBarUnselected,
                  { height: `${Math.max((point.expenses / maxValue) * 100, point.expenses > 0 ? 6 : 2)}%` },
                ]}
              />
            </View>
            <Text style={[styles.chartLabel, selectedPoint?.key === point.key && styles.chartLabelSelected]}>{point.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export default function App() {
  const { width } = useWindowDimensions();
  const isTablet = width >= 768;
  const [entries, setEntries] = useState<Entry[]>([]);
  const [workLogs, setWorkLogs] = useState<WorkLog[]>([]);
  const [dayMarker, setDayMarker] = useState(() => new Date());
  const [profileName, setProfileName] = useState('');
  const [vehicle, setVehicle] = useState('');
  const [vehicleYear, setVehicleYear] = useState('');
  const [vehicleType, setVehicleType] = useState('');
  const [fuelType, setFuelType] = useState('');
  const [profilePhoto, setProfilePhoto] = useState('');
  const [incomeSources, setIncomeSources] = useState(INCOME_SOURCES);
  const [expenseSources, setExpenseSources] = useState(EXPENSE_SOURCES);
  const [goal, setGoal] = useState(300);
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState<Tab>('home');
  const [entryFilter, setEntryFilter] = useState<EntryFilter>('today');
  const [selectedEntryDate, setSelectedEntryDate] = useState(formatDateInput(new Date()));
  const [calendarTarget, setCalendarTarget] = useState<'filter' | 'entry' | 'worklog' | null>(null);
  const [modalVisible, setModalVisible] = useState(false);
  const [entryType, setEntryType] = useState<EntryType>('income');
  const [amount, setAmount] = useState('');
  const [entryDate, setEntryDate] = useState(formatDateInput(new Date()));
  const [source, setSource] = useState(INCOME_SOURCES[0]);
  const [note, setNote] = useState('');
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [goalInput, setGoalInput] = useState('300');
  const [workHoursInput, setWorkHoursInput] = useState('');
  const [kilometersInput, setKilometersInput] = useState('');
  const [workLogDate, setWorkLogDate] = useState(formatDateInput(new Date()));
  const [editingWorkLogId, setEditingWorkLogId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [screenTransition] = useState(() => new Animated.Value(0));

  useEffect(() => {
    screenTransition.setValue(0);
    Animated.timing(screenTransition, {
      toValue: 1,
      duration: 260,
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  }, [screenTransition, tab]);

  useEffect(() => {
    const current = new Date();
    const nextMidnight = new Date(current.getFullYear(), current.getMonth(), current.getDate() + 1);
    const timer = setTimeout(
      () => setDayMarker(new Date()),
      nextMidnight.getTime() - current.getTime() + 100,
    );
    return () => clearTimeout(timer);
  }, [dayMarker]);

  useEffect(() => {
    const loadData = async () => {
      try {
        const [storedEntries, storedGoal, storedWorkLogs, storedProfile, storedIncomeSources, storedExpenseSources] = await Promise.all([
          AsyncStorage.getItem(ENTRIES_KEY),
          AsyncStorage.getItem(GOAL_KEY),
          AsyncStorage.getItem(WORK_LOGS_KEY),
          AsyncStorage.getItem(PROFILE_KEY),
          AsyncStorage.getItem(INCOME_SOURCES_KEY),
          AsyncStorage.getItem(EXPENSE_SOURCES_KEY),
        ]);
        if (storedEntries) {
          const parsed: unknown = JSON.parse(storedEntries);
          if (Array.isArray(parsed)) {
            const validEntries = parsed.filter((item): item is Entry => {
              if (!item || typeof item !== 'object') return false;
              const value = item as Record<string, unknown>;
              return typeof value.id === 'string'
                && (value.type === 'income' || value.type === 'expense')
                && typeof value.amount === 'number'
                && Number.isFinite(value.amount)
                && value.amount > 0
                && typeof value.source === 'string'
                && typeof value.note === 'string'
                && typeof value.createdAt === 'string'
                && Number.isFinite(Date.parse(value.createdAt));
            });
            setEntries(validEntries);
          }
        }
        if (storedGoal) {
          const parsedGoal = Number(storedGoal);
          if (Number.isFinite(parsedGoal) && parsedGoal > 0) {
            setGoal(parsedGoal);
            setGoalInput(String(parsedGoal));
          }
        }
        if (storedWorkLogs) {
          const parsed: unknown = JSON.parse(storedWorkLogs);
          if (Array.isArray(parsed)) {
            const validLogs = parsed.filter((item): item is WorkLog => {
              if (!item || typeof item !== 'object') return false;
              const value = item as Record<string, unknown>;
              return typeof value.id === 'string'
                && typeof value.date === 'string'
                && Number.isFinite(Date.parse(value.date))
                && typeof value.hours === 'number'
                && Number.isFinite(value.hours)
                && value.hours >= 0
                && typeof value.kilometers === 'number'
                && Number.isFinite(value.kilometers)
                && value.kilometers >= 0;
            });
            setWorkLogs(validLogs);
          }
        }
        if (storedProfile) {
          const parsed: unknown = JSON.parse(storedProfile);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            const profile = parsed as Record<string, unknown>;
            if (typeof profile.name === 'string') setProfileName(profile.name);
            if (typeof profile.vehicle === 'string') setVehicle(profile.vehicle);
            if (typeof profile.vehicleYear === 'string') setVehicleYear(profile.vehicleYear);
            if (typeof profile.vehicleType === 'string') setVehicleType(profile.vehicleType);
            if (typeof profile.fuelType === 'string') setFuelType(profile.fuelType);
            if (typeof profile.photo === 'string') setProfilePhoto(profile.photo);
          }
        }
        if (storedIncomeSources) {
          const parsed: unknown = JSON.parse(storedIncomeSources);
          if (Array.isArray(parsed) && parsed.length > 0 && parsed.every((item) => typeof item === 'string')) setIncomeSources(parsed);
        }
        if (storedExpenseSources) {
          const parsed: unknown = JSON.parse(storedExpenseSources);
          if (Array.isArray(parsed) && parsed.length > 0 && parsed.every((item) => typeof item === 'string')) setExpenseSources(parsed);
        }
      } catch {
        showAlert('Não foi possível carregar os dados', 'Tente fechar e abrir o aplicativo novamente.');
      } finally {
        setReady(true);
      }
    };
    void loadData();
  }, []);

  const now = new Date();
  const weekStart = getWeekStart(now);
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const todayEntries = entries.filter((entry) => isSameLocalDay(new Date(entry.createdAt), now));
  const entryFilterLabels: Record<EntryFilter, string> = {
    today: 'Hoje',
    week: 'Esta semana',
    month: 'Este mês',
    date: 'Escolher dia',
    all: 'Todos',
  };
  const selectedDate = parseDateInput(selectedEntryDate);
  const todayWorkLogs = workLogs.filter((log) => isSameLocalDay(new Date(log.date), now));
  const filteredWorkLogs = (entryFilter === 'today'
    ? todayWorkLogs
    : workLogs
    .filter((log) => {
      const date = new Date(log.date);
      if (entryFilter === 'week') return date >= weekStart && date < endOfToday;
      if (entryFilter === 'month') return date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear();
      if (entryFilter === 'date') return selectedDate !== null && isSameLocalDay(date, selectedDate);
      return true;
    }))
    .sort((first, second) => new Date(second.date).getTime() - new Date(first.date).getTime());
  const filteredWorkHours = filteredWorkLogs.reduce((sum, log) => sum + log.hours, 0);
  const filteredWorkKilometers = filteredWorkLogs.reduce((sum, log) => sum + log.kilometers, 0);
  const journeyTitle = entryFilter === 'today'
    ? 'Jornada de hoje'
    : entryFilter === 'date'
      ? `Jornada · ${selectedEntryDate}`
      : entryFilter === 'all'
        ? 'Jornadas · todos os dias'
        : `Jornada · ${entryFilterLabels[entryFilter].toLowerCase()}`;
  const openCalendar = (target: 'filter' | 'entry' | 'worklog') => {
    Keyboard.dismiss();
    setCalendarTarget(target);
  };
  const changeEntryFilter = (filter: EntryFilter) => {
    setEntryFilter(filter);
    if (!editingWorkLogId) {
      setWorkLogDate(filter === 'date' && selectedDate
        ? formatDateInput(selectedDate)
        : formatDateInput(new Date()));
    }
  };
  const filteredEntries = entries
    .filter((entry) => {
      const date = new Date(entry.createdAt);
      if (entryFilter === 'today') return isSameLocalDay(date, now);
      if (entryFilter === 'week') return date >= weekStart && date < endOfToday;
      if (entryFilter === 'month') return date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear();
      if (entryFilter === 'date') return selectedDate !== null && isSameLocalDay(date, selectedDate);
      return true;
    })
    .sort((first, second) => new Date(second.createdAt).getTime() - new Date(first.createdAt).getTime());
  const filteredIncome = filteredEntries
    .filter((entry) => entry.type === 'income')
    .reduce((sum, entry) => sum + entry.amount, 0);
  const filteredExpenses = filteredEntries
    .filter((entry) => entry.type === 'expense')
    .reduce((sum, entry) => sum + entry.amount, 0);
  const incomeToday = todayEntries.filter((entry) => entry.type === 'income').reduce((sum, entry) => sum + entry.amount, 0);
  const expensesToday = todayEntries.filter((entry) => entry.type === 'expense').reduce((sum, entry) => sum + entry.amount, 0);
  const totals = { income: incomeToday, expenses: expensesToday, profit: incomeToday - expensesToday };
  const hoursToday = todayWorkLogs.reduce((sum, log) => sum + log.hours, 0);
  const kilometersToday = todayWorkLogs.reduce((sum, log) => sum + log.kilometers, 0);
  const goalProgress = goal > 0 ? Math.min(totals.profit / goal, 1) : 0;
  const remaining = Math.max(goal - totals.profit, 0);

  const openEntryModal = (type: EntryType) => {
    setEntryType(type);
    setEditingEntryId(null);
    setEntryDate(tab === 'entries' && entryFilter === 'date' && selectedDate
      ? formatDateInput(selectedDate)
      : formatDateInput(new Date()));
    const sources = type === 'income' ? incomeSources : expenseSources;
    setSource(sources[0] ?? '');
    setAmount('');
    setNote('');
    setModalVisible(true);
  };

  const openEntryEditor = (entry: Entry) => {
    setEditingEntryId(entry.id);
    setEntryType(entry.type);
    setEntryDate(formatDateInput(new Date(entry.createdAt)));
    setSource(entry.source);
    setAmount(String(entry.amount).replace('.', ','));
    setNote(entry.note);
    setModalVisible(true);
  };

  const saveEntry = async () => {
    const normalizedAmount = parseLocalizedNumber(amount);
    if (!Number.isFinite(normalizedAmount) || normalizedAmount <= 0) {
      showAlert('Valor inválido', 'Informe um valor maior que zero.');
      return;
    }
    const existingEntry = editingEntryId ? entries.find((entry) => entry.id === editingEntryId) : undefined;
    const parsedDate = parseDateInput(entryDate, existingEntry ? new Date(existingEntry.createdAt) : new Date());
    if (!parsedDate) {
      showAlert('Data inválida', 'Informe uma data válida no formato DD/MM/AAAA.');
      return;
    }
    let updated: Entry[];
    if (editingEntryId) {
      updated = entries.map((entry) => entry.id === editingEntryId
        ? { ...entry, type: entryType, amount: normalizedAmount, source, note: note.trim(), createdAt: parsedDate.toISOString() }
        : entry);
    } else {
      const newEntry: Entry = {
        id: createRecordId(),
        type: entryType,
        amount: normalizedAmount,
        source,
        note: note.trim(),
        createdAt: parsedDate.toISOString(),
      };
      updated = [newEntry, ...entries];
    }
    setSaving(true);
    try {
      await AsyncStorage.setItem(ENTRIES_KEY, JSON.stringify(updated));
      setEntries(updated);
      setModalVisible(false);
      setEditingEntryId(null);
    } catch {
      showAlert('Não foi possível salvar', 'Confira o espaço disponível no aparelho e tente novamente.');
    } finally {
      setSaving(false);
    }
  };

  const saveGoal = async () => {
    const parsedGoal = parseLocalizedNumber(goalInput);
    if (!Number.isFinite(parsedGoal) || parsedGoal <= 0) {
      showAlert('Meta inválida', 'Informe uma meta maior que zero.');
      return;
    }
    try {
      await AsyncStorage.setItem(GOAL_KEY, String(parsedGoal));
      setGoal(parsedGoal);
      showAlert('Meta atualizada', 'Sua meta diária foi salva.');
    } catch {
      showAlert('Não foi possível salvar', 'Tente novamente.');
    }
  };

  const saveProfile = async () => {
    const normalizedYear = vehicleYear.trim();
    const yearValue = normalizedYear ? Number(normalizedYear) : undefined;
    if (normalizedYear && (!/^\d{4}$/.test(normalizedYear) || !yearValue || yearValue < 1950 || yearValue > now.getFullYear() + 1)) {
      showAlert('Ano inválido', `Informe um ano entre 1950 e ${now.getFullYear() + 1}.`);
      return;
    }
    const profile = {
      name: profileName.trim(),
      vehicle: vehicle.trim(),
      vehicleYear: normalizedYear,
      vehicleType,
      fuelType,
      photo: profilePhoto,
    };
    try {
      await AsyncStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
      setProfileName(profile.name);
      setVehicle(profile.vehicle);
      showAlert('Perfil atualizado', 'Suas informações foram salvas neste aparelho.');
    } catch {
      showAlert('Não foi possível salvar', 'Tente novamente.');
    }
  };

  const pickProfilePhoto = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      showAlert('Permissão necessária', 'Autorize o acesso às fotos para escolher sua imagem de perfil.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });
    if (!result.canceled && result.assets[0]) setProfilePhoto(result.assets[0].uri);
  };

  const saveWorkLog = async () => {
    const existingIndex = editingWorkLogId
      ? workLogs.findIndex((log) => log.id === editingWorkLogId)
      : -1;
    const currentLog = existingIndex >= 0 ? workLogs[existingIndex] : undefined;
    const parsedHours = workHoursInput.trim()
      ? parseLocalizedNumber(workHoursInput)
      : currentLog?.hours ?? 0;
    const parsedKilometers = kilometersInput.trim()
      ? parseLocalizedNumber(kilometersInput)
      : currentLog?.kilometers ?? 0;
    if (!Number.isFinite(parsedHours) || parsedHours < 0 ||
      !Number.isFinite(parsedKilometers) || parsedKilometers < 0 ||
      parsedHours > 24 || parsedKilometers > 2500 ||
      (parsedHours === 0 && parsedKilometers === 0)) {
      showAlert('Dados inválidos', 'Informe horas entre 0 e 24 e quilômetros entre 0 e 2.500. Pelo menos um dos valores deve ser maior que zero.');
      return;
    }
    const parsedDate = parseDateInput(workLogDate, currentLog ? new Date(currentLog.date) : new Date());
    if (!parsedDate) {
      showAlert('Data inválida', 'Escolha uma data válida para a jornada.');
      return;
    }
    const updatedLog: WorkLog = {
      id: existingIndex >= 0 ? workLogs[existingIndex].id : createRecordId(),
      date: parsedDate.toISOString(),
      hours: parsedHours,
      kilometers: parsedKilometers,
    };
    const updated = existingIndex >= 0
      ? workLogs.map((log, index) => index === existingIndex ? updatedLog : log)
      : [updatedLog, ...workLogs];
    try {
      await AsyncStorage.setItem(WORK_LOGS_KEY, JSON.stringify(updated));
      setWorkLogs(updated);
      setWorkHoursInput('');
      setKilometersInput('');
      setEditingWorkLogId(null);
      setWorkLogDate(entryFilter === 'date' && selectedDate
        ? formatDateInput(selectedDate)
        : formatDateInput(new Date()));
      showAlert(existingIndex >= 0 ? 'Jornada atualizada' : 'Jornada adicionada', 'Horas e quilômetros foram salvos.');
    } catch {
      showAlert('Não foi possível salvar', 'Tente novamente.');
    }
  };

  const editWorkLog = (log: WorkLog) => {
    setEditingWorkLogId(log.id);
    setWorkLogDate(formatDateInput(new Date(log.date)));
    setWorkHoursInput(String(log.hours).replace('.', ','));
    setKilometersInput(String(log.kilometers).replace('.', ','));
  };

  const cancelWorkLogEdit = () => {
    setEditingWorkLogId(null);
    setWorkLogDate(entryFilter === 'date' && selectedDate
      ? formatDateInput(selectedDate)
      : formatDateInput(new Date()));
    setWorkHoursInput('');
    setKilometersInput('');
  };

  const deleteWorkLog = (log: WorkLog) => {
    confirmAction('Excluir esta jornada?', 'As horas e os quilômetros deste registro serão removidos.', 'Excluir', () => {
      const updated = workLogs.filter((item) => item.id !== log.id);
      void AsyncStorage.setItem(WORK_LOGS_KEY, JSON.stringify(updated))
        .then(() => {
          setWorkLogs(updated);
          if (editingWorkLogId === log.id) cancelWorkLogEdit();
        })
        .catch(() => showAlert('Não foi possível excluir', 'Tente novamente.'));
    });
  };

  const escapeCsv = (value: string | number) =>
    `"${String(value).replace(/"/g, '""')}"`;
  const escapeHtml = (value: string | number) =>
    String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');

  const exportExcel = async () => {
    if (!FileSystem.documentDirectory) {
      showAlert('Exportação indisponível', 'O armazenamento local não está disponível neste aparelho.');
      return;
    }
    setExporting(true);
    try {
      const rows = [
        ['Data', 'Tipo', 'Categoria', 'Valor', 'Observação', 'Horas', 'Quilômetros'],
        ...entries.map((entry) => [
          new Date(entry.createdAt).toLocaleDateString('pt-BR'),
          entry.type === 'income' ? 'Ganho' : 'Despesa',
          entry.source,
          entry.amount.toFixed(2).replace('.', ','),
          entry.note,
          '',
          '',
        ]),
        ...workLogs.map((log) => [
          new Date(log.date).toLocaleDateString('pt-BR'),
          'Jornada',
          'Trabalho',
          '',
          '',
          log.hours.toFixed(2).replace('.', ','),
          log.kilometers.toFixed(2).replace('.', ','),
        ]),
      ];
      const csv = '\uFEFF' + rows.map((row) => row.map(escapeCsv).join(';')).join('\r\n');
      const fileUri = `${FileSystem.documentDirectory}rendix-lancamentos.csv`;
      await FileSystem.writeAsStringAsync(fileUri, csv, { encoding: FileSystem.EncodingType.UTF8 });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(fileUri, {
          mimeType: 'text/csv',
          dialogTitle: 'Exportar Excel',
          UTI: 'public.comma-separated-values-text',
        });
      } else {
        showAlert('Compartilhamento indisponível', 'Não foi possível abrir o menu de compartilhamento.');
      }
    } catch {
      showAlert('Não foi possível exportar', 'Tente novamente.');
    } finally {
      setExporting(false);
    }
  };

  const exportPdf = async () => {
    setExporting(true);
    try {
      const weekIncome = sumEntries(weekEntries, 'income');
      const weekExpenses = sumEntries(weekEntries, 'expense');
      const monthIncome = sumEntries(monthEntries, 'income');
      const monthExpenses = sumEntries(monthEntries, 'expense');
      const html = `
        <html><head><meta charset="utf-8"><style>
          body { font-family: Arial, sans-serif; padding: 24px; color: #181818; }
          h1 { color: #b18a00; } .card { border: 1px solid #ddd; border-radius: 12px; padding: 16px; margin: 12px 0; }
          table { width: 100%; border-collapse: collapse; margin-top: 12px; }
          th, td { border-bottom: 1px solid #ddd; padding: 8px; text-align: left; font-size: 12px; }
          .right { text-align: right; } .muted { color: #666; }
        </style></head><body>
          <h1>RENDIX — Relatório financeiro</h1>
          <p class="muted">Gerado em ${now.toLocaleString('pt-BR')}</p>
          <div class="card"><h2>Hoje</h2>
            <p>Ganhos: ${currency(totals.income)}</p><p>Despesas: ${currency(totals.expenses)}</p>
            <p><strong>Lucro líquido: ${currency(totals.profit)}</strong></p>
            <p>Horas: ${hoursToday.toLocaleString('pt-BR')} h | Quilômetros: ${kilometersToday.toLocaleString('pt-BR')} km</p>
          </div>
          <div class="card"><h2>Esta semana</h2><p>Faturamento: ${currency(weekIncome)}</p><p>Despesas: ${currency(weekExpenses)}</p><p><strong>Lucro: ${currency(weekIncome - weekExpenses)}</strong></p></div>
          <div class="card"><h2>Este mês</h2><p>Faturamento: ${currency(monthIncome)}</p><p>Despesas: ${currency(monthExpenses)}</p><p><strong>Lucro: ${currency(monthIncome - monthExpenses)}</strong></p></div>
          <h2>Jornadas</h2><table><thead><tr><th>Data</th><th class="right">Horas</th><th class="right">Quilômetros</th></tr></thead><tbody>
          ${workLogs.map((log) => `<tr><td>${new Date(log.date).toLocaleDateString('pt-BR')}</td><td class="right">${log.hours.toLocaleString('pt-BR')} h</td><td class="right">${log.kilometers.toLocaleString('pt-BR')} km</td></tr>`).join('')}
          </tbody></table>
          <h2>Lançamentos</h2><table><thead><tr><th>Data</th><th>Tipo</th><th>Categoria</th><th class="right">Valor</th></tr></thead><tbody>
          ${entries.map((entry) => `<tr><td>${new Date(entry.createdAt).toLocaleDateString('pt-BR')}</td><td>${entry.type === 'income' ? 'Ganho' : 'Despesa'}</td><td>${escapeHtml(entry.source)}</td><td class="right">${currency(entry.amount)}</td></tr>`).join('')}
          </tbody></table>
        </body></html>`;
      const file = await printToFileAsync({ html });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(file.uri, { mimeType: 'application/pdf', dialogTitle: 'Exportar relatório PDF', UTI: 'com.adobe.pdf' });
      } else {
        showAlert('PDF gerado', `Arquivo criado em: ${file.uri}`);
      }
    } catch {
      showAlert('Não foi possível gerar o PDF', 'Tente novamente.');
    } finally {
      setExporting(false);
    }
  };

  const deleteEntry = (entry: Entry) => {
    confirmAction('Excluir lançamento?', 'Esta ação não pode ser desfeita.', 'Excluir', () => {
      const updated = entries.filter((item) => item.id !== entry.id);
      void AsyncStorage.setItem(ENTRIES_KEY, JSON.stringify(updated))
        .then(() => setEntries(updated))
        .catch(() => showAlert('Não foi possível excluir', 'Tente novamente.'));
    });
  };

  const weekEntries = entries.filter((entry) => {
    const date = new Date(entry.createdAt);
    return date >= weekStart && date < endOfToday;
  });
  const monthEntries = entries.filter((entry) => {
    const date = new Date(entry.createdAt);
    return date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear();
  });
  const weekWorkLogs = workLogs.filter((log) => {
    const date = new Date(log.date);
    return date >= weekStart && date < endOfToday;
  });
  const monthWorkLogs = workLogs.filter((log) => {
    const date = new Date(log.date);
    return date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear();
  });
  const hoursWeek = weekWorkLogs.reduce((sum, log) => sum + log.hours, 0);
  const kilometersWeek = weekWorkLogs.reduce((sum, log) => sum + log.kilometers, 0);
  const hoursMonth = monthWorkLogs.reduce((sum, log) => sum + log.hours, 0);
  const kilometersMonth = monthWorkLogs.reduce((sum, log) => sum + log.kilometers, 0);
  const sumEntries = (list: Entry[], type: EntryType) =>
    list.filter((entry) => entry.type === type).reduce((sum, entry) => sum + entry.amount, 0);
  const currentWeek: ChartPoint[] = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(weekStart);
    date.setDate(date.getDate() + index);
    const dayEntries = weekEntries.filter((entry) => isSameLocalDay(new Date(entry.createdAt), date));
    const dayWorkLogs = weekWorkLogs.filter((log) => isSameLocalDay(new Date(log.date), date));
    return {
      key: String(date.getTime()),
      label: date.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', ''),
      detailLabel: date.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }),
      income: sumEntries(dayEntries, 'income'),
      expenses: sumEntries(dayEntries, 'expense'),
      hours: dayWorkLogs.reduce((sum, log) => sum + log.hours, 0),
      kilometers: dayWorkLogs.reduce((sum, log) => sum + log.kilometers, 0),
    };
  });
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const firstMonthWeekStart = getWeekStart(monthStart);
  const monthWeekStarts: Date[] = [];
  for (let date = new Date(firstMonthWeekStart); date <= weekStart; date.setDate(date.getDate() + 7)) {
    monthWeekStarts.push(new Date(date));
  }
  const monthPeriods: ChartPoint[] = monthWeekStarts.map((start, index) => {
    const nextWeekStart = new Date(start);
    nextWeekStart.setDate(nextWeekStart.getDate() + 7);
    const periodStart = start < monthStart ? monthStart : start;
    const periodEnd = new Date(Math.min(nextWeekStart.getTime(), monthEnd.getTime(), endOfToday.getTime()));
    const periodEndDate = new Date(periodEnd);
    periodEndDate.setDate(periodEndDate.getDate() - 1);
    const periodEntries = monthEntries.filter((entry) => {
      const date = new Date(entry.createdAt);
      return date >= periodStart && date < periodEnd;
    });
    const periodWorkLogs = monthWorkLogs.filter((log) => {
      const date = new Date(log.date);
      return date >= periodStart && date < periodEnd;
    });
    const dateRange = isSameLocalDay(periodStart, periodEndDate)
      ? formatDateInput(periodStart)
      : `${formatDateInput(periodStart)} – ${formatDateInput(periodEndDate)}`;
    return {
      key: String(periodStart.getTime()),
      label: `S${index + 1}`,
      detailLabel: `Semana ${index + 1} · ${dateRange}`,
      income: sumEntries(periodEntries, 'income'),
      expenses: sumEntries(periodEntries, 'expense'),
      hours: periodWorkLogs.reduce((sum, log) => sum + log.hours, 0),
      kilometers: periodWorkLogs.reduce((sum, log) => sum + log.kilometers, 0),
    };
  });
  const firstName = profileName.trim().split(/\s+/)[0];
  const greeting = now.getHours() < 12 ? 'Bom dia' : now.getHours() < 18 ? 'Boa tarde' : 'Boa noite';

  const renderEntry = ({ item }: { item: Entry }) => (
    <Pressable
      style={styles.entryRow}
      onLongPress={() => deleteEntry(item)}
      accessibilityRole="button"
      accessibilityLabel={`Editar ou excluir ${item.source}`}
    >
      <View style={[styles.entryGlyph, item.type === 'income' ? styles.incomeGlyph : styles.expenseGlyph]}>
        <Icon name={item.type === 'income' ? 'arrow-bottom-left' : 'arrow-top-right'} size={18} color={item.type === 'income' ? '#16845D' : '#C95142'} />
      </View>
      <View style={styles.entryDetails}>
        <Text style={styles.entrySource}>{item.source}</Text>
        <Text style={styles.entryMeta}>
          {`${new Date(item.createdAt).toLocaleDateString('pt-BR')} · ${item.note || new Date(item.createdAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`}
        </Text>
      </View>
      <View style={styles.entryActions}>
        <Text style={[styles.entryAmount, item.type === 'income' ? styles.incomeText : styles.expenseText]}>
          {item.type === 'income' ? '+' : '−'} {currency(item.amount)}
        </Text>
        <View style={styles.entryActionRow}>
          <Pressable
            style={styles.entryIconButton}
            hitSlop={6}
            onPress={() => openEntryEditor(item)}
            accessibilityRole="button"
            accessibilityLabel="Editar lançamento"
          >
            <Icon name="pencil-outline" size={16} color="#60756B" />
          </Pressable>
          <Pressable
            style={styles.entryIconButton}
            hitSlop={6}
            onPress={() => deleteEntry(item)}
            accessibilityRole="button"
            accessibilityLabel="Excluir lançamento"
          >
            <Icon name="trash-can-outline" size={16} color="#C95142" />
          </Pressable>
        </View>
      </View>
    </Pressable>
  );

  const renderHome = () => (
    <>
      <View style={styles.welcomeRow}>
        {profilePhoto ? (
          <Image source={{ uri: profilePhoto }} style={styles.welcomeAvatar} />
        ) : (
          <View style={styles.welcomeIcon}>
            <Icon name="account-outline" size={20} color="#315B41" />
          </View>
        )}
        <View style={styles.welcomeText}>
          <Text style={styles.welcomeGreeting}>{greeting},</Text>
          <Text style={styles.welcomeName} numberOfLines={1}>{firstName || 'motorista'}</Text>
          <Text style={styles.welcomeVehicle} numberOfLines={1}>
            {[vehicle.trim(), vehicleYear, vehicleType, fuelType].filter(Boolean).join(' · ') || 'Seu dia na estrada, sob controle'}
          </Text>
        </View>
      </View>
      <View style={[styles.dashboardColumns, isTablet && styles.dashboardColumnsTablet]}>
        <View style={styles.dashboardPrimary}>
          <View style={styles.heroCard}>
            <View pointerEvents="none" style={styles.heroGlow} />
            <View pointerEvents="none" style={styles.heroRing} />
            <View style={styles.heroTopRow}>
              <View>
                <Text style={styles.eyebrow}>SEU DESEMPENHO</Text>
                <Text style={styles.heroDate}>{now.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}</Text>
              </View>
              <View style={styles.todayBadge}>
                <View style={styles.liveDot} />
                <Text style={styles.todayBadgeText}>HOJE</Text>
              </View>
            </View>
            <Text style={styles.heroAmount}>{currency(totals.profit)}</Text>
            <Text style={styles.heroCaption}>lucro líquido de hoje</Text>
            <View style={styles.heroDivider} />
            <View style={styles.heroBreakdown}>
              <View style={styles.breakdownItem}>
                <View style={[styles.breakdownIcon, styles.incomeBreakdownIcon]}>
                  <Icon name="arrow-bottom-left" size={15} color="#8FDEA8" />
                </View>
                <View>
                  <Text style={styles.heroSmallLabel}>Ganhos</Text>
                  <Text style={styles.heroSmallValue}>{currency(totals.income)}</Text>
                </View>
              </View>
              <View style={styles.breakdownItem}>
                <View style={[styles.breakdownIcon, styles.expenseBreakdownIcon]}>
                  <Icon name="arrow-top-right" size={15} color="#FFAB96" />
                </View>
                <View>
                  <Text style={styles.heroSmallLabel}>Despesas</Text>
                  <Text style={styles.heroSmallValue}>{currency(totals.expenses)}</Text>
                </View>
              </View>
            </View>
          </View>
          <View style={styles.statsGrid}>
            <StatCard label="Horas trabalhadas" value={`${hoursToday.toLocaleString('pt-BR')} h`} icon="clock-outline" />
            <StatCard label="Quilômetros" value={`${kilometersToday.toLocaleString('pt-BR')} km`} icon="map-marker-distance" />
          </View>

          <View style={styles.goalCard}>
            <View style={styles.goalHeader}>
              <View style={styles.goalTitleGroup}>
                <View style={styles.goalIcon}>
                  <Icon name="flag-variant-outline" size={18} color="#315B41" />
                </View>
                <View>
                  <Text style={styles.goalTitle}>Meta diária</Text>
                  <Text style={styles.goalSubtitle}>{currency(goal)} de lucro líquido</Text>
                </View>
              </View>
              <Text style={styles.goalPercent}>{Math.round(goalProgress * 100)}%</Text>
            </View>
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${goalProgress * 100}%` }]} />
            </View>
            <Text style={styles.goalFootnote}>
              {remaining > 0 ? `Faltam ${currency(remaining)} para alcançar sua meta` : 'Meta alcançada. Mandou bem!'}
            </Text>
          </View>
        </View>

        <View style={styles.dashboardSecondary}>
          <SectionTitle title="Ações rápidas" />
          <View style={[styles.quickActions, isTablet && styles.quickActionsTablet]}>
            <Pressable style={styles.actionButton} onPress={() => openEntryModal('income')}>
              <View style={styles.actionIconIncome}><Icon name="plus" color="#0D0E0C" size={20} /></View>
              <View><Text style={styles.actionLabel}>Adicionar ganho</Text><Text style={styles.actionHint}>Nova entrada</Text></View>
            </Pressable>
            <Pressable style={styles.actionButton} onPress={() => openEntryModal('expense')}>
              <View style={styles.actionIconExpense}><Icon name="minus" color="#FFFFFF" size={20} /></View>
              <View><Text style={styles.actionLabel}>Adicionar despesa</Text><Text style={styles.actionHint}>Novo gasto</Text></View>
            </Pressable>
          </View>

          <SectionTitle title="Movimentações recentes" action={() => setTab('entries')} />
          {todayEntries.length ? (
            <View style={styles.listCard}>
              {todayEntries.slice(0, 4).map((entry) => <View key={entry.id}>{renderEntry({ item: entry })}</View>)}
            </View>
          ) : (
            <View style={styles.emptyCard}>
              <View style={styles.emptyIcon}><Icon name="receipt-text-outline" size={22} color="#315B41" /></View>
              <Text style={styles.emptyTitle}>Seu dia começa por aqui</Text>
              <Text style={styles.emptyCopy}>Registre ganhos e despesas para acompanhar seu lucro real.</Text>
            </View>
          )}
          <Text style={styles.privacyNote}><Icon name="shield-check-outline" size={14} color="#71837A" /> Seus dados ficam salvos neste aparelho</Text>
        </View>
      </View>
    </>
  );

  const renderEntries = () => (
    <>
      <View style={styles.pageHeading}>
        <Text style={styles.pageEyebrow}>SEU DIA A DIA</Text>
        <Text style={styles.pageTitle}>Lançamentos</Text>
        <Text style={styles.pageDescription}>Consulte, edite e acompanhe seu histórico financeiro.</Text>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterList}>
        {(['today', 'week', 'month', 'date', 'all'] as EntryFilter[]).map((filter) => (
          <Pressable
            key={filter}
            style={[styles.filterChip, entryFilter === filter && styles.filterChipActive]}
            onPress={() => changeEntryFilter(filter)}
            accessibilityRole="button"
            accessibilityState={{ selected: entryFilter === filter }}
          >
            <Text style={[styles.filterChipText, entryFilter === filter && styles.filterChipTextActive]}>
              {entryFilterLabels[filter]}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
      {entryFilter === 'date' ? (
        <View style={styles.dateFilterRow}>
          <Text style={styles.inputLabel}>DIA</Text>
          <Pressable
            style={styles.datePickerButton}
            onPress={() => openCalendar('filter')}
            accessibilityRole="button"
            accessibilityLabel={`Filtrar lançamentos por ${selectedEntryDate}`}
          >
            <Icon name="calendar-month-outline" size={18} color="#315B41" />
            <Text style={styles.datePickerText}>{selectedEntryDate}</Text>
            <Icon name="chevron-down" size={18} color="#718178" />
          </Pressable>
        </View>
      ) : null}
      <View style={styles.listSummary}>
        <View><Text style={styles.summaryLabel}>Ganhos · {entryFilter === 'date' ? selectedEntryDate : entryFilterLabels[entryFilter].toLowerCase()}</Text><Text style={[styles.summaryAmount, styles.incomeText]}>{currency(filteredIncome)}</Text></View>
        <View style={styles.summaryDivider} />
        <View><Text style={styles.summaryLabel}>Despesas · {entryFilter === 'date' ? selectedEntryDate : entryFilterLabels[entryFilter].toLowerCase()}</Text><Text style={[styles.summaryAmount, styles.expenseText]}>{currency(filteredExpenses)}</Text></View>
      </View>
      <View style={styles.journeyCard}>
        <View style={styles.journeyHeading}>
          <View style={styles.goalIcon}><Icon name="steering" size={18} color="#315B41" /></View>
          <View style={styles.journeyTitleGroup}>
            <Text style={styles.settingsTitle}>{journeyTitle}</Text>
            <Text style={styles.settingsDescription}>
              {filteredWorkHours.toLocaleString('pt-BR')} h · {filteredWorkKilometers.toLocaleString('pt-BR')} km registrados
            </Text>
          </View>
        </View>
        {filteredWorkLogs.map((log, index) => (
          <View key={log.id} style={styles.journeySessionRow}>
            <View style={styles.journeySessionInfo}>
              <Text style={styles.journeySessionTitle}>
                Jornada {index + 1} · {new Date(log.date).toLocaleDateString('pt-BR')}
              </Text>
              <Text style={styles.journeySessionMeta}>
                {log.hours.toLocaleString('pt-BR')} h · {log.kilometers.toLocaleString('pt-BR')} km
              </Text>
            </View>
            <View style={styles.journeySessionActions}>
              <Pressable
                style={styles.entryIconButton}
                onPress={() => editWorkLog(log)}
                accessibilityRole="button"
                accessibilityLabel={`Editar jornada ${index + 1}`}
              >
                <Icon name="pencil-outline" size={16} color="#60756B" />
              </Pressable>
              <Pressable
                style={styles.entryIconButton}
                onPress={() => deleteWorkLog(log)}
                accessibilityRole="button"
                accessibilityLabel={`Excluir jornada ${index + 1}`}
              >
                <Icon name="trash-can-outline" size={16} color="#C95142" />
              </Pressable>
            </View>
          </View>
        ))}
        <Text style={styles.inputLabel}>DATA DA JORNADA</Text>
        <Pressable
          style={styles.datePickerButton}
          onPress={() => openCalendar('worklog')}
          accessibilityRole="button"
          accessibilityLabel={`Data da jornada: ${workLogDate}`}
        >
          <Icon name="calendar-month-outline" size={18} color="#315B41" />
          <Text style={styles.datePickerText}>{workLogDate}</Text>
          <Icon name="chevron-down" size={18} color="#718178" />
        </Pressable>
        <View style={styles.workInputGrid}>
          <View style={styles.workInputWrap}>
            <Text style={styles.inputLabel}>HORAS</Text>
            <TextInput
              style={styles.workInput}
              value={workHoursInput}
              onChangeText={setWorkHoursInput}
              keyboardType="decimal-pad"
              placeholder="Ex.: 8"
              placeholderTextColor="#87958D"
            />
          </View>
          <View style={styles.workInputWrap}>
            <Text style={styles.inputLabel}>QUILÔMETROS</Text>
            <TextInput
              style={styles.workInput}
              value={kilometersInput}
              onChangeText={setKilometersInput}
              keyboardType="decimal-pad"
              placeholder="Ex.: 120"
              placeholderTextColor="#87958D"
            />
          </View>
        </View>
        <Pressable style={styles.saveGoalButton} onPress={() => void saveWorkLog()}>
          <Text style={styles.saveGoalText}>{editingWorkLogId ? 'Salvar alterações' : 'Adicionar jornada'}</Text>
        </Pressable>
        {editingWorkLogId ? (
          <Pressable style={styles.cancelEditButton} onPress={cancelWorkLogEdit}>
            <Text style={styles.cancelEditText}>Cancelar edição</Text>
          </Pressable>
        ) : null}
      </View>
      {filteredEntries.length ? (
        <View style={styles.listCard}>
          {filteredEntries.map((entry) => <View key={entry.id}>{renderEntry({ item: entry })}</View>)}
        </View>
      ) : (
        <View style={styles.emptyCard}>
          <View style={styles.emptyIcon}><Icon name="notebook-outline" size={22} color="#315B41" /></View>
          <Text style={styles.emptyTitle}>Nenhum lançamento {entryFilter === 'today' ? 'hoje' : entryFilter === 'date' ? 'nesse dia' : entryFilter === 'all' ? 'ainda' : 'neste período'}</Text>
          <Text style={styles.emptyCopy}>Experimente outro período ou registre uma movimentação para acompanhar seu resultado.</Text>
        </View>
      )}
      <View style={styles.quickActions}>
        <Pressable style={styles.actionButton} onPress={() => openEntryModal('income')}>
          <View style={styles.actionIconIncome}><Icon name="plus" color="#0D0E0C" size={20} /></View>
          <Text style={styles.actionLabel}>Adicionar ganho</Text>
        </Pressable>
        <Pressable style={styles.actionButton} onPress={() => openEntryModal('expense')}>
          <View style={styles.actionIconExpense}><Icon name="minus" color="#FFFFFF" size={20} /></View>
          <Text style={styles.actionLabel}>Adicionar despesa</Text>
        </Pressable>
      </View>
    </>
  );

  const renderReports = () => (
    <>
      <View style={styles.pageHeading}>
        <Text style={styles.pageEyebrow}>INTELIGÊNCIA FINANCEIRA</Text>
        <Text style={styles.pageTitle}>Relatórios</Text>
        <Text style={styles.pageDescription}>Uma visão clara de como seu trabalho está rendendo.</Text>
      </View>
      <SectionTitle title="Movimentação · esta semana" />
      <ActivityChart
        data={currentWeek}
        hint="Toque em um dia para ver ganhos, despesas, horas e quilômetros."
      />
      <View style={styles.reportCard}>
        <Text style={styles.reportMainLabel}>Lucro líquido</Text>
        <Text style={styles.reportMainValue}>{currency(sumEntries(weekEntries, 'income') - sumEntries(weekEntries, 'expense'))}</Text>
        <View style={styles.reportLine}><Text style={styles.reportLabel}>Total recebido</Text><Text style={styles.reportValue}>{currency(sumEntries(weekEntries, 'income'))}</Text></View>
        <View style={styles.reportLine}><Text style={styles.reportLabel}>Total gasto</Text><Text style={styles.reportValue}>{currency(sumEntries(weekEntries, 'expense'))}</Text></View>
        <View style={styles.reportLine}><Text style={styles.reportLabel}>Jornada registrada</Text><Text style={styles.reportValue}>{hoursWeek.toLocaleString('pt-BR')} h · {kilometersWeek.toLocaleString('pt-BR')} km</Text></View>
        <View style={styles.reportLine}><Text style={styles.reportLabel}>Lucro médio por hora</Text><Text style={styles.reportValue}>{hoursWeek > 0 ? currency((sumEntries(weekEntries, 'income') - sumEntries(weekEntries, 'expense')) / hoursWeek) : 'Registre as horas'}</Text></View>
        <View style={styles.reportLine}><Text style={styles.reportLabel}>Despesas por km</Text><Text style={styles.reportValue}>{kilometersWeek > 0 ? currency(sumEntries(weekEntries, 'expense') / kilometersWeek) : 'Registre os km'}</Text></View>
      </View>
      <SectionTitle title="Visão mensal" />
      <View style={styles.reportCard}>
        <Text style={styles.reportMainLabel}>Lucro acumulado</Text>
        <Text style={styles.reportMainValue}>{currency(sumEntries(monthEntries, 'income') - sumEntries(monthEntries, 'expense'))}</Text>
        <View style={styles.reportLine}><Text style={styles.reportLabel}>Faturamento</Text><Text style={styles.reportValue}>{currency(sumEntries(monthEntries, 'income'))}</Text></View>
        <View style={styles.reportLine}><Text style={styles.reportLabel}>Despesas</Text><Text style={styles.reportValue}>{currency(sumEntries(monthEntries, 'expense'))}</Text></View>
        <View style={styles.reportLine}><Text style={styles.reportLabel}>Jornada registrada</Text><Text style={styles.reportValue}>{hoursMonth.toLocaleString('pt-BR')} h · {kilometersMonth.toLocaleString('pt-BR')} km</Text></View>
        <View style={styles.reportLine}><Text style={styles.reportLabel}>Lucro médio por hora</Text><Text style={styles.reportValue}>{hoursMonth > 0 ? currency((sumEntries(monthEntries, 'income') - sumEntries(monthEntries, 'expense')) / hoursMonth) : 'Registre as horas'}</Text></View>
        <View style={styles.reportLine}><Text style={styles.reportLabel}>Despesas por km</Text><Text style={styles.reportValue}>{kilometersMonth > 0 ? currency(sumEntries(monthEntries, 'expense') / kilometersMonth) : 'Registre os km'}</Text></View>
      </View>
      <Text style={styles.chartSectionCaption}>Ganhos, despesas e jornadas por semana trabalhada no mês</Text>
      <ActivityChart
        data={monthPeriods}
        hint="Toque em uma semana para ver os totais do período."
      />
      <View style={styles.reportHint}>
        <Icon name="lightbulb-on-outline" size={18} color="#315B41" />
        <Text style={styles.reportHintText}>Seus relatórios ficam mais completos conforme você registra seus dias.</Text>
      </View>
    </>
  );

  const renderSettings = () => (
    <>
      <View style={styles.pageHeading}>
        <Text style={styles.pageEyebrow}>DO SEU JEITO</Text>
        <Text style={styles.pageTitle}>Ajustes</Text>
        <Text style={styles.pageDescription}>Perfil, meta diária e exportações em um só lugar.</Text>
      </View>
      <View style={styles.settingsCard}>
        <View style={styles.settingsHeading}>
          <View style={styles.goalIcon}><Icon name="account-star-outline" size={18} color="#315B41" /></View>
          <View><Text style={styles.settingsTitle}>Perfil do motorista</Text><Text style={styles.settingsDescription}>Deixe o RENDIX com a sua cara</Text></View>
        </View>
        <View style={styles.profilePhotoRow}>
          {profilePhoto ? (
            <Image source={{ uri: profilePhoto }} style={styles.profilePhoto} />
          ) : (
            <View style={styles.profilePhotoPlaceholder}>
              <Icon name="account-outline" size={34} color="#315B41" />
            </View>
          )}
          <View style={styles.profilePhotoActions}>
            <Pressable style={styles.photoButton} onPress={() => void pickProfilePhoto()}>
              <Icon name="camera-outline" size={17} color="#173B30" />
              <Text style={styles.photoButtonText}>{profilePhoto ? 'Alterar foto' : 'Adicionar foto'}</Text>
            </Pressable>
            {profilePhoto ? (
              <Pressable style={styles.removePhotoButton} onPress={() => setProfilePhoto('')}>
                <Text style={styles.removePhotoText}>Remover</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
        <Text style={styles.inputLabel}>SEU NOME</Text>
        <TextInput
          style={styles.profileInput}
          value={profileName}
          onChangeText={setProfileName}
          placeholder="Como podemos te chamar?"
          placeholderTextColor="#87958D"
          autoCapitalize="words"
          returnKeyType="next"
        />
        <Text style={styles.inputLabel}>MARCA E MODELO DO CARRO</Text>
        <TextInput
          style={styles.profileInput}
          value={vehicle}
          onChangeText={setVehicle}
          placeholder="Ex.: Chevrolet Onix"
          placeholderTextColor="#87958D"
          autoCapitalize="words"
          returnKeyType="next"
        />
        <Text style={styles.inputLabel}>ANO DO VEÍCULO · OPCIONAL</Text>
        <TextInput
          style={styles.profileInput}
          value={vehicleYear}
          onChangeText={(value) => setVehicleYear(value.replace(/\D/g, '').slice(0, 4))}
          placeholder={`Ex.: ${now.getFullYear() - 3}`}
          placeholderTextColor="#87958D"
          keyboardType="number-pad"
          maxLength={4}
          returnKeyType="done"
        />
        <Text style={styles.inputLabel}>TIPO DE VEÍCULO · OPCIONAL</Text>
        <View style={styles.fuelOptions}>
          {VEHICLE_TYPES.map((option) => (
            <Pressable
              key={option}
              style={[styles.fuelOption, vehicleType === option && styles.fuelOptionActive]}
              onPress={() => setVehicleType(vehicleType === option ? '' : option)}
              accessibilityRole="button"
              accessibilityState={{ selected: vehicleType === option }}
            >
              <Text style={[styles.fuelOptionText, vehicleType === option && styles.fuelOptionTextActive]}>{option}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={styles.inputLabel}>COMBUSTÍVEL</Text>
        <View style={styles.fuelOptions}>
          {FUEL_TYPES.map((option) => (
            <Pressable
              key={option}
              style={[styles.fuelOption, fuelType === option && styles.fuelOptionActive]}
              onPress={() => setFuelType(option)}
            >
              <Text style={[styles.fuelOptionText, fuelType === option && styles.fuelOptionTextActive]}>{option}</Text>
            </Pressable>
          ))}
        </View>
        <Pressable style={styles.saveGoalButton} onPress={() => void saveProfile()}>
          <Text style={styles.saveGoalText}>Salvar perfil</Text>
        </Pressable>
      </View>
      <View style={styles.settingsCard}>
        <View style={styles.settingsHeading}>
          <View style={styles.goalIcon}><Icon name="flag-variant-outline" size={18} color="#315B41" /></View>
          <View><Text style={styles.settingsTitle}>Meta diária</Text><Text style={styles.settingsDescription}>Defina seu objetivo de lucro líquido</Text></View>
        </View>
        <Text style={styles.inputLabel}>VALOR DA META</Text>
        <View style={styles.moneyInputWrap}>
          <Text style={styles.currencyPrefix}>R$</Text>
          <TextInput
            style={styles.moneyInput}
            value={goalInput}
            onChangeText={setGoalInput}
            keyboardType="decimal-pad"
            placeholder="300,00"
            placeholderTextColor="#87958D"
          />
        </View>
        <Pressable style={styles.saveGoalButton} onPress={() => void saveGoal()}>
          <Text style={styles.saveGoalText}>Salvar meta</Text>
        </Pressable>
      </View>
      <View style={styles.settingsCard}>
        <View style={styles.settingsHeading}>
          <View style={styles.goalIcon}><Icon name="export-variant" size={18} color="#315B41" /></View>
          <View><Text style={styles.settingsTitle}>Exportar dados</Text><Text style={styles.settingsDescription}>PDF ou planilha compatível com Excel</Text></View>
        </View>
        <View style={styles.exportGrid}>
          <Pressable style={styles.exportButton} onPress={() => void exportPdf()} disabled={exporting}>
            <Icon name="file-pdf-box" size={21} color="#285743" />
            <Text style={styles.exportButtonText}>{exporting ? 'Gerando...' : 'Exportar PDF'}</Text>
          </Pressable>
          <Pressable style={styles.exportButton} onPress={() => void exportExcel()} disabled={exporting}>
            <Icon name="file-excel-box" size={21} color="#285743" />
            <Text style={styles.exportButtonText}>{exporting ? 'Gerando...' : 'Exportar Excel'}</Text>
          </Pressable>
        </View>
      </View>
      <View style={styles.settingsFootnote}>
        <Icon name="lock-outline" size={17} color="#71837A" />
        <Text style={styles.settingsFootnoteText}>O RENDIX não acessa suas contas bancárias ou de aplicativos. Seus dados financeiros permanecem no aparelho.</Text>
      </View>
      <Text style={styles.versionText}>RENDIX · VERSÃO 1.3</Text>
    </>
  );

  const tabs: { id: Tab; label: string; icon: React.ComponentProps<typeof MaterialCommunityIcons>['name'] }[] = [
    { id: 'home', label: 'Home', icon: 'view-dashboard-outline' },
    { id: 'entries', label: 'Registros', icon: 'format-list-bulleted' },
    { id: 'reports', label: 'Relatórios', icon: 'chart-box-outline' },
    { id: 'settings', label: 'Ajustes', icon: 'tune-variant' },
  ];

  if (!ready) {
    return <View style={styles.loading}><StatusBar style="dark" /><ActivityIndicator color="#315B41" size="large" /></View>;
  }

  return (
    <View style={styles.screen}>
      <StatusBar style="dark" />
      <View style={styles.topBar}>
        <View style={styles.brandLockup}>
          <View style={styles.brandMark}><Icon name="steering" size={18} color="#173B30" /></View>
          <Text style={styles.brandName}>RENDIX</Text>
        </View>
        <Pressable style={styles.profileButton} onPress={() => setTab('settings')}>
          {profilePhoto
            ? <Image source={{ uri: profilePhoto }} style={styles.topProfilePhoto} />
            : <Icon name="account-outline" size={20} color="#496259" />}
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={[styles.content, isTablet && styles.contentTablet]} showsVerticalScrollIndicator={false}>
        <Animated.View
          style={[
            styles.screenTransition,
            {
              opacity: screenTransition,
              transform: [{ translateY: screenTransition.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }],
            },
          ]}
        >
          {tab === 'home' && renderHome()}
          {tab === 'entries' && renderEntries()}
          {tab === 'reports' && renderReports()}
          {tab === 'settings' && renderSettings()}
          <View style={{ height: 24 }} />
        </Animated.View>
      </ScrollView>
      <View style={styles.bottomBar}>
        <View style={[styles.bottomBarContent, isTablet && styles.bottomBarContentTablet]}>
          {tabs.map((item) => {
            const active = tab === item.id;
            return (
              <Pressable key={item.id} style={styles.tabButton} onPress={() => setTab(item.id)}>
                <View style={[styles.tabIconWrap, active && styles.tabIconWrapActive]}>
                  <Icon name={item.icon} size={20} color={active ? '#173B30' : '#839188'} />
                </View>
                <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{item.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <Modal visible={modalVisible} animationType="slide" transparent onRequestClose={() => { setModalVisible(false); setEditingEntryId(null); }}>
        <KeyboardAvoidingView style={styles.modalBackdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <Pressable style={styles.modalDismissArea} onPress={() => setModalVisible(false)} />
          <View style={styles.modalSheet}>
            <View style={styles.modalHandle} />
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalEyebrow}>NOVO REGISTRO</Text>
                <Text style={styles.modalTitle}>
                  {editingEntryId
                    ? 'Editar lançamento'
                    : entryType === 'income'
                      ? 'Adicionar ganho'
                      : 'Adicionar despesa'}
                </Text>
              </View>
              <Pressable style={styles.closeButton} onPress={() => { setModalVisible(false); setEditingEntryId(null); }}>
                <Icon name="close" size={20} color="#65786F" />
              </Pressable>
            </View>
            <View style={styles.typeSwitch}>
              <Pressable style={[styles.typeOption, entryType === 'income' && styles.typeOptionActiveIncome]} onPress={() => { setEntryType('income'); setSource(incomeSources[0] ?? ''); }}>
                <Text style={[styles.typeOptionText, entryType === 'income' && styles.typeTextActiveIncome]}>Ganho</Text>
              </Pressable>
              <Pressable style={[styles.typeOption, entryType === 'expense' && styles.typeOptionActiveExpense]} onPress={() => { setEntryType('expense'); setSource(expenseSources[0] ?? ''); }}>
                <Text style={[styles.typeOptionText, entryType === 'expense' && styles.typeTextActiveExpense]}>Despesa</Text>
              </Pressable>
            </View>
            <Text style={styles.inputLabel}>DATA · DD/MM/AAAA</Text>
            <Pressable
              style={styles.datePickerButton}
              onPress={() => openCalendar('entry')}
              accessibilityRole="button"
              accessibilityLabel={`Data do lançamento: ${entryDate}`}
            >
              <Icon name="calendar-month-outline" size={18} color="#315B41" />
              <Text style={styles.datePickerText}>{entryDate}</Text>
              <Icon name="chevron-down" size={18} color="#718178" />
            </Pressable>
            <Text style={styles.inputLabel}>VALOR</Text>
            <View style={styles.amountInputWrap}>
              <Text style={styles.amountPrefix}>R$</Text>
              <TextInput
                style={styles.amountInput}
                value={amount}
                onChangeText={setAmount}
                keyboardType="decimal-pad"
                placeholder="0,00"
                placeholderTextColor="#87958D"
                autoFocus
              />
            </View>
            <Text style={styles.inputLabel}>CATEGORIA</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sourceList}>
              {(entryType === 'income' ? incomeSources : expenseSources).map((option) => (
                <Pressable key={option} style={[styles.sourceChip, source === option && styles.sourceChipActive]} onPress={() => setSource(option)}>
                  <Text style={[styles.sourceChipText, source === option && styles.sourceChipTextActive]}>{option}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <Text style={styles.inputLabel}>OBSERVAÇÃO <Text style={styles.optionalLabel}>· OPCIONAL</Text></Text>
            <TextInput
              style={styles.noteInput}
              value={note}
              onChangeText={setNote}
              placeholder="Ex.: abastecimento no posto"
              placeholderTextColor="#87958D"
              returnKeyType="done"
            />
            <Pressable style={[styles.submitButton, entryType === 'expense' && styles.submitButtonExpense, saving && styles.submitButtonDisabled]} onPress={() => void saveEntry()} disabled={saving}>
              {saving
                ? <ActivityIndicator color="#10110E" />
                : <Text style={styles.submitButtonText}>{editingEntryId ? 'Salvar alterações' : 'Salvar lançamento'}</Text>}
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </Modal>
      <CalendarPicker
        key={calendarTarget ?? 'closed'}
        visible={calendarTarget !== null}
        initialDate={
          calendarTarget === 'filter'
            ? selectedDate ?? new Date()
            : calendarTarget === 'entry'
              ? parseDateInput(entryDate) ?? new Date()
              : parseDateInput(workLogDate) ?? new Date()
        }
        onClose={() => setCalendarTarget(null)}
        onSelect={(date) => {
          const formattedDate = formatDateInput(date);
          if (calendarTarget === 'filter') {
            setSelectedEntryDate(formattedDate);
            if (!editingWorkLogId) setWorkLogDate(formattedDate);
          }
          if (calendarTarget === 'entry') setEntryDate(formattedDate);
          if (calendarTarget === 'worklog') setWorkLogDate(formattedDate);
          setCalendarTarget(null);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F2F6F1' },
  loading: { flex: 1, backgroundColor: '#F2F6F1', alignItems: 'center', justifyContent: 'center' },
  topBar: { height: 68, paddingHorizontal: 22, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: '#E1E9E2', backgroundColor: '#FFFFFF' },
  brandLockup: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  brandMark: { width: 32, height: 32, borderRadius: 11, backgroundColor: YELLOW, alignItems: 'center', justifyContent: 'center', shadowColor: YELLOW, shadowOpacity: 0.22, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 3 },
  brandName: { color: '#173B30', fontSize: 16, fontWeight: '900', letterSpacing: 1.5 },
  profileButton: { width: 38, height: 38, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F2F6F1', borderWidth: 1, borderColor: '#E1E9E2' },
  topProfilePhoto: { width: 36, height: 36, borderRadius: 18 },
  content: { width: '100%', paddingHorizontal: 20, paddingTop: 23, paddingBottom: 12 },
  contentTablet: { maxWidth: 1240, alignSelf: 'center', paddingHorizontal: 32, paddingTop: 32, paddingBottom: 20 },
  screenTransition: { width: '100%' },
  dashboardColumns: { gap: 0 },
  dashboardColumnsTablet: { flexDirection: 'row', alignItems: 'flex-start', gap: 22 },
  dashboardPrimary: { flex: 1.2, minWidth: 0 },
  dashboardSecondary: { flex: 0.9, minWidth: 0 },
  welcomeRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 17 },
  welcomeIcon: { width: 44, height: 44, borderRadius: 16, backgroundColor: '#E5F0DC', borderWidth: 1, borderColor: '#D5E6C7', alignItems: 'center', justifyContent: 'center' },
  welcomeAvatar: { width: 42, height: 42, borderRadius: 21, borderWidth: 2, borderColor: YELLOW },
  welcomeText: { flex: 1 },
  welcomeGreeting: { color: '#6E8176', fontSize: 12, fontWeight: '600' },
  welcomeName: { color: '#173B30', fontSize: 21, fontWeight: '800', letterSpacing: -0.4, marginTop: 1, textTransform: 'capitalize' },
  welcomeVehicle: { color: '#73847B', fontSize: 11, marginTop: 3 },
  heroCard: { backgroundColor: '#173B30', borderRadius: 27, padding: 23, borderWidth: 1, borderColor: '#285844', overflow: 'hidden', position: 'relative', shadowColor: '#173B30', shadowOpacity: 0.2, shadowRadius: 18, shadowOffset: { width: 0, height: 10 }, elevation: 6 },
  heroGlow: { position: 'absolute', width: 250, height: 250, borderRadius: 125, backgroundColor: 'rgba(215,240,106,0.12)', top: -118, right: -76 },
  heroRing: { position: 'absolute', width: 174, height: 174, borderRadius: 87, borderWidth: 1, borderColor: 'rgba(215,240,106,0.24)', top: -83, right: -39 },
  heroTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  eyebrow: { color: '#C6D5CB', fontSize: 10, fontWeight: '800', letterSpacing: 1.6 },
  heroDate: { color: '#B1C2B8', fontSize: 12, marginTop: 6, textTransform: 'capitalize' },
  todayBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: '#285641', borderRadius: 20 },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: YELLOW },
  todayBadgeText: { color: '#F3F8F3', fontSize: 9, fontWeight: '800', letterSpacing: 1 },
  heroAmount: { color: YELLOW, fontSize: 39, lineHeight: 47, fontWeight: '800', letterSpacing: -1.7, marginTop: 25 },
  heroCaption: { color: '#D2DFD7', fontSize: 12, marginTop: 1 },
  heroDivider: { height: 1, backgroundColor: '#3A624D', marginTop: 21, marginBottom: 16 },
  heroBreakdown: { flexDirection: 'row', alignItems: 'center', gap: 24 },
  breakdownItem: { flexDirection: 'row', alignItems: 'center', gap: 9, flex: 1 },
  breakdownIcon: { width: 30, height: 30, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  incomeBreakdownIcon: { backgroundColor: '#285C44' },
  expenseBreakdownIcon: { backgroundColor: '#64443E' },
  heroSmallLabel: { color: '#C1D0C7', fontSize: 10 },
  heroSmallValue: { color: '#FFFFFF', fontSize: 13, fontWeight: '700', marginTop: 4 },
  statsGrid: { flexDirection: 'row', gap: 12, marginTop: 14 },
  statCard: { flex: 1, padding: 16, minHeight: 100, borderRadius: 20, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2EAE3', shadowColor: '#173B30', shadowOpacity: 0.06, shadowRadius: 12, shadowOffset: { width: 0, height: 5 }, elevation: 2 },
  statTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  statLabel: { color: '#73847B', fontSize: 11, fontWeight: '600', flexShrink: 1 },
  statIcon: { width: 30, height: 30, borderRadius: 11, backgroundColor: '#EEF3EE', alignItems: 'center', justifyContent: 'center' },
  statIconAccent: { backgroundColor: YELLOW },
  statValue: { color: '#173B30', fontSize: 21, fontWeight: '800', marginTop: 10 },
  statValueAccent: { color: '#315B41' },
  goalCard: { backgroundColor: '#FFFFFF', borderRadius: 21, borderWidth: 1, borderColor: '#E3EAE4', padding: 19, marginTop: 14, shadowColor: '#173B30', shadowOpacity: 0.06, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 2 },
  goalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  goalTitleGroup: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  goalIcon: { width: 36, height: 36, borderRadius: 13, backgroundColor: '#EAF2DE', alignItems: 'center', justifyContent: 'center' },
  goalTitle: { color: '#193C30', fontSize: 14, fontWeight: '700' },
  goalSubtitle: { color: '#728279', fontSize: 11, marginTop: 3 },
  goalPercent: { color: '#31563F', fontSize: 16, fontWeight: '800' },
  progressTrack: { height: 8, borderRadius: 5, backgroundColor: '#E8EEE7', marginTop: 17, overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: YELLOW, borderRadius: 4 },
  goalFootnote: { color: '#6F8177', fontSize: 11, marginTop: 10 },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 27, marginBottom: 13 },
  sectionTitle: { color: '#173B30', fontSize: 16, fontWeight: '800', letterSpacing: -0.3 },
  textAction: { color: '#326848', fontSize: 11, fontWeight: '800' },
  quickActions: { flexDirection: 'row', gap: 11 },
  quickActionsTablet: { flexDirection: 'column' },
  actionButton: { flex: 1, minHeight: 66, borderRadius: 18, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E1E9E2', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 13, gap: 10, shadowColor: '#173B30', shadowOpacity: 0.04, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 1 },
  actionIconIncome: { width: 32, height: 32, borderRadius: 11, backgroundColor: YELLOW, alignItems: 'center', justifyContent: 'center' },
  actionIconExpense: { width: 32, height: 32, borderRadius: 11, backgroundColor: '#CC604E', alignItems: 'center', justifyContent: 'center' },
  actionLabel: { color: '#193B30', fontSize: 11, fontWeight: '800', flexShrink: 1 },
  actionHint: { color: '#78877E', fontSize: 10, marginTop: 3 },
  listCard: { backgroundColor: '#FFFFFF', borderRadius: 19, borderWidth: 1, borderColor: '#E3EAE4', paddingHorizontal: 14, shadowColor: '#173B30', shadowOpacity: 0.04, shadowRadius: 9, shadowOffset: { width: 0, height: 3 }, elevation: 1 },
  entryRow: { minHeight: 68, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#EEF1ED' },
  entryActions: { alignItems: 'flex-end', gap: 5, marginLeft: 8 },
  entryActionRow: { flexDirection: 'row', gap: 3 },
  entryIconButton: { width: 31, height: 31, borderRadius: 10, backgroundColor: '#F1F5F1', borderWidth: 1, borderColor: '#E1E8E2', alignItems: 'center', justifyContent: 'center' },
  entryGlyph: { width: 36, height: 36, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  incomeGlyph: { backgroundColor: '#E3F3E9' },
  expenseGlyph: { backgroundColor: '#F9E9E5' },
  entryDetails: { flex: 1, marginLeft: 11 },
  entrySource: { color: '#20382F', fontSize: 13, fontWeight: '700' },
  entryMeta: { color: '#7B8981', fontSize: 10, marginTop: 4 },
  entryAmount: { fontSize: 12, fontWeight: '700' },
  incomeText: { color: '#16845D' },
  expenseText: { color: '#C95142' },
  emptyCard: { alignItems: 'center', padding: 24, borderRadius: 20, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E3EAE4' },
  emptyIcon: { width: 44, height: 44, borderRadius: 15, backgroundColor: '#EAF2DE', alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  emptyTitle: { color: '#193B30', fontSize: 14, fontWeight: '700' },
  emptyCopy: { color: '#718178', fontSize: 12, textAlign: 'center', lineHeight: 18, marginTop: 7, maxWidth: 280 },
  privacyNote: { color: '#73847B', fontSize: 10, textAlign: 'center', marginTop: 19, marginBottom: 5 },
  bottomBar: { minHeight: 78, backgroundColor: '#FFFFFF', borderTopWidth: 1, borderTopColor: '#E0E8E1', alignItems: 'center', paddingTop: 7, paddingBottom: Platform.OS === 'ios' ? 16 : 8 },
  bottomBarContent: { width: '100%', flexDirection: 'row', justifyContent: 'space-around' },
  bottomBarContentTablet: { maxWidth: 840 },
  tabButton: { alignItems: 'center', justifyContent: 'center', gap: 2, minWidth: 72 },
  tabIconWrap: { width: 52, height: 34, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  tabIconWrapActive: { backgroundColor: '#EAF2DE' },
  tabLabel: { color: '#839087', fontSize: 10, fontWeight: '600' },
  tabLabelActive: { color: '#173B30', fontWeight: '800' },
  pageHeading: { marginBottom: 21, paddingTop: 7 },
  pageEyebrow: { color: '#4C7457', fontSize: 10, fontWeight: '800', letterSpacing: 1.7 },
  pageTitle: { color: '#173B30', fontSize: 31, fontWeight: '800', letterSpacing: -0.9, marginTop: 7 },
  pageDescription: { color: '#73847A', fontSize: 13, lineHeight: 19, marginTop: 6 },
  filterList: { gap: 8, paddingRight: 4, marginBottom: 13 },
  filterChip: { paddingHorizontal: 15, paddingVertical: 9, borderRadius: 18, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E1E9E2' },
  filterChipActive: { backgroundColor: '#EAF2DE', borderColor: '#BCD48E' },
  filterChipText: { color: '#718178', fontSize: 11, fontWeight: '700' },
  filterChipTextActive: { color: '#355B32', fontWeight: '800' },
  dateFilterRow: { marginBottom: 13 },
  datePickerButton: { minHeight: 48, borderRadius: 14, backgroundColor: '#F8FAF7', borderWidth: 1, borderColor: '#DDE6DF', paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 10 },
  datePickerText: { flex: 1, color: '#193B30', fontSize: 14, fontWeight: '600' },
  calendarBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  calendarDismissArea: { ...StyleSheet.absoluteFill },
  calendarSheet: { width: '100%', maxWidth: 390, padding: 20, borderRadius: 24, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E1E9E2', shadowColor: '#173B30', shadowOpacity: 0.18, shadowRadius: 20, shadowOffset: { width: 0, height: 10 }, elevation: 8 },
  calendarHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  calendarTitle: { color: '#173B30', fontSize: 18, fontWeight: '800' },
  calendarMonthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  calendarMonthButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: '#F1F5F1' },
  calendarMonthTitle: { color: '#193B30', fontSize: 15, fontWeight: '700', textTransform: 'capitalize' },
  calendarWeekRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: '#E8EEE8', paddingBottom: 5 },
  calendarDayGrid: { flexDirection: 'row', flexWrap: 'wrap', paddingTop: 5 },
  calendarDayCell: { width: '14.2857%', aspectRatio: 1, alignItems: 'center', justifyContent: 'center' },
  calendarWeekdayText: { color: '#78877E', fontSize: 10, fontWeight: '700' },
  calendarDayButton: { width: '82%', aspectRatio: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 24 },
  calendarTodayButton: { borderWidth: 1, borderColor: '#BCD48E' },
  calendarSelectedButton: { backgroundColor: YELLOW, borderColor: YELLOW },
  calendarDayText: { color: '#40574B', fontSize: 13, fontWeight: '600' },
  calendarSelectedText: { color: '#173B30', fontWeight: '800' },
  calendarTodayAction: { height: 44, alignItems: 'center', justifyContent: 'center', marginTop: 8, borderRadius: 13, backgroundColor: '#EAF2DE' },
  calendarTodayActionText: { color: '#315B41', fontSize: 12, fontWeight: '800' },
  listSummary: { width: '100%', maxWidth: 900, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', paddingVertical: 19, borderRadius: 20, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E1E9E2', marginBottom: 16, shadowColor: '#173B30', shadowOpacity: 0.05, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 1 },
  summaryLabel: { color: '#718178', fontSize: 10 },
  summaryAmount: { fontSize: 15, fontWeight: '800', marginTop: 6 },
  summaryDivider: { height: 32, width: 1, backgroundColor: '#E2EAE3' },
  journeyCard: { padding: 17, backgroundColor: '#FFFFFF', borderRadius: 21, borderWidth: 1, borderColor: '#E1E9E2', marginBottom: 15, shadowColor: '#173B30', shadowOpacity: 0.05, shadowRadius: 11, shadowOffset: { width: 0, height: 4 }, elevation: 1 },
  journeyHeading: { flexDirection: 'row', alignItems: 'center', gap: 11, marginBottom: 10 },
  journeyTitleGroup: { flex: 1 },
  journeySessionRow: { minHeight: 54, flexDirection: 'row', alignItems: 'center', backgroundColor: '#F6F8F5', borderWidth: 1, borderColor: '#E5EBE5', borderRadius: 14, paddingLeft: 12, paddingRight: 7, marginBottom: 8 },
  journeySessionInfo: { flex: 1 },
  journeySessionTitle: { color: '#233D32', fontSize: 12, fontWeight: '700' },
  journeySessionMeta: { color: '#73847A', fontSize: 10, marginTop: 4 },
  journeySessionActions: { flexDirection: 'row', gap: 3 },
  cancelEditButton: { height: 42, alignItems: 'center', justifyContent: 'center', marginTop: 8, borderRadius: 13, borderWidth: 1, borderColor: '#DDE6DF' },
  cancelEditText: { color: '#65796F', fontSize: 11, fontWeight: '700' },
  reportCard: { width: '100%', maxWidth: 1000, alignSelf: 'center', padding: 21, backgroundColor: '#FFFFFF', borderRadius: 22, borderWidth: 1, borderColor: '#E1E9E2', marginBottom: 13, shadowColor: '#173B30', shadowOpacity: 0.05, shadowRadius: 12, shadowOffset: { width: 0, height: 5 }, elevation: 1 },
  reportMainLabel: { color: '#718178', fontSize: 12 },
  reportMainValue: { color: '#285B41', fontSize: 28, fontWeight: '800', marginTop: 7, marginBottom: 16 },
  reportLine: { flexDirection: 'row', justifyContent: 'space-between', paddingTop: 12, marginTop: 2, borderTopWidth: 1, borderTopColor: '#E9EEE9' },
  reportLabel: { color: '#718178', fontSize: 11 },
  reportValue: { color: '#263F34', fontSize: 11, fontWeight: '700' },
  chartSectionCaption: { color: '#718178', fontSize: 11, marginTop: -4, marginBottom: 9 },
  chartCard: { width: '100%', maxWidth: 1000, alignSelf: 'center', padding: 19, backgroundColor: '#FFFFFF', borderRadius: 22, borderWidth: 1, borderColor: '#E1E9E2', marginBottom: 14, shadowColor: '#173B30', shadowOpacity: 0.05, shadowRadius: 12, shadowOffset: { width: 0, height: 5 }, elevation: 1 },
  chartLegend: { flexDirection: 'row', alignItems: 'center', gap: 17 },
  chartLegendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  chartLegendDot: { width: 7, height: 7, borderRadius: 4 },
  incomeChartDot: { backgroundColor: '#16845D' },
  expenseChartDot: { backgroundColor: '#C95142' },
  chartLegendText: { color: '#708177', fontSize: 10, fontWeight: '600' },
  chartTapHint: { color: '#7C8B83', fontSize: 10, marginTop: 13 },
  chartDetails: { backgroundColor: '#F0F6E5', borderWidth: 1, borderColor: '#DEEBC9', borderRadius: 14, padding: 12, marginTop: 12 },
  chartDetailsHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  chartDetailsTitle: { flex: 1, color: '#243E32', fontSize: 12, fontWeight: '800', textTransform: 'capitalize' },
  chartDetailsProfit: { color: '#315B3F', fontSize: 11, fontWeight: '800' },
  chartDetailsValues: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 13, rowGap: 8, marginTop: 9 },
  chartDetailValue: { color: '#52665A', fontSize: 10, fontWeight: '700' },
  chartPlot: { height: 137, flexDirection: 'row', alignItems: 'stretch', justifyContent: 'space-between', marginTop: 13 },
  chartColumn: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 7 },
  chartColumnSelected: { backgroundColor: '#F1F6E9', borderRadius: 13 },
  chartBars: { height: 111, width: '76%', flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 3, borderBottomWidth: 1, borderBottomColor: '#DDE6DF' },
  chartBar: { flex: 1, minWidth: 3, borderTopLeftRadius: 5, borderTopRightRadius: 5 },
  chartBarUnselected: { opacity: 0.38 },
  incomeChartBar: { backgroundColor: '#16845D' },
  expenseChartBar: { backgroundColor: '#C95142' },
  chartLabel: { color: '#718178', fontSize: 10, fontWeight: '600', textTransform: 'capitalize' },
  chartLabelSelected: { color: '#355B32', fontWeight: '800' },
  reportHint: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 15, borderRadius: 16, backgroundColor: '#EAF2DE', marginTop: 11 },
  reportHintText: { color: '#526D57', fontSize: 12, lineHeight: 18, flex: 1 },
  settingsCard: { width: '100%', maxWidth: 820, alignSelf: 'center', backgroundColor: '#FFFFFF', borderRadius: 23, borderWidth: 1, borderColor: '#E1E9E2', padding: 20, marginBottom: 16, shadowColor: '#173B30', shadowOpacity: 0.05, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 1 },
  settingsHeading: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 20 },
  settingsTitle: { color: '#193B30', fontSize: 14, fontWeight: '700' },
  settingsDescription: { color: '#75867D', fontSize: 11, marginTop: 4 },
  profilePhotoRow: { flexDirection: 'row', alignItems: 'center', gap: 16, marginBottom: 5 },
  profilePhoto: { width: 82, height: 82, borderRadius: 41, borderWidth: 2, borderColor: YELLOW },
  profilePhotoPlaceholder: { width: 82, height: 82, borderRadius: 41, backgroundColor: '#EAF2DE', borderWidth: 1, borderColor: '#D6E4C6', alignItems: 'center', justifyContent: 'center' },
  profilePhotoActions: { flex: 1, gap: 8 },
  photoButton: { height: 42, borderRadius: 13, backgroundColor: YELLOW, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  photoButtonText: { color: '#173B30', fontSize: 11, fontWeight: '800' },
  removePhotoButton: { height: 34, borderRadius: 11, borderWidth: 1, borderColor: '#F0D8D2', alignItems: 'center', justifyContent: 'center' },
  removePhotoText: { color: '#C95142', fontSize: 10, fontWeight: '700' },
  inputLabel: { color: '#718178', fontSize: 10, fontWeight: '800', letterSpacing: 1.1, marginTop: 15, marginBottom: 8 },
  profileInput: { height: 50, borderRadius: 14, backgroundColor: '#F8FAF7', borderWidth: 1, borderColor: '#DDE6DF', paddingHorizontal: 14, color: '#193B30', fontSize: 14, fontWeight: '600' },
  fuelOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  fuelOption: { paddingHorizontal: 13, paddingVertical: 10, borderRadius: 18, backgroundColor: '#F7F9F6', borderWidth: 1, borderColor: '#E0E8E1' },
  fuelOptionActive: { backgroundColor: '#EAF2DE', borderColor: '#BDD58F' },
  fuelOptionText: { color: '#65776D', fontSize: 11, fontWeight: '600' },
  fuelOptionTextActive: { color: '#355B32', fontWeight: '800' },
  moneyInputWrap: { height: 50, borderRadius: 14, backgroundColor: '#F8FAF7', borderWidth: 1, borderColor: '#DDE6DF', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14 },
  currencyPrefix: { color: '#315B41', fontSize: 14, fontWeight: '800', marginRight: 9 },
  moneyInput: { flex: 1, color: '#193B30', fontSize: 16, fontWeight: '700' },
  saveGoalButton: { height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: YELLOW, marginTop: 14 },
  saveGoalText: { color: '#173B30', fontSize: 12, fontWeight: '800' },
  workInputGrid: { flexDirection: 'row', gap: 10 },
  workInputWrap: { flex: 1 },
  workInput: { height: 50, borderRadius: 14, backgroundColor: '#F8FAF7', borderWidth: 1, borderColor: '#DDE6DF', paddingHorizontal: 14, color: '#193B30', fontSize: 15, fontWeight: '600' },
  exportGrid: { flexDirection: 'row', gap: 10 },
  exportButton: { flex: 1, height: 50, borderRadius: 14, backgroundColor: '#F2F6F0', borderWidth: 1, borderColor: '#DCE6DD', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  exportButtonText: { color: '#315743', fontSize: 11, fontWeight: '700' },
  settingsFootnote: { flexDirection: 'row', gap: 9, padding: 15, backgroundColor: '#E9F0E7', borderRadius: 16, marginTop: 14 },
  settingsFootnoteText: { color: '#65786D', fontSize: 11, lineHeight: 17, flex: 1 },
  versionText: { color: '#87958D', textAlign: 'center', fontSize: 10, letterSpacing: 1.2, marginTop: 28 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.68)', justifyContent: 'flex-end' },
  modalDismissArea: { flex: 1 },
  modalSheet: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 27, borderTopRightRadius: 27, paddingHorizontal: 21, paddingTop: 10, paddingBottom: Platform.OS === 'ios' ? 34 : 24, borderWidth: 1, borderColor: '#E1E9E2' },
  modalHandle: { width: 38, height: 4, borderRadius: 2, backgroundColor: '#CFDAD1', alignSelf: 'center', marginBottom: 19 },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 17 },
  modalEyebrow: { color: '#4C7457', fontSize: 9, fontWeight: '800', letterSpacing: 1.5 },
  modalTitle: { color: '#173B30', fontSize: 22, fontWeight: '800', marginTop: 5 },
  closeButton: { width: 36, height: 36, borderRadius: 12, backgroundColor: '#F0F4F0', alignItems: 'center', justifyContent: 'center' },
  typeSwitch: { flexDirection: 'row', backgroundColor: '#F1F5F1', borderRadius: 14, padding: 4, marginBottom: 4 },
  typeOption: { flex: 1, alignItems: 'center', justifyContent: 'center', height: 36, borderRadius: 10 },
  typeOptionActiveIncome: { backgroundColor: '#E3F3E9' },
  typeOptionActiveExpense: { backgroundColor: '#F9E9E5' },
  typeOptionText: { color: '#718178', fontSize: 11, fontWeight: '700' },
  typeTextActiveIncome: { color: '#16845D' },
  typeTextActiveExpense: { color: '#C95142' },
  amountInputWrap: { height: 58, flexDirection: 'row', alignItems: 'center', backgroundColor: '#F8FAF7', borderRadius: 15, borderWidth: 1, borderColor: '#DDE6DF', paddingHorizontal: 14 },
  amountPrefix: { color: '#315B41', fontSize: 15, fontWeight: '800', marginRight: 10 },
  amountInput: { flex: 1, color: '#193B30', fontSize: 23, fontWeight: '700' },
  sourceList: { gap: 8, paddingRight: 4 },
  sourceChip: { paddingHorizontal: 13, paddingVertical: 10, borderRadius: 20, backgroundColor: '#F8FAF7', borderWidth: 1, borderColor: '#E0E8E1' },
  sourceChipActive: { backgroundColor: '#EAF2DE', borderColor: '#BDD58F' },
  sourceChipText: { color: '#65776D', fontSize: 11, fontWeight: '600' },
  sourceChipTextActive: { color: '#355B32' },
  optionalLabel: { color: '#819087', fontWeight: '500' },
  noteInput: { height: 47, borderRadius: 14, backgroundColor: '#F8FAF7', borderWidth: 1, borderColor: '#E0E8E1', paddingHorizontal: 14, color: '#193B30', fontSize: 13 },
  submitButton: { height: 52, borderRadius: 15, backgroundColor: YELLOW, alignItems: 'center', justifyContent: 'center', marginTop: 20 },
  submitButtonExpense: { backgroundColor: '#F9E9E5' },
  submitButtonDisabled: { opacity: 0.7 },
  submitButtonText: { color: '#173B30', fontSize: 12, fontWeight: '800' },
});
