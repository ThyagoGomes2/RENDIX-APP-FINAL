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
type EntryFilter = 'today' | 'week' | 'month' | 'all';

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
  label: string;
  income: number;
  expenses: number;
};

const ENTRIES_KEY = '@rendix/entries';
const GOAL_KEY = '@rendix/daily-goal';
const WORK_LOGS_KEY = '@rendix/work-logs';
const PROFILE_KEY = '@rendix/driver-profile';
const INCOME_SOURCES_KEY = '@rendix/income-sources';
const EXPENSE_SOURCES_KEY = '@rendix/expense-sources';
const YELLOW = '#F5C400';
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

const getWeekStart = (date: Date) => {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return start;
};

function Icon({
  name,
  size = 20,
  color = '#F4F4F1',
}: {
  name: React.ComponentProps<typeof MaterialCommunityIcons>['name'];
  size?: number;
  color?: string;
}) {
  return <MaterialCommunityIcons name={name} size={size} color={color} />;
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
          <Icon name={icon} size={17} color={accent ? '#101010' : '#A6A7A2'} />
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

function ActivityChart({ data }: { data: ChartPoint[] }) {
  const [selectedPoint, setSelectedPoint] = useState<ChartPoint | null>(null);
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
            <Text style={styles.chartDetailsTitle}>{selectedPoint.label}</Text>
            <Text style={styles.chartDetailsProfit}>
              Lucro {currency(selectedPoint.income - selectedPoint.expenses)}
            </Text>
          </View>
          <View style={styles.chartDetailsValues}>
            <Text style={[styles.chartDetailValue, styles.incomeText]}>Ganhos {currency(selectedPoint.income)}</Text>
            <Text style={[styles.chartDetailValue, styles.expenseText]}>Despesas {currency(selectedPoint.expenses)}</Text>
          </View>
        </View>
      ) : (
        <Text style={styles.chartTapHint}>Toque em um dia para ver os valores</Text>
      )}
      <View style={styles.chartPlot}>
        {data.map((point) => (
          <Pressable
            key={point.label}
            style={styles.chartColumn}
            onPress={() => setSelectedPoint(point)}
            accessibilityRole="button"
            accessibilityLabel={`Ver valores de ${point.label}`}
          >
            <View style={styles.chartBars}>
              <View
                style={[
                  styles.chartBar,
                  styles.incomeChartBar,
                  { height: `${Math.max((point.income / maxValue) * 100, point.income > 0 ? 6 : 2)}%` },
                ]}
              />
              <View
                style={[
                  styles.chartBar,
                  styles.expenseChartBar,
                  { height: `${Math.max((point.expenses / maxValue) * 100, point.expenses > 0 ? 6 : 2)}%` },
                ]}
              />
            </View>
            <Text style={[styles.chartLabel, selectedPoint?.label === point.label && styles.chartLabelSelected]}>{point.label}</Text>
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
  const [profileName, setProfileName] = useState('');
  const [vehicle, setVehicle] = useState('');
  const [vehicleYear, setVehicleYear] = useState('');
  const [vehicleType, setVehicleType] = useState('');
  const [fuelType, setFuelType] = useState('');
  const [profilePhoto, setProfilePhoto] = useState('');
  const [incomeSources, setIncomeSources] = useState(INCOME_SOURCES);
  const [expenseSources, setExpenseSources] = useState(EXPENSE_SOURCES);
  const [incomeSourceInput, setIncomeSourceInput] = useState('');
  const [expenseSourceInput, setExpenseSourceInput] = useState('');
  const [editingIncomeSource, setEditingIncomeSource] = useState('');
  const [editingExpenseSource, setEditingExpenseSource] = useState('');
  const [sourceEditInput, setSourceEditInput] = useState('');
  const [goal, setGoal] = useState(300);
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState<Tab>('home');
  const [entryFilter, setEntryFilter] = useState<EntryFilter>('today');
  const [modalVisible, setModalVisible] = useState(false);
  const [entryType, setEntryType] = useState<EntryType>('income');
  const [amount, setAmount] = useState('');
  const [source, setSource] = useState(INCOME_SOURCES[0]);
  const [note, setNote] = useState('');
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [goalInput, setGoalInput] = useState('300');
  const [workHoursInput, setWorkHoursInput] = useState('');
  const [kilometersInput, setKilometersInput] = useState('');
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
  const todayKey = now.toDateString();
  const todayEntries = entries.filter((entry) => new Date(entry.createdAt).toDateString() === todayKey);
  const entryFilterLabels: Record<EntryFilter, string> = {
    today: 'Hoje',
    week: 'Esta semana',
    month: 'Este mês',
    all: 'Todos',
  };
  const filteredEntries = entries
    .filter((entry) => {
      const date = new Date(entry.createdAt);
      if (entryFilter === 'today') return date.toDateString() === todayKey;
      if (entryFilter === 'week') return date >= getWeekStart(now) && date <= now;
      if (entryFilter === 'month') return date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear();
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
  const todayWorkLogs = workLogs.filter((log) => new Date(log.date).toDateString() === todayKey);
  const hoursToday = todayWorkLogs.reduce((sum, log) => sum + log.hours, 0);
  const kilometersToday = todayWorkLogs.reduce((sum, log) => sum + log.kilometers, 0);
  const goalProgress = goal > 0 ? Math.min(totals.profit / goal, 1) : 0;
  const remaining = Math.max(goal - totals.profit, 0);

  const openEntryModal = (type: EntryType) => {
    setEntryType(type);
    setEditingEntryId(null);
    const sources = type === 'income' ? incomeSources : expenseSources;
    setSource(sources[0] ?? '');
    setAmount('');
    setNote('');
    setModalVisible(true);
  };

  const openEntryEditor = (entry: Entry) => {
    setEditingEntryId(entry.id);
    setEntryType(entry.type);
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
    let updated: Entry[];
    if (editingEntryId) {
      updated = entries.map((entry) => entry.id === editingEntryId
        ? { ...entry, type: entryType, amount: normalizedAmount, source, note: note.trim() }
        : entry);
    } else {
      const newEntry: Entry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        type: entryType,
        amount: normalizedAmount,
        source,
        note: note.trim(),
        createdAt: new Date().toISOString(),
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

  const addSource = async (type: EntryType) => {
    const input = type === 'income' ? incomeSourceInput : expenseSourceInput;
    const name = input.trim();
    if (!name) return;
    const current = type === 'income' ? incomeSources : expenseSources;
    if (current.some((item) => item.toLocaleLowerCase('pt-BR') === name.toLocaleLowerCase('pt-BR'))) {
      showAlert('Categoria existente', 'Essa categoria já está na sua lista.');
      return;
    }
    const updated = [...current, name];
    try {
      await AsyncStorage.setItem(type === 'income' ? INCOME_SOURCES_KEY : EXPENSE_SOURCES_KEY, JSON.stringify(updated));
      if (type === 'income') {
        setIncomeSources(updated);
        setIncomeSourceInput('');
      } else {
        setExpenseSources(updated);
        setExpenseSourceInput('');
      }
    } catch {
      showAlert('Não foi possível adicionar', 'Tente novamente.');
    }
  };

  const removeSource = (type: EntryType, name: string) => {
    const current = type === 'income' ? incomeSources : expenseSources;
    if (current.length <= 1) {
      showAlert('Categoria necessária', 'Mantenha pelo menos uma categoria disponível.');
      return;
    }
    confirmAction('Remover categoria?', `“${name}” deixará de aparecer nos novos lançamentos.`, 'Remover', () => {
      const updated = current.filter((item) => item !== name);
      void AsyncStorage.setItem(type === 'income' ? INCOME_SOURCES_KEY : EXPENSE_SOURCES_KEY, JSON.stringify(updated))
        .then(() => {
          if (type === 'income') setIncomeSources(updated);
          else setExpenseSources(updated);
        })
        .catch(() => showAlert('Não foi possível remover', 'Tente novamente.'));
    });
  };

  const startSourceEdit = (type: EntryType, name: string) => {
    setSourceEditInput(name);
    if (type === 'income') {
      setEditingIncomeSource(name);
      setEditingExpenseSource('');
    } else {
      setEditingExpenseSource(name);
      setEditingIncomeSource('');
    }
  };

  const saveSourceEdit = async (type: EntryType, oldName: string) => {
    const name = sourceEditInput.trim();
    if (!name) return;
    const current = type === 'income' ? incomeSources : expenseSources;
    if (current.some((item) => item !== oldName && item.toLocaleLowerCase('pt-BR') === name.toLocaleLowerCase('pt-BR'))) {
      showAlert('Categoria existente', 'Escolha um nome diferente.');
      return;
    }
    const updated = current.map((item) => item === oldName ? name : item);
    const updatedEntries = entries.map((entry) => entry.type === type && entry.source === oldName
      ? { ...entry, source: name }
      : entry);
    try {
      await Promise.all([
        AsyncStorage.setItem(type === 'income' ? INCOME_SOURCES_KEY : EXPENSE_SOURCES_KEY, JSON.stringify(updated)),
        AsyncStorage.setItem(ENTRIES_KEY, JSON.stringify(updatedEntries)),
      ]);
      if (type === 'income') setIncomeSources(updated);
      else setExpenseSources(updated);
      setEntries(updatedEntries);
      setEditingIncomeSource('');
      setEditingExpenseSource('');
      setSourceEditInput('');
    } catch {
      showAlert('Não foi possível alterar', 'Tente novamente.');
    }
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
    const updatedLog: WorkLog = {
      id: existingIndex >= 0 ? workLogs[existingIndex].id : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      date: existingIndex >= 0 ? workLogs[existingIndex].date : new Date().toISOString(),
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
      showAlert(existingIndex >= 0 ? 'Jornada atualizada' : 'Jornada adicionada', 'Horas e quilômetros foram salvos.');
    } catch {
      showAlert('Não foi possível salvar', 'Tente novamente.');
    }
  };

  const editWorkLog = (log: WorkLog) => {
    setEditingWorkLogId(log.id);
    setWorkHoursInput(String(log.hours).replace('.', ','));
    setKilometersInput(String(log.kilometers).replace('.', ','));
  };

  const cancelWorkLogEdit = () => {
    setEditingWorkLogId(null);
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

  const weekStart = getWeekStart(now);
  const weekEntries = entries.filter((entry) => {
    const date = new Date(entry.createdAt);
    return date >= weekStart && date <= now;
  });
  const monthEntries = entries.filter((entry) => {
    const date = new Date(entry.createdAt);
    return date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear();
  });
  const weekWorkLogs = workLogs.filter((log) => {
    const date = new Date(log.date);
    return date >= weekStart && date <= now;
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
    const dayEntries = entries.filter((entry) => new Date(entry.createdAt).toDateString() === date.toDateString());
    return {
      label: date.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', ''),
      income: sumEntries(dayEntries, 'income'),
      expenses: sumEntries(dayEntries, 'expense'),
    };
  });
  const monthPeriods = Array.from({ length: Math.ceil(now.getDate() / 7) }, (_, index) => {
    const firstDay = index * 7 + 1;
    const periodEntries = monthEntries.filter((entry) => {
      const day = new Date(entry.createdAt).getDate();
      return day >= firstDay && day < firstDay + 7;
    });
    return {
      label: `S${index + 1}`,
      income: sumEntries(periodEntries, 'income'),
      expenses: sumEntries(periodEntries, 'expense'),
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
        <Icon name={item.type === 'income' ? 'arrow-bottom-left' : 'arrow-top-right'} size={18} color={item.type === 'income' ? '#86D9A0' : '#F18C83'} />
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
            <Icon name="pencil-outline" size={16} color="#D7D8D2" />
          </Pressable>
          <Pressable
            style={styles.entryIconButton}
            hitSlop={6}
            onPress={() => deleteEntry(item)}
            accessibilityRole="button"
            accessibilityLabel="Excluir lançamento"
          >
            <Icon name="trash-can-outline" size={16} color="#F08D83" />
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
            <Icon name="account-outline" size={20} color={YELLOW} />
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
                  <Icon name="arrow-bottom-left" size={15} color="#86D9A0" />
                </View>
                <View>
                  <Text style={styles.heroSmallLabel}>Ganhos</Text>
                  <Text style={styles.heroSmallValue}>{currency(totals.income)}</Text>
                </View>
              </View>
              <View style={styles.breakdownItem}>
                <View style={[styles.breakdownIcon, styles.expenseBreakdownIcon]}>
                  <Icon name="arrow-top-right" size={15} color="#F18C83" />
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
                  <Icon name="flag-variant-outline" size={18} color={YELLOW} />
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
              <View style={styles.actionIconExpense}><Icon name="minus" color="#F1F1ED" size={20} /></View>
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
              <View style={styles.emptyIcon}><Icon name="receipt-text-outline" size={22} color={YELLOW} /></View>
              <Text style={styles.emptyTitle}>Seu dia começa por aqui</Text>
              <Text style={styles.emptyCopy}>Registre ganhos e despesas para acompanhar seu lucro real.</Text>
            </View>
          )}
          <Text style={styles.privacyNote}><Icon name="shield-check-outline" size={14} color="#777A74" /> Seus dados ficam salvos neste aparelho</Text>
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
        {(['today', 'week', 'month', 'all'] as EntryFilter[]).map((filter) => (
          <Pressable
            key={filter}
            style={[styles.filterChip, entryFilter === filter && styles.filterChipActive]}
            onPress={() => setEntryFilter(filter)}
            accessibilityRole="button"
            accessibilityState={{ selected: entryFilter === filter }}
          >
            <Text style={[styles.filterChipText, entryFilter === filter && styles.filterChipTextActive]}>
              {entryFilterLabels[filter]}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
      <View style={styles.listSummary}>
        <View><Text style={styles.summaryLabel}>Ganhos · {entryFilterLabels[entryFilter].toLowerCase()}</Text><Text style={[styles.summaryAmount, styles.incomeText]}>{currency(filteredIncome)}</Text></View>
        <View style={styles.summaryDivider} />
        <View><Text style={styles.summaryLabel}>Despesas · {entryFilterLabels[entryFilter].toLowerCase()}</Text><Text style={[styles.summaryAmount, styles.expenseText]}>{currency(filteredExpenses)}</Text></View>
      </View>
      <View style={styles.journeyCard}>
        <View style={styles.journeyHeading}>
          <View style={styles.goalIcon}><Icon name="steering" size={18} color={YELLOW} /></View>
          <View style={styles.journeyTitleGroup}>
            <Text style={styles.settingsTitle}>Jornada de hoje</Text>
            <Text style={styles.settingsDescription}>{hoursToday.toLocaleString('pt-BR')} h · {kilometersToday.toLocaleString('pt-BR')} km registrados</Text>
          </View>
        </View>
        {todayWorkLogs.map((log, index) => (
          <View key={log.id} style={styles.journeySessionRow}>
            <View style={styles.journeySessionInfo}>
              <Text style={styles.journeySessionTitle}>Jornada {index + 1}</Text>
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
                <Icon name="pencil-outline" size={16} color="#D7D8D2" />
              </Pressable>
              <Pressable
                style={styles.entryIconButton}
                onPress={() => deleteWorkLog(log)}
                accessibilityRole="button"
                accessibilityLabel={`Excluir jornada ${index + 1}`}
              >
                <Icon name="trash-can-outline" size={16} color="#F08D83" />
              </Pressable>
            </View>
          </View>
        ))}
        <View style={styles.workInputGrid}>
          <View style={styles.workInputWrap}>
            <Text style={styles.inputLabel}>HORAS</Text>
            <TextInput
              style={styles.workInput}
              value={workHoursInput}
              onChangeText={setWorkHoursInput}
              keyboardType="decimal-pad"
              placeholder="Ex.: 8"
              placeholderTextColor="#676963"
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
              placeholderTextColor="#676963"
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
          <View style={styles.emptyIcon}><Icon name="notebook-outline" size={22} color={YELLOW} /></View>
          <Text style={styles.emptyTitle}>Nenhum lançamento {entryFilter === 'today' ? 'hoje' : entryFilter === 'all' ? 'ainda' : 'neste período'}</Text>
          <Text style={styles.emptyCopy}>Experimente outro período ou registre uma movimentação para acompanhar seu resultado.</Text>
        </View>
      )}
      <View style={styles.quickActions}>
        <Pressable style={styles.actionButton} onPress={() => openEntryModal('income')}>
          <View style={styles.actionIconIncome}><Icon name="plus" color="#0D0E0C" size={20} /></View>
          <Text style={styles.actionLabel}>Adicionar ganho</Text>
        </Pressable>
        <Pressable style={styles.actionButton} onPress={() => openEntryModal('expense')}>
          <View style={styles.actionIconExpense}><Icon name="minus" color="#F1F1ED" size={20} /></View>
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
      <SectionTitle title="Desempenho de hoje" />
      <View style={styles.reportCard}>
        <Text style={styles.reportMainLabel}>Lucro líquido</Text>
        <Text style={styles.reportMainValue}>{currency(totals.profit)}</Text>
        <View style={styles.reportLine}><Text style={styles.reportLabel}>Lucro por hora</Text><Text style={styles.reportValue}>{hoursToday > 0 ? currency(totals.profit / hoursToday) : 'Registre as horas'}</Text></View>
        <View style={styles.reportLine}><Text style={styles.reportLabel}>Despesas por km</Text><Text style={styles.reportValue}>{kilometersToday > 0 ? currency(totals.expenses / kilometersToday) : 'Registre os km'}</Text></View>
      </View>
      <SectionTitle title="Movimentação · esta semana" />
      <ActivityChart data={currentWeek} />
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
      <Text style={styles.chartSectionCaption}>Ganhos e despesas por semana do mês</Text>
      <ActivityChart data={monthPeriods} />
      <View style={styles.reportHint}>
        <Icon name="lightbulb-on-outline" size={18} color={YELLOW} />
        <Text style={styles.reportHintText}>Seus relatórios ficam mais completos conforme você registra seus dias.</Text>
      </View>
    </>
  );

  const renderSettings = () => (
    <>
      <View style={styles.pageHeading}>
        <Text style={styles.pageEyebrow}>DO SEU JEITO</Text>
        <Text style={styles.pageTitle}>Ajustes</Text>
        <Text style={styles.pageDescription}>Seu perfil de motorista e controle financeiro.</Text>
      </View>
      <View style={styles.settingsCard}>
        <View style={styles.settingsHeading}>
          <View style={styles.goalIcon}><Icon name="account-star-outline" size={18} color={YELLOW} /></View>
          <View><Text style={styles.settingsTitle}>Perfil do motorista</Text><Text style={styles.settingsDescription}>Deixe o RENDIX com a sua cara</Text></View>
        </View>
        <View style={styles.profilePhotoRow}>
          {profilePhoto ? (
            <Image source={{ uri: profilePhoto }} style={styles.profilePhoto} />
          ) : (
            <View style={styles.profilePhotoPlaceholder}>
              <Icon name="account-outline" size={34} color={YELLOW} />
            </View>
          )}
          <View style={styles.profilePhotoActions}>
            <Pressable style={styles.photoButton} onPress={() => void pickProfilePhoto()}>
              <Icon name="camera-outline" size={17} color="#11120F" />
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
          placeholderTextColor="#676963"
          autoCapitalize="words"
          returnKeyType="next"
        />
        <Text style={styles.inputLabel}>MARCA E MODELO DO CARRO</Text>
        <TextInput
          style={styles.profileInput}
          value={vehicle}
          onChangeText={setVehicle}
          placeholder="Ex.: Chevrolet Onix"
          placeholderTextColor="#676963"
          autoCapitalize="words"
          returnKeyType="next"
        />
        <Text style={styles.inputLabel}>ANO DO VEÍCULO · OPCIONAL</Text>
        <TextInput
          style={styles.profileInput}
          value={vehicleYear}
          onChangeText={(value) => setVehicleYear(value.replace(/\D/g, '').slice(0, 4))}
          placeholder={`Ex.: ${now.getFullYear() - 3}`}
          placeholderTextColor="#676963"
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
          <View style={styles.goalIcon}><Icon name="flag-variant-outline" size={18} color={YELLOW} /></View>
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
            placeholderTextColor="#676963"
          />
        </View>
        <Pressable style={styles.saveGoalButton} onPress={() => void saveGoal()}>
          <Text style={styles.saveGoalText}>Salvar meta</Text>
        </Pressable>
      </View>
      <View style={styles.settingsCard}>
        <View style={styles.settingsHeading}>
          <View style={styles.goalIcon}><Icon name="shape-plus-outline" size={18} color={YELLOW} /></View>
          <View><Text style={styles.settingsTitle}>Categorias</Text><Text style={styles.settingsDescription}>Personalize onde seus ganhos e gastos aparecem</Text></View>
        </View>
        {(['income', 'expense'] as EntryType[]).map((type) => {
          const sources = type === 'income' ? incomeSources : expenseSources;
          const editingSource = type === 'income' ? editingIncomeSource : editingExpenseSource;
          return (
            <View key={type} style={styles.categorySection}>
              <Text style={styles.categoryTitle}>{type === 'income' ? 'GANHOS' : 'DESPESAS'}</Text>
              {sources.map((item) => (
                <View key={item} style={styles.categoryRow}>
                  {editingSource === item ? (
                    <>
                      <TextInput
                        style={styles.categoryEditInput}
                        value={sourceEditInput}
                        onChangeText={setSourceEditInput}
                        autoFocus
                        returnKeyType="done"
                        onSubmitEditing={() => void saveSourceEdit(type, item)}
                      />
                      <Pressable style={styles.categoryAction} onPress={() => void saveSourceEdit(type, item)}>
                        <Icon name="check" size={17} color={YELLOW} />
                      </Pressable>
                    </>
                  ) : (
                    <>
                      <Text style={styles.categoryName} numberOfLines={1}>{item}</Text>
                      <Pressable
                        style={styles.categoryAction}
                        onPress={() => startSourceEdit(type, item)}
                        accessibilityLabel={`Editar ${item}`}
                      >
                        <Icon name="pencil-outline" size={16} color="#D7D8D2" />
                      </Pressable>
                    </>
                  )}
                  {editingSource !== item ? (
                    <Pressable
                      style={styles.categoryAction}
                      onPress={() => removeSource(type, item)}
                      accessibilityLabel={`Remover ${item}`}
                    >
                      <Icon name="trash-can-outline" size={16} color="#F08D83" />
                    </Pressable>
                  ) : null}
                </View>
              ))}
              <View style={styles.categoryAddRow}>
                <TextInput
                  style={styles.categoryAddInput}
                  value={type === 'income' ? incomeSourceInput : expenseSourceInput}
                  onChangeText={type === 'income' ? setIncomeSourceInput : setExpenseSourceInput}
                  placeholder="Nova categoria"
                  placeholderTextColor="#676963"
                  returnKeyType="done"
                  onSubmitEditing={() => void addSource(type)}
                />
                <Pressable style={styles.categoryAddButton} onPress={() => void addSource(type)}>
                  <Icon name="plus" size={18} color="#11120F" />
                </Pressable>
              </View>
            </View>
          );
        })}
      </View>
      <View style={styles.settingsCard}>
        <View style={styles.settingsHeading}>
          <View style={styles.goalIcon}><Icon name="export-variant" size={18} color={YELLOW} /></View>
          <View><Text style={styles.settingsTitle}>Exportar dados</Text><Text style={styles.settingsDescription}>PDF ou planilha compatível com Excel</Text></View>
        </View>
        <View style={styles.exportGrid}>
          <Pressable style={styles.exportButton} onPress={() => void exportPdf()} disabled={exporting}>
            <Icon name="file-pdf-box" size={21} color="#F2F2ED" />
            <Text style={styles.exportButtonText}>{exporting ? 'Gerando...' : 'Exportar PDF'}</Text>
          </Pressable>
          <Pressable style={styles.exportButton} onPress={() => void exportExcel()} disabled={exporting}>
            <Icon name="file-excel-box" size={21} color="#F2F2ED" />
            <Text style={styles.exportButtonText}>{exporting ? 'Gerando...' : 'Exportar Excel'}</Text>
          </Pressable>
        </View>
      </View>
      <View style={styles.settingsFootnote}>
        <Icon name="lock-outline" size={17} color="#92948E" />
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
    return <View style={styles.loading}><StatusBar style="light" /><ActivityIndicator color={YELLOW} size="large" /></View>;
  }

  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      <View style={styles.topBar}>
        <View style={styles.brandLockup}>
          <View style={styles.brandMark}><Icon name="steering" size={18} color="#10110E" /></View>
          <Text style={styles.brandName}>RENDIX</Text>
        </View>
        <Pressable style={styles.profileButton} onPress={() => setTab('settings')}>
          {profilePhoto
            ? <Image source={{ uri: profilePhoto }} style={styles.topProfilePhoto} />
            : <Icon name="account-outline" size={20} color="#D8D9D3" />}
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
                  <Icon name={item.icon} size={20} color={active ? YELLOW : '#777A74'} />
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
                <Icon name="close" size={20} color="#C4C5BF" />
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
            <Text style={styles.inputLabel}>VALOR</Text>
            <View style={styles.amountInputWrap}>
              <Text style={styles.amountPrefix}>R$</Text>
              <TextInput
                style={styles.amountInput}
                value={amount}
                onChangeText={setAmount}
                keyboardType="decimal-pad"
                placeholder="0,00"
                placeholderTextColor="#62645E"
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
              placeholderTextColor="#62645E"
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
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#0A0B0A' },
  loading: { flex: 1, backgroundColor: '#0A0B0A', alignItems: 'center', justifyContent: 'center' },
  topBar: { height: 68, paddingHorizontal: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: '#24251F', backgroundColor: '#0D0E0C' },
  brandLockup: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  brandMark: { width: 32, height: 32, borderRadius: 11, backgroundColor: YELLOW, alignItems: 'center', justifyContent: 'center', shadowColor: YELLOW, shadowOpacity: 0.22, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 3 },
  brandName: { color: '#F6F6F1', fontSize: 16, fontWeight: '900', letterSpacing: 1.5 },
  profileButton: { width: 38, height: 38, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#181916', borderWidth: 1, borderColor: '#272823' },
  topProfilePhoto: { width: 36, height: 36, borderRadius: 18 },
  content: { width: '100%', paddingHorizontal: 20, paddingTop: 22, paddingBottom: 10 },
  contentTablet: { maxWidth: 1240, alignSelf: 'center', paddingHorizontal: 32, paddingTop: 30, paddingBottom: 20 },
  screenTransition: { width: '100%' },
  dashboardColumns: { gap: 0 },
  dashboardColumnsTablet: { flexDirection: 'row', alignItems: 'flex-start', gap: 22 },
  dashboardPrimary: { flex: 1.2, minWidth: 0 },
  dashboardSecondary: { flex: 0.9, minWidth: 0 },
  welcomeRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 17 },
  welcomeIcon: { width: 42, height: 42, borderRadius: 15, backgroundColor: '#29271A', borderWidth: 1, borderColor: '#40391F', alignItems: 'center', justifyContent: 'center' },
  welcomeAvatar: { width: 42, height: 42, borderRadius: 21, borderWidth: 2, borderColor: YELLOW },
  welcomeText: { flex: 1 },
  welcomeGreeting: { color: '#A5A79E', fontSize: 11, fontWeight: '600' },
  welcomeName: { color: '#F6F6F1', fontSize: 19, fontWeight: '800', letterSpacing: -0.3, marginTop: 1, textTransform: 'capitalize' },
  welcomeVehicle: { color: '#85877F', fontSize: 10, marginTop: 2 },
  heroCard: { backgroundColor: '#171813', borderRadius: 26, padding: 23, borderWidth: 1, borderColor: '#51451E', overflow: 'hidden', position: 'relative', shadowColor: '#000000', shadowOpacity: 0.32, shadowRadius: 18, shadowOffset: { width: 0, height: 10 }, elevation: 7 },
  heroGlow: { position: 'absolute', width: 250, height: 250, borderRadius: 125, backgroundColor: 'rgba(245,196,0,0.08)', top: -118, right: -76 },
  heroRing: { position: 'absolute', width: 174, height: 174, borderRadius: 87, borderWidth: 1, borderColor: 'rgba(245,196,0,0.16)', top: -83, right: -39 },
  heroTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  eyebrow: { color: '#A0A198', fontSize: 10, fontWeight: '800', letterSpacing: 1.6 },
  heroDate: { color: '#70726B', fontSize: 12, marginTop: 6, textTransform: 'capitalize' },
  todayBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: '#23241F', borderRadius: 20 },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: YELLOW },
  todayBadgeText: { color: '#D8D9D3', fontSize: 9, fontWeight: '800', letterSpacing: 1 },
  heroAmount: { color: '#FFD940', fontSize: 39, lineHeight: 47, fontWeight: '800', letterSpacing: -1.7, marginTop: 25 },
  heroCaption: { color: '#B3B4AC', fontSize: 12, marginTop: 1 },
  heroDivider: { height: 1, backgroundColor: '#34352E', marginTop: 21, marginBottom: 16 },
  heroBreakdown: { flexDirection: 'row', alignItems: 'center', gap: 24 },
  breakdownItem: { flexDirection: 'row', alignItems: 'center', gap: 9, flex: 1 },
  breakdownIcon: { width: 30, height: 30, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  incomeBreakdownIcon: { backgroundColor: '#1C2A20' },
  expenseBreakdownIcon: { backgroundColor: '#2B201E' },
  heroSmallLabel: { color: '#93958D', fontSize: 10 },
  heroSmallValue: { color: '#F2F2ED', fontSize: 13, fontWeight: '700', marginTop: 4 },
  statsGrid: { flexDirection: 'row', gap: 12, marginTop: 13 },
  statCard: { flex: 1, padding: 16, minHeight: 98, borderRadius: 19, backgroundColor: '#171815', borderWidth: 1, borderColor: '#34352D', shadowColor: '#000000', shadowOpacity: 0.18, shadowRadius: 12, shadowOffset: { width: 0, height: 5 }, elevation: 3 },
  statTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  statLabel: { color: '#92948C', fontSize: 11, fontWeight: '600', flexShrink: 1 },
  statIcon: { width: 28, height: 28, borderRadius: 10, backgroundColor: '#22231F', alignItems: 'center', justifyContent: 'center' },
  statIconAccent: { backgroundColor: YELLOW },
  statValue: { color: '#F3F3EF', fontSize: 20, fontWeight: '700', marginTop: 10 },
  statValueAccent: { color: YELLOW },
  goalCard: { backgroundColor: '#171815', borderRadius: 20, borderWidth: 1, borderColor: '#49401F', padding: 18, marginTop: 13, shadowColor: '#000000', shadowOpacity: 0.2, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 4 },
  goalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  goalTitleGroup: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  goalIcon: { width: 34, height: 34, borderRadius: 12, backgroundColor: '#29271A', alignItems: 'center', justifyContent: 'center' },
  goalTitle: { color: '#F3F3EF', fontSize: 13, fontWeight: '700' },
  goalSubtitle: { color: '#85877F', fontSize: 10, marginTop: 3 },
  goalPercent: { color: YELLOW, fontSize: 16, fontWeight: '800' },
  progressTrack: { height: 8, borderRadius: 5, backgroundColor: '#30312B', marginTop: 17, overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: YELLOW, borderRadius: 4 },
  goalFootnote: { color: '#898B83', fontSize: 10, marginTop: 10 },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 27, marginBottom: 13 },
  sectionTitle: { color: '#F4F4EF', fontSize: 15, fontWeight: '800', letterSpacing: -0.2 },
  textAction: { color: YELLOW, fontSize: 11, fontWeight: '700' },
  quickActions: { flexDirection: 'row', gap: 11 },
  quickActionsTablet: { flexDirection: 'column' },
  actionButton: { flex: 1, minHeight: 62, borderRadius: 17, backgroundColor: '#171815', borderWidth: 1, borderColor: '#30312B', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 9 },
  actionIconIncome: { width: 29, height: 29, borderRadius: 10, backgroundColor: YELLOW, alignItems: 'center', justifyContent: 'center' },
  actionIconExpense: { width: 29, height: 29, borderRadius: 10, backgroundColor: '#272823', alignItems: 'center', justifyContent: 'center' },
  actionLabel: { color: '#F0F0EB', fontSize: 10, fontWeight: '800', flexShrink: 1 },
  actionHint: { color: '#85877F', fontSize: 9, marginTop: 3 },
  listCard: { backgroundColor: '#151613', borderRadius: 18, borderWidth: 1, borderColor: '#272823', paddingHorizontal: 13 },
  entryRow: { minHeight: 64, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#282923' },
  entryActions: { alignItems: 'flex-end', gap: 5, marginLeft: 8 },
  entryActionRow: { flexDirection: 'row', gap: 3 },
  entryIconButton: { width: 30, height: 30, borderRadius: 10, backgroundColor: '#242520', borderWidth: 1, borderColor: '#34352F', alignItems: 'center', justifyContent: 'center' },
  entryGlyph: { width: 36, height: 36, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  incomeGlyph: { backgroundColor: '#1C2A20' },
  expenseGlyph: { backgroundColor: '#2B201E' },
  entryDetails: { flex: 1, marginLeft: 11 },
  entrySource: { color: '#ECECE7', fontSize: 12, fontWeight: '700' },
  entryMeta: { color: '#777971', fontSize: 10, marginTop: 4 },
  entryAmount: { fontSize: 12, fontWeight: '700' },
  incomeText: { color: '#8DD7A1' },
  expenseText: { color: '#F08D83' },
  emptyCard: { alignItems: 'center', padding: 22, borderRadius: 18, backgroundColor: '#151613', borderWidth: 1, borderColor: '#272823' },
  emptyIcon: { width: 42, height: 42, borderRadius: 15, backgroundColor: '#29271A', alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  emptyTitle: { color: '#EDEDE8', fontSize: 13, fontWeight: '700' },
  emptyCopy: { color: '#8B8D85', fontSize: 11, textAlign: 'center', lineHeight: 17, marginTop: 6, maxWidth: 260 },
  privacyNote: { color: '#777971', fontSize: 10, textAlign: 'center', marginTop: 19, marginBottom: 5 },
  bottomBar: { minHeight: 78, backgroundColor: '#10110F', borderTopWidth: 1, borderTopColor: '#2A2B25', alignItems: 'center', paddingTop: 7, paddingBottom: Platform.OS === 'ios' ? 16 : 8 },
  bottomBarContent: { width: '100%', flexDirection: 'row', justifyContent: 'space-around' },
  bottomBarContentTablet: { maxWidth: 840 },
  tabButton: { alignItems: 'center', justifyContent: 'center', gap: 2, minWidth: 72 },
  tabIconWrap: { width: 52, height: 34, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  tabIconWrapActive: { backgroundColor: '#29271A' },
  tabLabel: { color: '#777A74', fontSize: 9, fontWeight: '600' },
  tabLabelActive: { color: YELLOW, fontWeight: '800' },
  pageHeading: { marginBottom: 21, paddingTop: 7 },
  pageEyebrow: { color: YELLOW, fontSize: 9, fontWeight: '800', letterSpacing: 1.6 },
  pageTitle: { color: '#F4F4EF', fontSize: 29, fontWeight: '800', letterSpacing: -0.7, marginTop: 7 },
  pageDescription: { color: '#8E9088', fontSize: 12, lineHeight: 18, marginTop: 6 },
  filterList: { gap: 8, paddingRight: 4, marginBottom: 13 },
  filterChip: { paddingHorizontal: 15, paddingVertical: 9, borderRadius: 18, backgroundColor: '#171815', borderWidth: 1, borderColor: '#30312B' },
  filterChipActive: { backgroundColor: '#302B16', borderColor: '#8A7110' },
  filterChipText: { color: '#A3A49D', fontSize: 10, fontWeight: '700' },
  filterChipTextActive: { color: YELLOW, fontWeight: '800' },
  listSummary: { width: '100%', maxWidth: 900, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', paddingVertical: 18, borderRadius: 18, backgroundColor: '#171815', borderWidth: 1, borderColor: '#34352D', marginBottom: 16 },
  summaryLabel: { color: '#8D8F87', fontSize: 10 },
  summaryAmount: { fontSize: 14, fontWeight: '700', marginTop: 6 },
  summaryDivider: { height: 31, width: 1, backgroundColor: '#30312B' },
  journeyCard: { padding: 16, backgroundColor: '#171815', borderRadius: 19, borderWidth: 1, borderColor: '#35311F', marginBottom: 15 },
  journeyHeading: { flexDirection: 'row', alignItems: 'center', gap: 11, marginBottom: 10 },
  journeyTitleGroup: { flex: 1 },
  journeySessionRow: { minHeight: 54, flexDirection: 'row', alignItems: 'center', backgroundColor: '#10110F', borderWidth: 1, borderColor: '#30312B', borderRadius: 12, paddingLeft: 12, paddingRight: 7, marginBottom: 8 },
  journeySessionInfo: { flex: 1 },
  journeySessionTitle: { color: '#EAEAE5', fontSize: 11, fontWeight: '700' },
  journeySessionMeta: { color: '#92948C', fontSize: 10, marginTop: 4 },
  journeySessionActions: { flexDirection: 'row', gap: 3 },
  cancelEditButton: { height: 40, alignItems: 'center', justifyContent: 'center', marginTop: 8, borderRadius: 12, borderWidth: 1, borderColor: '#34352D' },
  cancelEditText: { color: '#A3A49D', fontSize: 11, fontWeight: '700' },
  reportCard: { width: '100%', maxWidth: 1000, alignSelf: 'center', padding: 20, backgroundColor: '#171815', borderRadius: 21, borderWidth: 1, borderColor: '#34352D', marginBottom: 12, shadowColor: '#000000', shadowOpacity: 0.18, shadowRadius: 12, shadowOffset: { width: 0, height: 5 }, elevation: 3 },
  reportMainLabel: { color: '#969890', fontSize: 11 },
  reportMainValue: { color: YELLOW, fontSize: 26, fontWeight: '800', marginTop: 7, marginBottom: 16 },
  reportLine: { flexDirection: 'row', justifyContent: 'space-between', paddingTop: 12, marginTop: 2, borderTopWidth: 1, borderTopColor: '#2B2C27' },
  reportLabel: { color: '#92948C', fontSize: 11 },
  reportValue: { color: '#E9E9E4', fontSize: 11, fontWeight: '700' },
  chartSectionCaption: { color: '#85877F', fontSize: 10, marginTop: -4, marginBottom: 9 },
  chartCard: { width: '100%', maxWidth: 1000, alignSelf: 'center', padding: 18, backgroundColor: '#151613', borderRadius: 21, borderWidth: 1, borderColor: '#34352D', marginBottom: 13, shadowColor: '#000000', shadowOpacity: 0.18, shadowRadius: 12, shadowOffset: { width: 0, height: 5 }, elevation: 3 },
  chartLegend: { flexDirection: 'row', alignItems: 'center', gap: 17 },
  chartLegendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  chartLegendDot: { width: 7, height: 7, borderRadius: 4 },
  incomeChartDot: { backgroundColor: '#8DD7A1' },
  expenseChartDot: { backgroundColor: '#F08D83' },
  chartLegendText: { color: '#A2A49C', fontSize: 9, fontWeight: '600' },
  chartTapHint: { color: '#74766F', fontSize: 9, marginTop: 13 },
  chartDetails: { backgroundColor: '#201F18', borderWidth: 1, borderColor: '#373323', borderRadius: 13, padding: 11, marginTop: 12 },
  chartDetailsHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  chartDetailsTitle: { color: '#F2F2ED', fontSize: 11, fontWeight: '800', textTransform: 'capitalize' },
  chartDetailsProfit: { color: YELLOW, fontSize: 10, fontWeight: '800' },
  chartDetailsValues: { flexDirection: 'row', flexWrap: 'wrap', gap: 13, marginTop: 7 },
  chartDetailValue: { fontSize: 9, fontWeight: '700' },
  chartPlot: { height: 137, flexDirection: 'row', alignItems: 'stretch', justifyContent: 'space-between', marginTop: 13 },
  chartColumn: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 7 },
  chartBars: { height: 111, width: '76%', flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 3, borderBottomWidth: 1, borderBottomColor: '#33342D' },
  chartBar: { flex: 1, minWidth: 3, borderTopLeftRadius: 5, borderTopRightRadius: 5 },
  incomeChartBar: { backgroundColor: '#8DD7A1' },
  expenseChartBar: { backgroundColor: '#F08D83' },
  chartLabel: { color: '#8E9088', fontSize: 9, fontWeight: '600', textTransform: 'capitalize' },
  chartLabelSelected: { color: YELLOW, fontWeight: '800' },
  reportHint: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 14, borderRadius: 15, backgroundColor: '#201F18', marginTop: 10 },
  reportHintText: { color: '#B3B4AC', fontSize: 11, lineHeight: 17, flex: 1 },
  settingsCard: { width: '100%', maxWidth: 820, alignSelf: 'center', backgroundColor: '#171815', borderRadius: 21, borderWidth: 1, borderColor: '#34352D', padding: 19, marginBottom: 14, shadowColor: '#000000', shadowOpacity: 0.18, shadowRadius: 12, shadowOffset: { width: 0, height: 5 }, elevation: 3 },
  settingsHeading: { flexDirection: 'row', alignItems: 'center', gap: 11, marginBottom: 22 },
  settingsTitle: { color: '#F0F0EB', fontSize: 13, fontWeight: '700' },
  settingsDescription: { color: '#898B83', fontSize: 10, marginTop: 4 },
  profilePhotoRow: { flexDirection: 'row', alignItems: 'center', gap: 16, marginBottom: 5 },
  profilePhoto: { width: 82, height: 82, borderRadius: 41, borderWidth: 2, borderColor: YELLOW },
  profilePhotoPlaceholder: { width: 82, height: 82, borderRadius: 41, backgroundColor: '#29271A', borderWidth: 1, borderColor: '#51451E', alignItems: 'center', justifyContent: 'center' },
  profilePhotoActions: { flex: 1, gap: 8 },
  photoButton: { height: 42, borderRadius: 13, backgroundColor: YELLOW, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  photoButtonText: { color: '#11120F', fontSize: 11, fontWeight: '800' },
  removePhotoButton: { height: 34, borderRadius: 11, borderWidth: 1, borderColor: '#4A332F', alignItems: 'center', justifyContent: 'center' },
  removePhotoText: { color: '#F08D83', fontSize: 10, fontWeight: '700' },
  inputLabel: { color: '#969890', fontSize: 9, fontWeight: '800', letterSpacing: 1.1, marginTop: 15, marginBottom: 8 },
  profileInput: { height: 49, borderRadius: 13, backgroundColor: '#10110F', borderWidth: 1, borderColor: '#33342D', paddingHorizontal: 13, color: '#F5F5EF', fontSize: 13, fontWeight: '600' },
  fuelOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  fuelOption: { paddingHorizontal: 12, paddingVertical: 9, borderRadius: 18, backgroundColor: '#10110F', borderWidth: 1, borderColor: '#30312B' },
  fuelOptionActive: { backgroundColor: '#302B16', borderColor: '#8A7110' },
  fuelOptionText: { color: '#A3A49D', fontSize: 10, fontWeight: '600' },
  fuelOptionTextActive: { color: YELLOW, fontWeight: '800' },
  categorySection: { marginBottom: 18 },
  categoryTitle: { color: YELLOW, fontSize: 9, fontWeight: '800', letterSpacing: 1.2, marginBottom: 7 },
  categoryRow: { minHeight: 46, flexDirection: 'row', alignItems: 'center', backgroundColor: '#10110F', borderWidth: 1, borderColor: '#30312B', borderRadius: 12, paddingHorizontal: 11, marginBottom: 7 },
  categoryName: { flex: 1, color: '#EAEAE5', fontSize: 12, fontWeight: '700' },
  categoryAction: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginLeft: 4 },
  categoryEditInput: { flex: 1, height: 38, color: '#F5F5EF', fontSize: 12, fontWeight: '700' },
  categoryAddRow: { flexDirection: 'row', gap: 8, marginTop: 2 },
  categoryAddInput: { flex: 1, height: 44, borderRadius: 12, backgroundColor: '#10110F', borderWidth: 1, borderColor: '#30312B', paddingHorizontal: 12, color: '#F5F5EF', fontSize: 12 },
  categoryAddButton: { width: 44, height: 44, borderRadius: 12, backgroundColor: YELLOW, alignItems: 'center', justifyContent: 'center' },
  moneyInputWrap: { height: 49, borderRadius: 13, backgroundColor: '#10110F', borderWidth: 1, borderColor: '#33342D', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 13 },
  currencyPrefix: { color: YELLOW, fontSize: 14, fontWeight: '700', marginRight: 9 },
  moneyInput: { flex: 1, color: '#F5F5EF', fontSize: 15, fontWeight: '600' },
  saveGoalButton: { height: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: YELLOW, marginTop: 13 },
  saveGoalText: { color: '#11120F', fontSize: 12, fontWeight: '800' },
  workInputGrid: { flexDirection: 'row', gap: 10 },
  workInputWrap: { flex: 1 },
  workInput: { height: 49, borderRadius: 13, backgroundColor: '#10110F', borderWidth: 1, borderColor: '#33342D', paddingHorizontal: 13, color: '#F5F5EF', fontSize: 15, fontWeight: '600' },
  exportGrid: { flexDirection: 'row', gap: 10 },
  exportButton: { flex: 1, height: 48, borderRadius: 13, backgroundColor: '#282923', borderWidth: 1, borderColor: '#3A3B34', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  exportButtonText: { color: '#F2F2ED', fontSize: 10, fontWeight: '700' },
  settingsFootnote: { flexDirection: 'row', gap: 9, padding: 14, backgroundColor: '#151613', borderRadius: 15, marginTop: 14 },
  settingsFootnoteText: { color: '#92948C', fontSize: 10, lineHeight: 16, flex: 1 },
  versionText: { color: '#666861', textAlign: 'center', fontSize: 9, letterSpacing: 1.2, marginTop: 28 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.68)', justifyContent: 'flex-end' },
  modalDismissArea: { flex: 1 },
  modalSheet: { backgroundColor: '#171815', borderTopLeftRadius: 27, borderTopRightRadius: 27, paddingHorizontal: 21, paddingTop: 10, paddingBottom: Platform.OS === 'ios' ? 34 : 24, borderWidth: 1, borderColor: '#32332D' },
  modalHandle: { width: 38, height: 4, borderRadius: 2, backgroundColor: '#4A4B44', alignSelf: 'center', marginBottom: 19 },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 17 },
  modalEyebrow: { color: YELLOW, fontSize: 9, fontWeight: '800', letterSpacing: 1.5 },
  modalTitle: { color: '#F4F4EF', fontSize: 21, fontWeight: '800', marginTop: 5 },
  closeButton: { width: 34, height: 34, borderRadius: 12, backgroundColor: '#272823', alignItems: 'center', justifyContent: 'center' },
  typeSwitch: { flexDirection: 'row', backgroundColor: '#10110F', borderRadius: 13, padding: 4, marginBottom: 4 },
  typeOption: { flex: 1, alignItems: 'center', justifyContent: 'center', height: 36, borderRadius: 10 },
  typeOptionActiveIncome: { backgroundColor: '#293124' },
  typeOptionActiveExpense: { backgroundColor: '#302321' },
  typeOptionText: { color: '#898B83', fontSize: 11, fontWeight: '700' },
  typeTextActiveIncome: { color: '#91D7A2' },
  typeTextActiveExpense: { color: '#F18C83' },
  amountInputWrap: { height: 57, flexDirection: 'row', alignItems: 'center', backgroundColor: '#10110F', borderRadius: 14, borderWidth: 1, borderColor: '#34352E', paddingHorizontal: 14 },
  amountPrefix: { color: YELLOW, fontSize: 15, fontWeight: '800', marginRight: 10 },
  amountInput: { flex: 1, color: '#F4F4EF', fontSize: 22, fontWeight: '700' },
  sourceList: { gap: 8, paddingRight: 4 },
  sourceChip: { paddingHorizontal: 12, paddingVertical: 9, borderRadius: 20, backgroundColor: '#10110F', borderWidth: 1, borderColor: '#30312B' },
  sourceChipActive: { backgroundColor: '#302B16', borderColor: '#8A7110' },
  sourceChipText: { color: '#A3A49D', fontSize: 10, fontWeight: '600' },
  sourceChipTextActive: { color: YELLOW },
  optionalLabel: { color: '#686A63', fontWeight: '500' },
  noteInput: { height: 46, borderRadius: 13, backgroundColor: '#10110F', borderWidth: 1, borderColor: '#30312B', paddingHorizontal: 13, color: '#F2F2ED', fontSize: 12 },
  submitButton: { height: 50, borderRadius: 14, backgroundColor: YELLOW, alignItems: 'center', justifyContent: 'center', marginTop: 20 },
  submitButtonExpense: { backgroundColor: '#F2F2ED' },
  submitButtonDisabled: { opacity: 0.7 },
  submitButtonText: { color: '#11120F', fontSize: 12, fontWeight: '800' },
});
