import { useEffect, useState } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import * as Notifications from 'expo-notifications';
import { StatusBar } from 'expo-status-bar';
import {
  Alert,
  FlatList,
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { RequirementsChatScreen } from './src/screens/RequirementsChatScreen';
import { clearMobileTokens, mobileFetch, saveMobileTokens } from './src/services/api';

const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();

function ProjectsScreen({ navigation }: { navigation: { navigate: (name: string, params?: object) => void } }) {
  const [projects, setProjects] = useState<Array<Record<string, unknown>>>([]);
  const [quickText, setQuickText] = useState('');

  const load = () => {
    mobileFetch<{ projects: Array<Record<string, unknown>> }>('/projects').then((r) => {
      if (r.ok) setProjects(r.data.projects || []);
    });
  };

  useEffect(() => {
    load();
  }, []);

  const createQuick = async () => {
    if (!quickText.trim()) return;
    const resp = await mobileFetch('/projects', {
      method: 'POST',
      body: JSON.stringify({
        title: quickText.slice(0, 48),
        pathway: 'new_project',
        projectType: 'website',
        sourceText: quickText,
        items: [
          {
            id: 'mob-req-1',
            kind: 'decision',
            category: 'timeline',
            label: 'Clarify timeline & core scope',
            status: 'missing',
            quote: null,
            start: null,
            end: null,
            reason: 'Created via mobile intake',
          },
        ],
      }),
    });
    if (resp.ok) {
      setQuickText('');
      load();
    }
  };

  return (
    <SafeAreaView style={styles.screen}>
      <Text style={styles.h1}>ClariScope AI · Projects</Text>
      <Text style={styles.tagline}>Nothing Without a Quote.</Text>
      <View style={styles.card}>
        <TextInput
          placeholder="Paste client request..."
          value={quickText}
          onChangeText={setQuickText}
          style={styles.input}
        />
        <TouchableOpacity onPress={createQuick} style={styles.primaryBtn}>
          <Text style={styles.primaryBtnText}>Create Quote-Locked Project</Text>
        </TouchableOpacity>
      </View>
      <FlatList
        data={projects}
        keyExtractor={(item) => String(item.id)}
        renderItem={({ item }) => (
          <TouchableOpacity
            style={styles.projectItem}
            onPress={() => navigation.navigate('ProjectDetail', { projectId: String(item.id), title: String(item.title) })}
          >
            <Text style={styles.projectTitle}>{String(item.title)}</Text>
            <Text style={styles.projectMeta}>{String(item.pathway).replace(/_/g, ' ')}</Text>
          </TouchableOpacity>
        )}
      />
    </SafeAreaView>
  );
}

function ProjectDetailScreen({ route, navigation }: { route: { params: { projectId: string; title: string } }; navigation: { navigate: (n: string, p?: object) => void } }) {
  const { projectId, title } = route.params;
  const [reqs, setReqs] = useState<Array<Record<string, unknown>>>([]);

  useEffect(() => {
    mobileFetch<{ requirements: Array<Record<string, unknown>> }>(`/projects/${projectId}`).then((r) => {
      if (r.ok) setReqs(r.data.requirements || []);
    });
  }, [projectId]);

  return (
    <SafeAreaView style={styles.screen}>
      <Text style={styles.h1}>{title}</Text>
      <FlatList
        data={reqs}
        keyExtractor={(item) => String(item.id)}
        renderItem={({ item }) => (
          <View style={styles.projectItem}>
            <Text style={styles.projectTitle}>{String(item.title)}</Text>
            <Text style={styles.projectMeta}>Status: {String(item.status).toUpperCase()}</Text>
            <TouchableOpacity
              style={[styles.primaryBtn, { marginTop: 8 }]}
              onPress={() =>
                navigation.navigate('RequirementChat', {
                  projectId,
                  requirementId: String(item.id),
                  title: String(item.title),
                  originalStatement: String(item.original_statement),
                })
              }
            >
              <Text style={styles.primaryBtnText}>Resolve Requirement</Text>
            </TouchableOpacity>
          </View>
        )}
      />
    </SafeAreaView>
  );
}

function ClariMobileScreen() {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('Ask Clari anything about ClariScope AI.');
  const ask = async () => {
    const r = await mobileFetch<{ reply: string }>('/ai/assistant', {
      method: 'POST',
      body: JSON.stringify({ question }),
    });
    if (r.ok) setAnswer(r.data.reply);
  };
  return (
    <SafeAreaView style={styles.screen}>
      <Text style={styles.h1}>Clari Assistant</Text>
      <View style={styles.card}>
        <Text style={styles.projectMeta}>{answer}</Text>
      </View>
      <TextInput placeholder="Ask Clari..." value={question} onChangeText={setQuestion} style={styles.input} />
      <TouchableOpacity onPress={ask} style={styles.primaryBtn}>
        <Text style={styles.primaryBtnText}>Ask Clari</Text>
      </TouchableOpacity>
    </SafeAreaView>
  );
}

function ProjectsStack() {
  return (
    <Stack.Navigator>
      <Stack.Screen name="ProjectsHome" component={ProjectsScreen} options={{ title: 'ClariScope AI' }} />
      <Stack.Screen name="ProjectDetail" component={ProjectDetailScreen as never} options={{ title: 'Requirements' }} />
      <Stack.Screen
        name="RequirementChat"
        options={{ title: 'Resolve Requirement' }}
      >
        {({ route }) => {
          const p = (route.params || {}) as { projectId: string; requirementId: string; title: string; originalStatement: string };
          return <RequirementsChatScreen {...p} />;
        }}
      </Stack.Screen>
    </Stack.Navigator>
  );
}

export default function App() {
  const [signedIn, setSignedIn] = useState(false);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

  useEffect(() => {
    Notifications.requestPermissionsAsync().catch(() => {});
  }, []);

  const handleLogin = async () => {
    const resp = await mobileFetch<{ accessToken: string; refreshToken: string }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password }),
    });
    if (!resp.ok) {
      Alert.alert('Sign In Failed', resp.data.error || 'Check credentials');
      return;
    }
    await saveMobileTokens(resp.data.accessToken, resp.data.refreshToken);
    setSignedIn(true);
  };

  if (!signedIn) {
    return (
      <SafeAreaView style={styles.screen}>
        <StatusBar style="dark" />
        <Text style={styles.h1}>ClariScope AI Mobile</Text>
        <Text style={styles.tagline}>Turn Ideas Into Clarity. · Nothing Without a Quote.</Text>
        <View style={styles.card}>
          <TextInput placeholder="Username (@ClariScopeAI) or Email" value={identifier} onChangeText={setIdentifier} style={styles.input} autoCapitalize="none" />
          <TextInput placeholder="Password" value={password} onChangeText={setPassword} style={styles.input} secureTextEntry />
          <TouchableOpacity onPress={handleLogin} style={styles.primaryBtn}>
            <Text style={styles.primaryBtnText}>Sign In</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <NavigationContainer>
      <Tab.Navigator>
        <Tab.Screen name="Workspace" component={ProjectsStack} options={{ headerShown: false }} />
        <Tab.Screen name="Clari" component={ClariMobileScreen} />
        <Tab.Screen
          name="Account"
          children={() => (
            <SafeAreaView style={styles.screen}>
              <Text style={styles.h1}>Account</Text>
              <TouchableOpacity
                onPress={async () => {
                  await clearMobileTokens();
                  setSignedIn(false);
                }}
                style={styles.primaryBtn}
              >
                <Text style={styles.primaryBtnText}>Sign Out</Text>
              </TouchableOpacity>
            </SafeAreaView>
          )}
        />
      </Tab.Navigator>
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FFFDF9', padding: 16 },
  h1: { fontSize: 22, fontWeight: '800', color: '#1F1B2E', marginBottom: 4 },
  tagline: { fontSize: 13, color: '#6D28D9', fontWeight: '600', marginBottom: 16 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 14, borderWidth: 1, borderColor: '#E9E2F5', marginBottom: 14 },
  input: { borderWidth: 1, borderColor: '#E9E2F5', borderRadius: 10, padding: 10, marginBottom: 10, backgroundColor: '#FFFDF9' },
  primaryBtn: { backgroundColor: '#7C3AED', padding: 12, borderRadius: 12, alignItems: 'center' },
  primaryBtnText: { color: '#FFFFFF', fontWeight: '700' },
  projectItem: { backgroundColor: '#FFFFFF', borderRadius: 14, padding: 14, borderWidth: 1, borderColor: '#E9E2F5', marginBottom: 10 },
  projectTitle: { fontSize: 15, fontWeight: '700', color: '#1F1B2E' },
  projectMeta: { fontSize: 12, color: '#5B5470', marginTop: 4 },
});
