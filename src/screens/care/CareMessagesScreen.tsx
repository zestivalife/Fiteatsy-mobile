import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { AppBackButton } from '../../components/AppBackButton';
import { Card } from '../../components/Card';
import { Screen } from '../../components/Screen';
import { getThemeColors, radius, spacing, typography } from '../../design/tokens';
import type { RootStackParamList } from '../../navigation/types';
import { createCareIdempotencyKey, getCareMessageTemplates, getCareMessages, listCareMessageRecipients, markCareMessagesRead, sendCareMessage, type CareMessage, type CareMessageBundle, type CareMessageRecipient, type CareMessageTemplate } from '../../services/careService';
import { ApiClientError } from '../../services/apiClient';
import { useAppContext } from '../../state/AppContext';

type Props = NativeStackScreenProps<RootStackParamList, 'CareMessages'>;
const unicodeLength = (value: string) => Array.from(value.trim()).length;
const messageDate = (value: string | null) => value ? new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(value)) : 'Sent';
const messageDay = (value: string | null) => value ? new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(value)) : 'Earlier';
const quotaReset = (value: string | null | undefined) => value ? new Intl.DateTimeFormat('en', { weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(value)) : null;
const consultantName = (recipient: CareMessageRecipient) => recipient.consultant?.display_name?.trim() || 'Connected professional';

export const CareMessagesScreen = ({ navigation, route }: Props) => {
  const { themeMode } = useAppContext();
  const palette = getThemeColors(themeMode);
  const [recipients, setRecipients] = useState<CareMessageRecipient[]>([]);
  const [selectedConnectionId, setSelectedConnectionId] = useState<string | null>(route.params?.connectionId ?? null);
  const [bundle, setBundle] = useState<CareMessageBundle | null>(null);
  const [templates, setTemplates] = useState<CareMessageTemplate[]>([]);
  const [templateId, setTemplateId] = useState<string | undefined>();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const evidenceIds = route.params?.evidenceIds ?? [];
  const messagesRequestRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const selectedRecipient = recipients.find((item) => item.connectionId === selectedConnectionId) ?? null;
  const count = unicodeLength(text);
  const canSend = Boolean(selectedConnectionId && count > 0 && count <= 160 && !sending && (bundle?.client_quota?.remaining ?? 1) > 0);

  const loadRecipients = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const response = await listCareMessageRecipients();
      if (!mountedRef.current) return;
      setRecipients(response.items);
      setSelectedConnectionId((current) => current && response.items.some((item) => item.connectionId === current) ? current : response.items[0]?.connectionId ?? null);
    } catch (loadError) { if (mountedRef.current) setError(loadError instanceof ApiClientError ? loadError.message : 'Professional messaging is unavailable right now.'); }
    finally { if (mountedRef.current) setLoading(false); }
  }, []);

  const loadMessages = useCallback(async (connectionId: string | null, options: { before?: string; append?: boolean } = {}) => {
    if (!connectionId) { setBundle(null); return; }
    const generation = ++messagesRequestRef.current;
    if (options.append) setLoadingEarlier(true);
    try {
      const next = await getCareMessages(connectionId, { limit: 30, before: options.before });
      if (!mountedRef.current || generation !== messagesRequestRef.current) return;
      if (next.unread_count > 0) {
        await markCareMessagesRead(connectionId);
        const acknowledged = await getCareMessages(connectionId, { limit: 30, before: options.before });
        if (!mountedRef.current || generation !== messagesRequestRef.current) return;
        setBundle((current) => options.append && current
          ? { ...acknowledged, messages: mergeMessages(acknowledged.messages, current.messages) }
          : acknowledged);
      } else setBundle((current) => options.append && current
        ? { ...next, messages: mergeMessages(next.messages, current.messages) }
        : next);
    }
    catch (loadError) { if (mountedRef.current && generation === messagesRequestRef.current) setError(loadError instanceof ApiClientError ? loadError.message : 'Messages could not be loaded right now.'); }
    finally { if (mountedRef.current && generation === messagesRequestRef.current) setLoadingEarlier(false); }
  }, []);

  const loadTemplates = useCallback(async (connectionId: string | null) => {
    if (!connectionId) { setTemplates([]); setTemplateId(undefined); return; }
    try { const response = await getCareMessageTemplates(connectionId); if (mountedRef.current) setTemplates(response.items); }
    catch { if (mountedRef.current) { setTemplates([]); setTemplateId(undefined); } }
  }, []);

  useEffect(() => { void loadRecipients(); }, [loadRecipients]);
  useEffect(() => { void loadMessages(selectedConnectionId); }, [loadMessages, selectedConnectionId]);
  useEffect(() => { void loadTemplates(selectedConnectionId); }, [loadTemplates, selectedConnectionId]);
  useFocusEffect(useCallback(() => {
    const refresh = () => { void loadRecipients(); void loadMessages(selectedConnectionId); void loadTemplates(selectedConnectionId); };
    refresh();
    const delayedRefresh = setTimeout(refresh, 15_000);
    const appState = AppState.addEventListener('change', (nextState) => { if (nextState === 'active') refresh(); });
    return () => { clearTimeout(delayedRefresh); appState.remove(); };
  }, [loadMessages, loadRecipients, loadTemplates, selectedConnectionId]));

  const send = async () => {
    if (!selectedConnectionId || !canSend) return;
    setSending(true); setError(null);
    try {
      const response = await sendCareMessage({ connectionId: selectedConnectionId, text: text.trim(), evidenceIds, idempotencyKey: createCareIdempotencyKey(), templateId });
      if (!mountedRef.current) return;
      setBundle(response); setText(''); setTemplateId(undefined);
    } catch (sendError) { if (mountedRef.current) setError(sendError instanceof ApiClientError ? sendError.message : 'Your message was not sent. Please try again.'); }
    finally { if (mountedRef.current) setSending(false); }
  };

  const quotaLabel = useMemo(() => bundle?.client_quota ? `${bundle.client_quota.remaining} of ${bundle.client_quota.limit} messages remaining today` : 'Up to 4 messages per calendar day', [bundle]);
  const resetLabel = quotaReset(bundle?.client_quota?.next_reset_at);
  const loadEarlier = () => {
    const cursor = bundle?.page?.next_cursor;
    if (!selectedConnectionId || !cursor || loadingEarlier) return;
    void loadMessages(selectedConnectionId, { before: cursor, append: true });
  };

  return <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}><Screen contentStyle={styles.screen}>
    <View style={styles.header}><AppBackButton onPress={() => navigation.goBack()} /><View style={styles.headerCopy}><Text style={[styles.headerTitle, { color: palette.textPrimary }]}>Message a professional</Text><Text style={[styles.headerSubtitle, { color: palette.textMuted }]}>Non-emergency communication. Your words are sent only after you tap Send.</Text></View><View style={styles.headerSlot} /></View>
    {loading ? <View style={styles.loading}><ActivityIndicator color="#A9F75A" /></View> : null}
    {!loading && !recipients.length ? <Card><Text style={[styles.emptyTitle, { color: palette.textPrimary }]}>No active professional connection</Text><Text style={[styles.body, { color: palette.textSecondary }]}>Connect with a professional from Profile before starting a secure Care conversation.</Text></Card> : null}
    {recipients.length ? <>
      <View style={styles.recipientRow}>{recipients.map((recipient) => { const selected = recipient.connectionId === selectedConnectionId; return <Pressable key={recipient.connectionId} onPress={() => setSelectedConnectionId(recipient.connectionId)} style={[styles.recipient, { borderColor: selected ? '#A9F75A' : palette.stroke, backgroundColor: selected ? 'rgba(169,247,90,0.12)' : palette.card }]} accessibilityRole="button" accessibilityState={{ selected }}><Text style={[styles.recipientName, { color: palette.textPrimary }]}>{consultantName(recipient)}</Text><Text style={[styles.recipientDetail, { color: palette.textMuted }]}>{recipient.consultant?.headline?.trim() || 'Professional support'}</Text></Pressable>; })}</View>
      <Card style={styles.messageCard}><Text style={[styles.quota, { color: palette.textMuted }]}>{quotaLabel}</Text>{resetLabel ? <Text style={[styles.quota, { color: palette.textMuted }]}>Allowance resets {resetLabel}.</Text> : null}{error ? <Text style={styles.error}>{error}</Text> : null}{bundle?.page?.has_more ? <Pressable onPress={loadEarlier} disabled={loadingEarlier} style={styles.earlier} accessibilityRole="button"><Text style={styles.earlierText}>{loadingEarlier ? 'Loading earlier messages…' : 'Load earlier messages'}</Text></Pressable> : null}<MessageList messages={bundle?.messages ?? []} palette={palette} />{evidenceIds.length ? <View style={[styles.evidenceNotice, { borderColor: palette.stroke }]}><Ionicons name="attach-outline" size={18} color="#C3B6FF" /><Text style={[styles.evidenceCopy, { color: palette.textSecondary }]}>{evidenceIds.length} selected Care reference{evidenceIds.length === 1 ? '' : 's'} will be shared without automatic health content.</Text></View> : null}</Card>
      <View style={[styles.composer, { backgroundColor: palette.card, borderColor: palette.stroke }]}>{templates.length ? <View style={styles.templateRow}>{templates.map((template) => <Pressable key={template.id} onPress={() => { setTemplateId(template.id); setText(template.body); }} style={[styles.template, { borderColor: templateId === template.id ? '#A9F75A' : palette.stroke }]} accessibilityRole="button" accessibilityState={{ selected: templateId === template.id }}><Text style={[styles.templateText, { color: palette.textSecondary }]}>{template.category ? `${template.category.replace(/_/g, ' ')} · ${template.label}` : template.label}</Text></Pressable>)}</View> : null}<TextInput value={text} onChangeText={(value) => { setText(value); if (templateId && templates.find((template) => template.id === templateId)?.body !== value) setTemplateId(undefined); }} editable={!sending} placeholder="Write a message" placeholderTextColor={palette.textMuted} multiline maxLength={160} style={[styles.input, { color: palette.textPrimary }]} accessibilityLabel="Message text" /><View style={styles.composerFooter}><Text style={[styles.count, { color: count > 160 ? '#FFB4C4' : palette.textMuted }]}>{count}/160</Text><Pressable onPress={() => void send()} disabled={!canSend} style={[styles.sendButton, !canSend && styles.sendDisabled]} accessibilityRole="button" accessibilityLabel="Send message" accessibilityState={{ disabled: !canSend, busy: sending }}>{sending ? <ActivityIndicator color="#172010" /> : <><Text style={styles.sendText}>Send</Text><Ionicons name="send" color="#172010" size={16} /></>}</Pressable></View></View>
    </> : null}
  </Screen></KeyboardAvoidingView>;
};

const mergeMessages = (older: CareMessage[], current: CareMessage[]) => {
  const byId = new Map<string, CareMessage>();
  [...older, ...current].forEach((message) => byId.set(message.id, message));
  return [...byId.values()].sort((left, right) => (left.created_at ?? '').localeCompare(right.created_at ?? ''));
};

const MessageList = ({ messages, palette }: { messages: CareMessage[]; palette: ReturnType<typeof getThemeColors> }) => <View style={styles.messages}>{messages.length ? messages.map((message, index) => <React.Fragment key={message.id}>{index === 0 || messageDay(messages[index - 1].created_at) !== messageDay(message.created_at) ? <Text style={[styles.daySeparator, { color: palette.textMuted }]}>{messageDay(message.created_at)}</Text> : null}<View style={[styles.bubble, message.sender === 'CLIENT' ? styles.clientBubble : { borderColor: palette.stroke, backgroundColor: palette.cardRaised }]}><Text style={[styles.sender, { color: message.sender === 'CLIENT' ? '#172010' : palette.textMuted }]}>{message.sender === 'CLIENT' ? 'You' : 'Professional'}</Text><Text style={[styles.messageText, { color: message.sender === 'CLIENT' ? '#172010' : palette.textPrimary }]}>{message.text}</Text>{message.evidence_references.length ? <Text style={[styles.referenceText, { color: message.sender === 'CLIENT' ? '#334C25' : '#C3B6FF' }]}>Shared Care reference{message.evidence_references.length === 1 ? '' : 's'}: {message.evidence_references.map((item) => item.kind.replace(/_/g, ' ')).join(', ')}</Text> : null}<Text style={[styles.messageDate, { color: message.sender === 'CLIENT' ? '#334C25' : palette.textMuted }]}>{message.sender === 'CLIENT' && message.read_at ? 'Read · ' : ''}{messageDate(message.created_at)}</Text></View></React.Fragment>) : <View style={styles.emptyMessages}><Ionicons name="chatbubble-ellipses-outline" color="#A9F75A" size={26} /><Text style={[styles.body, { color: palette.textSecondary }]}>Start a respectful, concise conversation. Your professional sees only the evidence references you explicitly attach.</Text></View>}</View>;

const styles = StyleSheet.create({
  fill: { flex: 1 }, screen: { flex: 1, paddingBottom: 12, gap: spacing.md }, header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm }, headerCopy: { flex: 1 }, headerTitle: { ...typography.sectionTitle }, headerSubtitle: { ...typography.caption, marginTop: 2 }, headerSlot: { width: 44 }, loading: { flex: 1, alignItems: 'center', justifyContent: 'center' }, recipientRow: { gap: spacing.xs }, recipient: { borderWidth: 1, borderRadius: radius.md, padding: spacing.sm, gap: 3 }, recipientName: { ...typography.bodyStrong }, recipientDetail: { ...typography.caption }, messageCard: { flex: 1, minHeight: 220, gap: spacing.sm }, quota: { ...typography.caption }, error: { ...typography.caption, color: '#FFB4C4' }, earlier: { alignSelf: 'center', paddingVertical: 4 }, earlierText: { ...typography.caption, color: '#A9F75A' }, messages: { gap: spacing.sm }, daySeparator: { ...typography.caption, alignSelf: 'center', marginTop: 4 }, bubble: { alignSelf: 'flex-start', maxWidth: '88%', padding: spacing.sm, borderRadius: 16, borderWidth: 1, gap: 4 }, clientBubble: { alignSelf: 'flex-end', backgroundColor: '#A9F75A', borderColor: '#A9F75A' }, sender: { ...typography.badge }, messageText: { ...typography.body }, referenceText: { ...typography.caption, textTransform: 'capitalize' }, messageDate: { ...typography.caption, fontSize: 10 }, emptyMessages: { minHeight: 144, justifyContent: 'center', alignItems: 'center', gap: spacing.sm }, evidenceNotice: { borderTopWidth: 1, paddingTop: spacing.sm, flexDirection: 'row', gap: spacing.xs, alignItems: 'flex-start' }, evidenceCopy: { ...typography.caption, flex: 1 }, composer: { borderWidth: 1, borderRadius: radius.lg, padding: spacing.sm, gap: spacing.xs }, templateRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }, template: { borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: spacing.sm, paddingVertical: 6 }, templateText: { ...typography.caption }, input: { minHeight: 52, maxHeight: 112, textAlignVertical: 'top', ...typography.body }, composerFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, count: { ...typography.caption }, sendButton: { minHeight: 38, minWidth: 82, paddingHorizontal: spacing.sm, backgroundColor: '#A9F75A', borderRadius: 19, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center' }, sendDisabled: { opacity: 0.42 }, sendText: { ...typography.bodyStrong, color: '#172010' }, emptyTitle: { ...typography.sectionTitle }, body: { ...typography.body }
});
