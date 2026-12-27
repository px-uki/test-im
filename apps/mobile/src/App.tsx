import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  ActivityIndicator, AppState, BackHandler, Button, FlatList, KeyboardAvoidingView,
  AccessibilityInfo, findNodeHandle, NativeModules, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { createAuthController, type AuthController, type AuthError } from './auth/controller.ts';
import { createSessionStorage } from './auth/storage.ts';
import type { SessionStorage } from './contracts.ts';
import { demoMailbox } from './demo/mailbox.ts';
import { createMailboxController, type InboxRow } from './mailbox/controller.ts';

const auth = createAuthController(
  createSessionStorage(NativeModules.DemoSession as SessionStorage | undefined), Date.now, demoMailbox,
);

const errors: Record<AuthError, string> = {
  credentials: '登录失败：邮箱或密码不正确，修改后可重试。',
  restore: '无法读取登录状态，重试前不会打开邮件。',
  save: '无法保存登录状态，尚未登录，可重试。',
  logout: '退出未完成，邮件已隐藏。重试退出后才能继续。',
  expired: '测试登录已过期，重新登录即可继续。',
  invalid: '本地登录状态已失效并清除，重新登录即可继续。',
};

function Notice({ children }: { children: React.ReactNode }) {
  return <Text accessibilityRole="alert" style={styles.notice}>{children}</Text>;
}

function Login({ controller }: { controller: AuthController }) {
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const submitting = state.phase === 'signingIn';
  function submit() {
    const pending = controller.login(email, password);
    setPassword('');
    void pending;
  }
  return <KeyboardAvoidingView behavior="height" style={styles.page}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
      <Text style={styles.title}>Zmail</Text>
      <Text style={styles.heading}>离线测试登录</Text>
      <Text style={styles.body}>仅使用内置测试邮件，不连接真实邮箱，不收发邮件。</Text>
      <Text selectable style={styles.body}>测试邮箱：admin@example.com{'\n'}测试密码：admin123</Text>
      <TextInput accessibilityLabel="邮箱" placeholder="邮箱" value={email} onChangeText={setEmail}
        editable={!submitting} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} style={styles.input} />
      <TextInput accessibilityLabel="密码" placeholder="密码" value={password} onChangeText={setPassword}
        editable={!submitting} secureTextEntry autoCapitalize="none" autoCorrect={false}
        onSubmitEditing={submit} style={styles.input} />
      {state.error && <Notice>{errors[state.error]}</Notice>}
      {submitting && <ActivityIndicator accessibilityLabel="正在保存登录状态" />}
      <Button title={submitting ? '正在登录…' : '登录测试邮箱'} disabled={submitting} onPress={submit} />
    </ScrollView>
  </KeyboardAvoidingView>;
}

function NativeMailbox({ controller }: { controller: AuthController }) {
  const [mailbox] = useState(() => createMailboxController(controller));
  const state = useSyncExternalStore(mailbox.subscribe, mailbox.getSnapshot);
  const list = useRef<FlatList<InboxRow>>(null);
  const firstVisible = useRef<number | null>(null);
  const offset = useRef(0);
  const rowRefs = useRef(new Map<number, View>());
  const detailHeading = useRef<Text>(null);
  const restoreFocus = useRef(false);
  const detailOpen = state.selectedId !== null;
  const detail = state.detail;
  const viewability = useRef(({ viewableItems }: { viewableItems: Array<{ item: InboxRow }> }) => {
    firstVisible.current = viewableItems[0]?.item.id ?? null;
  }).current;
  function focus(node: View | Text | null | undefined) {
    const handle = node && findNodeHandle(node);
    if (handle) AccessibilityInfo.setAccessibilityFocus(handle);
  }
  function close() {
    restoreFocus.current = true;
    return mailbox.back();
  }
  useEffect(() => {
    void mailbox.loadList();
    const listener = BackHandler.addEventListener('hardwareBackPress', close);
    return () => { listener.remove(); mailbox.dispose(); };
  }, [mailbox]);
  return <View style={styles.page}>
    <View style={styles.toolbar}>
      <Text accessibilityRole="header" style={styles.heading}>{detailOpen ? '测试邮件' : '测试收件箱'}</Text>
      <Button title="退出登录" onPress={() => { void controller.logout(); }} />
    </View>
    <Text style={styles.banner}>内置隔离测试数据 · 无真实收发</Text>
    <View style={detailOpen ? styles.hidden : styles.page} pointerEvents={detailOpen ? 'none' : 'auto'}
      accessibilityElementsHidden={detailOpen} importantForAccessibility={detailOpen ? 'no-hide-descendants' : 'auto'}
      onLayout={() => {
        if (detailOpen) return;
        list.current?.scrollToOffset({ offset: state.position.offset, animated: false });
        if (restoreFocus.current) {
          focus(rowRefs.current.get(state.position.firstVisibleId ?? -1));
          restoreFocus.current = false;
        }
      }}>
      <View style={styles.filters}>{(['all', 'unread'] as const).map(filter =>
        <Pressable key={filter} accessibilityRole="button" accessibilityState={{ selected: state.filter === filter }}
          style={[styles.filter, state.filter === filter && styles.activeFilter]}
          onPress={() => {
            if (filter === state.filter) return;
            offset.current = 0; firstVisible.current = null;
            list.current?.scrollToOffset({ offset: 0, animated: false });
            void mailbox.filter(filter);
          }}><Text style={styles.body}>{filter === 'all' ? '全部' : '未读'}</Text></Pressable>)}</View>
      {state.listStatus === 'loading' && <View style={styles.content}>
        <ActivityIndicator accessibilityLabel="正在读取测试邮件列表" /><Text style={styles.body}>正在读取测试邮件列表…</Text>
      </View>}
      {state.listStatus === 'error' && <View style={styles.content}><Notice>测试邮件列表读取失败，可重试。</Notice>
        <Button title="重试读取列表" onPress={() => { void mailbox.loadList(); }} /></View>}
      <FlatList ref={list} data={state.items} keyExtractor={message => String(message.id)}
        style={styles.page} onViewableItemsChanged={viewability} scrollEventThrottle={16}
        onScroll={event => { offset.current = event.nativeEvent.contentOffset.y; }}
        ListEmptyComponent={state.listStatus === 'ready' ? <View style={styles.content}>
          <Text style={styles.body}>{state.filter === 'unread' ? '暂无未读测试邮件，可切换全部查看。' : '暂无测试邮件，可重新读取。'}</Text>
          <Button title="重新读取列表" onPress={() => { void mailbox.loadList(); }} />
        </View> : null}
        renderItem={({ item }) => <Pressable ref={node => {
          if (node) rowRefs.current.set(item.id, node); else rowRefs.current.delete(item.id);
        }} accessibilityRole="button" accessibilityLabel={`打开邮件：${item.subject}，${item.read ? '已读' : '未读'}`}
        style={styles.row} onPress={() => {
          mailbox.recordPosition(firstVisible.current ?? item.id, offset.current);
          void mailbox.open(item.id);
        }}>
          <Text style={styles.body}>{item.from}</Text>
          <Text style={styles.body}>{new Date(item.created_at).toLocaleString()} · {item.read ? '已读' : '● 未读'}</Text>
          <Text style={styles.subject}>{item.subject}</Text>
          <Text style={styles.body} numberOfLines={2}>{item.preview || '（无正文）'}</Text>
          <Text style={styles.openLink}>打开邮件 ›</Text>
        </Pressable>} />
    </View>
    {detailOpen && <View style={styles.page} accessibilityViewIsModal>
      <Button title="返回收件箱" onPress={close} />
      <Text ref={detailHeading} accessibilityRole="header" style={styles.readerTitle}
        onLayout={() => focus(detailHeading.current)}>邮件详情</Text>
      {state.detailStatus === 'loading' ? <View style={styles.content}>
        <ActivityIndicator accessibilityLabel="正在读取邮件详情" /><Text style={styles.body}>正在读取邮件详情…</Text>
      </View> : state.detailStatus === 'error' ? <View style={styles.content}>
        <Notice>测试邮件读取失败，可重试或返回收件箱。</Notice>
        <Button title="重试读取详情" onPress={() => { void mailbox.retryDetail(); }} />
      </View> : detail && <ScrollView contentContainerStyle={styles.content}>
        <Text selectable style={styles.heading}>{detail.subject}</Text>
        <Text selectable style={styles.body}>发件人：{detail.from}</Text>
        <Text selectable style={styles.body}>收件人：{detail.to.join(', ')}</Text>
        <Text style={styles.body}>{new Date(detail.created_at).toLocaleString()}</Text>
        <Text selectable style={styles.body}>{detail.text_body || '（无正文）'}</Text>
      </ScrollView>}
    </View>}
  </View>;
}

export default function App() {
  const state = useSyncExternalStore(auth.subscribe, auth.getSnapshot);
  useEffect(() => {
    void auth.restore();
    const listener = AppState.addEventListener('change', next => {
      if (next === 'active') void auth.checkSession();
    });
    return () => listener.remove();
  }, []);
  return <View style={styles.root}>
    {state.phase === 'signedIn' ? <NativeMailbox controller={auth} /> :
      state.phase === 'signedOut' || state.phase === 'signingIn' ? <Login controller={auth} /> :
        <View style={styles.content}>
          <Text style={styles.title}>Zmail</Text>
          {state.phase === 'blocked' ? <>
            <Notice>{errors[state.error!]}</Notice>
            <Button title={state.error === 'logout' ? '重试退出' : '重试恢复'} onPress={() => {
              if (state.error === 'logout') void auth.logout(); else void auth.restore();
            }} />
          </> : <><ActivityIndicator /><Text style={styles.body}>{state.phase === 'signingOut' ? '正在清除登录状态…' : '正在恢复登录状态…'}</Text></>}
        </View>}
  </View>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#ffffff' },
  page: { flex: 1 },
  content: { padding: 20, gap: 16 },
  toolbar: { padding: 16, gap: 12 },
  title: { fontSize: 32, fontWeight: '700', color: '#183b56' },
  heading: { fontSize: 22, fontWeight: '600', color: '#172b4d' },
  body: { fontSize: 16, lineHeight: 25, color: '#243b53' },
  input: { minHeight: 48, borderColor: '#829ab1', borderWidth: 1, borderRadius: 8, padding: 12, color: '#172b4d' },
  notice: { fontSize: 16, color: '#a31621' },
  banner: { padding: 12, backgroundColor: '#e7f1fa', color: '#183b56' },
  row: { padding: 16, gap: 8, borderBottomWidth: 1, borderColor: '#d9e2ec' },
  hidden: { display: 'none' },
  filters: { flexDirection: 'row', padding: 12, gap: 12 },
  filter: { flex: 1, minHeight: 48, padding: 12, alignItems: 'center', borderWidth: 1, borderColor: '#829ab1', borderRadius: 8 },
  activeFilter: { backgroundColor: '#e7f1fa', borderColor: '#186faf', borderWidth: 2 },
  subject: { fontSize: 18, lineHeight: 26, fontWeight: '600', color: '#172b4d' },
  openLink: { color: '#185c91', fontSize: 16, lineHeight: 24 },
  readerTitle: { padding: 12, fontSize: 18, color: '#172b4d' },
});
