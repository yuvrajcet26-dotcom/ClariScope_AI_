import { useEffect, useState } from 'react';
import { Audio } from 'expo-av';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import {
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { mobileFetch } from '../services/api';

interface Props {
  projectId: string;
  requirementId: string;
  title: string;
  originalStatement: string;
}

export function RequirementsChatScreen({ projectId, requirementId, title, originalStatement }: Props) {
  const [messages, setMessages] = useState<Array<{ id: string; sender_type: string; content: string }>>([]);
  const [text, setText] = useState('');
  const [recording, setRecording] = useState<Audio.Recording | null>(null);
  const [status, setStatus] = useState<string>('');
  const [attachedImages, setAttachedImages] = useState<
    Array<{ filename: string; mimeType: string; dataBase64: string }>
  >([]);

  useEffect(() => {
    mobileFetch<{ messages: Array<{ id: string; sender_type: string; content: string }> }>(
      `/projects/${projectId}/requirements/${requirementId}/conversation`,
    ).then((r) => {
      if (r.ok) setMessages(r.data.messages || []);
    });
  }, [projectId, requirementId]);

  const handleCaptureCamera = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      setStatus('Camera permission denied.');
      return;
    }
    const result = await ImagePicker.launchCameraAsync({ base64: true, quality: 0.7 });
    if (!result.canceled && result.assets[0]?.base64) {
      const asset = result.assets[0];
      setAttachedImages((prev) => [
        ...prev,
        {
          filename: asset.fileName || `camera_${Date.now()}.jpg`,
          mimeType: asset.mimeType || 'image/jpeg',
          dataBase64: asset.base64!,
        },
      ]);
    }
  };

  const handlePickDocument = async () => {
    const res = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
    if (!res.canceled && res.assets[0]) {
      setStatus(`Attached document: ${res.assets[0].name}`);
    }
  };

  const handleToggleVoice = async () => {
    if (recording) {
      await recording.stopAndUnloadAsync();
      setRecording(null);
      setStatus('Voice recording stopped.');
      return;
    }
    const perm = await Audio.requestPermissionsAsync();
    if (!perm.granted) {
      setStatus('Microphone permission denied.');
      return;
    }
    await Audio.setAudioModeAsync({ allowsRecordingIOS: true, playsInSilentModeIOS: true });
    const { recording: nextRec } = await Audio.Recording.createAsync(
      Audio.RecordingOptionsPresets.HIGH_QUALITY,
    );
    setRecording(nextRec);
    setStatus('Recording audio...');
  };

  const handleSend = async () => {
    if (!text.trim() && attachedImages.length === 0) return;
    const resp = await mobileFetch<{ messages: Array<{ id: string; sender_type: string; content: string }> }>(
      `/projects/${projectId}/requirements/${requirementId}/messages`,
      {
        method: 'POST',
        body: JSON.stringify({
          content: text,
          inputMode: attachedImages.length > 0 ? 'image' : 'text',
          confirmResolution: true,
          evidenceSourceType: 'client_reply',
          images: attachedImages,
        }),
      },
    );
    if (resp.ok) {
      setMessages(resp.data.messages || []);
      setText('');
      setAttachedImages([]);
      setStatus('Saved & synced with Quote Lock.');
    } else {
      setStatus(resp.data.error || 'Send failed.');
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.headerCard}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.subtitle}>Original: “{originalStatement}”</Text>
      </View>

      <ScrollView style={styles.thread}>
        {messages.map((m) => (
          <View key={m.id} style={[styles.bubble, m.sender_type === 'user' ? styles.userBubble : styles.aiBubble]}>
            <Text style={m.sender_type === 'user' ? styles.userText : styles.aiText}>{m.content}</Text>
          </View>
        ))}
      </ScrollView>

      {status ? <Text style={styles.status}>{status}</Text> : null}

      <View style={styles.composer}>
        <TextInput
          multiline
          placeholder="Type exact client clarification..."
          value={text}
          onChangeText={setText}
          style={styles.input}
        />
        <View style={styles.actions}>
          <TouchableOpacity onPress={handleToggleVoice} style={styles.chip}>
            <Text style={styles.chipText}>{recording ? 'Stop Mic' : 'Voice'}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={handleCaptureCamera} style={styles.chip}>
            <Text style={styles.chipText}>Camera ({attachedImages.length})</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={handlePickDocument} style={styles.chip}>
            <Text style={styles.chipText}>Doc</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={handleSend} style={styles.sendBtn}>
            <Text style={styles.sendText}>Send</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFDF9', padding: 12 },
  headerCard: { backgroundColor: '#F3E8FF', padding: 12, borderRadius: 14, marginBottom: 8 },
  title: { fontWeight: '700', fontSize: 15, color: '#1F1B2E' },
  subtitle: { fontSize: 12, color: '#4C4563', marginTop: 4 },
  thread: { flex: 1, marginVertical: 8 },
  bubble: { padding: 10, borderRadius: 12, marginBottom: 8, maxWidth: '86%' },
  userBubble: { alignSelf: 'flex-end', backgroundColor: '#7C3AED' },
  aiBubble: { alignSelf: 'flex-start', backgroundColor: '#F1F5F9' },
  userText: { color: '#FFFFFF', fontSize: 13 },
  aiText: { color: '#1F1B2E', fontSize: 13 },
  status: { fontSize: 12, color: '#6D28D9', marginBottom: 4 },
  composer: { backgroundColor: '#FFFFFF', borderRadius: 14, padding: 10, borderWidth: 1, borderColor: '#E9E2F5' },
  input: { minHeight: 56, fontSize: 14, color: '#1F1B2E' },
  actions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 },
  chip: { backgroundColor: '#F3E8FF', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10 },
  chipText: { fontSize: 12, fontWeight: '600', color: '#6D28D9' },
  sendBtn: { backgroundColor: '#7C3AED', paddingHorizontal: 14, paddingVertical: 7, borderRadius: 10 },
  sendText: { color: '#FFFFFF', fontWeight: '700', fontSize: 12 },
});
