import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SegmentedTabs } from '../../components/SegmentedTabs';
import { useFocusEffect } from '@react-navigation/native';
import Svg, { Circle } from 'react-native-svg';
import DateTimePicker, { DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { Screen } from '../../components/Screen';
import { radius, spacing, typography } from '../../design/tokens';
import { useAppContext } from '../../state/AppContext';
import {
  getCravingSuggestions,
  getEatingOutSuggestions,
  getNutritionExperience,
  getNutritionPattern,
  getWhatCanIEatNow,
  logNutritionEvent,
  logWater,
  NutritionRecommendationItem,
  NutritionRecommendationResponse,
  NutritionExperience,
  NutritionMeal,
} from '../../services/nutritionExperienceService';
import { nutritionDate, subscribeToNutritionDay } from '../../utils/nutritionDate';
import { classifyNutritionLoadError, nutritionLoadCopy, NutritionLoadState } from '../../services/nutritionLoadState';
import { useCanonicalHealthSyncCoordinator } from '../../services/canonicalHealthSyncCoordinator';
import { notifyCareProjectionChanged } from '../../services/careRefreshEvents';

const C = { bg: '#07070B', card: '#111117', raised: '#181820', line: '#272733', text: '#F3F2FA', muted: '#898899', blue: '#43C4FA', green: '#4BE38A', yellow: '#FFC229', purple: '#A985FF' };
const fmt = (value: number | null) => value == null ? '—' : Math.round(value).toLocaleString('en-IN');
const formatPublishedNumber = (value: number | null | undefined) => value == null || !Number.isFinite(value)
  ? 'Not reported'
  : new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 }).format(value);
const formatNutrient = (value: number | null | undefined, unit: 'kcal' | 'g') => {
  const formatted = formatPublishedNumber(value);
  return formatted === 'Not reported' ? formatted : `${formatted} ${unit}`;
};
const servingText = (value: string | null | undefined) => value?.trim() || 'Not reported';
const ratio = (value: number, target: number | null) => target && target > 0 ? Math.max(0, Math.min(1, value / target)) : 0;
const day = () => new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', timeZone: 'Asia/Kolkata' });
const isoDay = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const dayOfMonth = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${dayOfMonth}`;
};

type RecommendationMode = 'what-can-eat-now' | 'eating-out' | 'craving' | null;
type PendingRecommendationEvent = {
  item: NutritionRecommendationItem;
  mealKey: string;
};

export const NutritionExperienceScreen = () => {
  const { authSession } = useAppContext();
  const { refreshStarOrbSnapshot } = useCanonicalHealthSyncCoordinator();
  const [data, setData] = React.useState<NutritionExperience | null>(null);
  const [pattern, setPattern] = React.useState<Awaited<ReturnType<typeof getNutritionPattern>> | null>(null);
  const [tab, setTab] = React.useState<'today' | 'pattern'>('today');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [loadState, setLoadState] = React.useState<NutritionLoadState>('LOADING');
  const [selected, setSelected] = React.useState<NutritionMeal | null>(null);
  const [pendingChoiceId, setPendingChoiceId] = React.useState<string | null>(null);
  const [recommendationMode, setRecommendationMode] = React.useState<RecommendationMode>(null);
  const [recommendations, setRecommendations] = React.useState<NutritionRecommendationResponse | null>(null);
  const [recommendationError, setRecommendationError] = React.useState<string | null>(null);
  const [recommendationLoading, setRecommendationLoading] = React.useState(false);
  const [craving, setCraving] = React.useState('sweet');
  const [activeCuisine, setActiveCuisine] = React.useState('north indian');
  const [pendingRecommendation, setPendingRecommendation] = React.useState<PendingRecommendationEvent | null>(null);
  const [selectedDate, setSelectedDate] = React.useState(() => nutritionDate());
  const viewingToday = React.useRef(true);
  const [showCalendar, setShowCalendar] = React.useState(false);
  const [draftDate, setDraftDate] = React.useState(() => new Date());
  const [showWater, setShowWater] = React.useState(false);
  const [waterAmount, setWaterAmount] = React.useState(.25);
  const [customWaterMl, setCustomWaterMl] = React.useState('');
  const [waterError, setWaterError] = React.useState<string | null>(null);
  const cacheKey = React.useMemo(() => authSession
    ? `@fiteatsy/nutrition-experience-v1:${authSession.accountId}:${selectedDate}`
    : null, [authSession, selectedDate]);
  const refresh = React.useCallback(async () => {
    setError(null);
    setData(null);
    setLoadState('LOADING');
    if (cacheKey) {
      const cached = await AsyncStorage.getItem(cacheKey).catch(() => null);
      if (cached) {
        try { setData(JSON.parse(cached) as NutritionExperience); } catch { /* Ignore malformed cache. */ }
      }
    }
    try {
      const next = await getNutritionExperience(selectedDate);
      setData(next);
      if (cacheKey) await AsyncStorage.setItem(cacheKey, JSON.stringify(next));
      setLoadState('READY');
    } catch (e) {
      setLoadState(classifyNutritionLoadError(e));
      setError(e instanceof Error ? e.message : "Nutrition couldn't be loaded. Please try again.");
    }
  }, [cacheKey, selectedDate]);
  useFocusEffect(React.useCallback(() => {
    const today = nutritionDate();
    if (viewingToday.current && selectedDate !== today) setSelectedDate(today);
    else void refresh();
  }, [refresh, selectedDate]));
  React.useEffect(() => subscribeToNutritionDay((today) => {
    if (viewingToday.current) {
      setSelectedDate(today);
      setPattern(null);
    }
  }), []);

  const loadRecommendations = React.useCallback(async (
    mode: RecommendationMode,
    date: string,
    mealKey?: string,
    selection?: { cuisine?: string; craving?: string },
  ) => {
    if (!mode) return;
    setRecommendationLoading(true);
    setRecommendationError(null);
    try {
      if (mode === 'what-can-eat-now') {
        setRecommendations(await getWhatCanIEatNow(mealKey, date));
      } else if (mode === 'eating-out') {
        setRecommendations(await getEatingOutSuggestions({ mealKey, date, cuisine: selection?.cuisine ?? activeCuisine }));
      } else {
        setRecommendations(await getCravingSuggestions({ mealKey, date, craving: selection?.craving ?? craving }));
      }
    } catch (e) {
      setRecommendations(null);
      setRecommendationError(e instanceof Error ? e.message : 'Unable to load recommendations.');
    } finally {
      setRecommendationLoading(false);
    }
  }, [activeCuisine, craving]);

  const openRecommendation = (mode: RecommendationMode, mealKey?: string) => {
    const currentDate = data?.selectedDate ?? selectedDate;
    setRecommendationError(null);
    setRecommendations(null);
    setRecommendationMode(mode);
    void loadRecommendations(mode, currentDate, mealKey);
  };

  const queueRecommendation = (item: NutritionRecommendationItem, mealKey: string) => {
    if (!data || selectedDate !== nutritionDate()) return;
    setPendingRecommendation({ item, mealKey });
  };

  const confirmRecommendation = async () => {
    if (!data || !pendingRecommendation) return;
    setBusy(true);
    try {
      const isApproved = pendingRecommendation.item.recommendationMode === 'approved';
      setData(await logNutritionEvent({
        planId: data.plan.id,
        versionId: data.version.id,
        mealKey: pendingRecommendation.mealKey,
        state: isApproved ? 'CONSUMED_APPROVED' : 'CONSUMED_OUT_OF_PLAN',
        optionId: isApproved ? pendingRecommendation.item.id ?? null : null,
        mealName: pendingRecommendation.item.mealName,
        calories: pendingRecommendation.item.approxKcal,
        proteinGrams: pendingRecommendation.item.proteinGrams,
        carbsGrams: pendingRecommendation.item.carbsGrams,
        fatGrams: pendingRecommendation.item.fatGrams,
        fibreGrams: pendingRecommendation.item.fibreGrams,
        consumedAtISO: new Date().toISOString(),
      }));
      void refreshStarOrbSnapshot();
      notifyCareProjectionChanged();
      setPendingRecommendation(null);
      setRecommendationMode(null);
      setRecommendations(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to log this recommendation.');
    } finally {
      setBusy(false);
    }
  };

  const updateMeal = async (meal: NutritionMeal, state: 'PENDING' | 'CONSUMED_APPROVED' | 'SKIPPED', option?: NutritionMeal['options'][number]) => {
    if (!data) return;
    setBusy(true);
    try { setData(await logNutritionEvent({ planId: data.plan.id, versionId: data.version.id, mealKey: meal.key, state, optionId: option?.id ?? null, mealName: option?.meal ?? null, calories: option?.approxKcal ?? null, proteinGrams: option?.proteinGrams ?? null, carbsGrams: option?.carbsGrams ?? null, fatGrams: option?.fatGrams ?? null, fibreGrams: option?.fibreGrams ?? null })); void refreshStarOrbSnapshot(); notifyCareProjectionChanged(); setSelected(null); }
    catch (e) { setError(e instanceof Error ? e.message : 'Unable to update this meal.'); }
    finally { setBusy(false); }
  };

  if (!data && !error) return <Screen contentStyle={styles.center}><ActivityIndicator color={C.blue} /></Screen>;
  if (!data) {
    const copy = nutritionLoadCopy(loadState as Exclude<NutritionLoadState, 'LOADING' | 'READY'>);
    return <Screen contentStyle={styles.screen}><Text style={styles.title}>Nutrition</Text><View style={styles.card}><Text style={styles.section}>{copy.title}</Text><Text style={styles.body}>{copy.message}</Text>{copy.retryable ? <Pressable accessibilityRole="button" onPress={() => void refresh()}><Text style={styles.blue}>Try again</Text></Pressable> : null}</View></Screen>;
  }
  const pending = data.meals.filter(meal => meal.state === 'PENDING').length;
  const isReadOnly = data.delivery?.readOnly === true;
  const hasRecommendationContext = data.meals.length > 0;
  const isToday = selectedDate === nutritionDate();
  const selectedLabel = isToday ? `Today, ${day()}` : new Date(`${selectedDate}T00:00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  const onDateChange = (_event: DateTimePickerEvent, value?: Date) => { if (value) setDraftDate(value); };
  const saveWater = async () => {
    const parsedCustomMl = customWaterMl.trim() ? Number(customWaterMl) : null;
    const waterMl = parsedCustomMl == null ? Math.round(waterAmount * 1000) : Math.round(parsedCustomMl);
    if (!Number.isFinite(waterMl) || waterMl <= 0 || waterMl > 5000) {
      setWaterError('Enter a water amount between 1 and 5,000 ml.');
      return;
    }
    setBusy(true); setWaterError(null);
    try { setData(await logWater({ planId: data.plan.id, versionId: data.version.id, waterMl })); void refreshStarOrbSnapshot(); notifyCareProjectionChanged(); setShowWater(false); setCustomWaterMl(''); }
    catch { setWaterError('Unable to add water. Please try again.'); }
    finally { setBusy(false); }
  };

  return <Screen scroll contentStyle={styles.screen}>
    {error && data ? <View accessibilityLiveRegion="polite" style={styles.cachedBanner}><Ionicons name="cloud-offline-outline" size={18} color={C.yellow}/><Text style={[styles.muted, styles.flex]}>Showing saved Nutrition data. We’ll refresh it when the connection returns.</Text><Pressable accessibilityRole="button" onPress={() => void refresh()}><Text style={styles.blue}>Retry</Text></Pressable></View> : null}
    <View style={styles.topRow}><View style={styles.tabs}><SegmentedTabs tabs={isReadOnly ? [{ key: 'today', label: "Consultant Plan" }] : [{ key: 'today', label: "Today's Plan" }, { key: 'pattern', label: 'My Pattern' }]} value={tab} onChange={(next) => { setTab(next); if (next === 'pattern' && !pattern) void getNutritionPattern(selectedDate).then(setPattern); }} /></View>{!isReadOnly ? <Pressable accessibilityRole="button" accessibilityLabel="Select Nutrition date" onPress={() => { setDraftDate(new Date(`${selectedDate}T12:00:00`)); setShowCalendar(true); }} style={styles.calendar}><Ionicons name="calendar-outline" size={20} color={C.text} /></Pressable> : null}</View>
    <Text style={styles.date}>{selectedLabel}</Text>
    <Modal visible={showCalendar} transparent animationType="slide" onRequestClose={() => setShowCalendar(false)}><Pressable style={styles.backdrop} onPress={() => setShowCalendar(false)}><Pressable style={styles.pickerSheet} onPress={() => undefined}><View style={styles.sheetHandle} /><View style={styles.sheetHeader}><Pressable onPress={() => setShowCalendar(false)}><Text style={styles.sheetCancel}>Cancel</Text></Pressable><Text style={styles.sheetTitle}>Select date</Text><Pressable onPress={() => { const nextDate = isoDay(draftDate); viewingToday.current = nextDate === nutritionDate(); setSelectedDate(nextDate); setPattern(null); setShowCalendar(false); }}><Text style={styles.sheetDone}>Done</Text></Pressable></View><DateTimePicker value={draftDate} mode="date" display="inline" maximumDate={new Date()} onChange={onDateChange} themeVariant="dark" /></Pressable></Pressable></Modal>
    {tab === 'pattern' ? <Pattern pattern={pattern} /> : <>
      {data.consultantNote ? <View style={styles.consultant}><View style={styles.info}><Ionicons name="information-circle-outline" size={25} color={C.blue} /></View><View style={styles.flex}><Text style={styles.consultantLabel}>FROM YOUR CONSULTANT</Text><Text style={styles.consultantText}>{data.consultantNote}</Text></View></View> : null}
      <View style={styles.planStrip}><View style={styles.pill}><Text style={styles.pillText}>Active plan</Text></View><Text style={styles.muted}>·</Text><Text numberOfLines={1} style={[styles.muted, styles.flex]}>{data.version.content.nutritionSnapshot.programmeName}</Text><Text style={styles.muted}>v{data.version.versionNumber}</Text></View>
      {data.delivery?.source === 'EXTERNAL_CONSULTANT' && !isReadOnly ? <View style={styles.balance}><Text style={styles.balanceBody}>This plan is published by your connected consultant. Your meal and water logs are recorded separately and never change the approved plan.</Text></View> : null}
      <Summary data={data} />
      <View style={styles.twoCol}>
        <View style={[styles.card, styles.metric]}><Text style={[styles.label, styles.blue]}>WATER</Text><Text style={styles.value}>{data.water.litres.toFixed(1)} <Text style={styles.unit}>/ {data.water.targetLitres ?? '—'} L</Text></Text><Progress value={ratio(data.water.litres, data.water.targetLitres)} color={C.blue} /><Pressable disabled={busy || !isToday || isReadOnly} onPress={() => { setWaterError(null); setShowWater(true); }} style={[styles.waterButton, (!isToday || isReadOnly) && styles.disabled]}><Text style={styles.waterText}>{isReadOnly ? 'Consultant plan' : isToday ? '+ Add water' : 'History is read-only'}</Text></Pressable>{waterError ? <Text style={styles.errorText}>{waterError}</Text> : null}</View>
        <View style={[styles.card, styles.metric]}><Text style={styles.label}>MEALS LOGGED</Text><Text style={styles.value}>{data.mealsFollowed} <Text style={styles.unit}>of {data.mealCount}</Text></Text><View style={styles.dots}>{data.meals.map(meal => <View key={meal.key} style={[styles.dot, { backgroundColor: meal.state === 'CONSUMED_APPROVED' ? C.green : meal.state === 'CONSUMED_OUT_OF_PLAN' || meal.state === 'SKIPPED' ? C.yellow : C.line }]} />)}</View><Text style={styles.muted}>{pending} pending{data.skippedCount ? ` · ${data.skippedCount} skipped` : ''}{data.outOfPlanCount ? ` · ${data.outOfPlanCount} out of plan` : ''}</Text></View>
      </View>
      <Text style={styles.section}>TODAY'S MEALS</Text>
      {data.meals.map(meal => <Meal key={meal.key} meal={meal} busy={busy || !isToday || isReadOnly} onChoose={() => { setPendingChoiceId(meal.selectedOptionId); setSelected(meal); }} onLog={(option) => void updateMeal(meal, 'CONSUMED_APPROVED', option)} onSkip={() => Alert.alert('Skip this meal?', 'You can undo this later.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Skip meal', style: 'destructive', onPress: () => void updateMeal(meal, 'SKIPPED') }])} onUndo={() => void updateMeal(meal, 'PENDING', meal.options.find((option) => option.id === meal.selectedOptionId) ?? meal.options[0])} />)}
      {!isReadOnly ? <QuickActions
        onOpenRecommendation={isToday && hasRecommendationContext ? () => openRecommendation('what-can-eat-now') : undefined}
        onOpenEatingOut={isToday && hasRecommendationContext ? () => openRecommendation('eating-out') : undefined}
        onOpenCraving={isToday && hasRecommendationContext ? () => openRecommendation('craving') : undefined}
      /> : null}
      <Balance data={data} />
      <Modal visible={selected != null} transparent animationType="slide" onRequestClose={() => setSelected(null)}><View style={styles.backdrop}><View style={styles.modal}><Text style={styles.modalTitle}>Choose your {selected?.label}</Text><Text style={styles.secondaryText}>Choose 1 of 5 Consultant-approved options</Text><ScrollView style={styles.optionsScroll} contentContainerStyle={styles.options} showsVerticalScrollIndicator>{selected?.options.map(option => { const checked = pendingChoiceId === option.id; return <Pressable accessibilityRole="radio" accessibilityState={{ checked }} key={`${selected.key}-${option.id ?? option.slot}`} disabled={busy} onPress={() => setPendingChoiceId(option.id ?? null)} style={[styles.option, checked && styles.optionSelected]}><View style={styles.between}><Text style={[styles.optionName, styles.flex]}>{option.meal?.trim() || 'Food name unavailable'}</Text><Ionicons name={checked ? 'radio-button-on' : 'radio-button-off'} size={20} color={checked ? C.blue : C.muted} /></View><Text style={styles.secondaryText}>Serving: {servingText(option.portion)}</Text>{option.components?.length ? <View style={styles.componentList}><Text style={styles.optionSectionLabel}>Ingredients</Text>{option.components.map((component) => <IngredientRow key={component.id ?? `${component.name}-${component.serving}`} component={component} />)}</View> : null}<NutrientGrid option={option} /></Pressable>; })}</ScrollView><Pressable disabled={busy || !pendingChoiceId || !selected} onPress={() => { const option = selected?.options.find((item) => item.id === pendingChoiceId); if (selected && option) void updateMeal(selected, 'PENDING', option); }} style={[styles.primary, (!pendingChoiceId || busy) && styles.disabled]}><Text style={styles.primaryText}>Confirm</Text></Pressable><Pressable onPress={() => setSelected(null)} style={styles.cancel}><Text style={styles.body}>Cancel</Text></Pressable></View></View></Modal>
      <Modal visible={showWater} transparent animationType="slide" onRequestClose={() => setShowWater(false)}><Pressable style={styles.backdrop} onPress={() => setShowWater(false)}><Pressable style={styles.pickerSheet} onPress={() => undefined}><View style={styles.sheetHandle} /><View style={styles.sheetHeader}><Pressable onPress={() => setShowWater(false)}><Text style={styles.sheetCancel}>Cancel</Text></Pressable><Text style={styles.sheetTitle}>Add water</Text><View style={styles.sheetHeaderSpacer} /></View><Text style={styles.waterPrompt}>How much water did you drink?</Text><View style={styles.waterAmounts}>{[.25, .5, .75, 1].map(amount => <Pressable key={amount} onPress={() => { setWaterAmount(amount); setCustomWaterMl(''); }} style={[styles.waterAmount, !customWaterMl && waterAmount === amount && styles.waterAmountActive]}><Text style={[styles.waterAmountText, !customWaterMl && waterAmount === amount && styles.waterAmountTextActive]}>{amount < 1 ? `${amount * 1000} ml` : '1 L'}</Text></Pressable>)}</View><TextInput accessibilityLabel="Custom water amount in millilitres" keyboardType="number-pad" value={customWaterMl} onChangeText={setCustomWaterMl} placeholder="Custom amount (ml)" placeholderTextColor={C.muted} style={styles.waterInput}/><Pressable disabled={busy} onPress={() => void saveWater()} style={[styles.saveWater, busy && styles.disabled]}><Text style={styles.saveWaterText}>{busy ? 'Adding…' : 'Add water'}</Text></Pressable></Pressable></Pressable></Modal>
      <RecommendationModal
        visible={Boolean(recommendationMode)}
        mode={recommendationMode}
        recommendations={recommendations}
        loading={recommendationLoading}
        error={recommendationError}
        activeCuisine={activeCuisine}
        craving={craving}
        busy={busy}
        onClose={() => { setRecommendationMode(null); setRecommendations(null); }}
        onCuisine={(cuisine) => {
          setActiveCuisine(cuisine);
          void loadRecommendations('eating-out', data.selectedDate, undefined, { cuisine });
        }}
        onCraving={(type) => {
          setCraving(type);
          void loadRecommendations('craving', data.selectedDate, undefined, { craving: type });
        }}
        onChoose={(item, mealKey) => queueRecommendation(item, mealKey)}
      />
      <Modal visible={Boolean(pendingRecommendation)} transparent animationType="slide" onRequestClose={() => setPendingRecommendation(null)}><View style={styles.backdrop}><View style={styles.pickerSheet}><View style={styles.sheetHandle} /><Text style={styles.modalTitle}>Confirm logging</Text><Text style={styles.optionName}>{pendingRecommendation?.item.mealName}</Text><Text style={styles.muted}>Portion: {pendingRecommendation?.item.portion}</Text><Text style={styles.muted}>Type: {pendingRecommendation?.item.recommendationMode === 'approved' ? 'Approved meal' : 'Out-of-plan'}</Text><Text style={styles.muted}>Macros: kcal {pendingRecommendation?.item.approxKcal ?? '—'} / P {pendingRecommendation?.item.proteinGrams ?? '—'}g / C {pendingRecommendation?.item.carbsGrams ?? '—'}g / F {pendingRecommendation?.item.fatGrams ?? '—'}g / Fibre {pendingRecommendation?.item.fibreGrams ?? '—'}g</Text><Pressable disabled={busy} onPress={() => void confirmRecommendation()} style={[styles.primary, { marginTop: 12 }, busy && styles.disabled]}><Text style={styles.primaryText}>{busy ? 'Logging…' : 'I ate this'}</Text></Pressable><Pressable onPress={() => setPendingRecommendation(null)} style={[styles.cancel, { marginTop: 8 }]}><Text style={styles.body}>Cancel</Text></Pressable></View></View></Modal>
    </>}
  </Screen>;
};

const Progress = ({ value, color }: { value: number; color: string }) => <View style={styles.track}><View style={[styles.fill, { width: `${value * 100}%`, backgroundColor: color }]} /></View>;

const Summary = ({ data }: { data: NutritionExperience }) => {
  const day = () => new Date(`${data.selectedDate}T00:00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
  const targets = data.version.content.dailyTargets;
  const circumference = 2 * Math.PI * 52;
  const rows = [
    ['Protein', data.totals.protein, targets.protein, C.green],
    ['Carbs', data.totals.carbs, data.remaining.carbs == null ? null : data.totals.carbs + data.remaining.carbs, C.yellow],
    ['Fat', data.totals.fat, data.remaining.fat == null ? null : data.totals.fat + data.remaining.fat, C.purple],
    ['Fibre', data.totals.fibre, data.remaining.fibre == null ? null : data.totals.fibre + data.remaining.fibre, C.blue]
  ] as const;
  return <View style={[styles.card, styles.summary]}><View style={styles.between}><Text style={styles.label}>TODAY'S NUTRITION</Text><Text style={styles.muted}>{day()}</Text></View><View style={styles.summaryBody}><View style={styles.ring}><Svg width={132} height={132} viewBox="0 0 120 120"><Circle cx="60" cy="60" r="52" stroke={C.line} strokeWidth="10" fill="none" /><Circle cx="60" cy="60" r="52" stroke={C.green} strokeWidth="10" fill="none" strokeLinecap="round" strokeDasharray={circumference} strokeDashoffset={circumference * (1 - ratio(data.totals.calories, targets.calories))} transform="rotate(-90 60 60)" /></Svg><View style={styles.ringText}><Text style={styles.kcal}>{fmt(data.totals.calories)}</Text><Text style={styles.muted}>of {fmt(targets.calories)} kcal</Text><Text style={styles.remaining}>{fmt(data.remaining.calories)} remaining</Text></View></View><View style={styles.macros}>{rows.map(([label, value, target, color]) => <View key={label} style={styles.macro}><View style={styles.between}><Text style={styles.macroLabel}>{label}</Text><Text style={[styles.macroValue, { color }]}>{fmt(value)}/{fmt(target)}g</Text></View><Progress value={ratio(value, target)} color={color} /></View>)}</View></View></View>;
};

const QuickActions = ({ onOpenRecommendation, onOpenEatingOut, onOpenCraving }: {
  onOpenRecommendation?: () => void;
  onOpenEatingOut?: () => void;
  onOpenCraving?: () => void;
}) => <View style={styles.quickActions}>
  <QuickAction label="What can I eat now?" icon="add-circle-outline" color={C.green} onPress={onOpenRecommendation} />
  <QuickAction label="Eating Out" icon="calendar-outline" color={C.purple} onPress={onOpenEatingOut} />
  <QuickAction label="Craving something?" icon="bulb-outline" color={C.yellow} onPress={onOpenCraving} />
</View>;

const QuickAction = ({ label, icon, color, onPress }: { label: string; icon: React.ComponentProps<typeof Ionicons>['name']; color: string; onPress?: () => void }) => <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={!onPress} onPress={onPress} style={[styles.quickActionCard, !onPress && styles.disabled]}><View style={[styles.quickActionIcon, { backgroundColor: `${color}14` }]}><Ionicons name={icon} size={25} color={color} /></View><Text style={styles.quickActionText}>{label}</Text></Pressable>;

const Balance = ({ data }: { data: NutritionExperience }) => {
  const needs = [['protein', data.remaining.protein], ['fibre', data.remaining.fibre]].filter(([, v]) => typeof v === 'number' && v > 0).map(([name]) => name);
  return <View style={styles.balance}><View style={styles.balanceIcon}><Ionicons name="git-compare-outline" size={25} color={C.green} /></View><View style={styles.flex}><Text style={styles.balanceTitle}>Balance My Day</Text><Text style={styles.balanceBody}>{needs.length ? `${needs.join(' and ')} still ${needs.length > 1 ? 'need' : 'needs'} attention for the rest of your day.` : 'Your logged nutrition is currently balanced against today’s plan.'}</Text>{data.meals.some(meal => meal.state === 'PENDING') ? <Text style={styles.balanceBody}>Your remaining meals are ranked against today’s actual intake and published targets.</Text> : null}</View></View>;
};

const RecommendationModal = ({
  visible,
  mode,
  recommendations,
  loading,
  error,
  activeCuisine,
  craving,
  busy,
  onClose,
  onCuisine,
  onCraving,
  onChoose,
}: {
  visible: boolean;
  mode: RecommendationMode;
  recommendations: NutritionRecommendationResponse | null;
  loading: boolean;
  error: string | null;
  activeCuisine: string;
  craving: string;
  busy: boolean;
  onClose: () => void;
  onCuisine: (cuisine: string) => void;
  onCraving: (craving: string) => void;
  onChoose: (item: NutritionRecommendationItem, mealKey: string) => void;
}) => <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}><View style={styles.backdrop}><View style={styles.modal}><Text style={styles.modalTitle}>{mode === 'what-can-eat-now' ? 'What can I eat now' : mode === 'eating-out' ? 'Eating Out' : 'Craving Suggestions'}</Text>{recommendations ? <Text style={styles.sheetContext}>{recommendations.mealLabel} · {recommendations.mealWindow}</Text> : null}{error ? <Text style={styles.errorText}>{error}</Text> : null}{mode === 'eating-out' ? <ScrollView horizontal style={styles.rowScroll} contentContainerStyle={styles.rowScrollContent}>{['north indian', 'south indian', 'chinese', 'continental', 'fast food'].map(cuisine => <Pressable key={cuisine} onPress={() => onCuisine(cuisine)} style={[styles.chip, activeCuisine === cuisine && styles.chipActive]}><Text style={styles.chipText}>{cuisine}</Text></Pressable>)}</ScrollView> : null}{mode === 'craving' ? <ScrollView horizontal style={styles.rowScroll} contentContainerStyle={styles.rowScrollContent}>{['sweet', 'salty', 'crunchy', 'spicy'].map(type => <Pressable key={type} onPress={() => onCraving(type)} style={[styles.chip, craving === type && styles.chipActive]}><Text style={styles.chipText}>{type}</Text></Pressable>)}</ScrollView> : null}{loading ? <ActivityIndicator color={C.blue} style={{ marginVertical: spacing.md }} /> : <ScrollView contentContainerStyle={styles.options}>{recommendations?.recommendations.length ? recommendations.recommendations.map(item => <Pressable key={`${item.slot}-${item.id ?? item.mealName}`} disabled={busy} onPress={() => onChoose(item, recommendations.mealKey)} style={styles.option}><View style={styles.between}><Text style={[styles.optionName, styles.flex]}>{item.mealName}</Text><Text style={[styles.sourceBadge, item.recommendationMode === 'approved' ? styles.approvedBadge : styles.guidanceBadge]}>{item.recommendationMode === 'approved' ? 'Approved' : 'Reviewed guidance'}</Text></View><Text style={styles.muted}>{item.portion}</Text><Text style={styles.nutrients}>{item.approxKcal ?? '—'} kcal · P {item.proteinGrams ?? '—'}g · C {item.carbsGrams ?? '—'}g · F {item.fatGrams ?? '—'}g · Fibre {item.fibreGrams ?? '—'}g</Text><Text style={styles.recommendationReason}>{item.nutritionRationale} · Match {item.rankingScore}</Text></Pressable>) : <View style={styles.emptyRecommendations}><Ionicons name="restaurant-outline" size={28} color={C.muted} /><Text style={styles.optionName}>{recommendations?.guidanceStatus === 'preparing' ? 'Guidance is being prepared' : 'No reviewed matches yet'}</Text><Text style={[styles.muted, styles.emptyText]}>{recommendations?.guidanceStatus === 'preparing' ? 'Additional food guidance is being prepared by your care team.' : 'Try another reviewed context. No unreviewed catalogue foods are shown.'}</Text></View>}</ScrollView>}<Pressable onPress={onClose} style={styles.cancel}><Text style={styles.body}>Close</Text></Pressable></View></View></Modal>;

const Meal = ({ meal, busy, onChoose, onLog, onSkip, onUndo }: { meal: NutritionMeal; busy: boolean; onChoose: () => void; onLog: (option: NutritionMeal['options'][number]) => void; onSkip: () => void; onUndo: () => void }) => {
  const option = meal.options.find((item) => item.id === meal.selectedOptionId) ?? (meal.state === 'CONSUMED_APPROVED' ? meal.options.find((item) => item.id === meal.consumed?.optionId) : undefined);
  const state = meal.state === 'PENDING' ? 'PENDING' : meal.state === 'SKIPPED' ? 'SKIPPED' : meal.state === 'CONSUMED_OUT_OF_PLAN' ? 'OUT OF PLAN' : 'CONSUMED';
  return <View style={[styles.card, styles.meal]}><View style={styles.between}><View><Text style={styles.mealTitle}>{meal.label}</Text><Text style={styles.secondaryText}>{meal.window}</Text></View><Text style={[styles.status, meal.state === 'CONSUMED_APPROVED' && { color: C.green }, meal.state === 'CONSUMED_OUT_OF_PLAN' && { color: C.yellow }]}>{state}</Text></View>{option ? <><Text style={styles.optionName}>{option.meal?.trim() || 'Food name unavailable'}</Text><Text style={styles.secondaryText}>Serving: {servingText(option.portion)}</Text><NutrientLine option={option} /></> : <Text style={styles.secondaryText}>{meal.options.length ? 'Choose one of your Consultant-approved options.' : 'No approved options provided.'}</Text>}{meal.state === 'PENDING' ? <View style={styles.actions}><Pressable disabled={busy} onPress={onChoose} style={styles.primary}><Text style={styles.primaryText}>{option ? 'Change meal' : 'Choose meal'}</Text></Pressable>{option ? <Pressable disabled={busy} onPress={() => onLog(option)} style={styles.secondary}><Text style={styles.body}>Log meal</Text></Pressable> : null}<Pressable disabled={busy} onPress={onSkip} style={styles.secondary}><Text style={styles.body}>Skip</Text></Pressable></View> : <View style={styles.actions}>{meal.consumedAtISO ? <Text style={[styles.muted, styles.flex]}>Logged {new Date(meal.consumedAtISO).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</Text> : <View style={styles.flex}/>}<Pressable disabled={busy} onPress={onUndo} style={styles.secondary}><Text style={styles.body}>Undo</Text></Pressable></View>}</View>;
};

const NutrientLine = ({ option }: { option: NutritionMeal['options'][number] }) => <Text style={styles.nutrients}>
  {formatNutrient(option.approxKcal, 'kcal')} · P {formatNutrient(option.proteinGrams, 'g')} · C {formatNutrient(option.carbsGrams, 'g')} · F {formatNutrient(option.fatGrams, 'g')} · Fibre {formatNutrient(option.fibreGrams, 'g')}
</Text>;

const NutrientGrid = ({ option }: { option: NutritionMeal['options'][number] }) => <View style={styles.nutrientGrid}>
  {[
    ['Calories', formatNutrient(option.approxKcal, 'kcal')],
    ['Protein', formatNutrient(option.proteinGrams, 'g')],
    ['Carbs', formatNutrient(option.carbsGrams, 'g')],
    ['Fat', formatNutrient(option.fatGrams, 'g')],
    ['Fibre', formatNutrient(option.fibreGrams, 'g')],
  ].map(([label, value]) => <View key={label} style={styles.nutrientMetric}><Text style={styles.nutrientLabel}>{label}</Text><Text style={styles.nutrientValue}>{value}</Text></View>)}
</View>;

const IngredientRow = ({ component }: { component: NonNullable<NutritionMeal['options'][number]['components']>[number] }) => {
  const quantity = component.grams != null
    ? formatNutrient(component.grams, 'g')
    : component.millilitres != null
      ? `${formatPublishedNumber(component.millilitres)} ml`
      : 'Not reported';
  const serving = servingText(component.serving);
  const measure = quantity === 'Not reported' ? serving : serving === 'Not reported' ? quantity : `${serving} · ${quantity}`;
  return <View style={styles.ingredientRow}><Text style={styles.ingredientName}>{component.name?.trim() || 'Ingredient name unavailable'}</Text><Text style={styles.ingredientMeasure}>{measure}</Text></View>;
};

const Pattern = ({ pattern }: { pattern: Awaited<ReturnType<typeof getNutritionPattern>> | null }) => pattern ? <><Text style={styles.section}>MY NUTRITION PATTERN</Text><Text style={styles.muted}>{pattern.startDate} – {pattern.endDate}</Text><View style={styles.patternGrid}><Metric label="Plan adherence" value={pattern.planAdherencePercent == null ? '—' : `${pattern.planAdherencePercent}%`} /><Metric label="Out-of-plan meals" value={String(pattern.outOfPlanMeals)} /><Metric label="Skipped meals" value={String(pattern.skippedMeals)} /><Metric label="Water target days" value={pattern.waterTargetDays == null ? '—' : `${pattern.waterTargetDays}/${pattern.periodDays}`} /></View><View style={[styles.card, styles.compactSection]}><Text style={styles.label}>DAILY ADHERENCE</Text><View style={styles.dailyBars}>{pattern.dailyAdherence.map(day => <View key={day.date} style={styles.dailyBarColumn}><View style={[styles.dailyBar, { height: `${Math.max(day.adherencePercent ?? 0, 8)}%` }]} /><Text style={styles.muted}>{new Date(`${day.date}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'narrow' })}</Text></View>)}</View></View><View style={[styles.card, styles.compactSection]}><Text style={styles.label}>TARGET RANGE DAYS</Text>{[['Protein', pattern.targetRangeDays.protein, C.green], ['Fibre', pattern.targetRangeDays.fibre, C.blue], ['Water', pattern.targetRangeDays.water, C.purple]].map(([label, value, color]) => <View key={String(label)} style={styles.targetRow}><Text style={styles.macroLabel}>{label}</Text><Progress value={Number(value ?? 0) / pattern.periodDays} color={String(color)} /><Text style={[styles.macroValue, { color: String(color) }]}>{value ?? '—'}/{pattern.periodDays}</Text></View>)}</View><PatternCard title="WHAT WORKED" items={pattern.whatWorked} color={C.green} /><PatternCard title="HARDER THIS WEEK" items={pattern.harderThisWeek} color={C.yellow} /><PatternCard title="NEXT FOCUS" items={pattern.nextFocus} color={C.purple} /><PatternCard title="YOUR EATING PATTERN" items={pattern.eatingPattern} color={C.muted} /></> : <ActivityIndicator color={C.blue} />;
const PatternCard = ({ title, items, color }: { title: string; items: string[]; color: string }) => <View style={[styles.card, styles.compactSection]}><Text style={[styles.label, { color }]}>{title}</Text>{items.length ? items.map(item => <Text key={item} style={styles.insight}>• {item}</Text>) : <Text style={styles.muted}>Not enough evidence yet.</Text>}</View>;
const Metric = ({ label, value }: { label: string; value: string }) => <View style={[styles.card, styles.patternMetric]}><Text style={styles.muted}>{label}</Text><Text style={styles.patternValue}>{value}</Text></View>;

const styles = StyleSheet.create({
  screen: { backgroundColor: C.bg, gap: spacing.md, paddingHorizontal: spacing.sm, paddingTop: spacing.sm, paddingBottom: 176 }, center: { backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' }, flex: { flex: 1 }, title: { ...typography.title, color: C.text }, date: { ...typography.caption, color: C.muted, marginTop: -8 }, cachedBanner: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderRadius: radius.md, borderWidth: 1, borderColor: '#6B5518', backgroundColor: '#201B0D', padding: spacing.sm },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs }, tabs: { flex: 1, flexDirection: 'row', borderRadius: radius.pill, backgroundColor: C.card, borderWidth: 1, borderColor: C.line, padding: 4 }, tab: { flex: 1, borderRadius: radius.pill, paddingVertical: 10, alignItems: 'center' }, tabActive: { backgroundColor: C.raised }, tabText: { ...typography.bodyStrong, color: C.muted, fontSize: 14, fontFamily: 'Roboto_700Bold' }, calendar: { width: 44, height: 44, borderRadius: radius.pill, borderWidth: 1, borderColor: C.line, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center' }, body: { ...typography.body, color: C.text }, muted: { ...typography.caption, color: C.muted }, blue: { color: C.blue }, disabled: { opacity: .5 },
  consultant: { flexDirection: 'row', gap: spacing.sm, borderRadius: radius.lg, borderWidth: 1, borderColor: '#20516F', backgroundColor: '#101722', padding: spacing.sm }, info: { width: 34, height: 34, borderRadius: radius.pill, backgroundColor: '#10293A', alignItems: 'center', justifyContent: 'center' }, consultantLabel: { ...typography.caption, color: C.blue, fontSize: 12, lineHeight: 16, fontFamily: 'Roboto_600SemiBold', letterSpacing: .8 }, consultantText: { ...typography.caption, color: '#B6DEF3', fontSize: 12, lineHeight: 18, marginTop: 3 }, planStrip: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs }, pill: { borderRadius: radius.pill, backgroundColor: '#0D1D16', borderWidth: 1, borderColor: '#205936', paddingHorizontal: spacing.sm, paddingVertical: spacing.xs }, pillText: { ...typography.caption, color: C.green, fontFamily: 'Roboto_500Medium' },
  card: { borderRadius: radius.lg, borderWidth: 1, borderColor: C.line, backgroundColor: C.card, padding: spacing.md }, label: { ...typography.caption, color: C.muted, fontFamily: 'Roboto_600SemiBold', letterSpacing: 1 }, between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.xs }, summary: { gap: spacing.md }, summaryBody: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' }, ring: { width: 132, height: 132, alignItems: 'center', justifyContent: 'center', transform: [{ scale: .88 }] }, ringText: { position: 'absolute', alignItems: 'center' }, kcal: { ...typography.metric, color: C.text }, remaining: { ...typography.caption, color: C.green, fontFamily: 'Roboto_500Medium', marginTop: spacing.xs }, macros: { flex: 1, gap: spacing.sm }, macro: { gap: spacing.xs }, macroLabel: { ...typography.caption, color: C.muted, fontSize: 11, lineHeight: 14 }, macroValue: { ...typography.caption, fontFamily: 'Roboto_500Medium' }, track: { height: 7, borderRadius: radius.pill, backgroundColor: C.line, overflow: 'hidden' }, fill: { height: 7, borderRadius: radius.pill },
  twoCol: { flexDirection: 'row', gap: spacing.xs }, metric: { flex: 1, minWidth: 0, gap: spacing.sm }, value: { ...typography.title, color: C.text, fontSize: 24 }, unit: { ...typography.caption, color: C.muted }, waterButton: { backgroundColor: '#14202A', borderRadius: radius.md, padding: spacing.sm, alignItems: 'center' }, waterText: { ...typography.bodyStrong, color: C.blue, fontSize: 14 }, dots: { flexDirection: 'row', gap: spacing.xs }, dot: { flex: 1, height: 7, borderRadius: radius.pill },
  quickActions: { flexDirection: 'row', gap: spacing.xs }, quickActionCard: { flex: 1, minWidth: 0, minHeight: 132, borderRadius: radius.lg, borderWidth: 1, borderColor: C.line, backgroundColor: C.card, padding: spacing.sm, justifyContent: 'space-between', alignItems: 'flex-start' }, quickActionIcon: { width: 44, height: 44, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' }, quickActionText: { ...typography.bodyStrong, color: C.text, fontSize: 13, lineHeight: 18 },
  balance: { flexDirection: 'row', gap: spacing.sm, borderRadius: radius.lg, borderWidth: 1, borderColor: '#205936', backgroundColor: '#0B1B13', padding: spacing.md }, balanceIcon: { width: 36, height: 36, borderRadius: radius.md, backgroundColor: '#10331F', alignItems: 'center', justifyContent: 'center' }, balanceTitle: { ...typography.bodyStrong, color: C.text, fontSize: 15 }, balanceBody: { ...typography.caption, color: '#75B184', fontSize: 12, lineHeight: 18, marginTop: spacing.xs }, rowScroll: { marginVertical: spacing.sm }, rowScrollContent: { gap: spacing.xs, paddingBottom: spacing.sm }, chip: { borderRadius: radius.md, borderWidth: 1, borderColor: C.line, backgroundColor: C.raised, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs }, chipActive: { borderColor: C.blue, backgroundColor: '#17364A' }, chipText: { ...typography.caption, color: C.text, textTransform: 'capitalize' }, uppercase: { textTransform: 'uppercase' }, sheetContext: { ...typography.caption, color: C.muted, marginTop: -spacing.xs }, sourceBadge: { ...typography.caption, fontFamily: 'Roboto_600SemiBold', fontSize: 9, lineHeight: 12, textTransform: 'uppercase', borderRadius: radius.pill, paddingHorizontal: spacing.xs, paddingVertical: 4 }, approvedBadge: { color: C.green, backgroundColor: '#10271A' }, guidanceBadge: { color: C.yellow, backgroundColor: '#2D2410' }, recommendationReason: { ...typography.caption, color: C.blue, fontSize: 11, lineHeight: 15 }, emptyRecommendations: { alignItems: 'center', gap: spacing.xs, paddingVertical: spacing.xl }, emptyText: { textAlign: 'center', maxWidth: 260 },
  section: { ...typography.bodyStrong, color: C.muted, fontSize: 14, letterSpacing: 1 }, meal: { gap: spacing.xs, padding: spacing.sm }, mealTitle: { ...typography.bodyStrong, color: C.text, fontSize: 15 }, status: { ...typography.caption, color: C.muted, fontSize: 11, fontFamily: 'Roboto_600SemiBold', letterSpacing: .8 }, optionName: { ...typography.bodyStrong, color: C.text, fontSize: 14, flexShrink: 1 }, secondaryText: { ...typography.caption, color: '#B5B4C2' }, nutrients: { ...typography.caption, color: '#B5B4C2', fontSize: 11, lineHeight: 17, flexShrink: 1 }, actions: { flexDirection: 'row', gap: spacing.xs }, primary: { flex: 1, minHeight: 44, backgroundColor: C.blue, borderRadius: radius.md, padding: spacing.sm, alignItems: 'center', justifyContent: 'center' }, primaryText: { ...typography.caption, color: '#071016', fontFamily: 'Roboto_600SemiBold' }, secondary: { minWidth: 72, backgroundColor: C.raised, borderRadius: radius.md, padding: spacing.sm, alignItems: 'center' },
  compactSection: { gap: spacing.sm }, componentList: { gap: spacing.xs, paddingTop: spacing.xs }, optionSectionLabel: { ...typography.caption, color: C.muted, fontSize: 10, lineHeight: 14, fontFamily: 'Roboto_600SemiBold', letterSpacing: .8, textTransform: 'uppercase' }, ingredientRow: { borderTopWidth: 1, borderTopColor: C.line, paddingTop: spacing.xs, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: spacing.sm }, ingredientName: { ...typography.caption, color: C.text, fontFamily: 'Roboto_500Medium', flex: 1 }, ingredientMeasure: { ...typography.caption, color: '#B5B4C2', fontSize: 11, textAlign: 'right', flexShrink: 1 }, nutrientGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, paddingTop: spacing.xs }, nutrientMetric: { flexBasis: '30%', flexGrow: 1, minWidth: 84, borderRadius: radius.sm, borderWidth: 1, borderColor: C.line, backgroundColor: C.card, paddingHorizontal: spacing.xs, paddingVertical: spacing.xs, gap: 2 }, nutrientLabel: { ...typography.caption, color: C.muted, fontSize: 10, lineHeight: 13 }, nutrientValue: { ...typography.caption, color: C.text, fontFamily: 'Roboto_600SemiBold', fontSize: 11, lineHeight: 15 }, dailyBars: { height: 116, flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm }, dailyBarColumn: { flex: 1, height: '100%', justifyContent: 'flex-end', alignItems: 'center', gap: spacing.xs }, dailyBar: { width: '100%', minHeight: 8, backgroundColor: C.green, borderRadius: radius.sm }, targetRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm }, patternGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 }, patternMetric: { flexBasis: '46%', flexGrow: 1, gap: 10 }, patternValue: { ...typography.metric, color: C.blue }, insight: { ...typography.subtext, color: C.muted }, backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,.75)' }, modal: { maxHeight: '88%', backgroundColor: C.card, borderTopLeftRadius: 28, borderTopRightRadius: 28, borderWidth: 1, borderColor: C.line, padding: spacing.md, gap: 12 }, modalTitle: { ...typography.sectionTitle, color: C.text }, optionsScroll: { flexShrink: 1 }, options: { gap: 10, paddingBottom: spacing.md }, option: { backgroundColor: C.raised, borderRadius: 16, borderWidth: 1, borderColor: C.line, padding: 16, gap: 5 }, optionSelected: { borderColor: C.blue, backgroundColor: '#142A35' }, cancel: { backgroundColor: C.raised, borderRadius: 14, padding: 14, alignItems: 'center' },
  pickerSheet: { width: '100%', backgroundColor: C.card, borderTopLeftRadius: 28, borderTopRightRadius: 28, borderWidth: 1, borderColor: C.line, paddingHorizontal: spacing.md, paddingTop: spacing.xs, paddingBottom: 34, gap: spacing.md }, sheetHandle: { width: 40, height: 4, borderRadius: radius.pill, backgroundColor: C.line, alignSelf: 'center' }, sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 40 }, sheetTitle: { ...typography.bodyStrong, color: C.text }, sheetCancel: { ...typography.body, color: C.muted }, sheetDone: { ...typography.bodyStrong, color: C.blue }, sheetHeaderSpacer: { width: 48 }, waterPrompt: { ...typography.body, color: C.text, textAlign: 'center' }, waterAmounts: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }, waterAmount: { flexBasis: '47%', flexGrow: 1, borderRadius: radius.md, borderWidth: 1, borderColor: C.line, backgroundColor: C.raised, paddingVertical: spacing.sm, alignItems: 'center' }, waterAmountActive: { borderColor: C.blue, backgroundColor: '#142A35' }, waterAmountText: { ...typography.bodyStrong, color: C.muted, fontSize: 14 }, waterAmountTextActive: { color: C.blue }, waterInput: { minHeight: 48, borderRadius: radius.md, borderWidth: 1, borderColor: C.line, backgroundColor: C.raised, color: C.text, paddingHorizontal: spacing.sm, ...typography.body }, saveWater: { minHeight: 48, borderRadius: radius.md, backgroundColor: C.blue, alignItems: 'center', justifyContent: 'center' }, saveWaterText: { ...typography.bodyStrong, color: '#071016' }, errorText: { ...typography.caption, color: '#FF7187' }
});
