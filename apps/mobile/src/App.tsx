import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  ActivityIndicator, AppState, BackHandler, Button, FlatList, KeyboardAvoidingView,
  NativeModules, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { createAuthController, type AuthController, type AuthError } from './auth/controller.ts';
import { createSessionStorage } from './auth/storage.ts';
import type { MailMessageDetail, MailMessageSummary, SessionStorage } from './contracts.ts';
import { demoMailbox } from './demo/mailbox.ts';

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

// R-8 supplies a basic native reader. R-9 owns filtering and retained list position.
function NativeMailbox({ controller }: { controller: AuthController }) {
  const [messages, setMessages] = useState<MailMessageSummary[]>([]);
  const [selection, setSelection] = useState<number | null>(null);
  const selected = useRef<number | null>(null);
  const [detail, setDetail] = useState<MailMessageDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  function close() { selected.current = null; setSelection(null); setDetail(null); }
  useEffect(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      if (selected.current === null) return false;
      close(); return true;
    });
    return () => listener.remove();
  }, []);
  useEffect(() => {
    let active = true;
    setLoading(true); setFailed(false); setDetail(null);
    const read = selection === null ? controller.listInbox() : controller.getMessage(selection);
    void read.then(result => {
      if (!active) return;
      if ('items' in result) setMessages(result.items); else setDetail(result);
    }).catch(() => { if (active) setFailed(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [controller, selection, attempt]);
  return <View style={styles.page}>
    <View style={styles.toolbar}>
      <Text accessibilityRole="header" style={styles.heading}>{selection === null ? '测试收件箱' : '测试邮件'}</Text>
      <Button title="退出登录" onPress={() => { void controller.logout(); }} />
    </View>
    <Text style={styles.banner}>内置隔离测试数据 · 无真实收发</Text>
    {selection !== null && <Button title="返回收件箱" onPress={close} />}
    {loading ? <ActivityIndicator accessibilityLabel="正在读取测试邮件" /> : failed ?
      <View style={styles.content}><Notice>测试邮件读取失败，可重试。</Notice><Button title="重试读取" onPress={() => setAttempt(value => value + 1)} /></View> :
      selection !== null ? detail && <ScrollView contentContainerStyle={styles.content}>
        <Text selectable style={styles.heading}>{detail.subject}</Text>
        <Text selectable style={styles.body}>发件人：{detail.from}</Text>
        <Text selectable style={styles.body}>收件人：{detail.to.join(', ')}</Text>
        <Text style={styles.body}>{new Date(detail.created_at).toLocaleString()}</Text>
        <Text selectable style={styles.body}>{detail.text_body}</Text>
      </ScrollView> : <FlatList data={messages} keyExtractor={message => String(message.id)}
        ListEmptyComponent={<Text style={styles.body}>暂无测试邮件</Text>}
        renderItem={({ item }) => <View style={styles.row}>
          <Text style={styles.body}>{item.from}</Text>
          <Text>{new Date(item.created_at).toLocaleString()} · {item.read ? '已读' : '未读'}</Text>
          <Button title={item.subject} onPress={() => {
            if (selected.current !== null) return;
            selected.current = item.id; setSelection(item.id);
          }} />
        </View>} />}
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
  return <SafeAreaView style={styles.root}>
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
  </SafeAreaView>;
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
});
