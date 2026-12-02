import { Tabs } from 'expo-router';
import { Text } from 'react-native';

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ 
      headerShown: false, 
      tabBarActiveTintColor: '#4CAF50',
      tabBarStyle: { paddingBottom: 5, height: 60 }
    }}>
      <Tabs.Screen
        name="index"
        options={{
          title: '일일 퀘스트',
          tabBarIcon: () => <Text style={{ fontSize: 20 }}>📝</Text>,
        }}
      />
      <Tabs.Screen
        name="boss"
        options={{
          title: '보스 레이드',
          tabBarIcon: () => <Text style={{ fontSize: 20 }}>🐉</Text>,
        }}
      />
    </Tabs>
  );
}